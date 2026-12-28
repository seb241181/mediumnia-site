import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { __bankSecretariatTest, receivedDateToIso } from '../lib/rdvBankBooking.js'
import { rescheduleProvisionalGoogleEventForBankHold, createProvisionalGoogleEventForBankHold } from '../lib/rdvBankGoogleSync.js'

const { moveBankRequest, regularizeBankRequest } = __bankSecretariatTest
const REQ = '11111111-1111-4111-8111-111111111111'
const HOLD = '22222222-2222-4222-8222-222222222222'
const PRACT = '33333333-3333-4333-8333-333333333333'
const BOOK = '44444444-4444-4444-8444-444444444444'
const USER = '55555555-5555-4555-8555-555555555555'

function fakeDb({ rows = {}, rpc = {} } = {}) {
  const calls = { rpc: [], updates: [], selects: [] }
  return {
    calls,
    rpc: async (name, args) => { calls.rpc.push([name, args]); return rpc[name] ? rpc[name](args) : { data: null, error: null } },
    from(table) {
      const q = {
        select() { calls.selects.push(table); return q }, eq() { return q }, is() { return q }, in() { return q }, limit() { return q },
        update(v) { calls.updates.push([table, v]); return q },
        async maybeSingle() { return { data: rows[table] ?? null, error: null } },
        async single() { return { data: rows[table] ?? null, error: null } },
        then(res, rej) { return Promise.resolve({ data: null, error: null }).then(res, rej) },
      }
      return q
    },
  }
}

const requestRow = { id: REQ, status: 'pending', hold: { id: HOLD, practitioner_id: PRACT, google_event_id: 'mdiabk' + 'a'.repeat(32), service: { duration_min: 60 }, practitioner: { owner_id: USER, buffer_before_min: 15, buffer_after_min: 10 } } }
const freeGoogle = async () => ({ ok: true, busy: [] })

test('déplacer : heure de Paris convertie, durée de la prestation, Google recalé sur le même événement', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: requestRow }, rpc: {
    move_rdv_bank_booking_request: a => ({ data: { ok: true, hold_id: HOLD, google_event_id: requestRow.hold.google_event_id, starts_at: a.p_starts_at, ends_at: a.p_ends_at, previous_starts_at: '2027-01-08T12:30:00Z' }, error: null }),
  } })
  const synced = []
  const r = await moveBankRequest({ supabase: db, userId: USER, loadBusy: freeGoogle,
    syncHold: async ({ holdId }) => { synced.push(holdId); return { status: 'rescheduled' } },
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(r.status, 200)
  const args = db.calls.rpc[0][1]
  assert.equal(args.p_starts_at, '2027-01-08T14:00:00.000Z', '15:00 Paris en hiver = 14:00 UTC')
  assert.equal(args.p_ends_at, '2027-01-08T15:00:00.000Z')
  assert.equal(args.p_actor, USER)
  assert.deepEqual(synced, [HOLD])
  assert.equal(r.body.google_sync, 'rescheduled')
})

test('déplacer : événement Google personnel sur le créneau → refusé mais contournable, rien écrit', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: requestRow } })
  const busy = async () => ({ ok: true, busy: [{ start: Date.parse('2027-01-08T14:30:00Z'), end: Date.parse('2027-01-08T15:30:00Z') }] })
  const r = await moveBankRequest({ supabase: db, userId: USER, loadBusy: busy,
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(r.status, 409)
  assert.equal(r.body.error, 'google_busy')
  assert.equal(r.body.forceable, true)
  assert.equal(db.calls.rpc.length, 0)
})

test('déplacer : forcé → la base garde le dernier mot (RDV, paiements, créneaux proposés)', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: requestRow }, rpc: {
    move_rdv_bank_booking_request: () => ({ data: { ok: false, error: 'booking_busy' }, error: null }),
  } })
  let busyChecked = false
  const r = await moveBankRequest({ supabase: db, userId: USER, loadBusy: async () => { busyChecked = true; return { ok: true, busy: [] } },
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345', force: true } })
  assert.equal(busyChecked, false, 'force ne contourne que l\u2019agenda Google personnel')
  assert.equal(r.status, 409)
  assert.equal(r.body.error, 'booking_busy')
})

test('déplacer : Google illisible → aucun déplacement à l\u2019aveugle', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: requestRow } })
  const r = await moveBankRequest({ supabase: db, userId: USER, loadBusy: async () => ({ ok: false }),
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(r.status, 503)
  assert.equal(db.calls.rpc.length, 0)
})

test('déplacer : heure inexistante au changement d\u2019heure et entrées invalides refusées', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: requestRow } })
  const gap = await moveBankRequest({ supabase: db, userId: USER, loadBusy: freeGoogle,
    input: { request_id: REQ, starts_at_local: '2027-03-28T02:30', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(gap.status, 400)
  const badKey = await moveBankRequest({ supabase: db, userId: USER, loadBusy: freeGoogle,
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'x' } })
  assert.equal(badKey.status, 400)
  assert.equal(db.calls.rpc.length, 0)
})

test('régulariser : date de réception = midi à Paris, jamais dans le futur', () => {
  assert.equal(receivedDateToIso('2026-12-15'), '2026-12-15T11:00:00.000Z')
  const now = new Date('2026-12-18T09:00:00Z')
  assert.equal(receivedDateToIso('2026-12-18', now), now.toISOString())
  assert.equal(receivedDateToIso('18/12/2026'), null)
})

function regularizeDb(result) {
  return fakeDb({
    rows: {
      bookings: { id: BOOK, practitioner_id: PRACT, service_id: 's', customer_first_name: 'Anne', customer_last_name: 'L',
        customer_email: 'anne@example.invalid', starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z',
        booked_price_cents: 8000, reservation_payment_cents: 2000, modality: 'in-person', cancellation_token_hash: 'h' },
      booking_services: { title: 'Libération' }, booking_practitioners: { slug: 'sebastien-seguin', timezone: 'Europe/Paris' },
      rdv_bank_booking_requests: { confirmation_email_sent_at: null },
      rdv_booking_holds: { id: HOLD, practitioner_id: PRACT, google_event_id: 'mdiabk' + 'a'.repeat(32), google_sync_attempt_count: 0 },
    },
    rpc: { regularize_rdv_bank_booking_request: a => ({ data: result(a), error: null }) },
  })
}

test('régulariser + rattacher : l\u2019événement manuel n\u2019est jamais modifié, pas d\u2019e-mail par défaut', async () => {
  const db = regularizeDb(a => ({ ok: true, booking_id: BOOK, received_at: a.p_received_at, attached_google_event_id: a.p_google_event_id, hold_id: HOLD }))
  const r = await regularizeBankRequest({ supabase: db, userId: USER,
    input: { request_id: REQ, received_date: '2026-12-15', google_event_id: '467b10e843864671a9d8488c28ca584f', idempotency_key: 'bank-regularize:abc123' } })
  assert.equal(r.status, 200)
  const args = db.calls.rpc[0][1]
  assert.equal(args.p_received_at, '2026-12-15T11:00:00.000Z')
  assert.equal(args.p_google_event_id, '467b10e843864671a9d8488c28ca584f')
  assert.equal(r.body.emailStatus, 'not_requested', 'aucun e-mail sans demande explicite')
  assert.ok(r.body.googleSync.startsWith('attached'), 'pas de promotion : l\u2019événement manuel reste intact')
})

test('régulariser : l\u2019événement jaune provisoire ne peut pas servir de rattachement', async () => {
  const db = regularizeDb(() => ({ ok: true }))
  const r = await regularizeBankRequest({ supabase: db, userId: USER,
    input: { request_id: REQ, received_date: '2026-12-15', google_event_id: 'mdiabk' + 'b'.repeat(32), idempotency_key: 'bank-regularize:abc123' } })
  assert.equal(r.status, 409)
  assert.equal(r.body.error, 'invalid_google_event_id')
  assert.equal(db.calls.rpc.length, 0)
})

test('régulariser : double encaissement signalé par la base → refus explicite, rien finalisé', async () => {
  const db = regularizeDb(() => ({ ok: false, error: 'possible_double_payment' }))
  const r = await regularizeBankRequest({ supabase: db, userId: USER,
    input: { request_id: REQ, received_date: '2026-12-15', idempotency_key: 'bank-regularize:abc123' } })
  assert.equal(r.status, 409)
  assert.equal(r.body.error, 'possible_double_payment')
  assert.ok(!db.calls.selects.includes('bookings'), 'aucune finalisation')
})

test('régulariser : code d\u2019erreur inconnu jamais renvoyé tel quel', async () => {
  const db = regularizeDb(() => ({ ok: false, error: 'internal secret detail' }))
  const r = await regularizeBankRequest({ supabase: db, userId: USER,
    input: { request_id: REQ, received_date: '2026-12-15', idempotency_key: 'bank-regularize:abc123' } })
  assert.equal(r.body.error, 'bank_request_unavailable')
})

test('migration : journal dédié, garde-fous et droits réservés au service', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261218100000_secretariat_bank_regularization.sql', import.meta.url), 'utf8')
  for (const check of ['booking_busy', 'payment_busy', 'slot_offered', 'invalid_duration', 'idempotency_conflict',
    'possible_double_payment', 'booking_already_exists', 'google_event_already_linked', 'pg_advisory_xact_lock'])
    assert.match(sql, new RegExp(check))
  assert.match(sql, /unique \(actor_id, idempotency_key\)/)
  assert.match(sql, /enable row level security/)
  assert.match(sql, /revoke all on function public\.move_rdv_bank_booking_request[^;]+from public, anon, authenticated/)
  assert.match(sql, /revoke all on function public\.regularize_rdv_bank_booking_request[^;]+from public, anon, authenticated/)
  assert.doesNotMatch(sql, /grant execute[^;]+to (anon|authenticated)/)
})

test('cron : un hold déplacé (event existant, pending) est recalé, pas recréé', () => {
  const src = readFileSync(new URL('../lib/rdvBankGoogleSync.js', import.meta.url), 'utf8')
  assert.match(src, /row\.google_event_id\s*\n?\s*\? await rescheduleProvisionalGoogleEventForBankHold/)
})

test('interface : déplacer et régulariser proposés pour les demandes en attente', () => {
  const ui = readFileSync(new URL('../src/components/rdv/BankTransferAdminPanel.jsx', import.meta.url), 'utf8')
  assert.match(ui, /row\.status==='pending'&&!isPast\(row\)&&<BankRequestSecretariatTools/)
  const tools = readFileSync(new URL('../src/components/rdv/BankRequestSecretariatTools.jsx', import.meta.url), 'utf8')
  assert.match(tools, /const \[sendConfirmation, setSendConfirmation\] = useState\(false\)/, 'e-mail décoché par défaut')
  assert.match(tools, /Déplacer quand même/)
})

const ready = async () => ({ status: 'ready', accessToken: 't', calendarId: 'cal' })
const pendingHold = { id: HOLD, practitioner_id: PRACT, status: 'payment_pending', starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', google_event_id: 'ev-jaune', google_sync_attempt_count: 0 }

test('recalage Google : PATCH des seules heures sur le même événement, puis synced', async () => {
  const db = fakeDb({ rows: { rdv_booking_holds: pendingHold } })
  let call
  const r = await rescheduleProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready,
    fetchImpl: async (url, init) => { call = { url, init }; return { ok: true, status: 200 } } })
  assert.equal(r.status, 'rescheduled')
  assert.equal(call.init.method, 'PATCH')
  assert.match(call.url, /\/events\/ev-jaune\?sendUpdates=none/)
  assert.deepEqual(Object.keys(JSON.parse(call.init.body)), ['start', 'end'], 'titre, couleur et description inchangés')
  assert.equal(db.calls.updates.at(-1)[1].google_sync_status, 'synced')
})

test('recalage Google : échec → retry tracé, review si l\u2019événement a disparu', async () => {
  const db = fakeDb({ rows: { rdv_booking_holds: pendingHold } })
  await rescheduleProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready, fetchImpl: async () => ({ ok: false, status: 503 }) })
  assert.equal(db.calls.updates.at(-1)[1].google_sync_status, 'retry')
  assert.match(db.calls.updates.at(-1)[1].google_sync_error, /^reschedule_failed:http_503/)
  const db2 = fakeDb({ rows: { rdv_booking_holds: pendingHold } })
  await rescheduleProvisionalGoogleEventForBankHold({ supabase: db2, holdId: HOLD, getAccess: ready, fetchImpl: async () => ({ ok: false, status: 404 }) })
  assert.equal(db2.calls.updates.at(-1)[1].google_sync_status, 'review')
})

test('revue Codex : un paiement en cours d\u2019encaissement bloque le déplacement, même expiré', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261218100000_secretariat_bank_regularization.sql', import.meta.url), 'utf8')
  assert.match(sql, /h\.status in \('payment_capturing', 'payment_captured'\) or \(h\.status = 'payment_pending' and h\.expires_at > now\(\)\)/)
})

test('revue Codex : la reprise ne modifie jamais un événement rattaché à la main, elle supprime seulement le jaune', async () => {
  const { promoteProvisionalGoogleEventToBooking } = await import('../lib/rdvBankGoogleSync.js')
  const db = fakeDb({ rows: {
    bookings: { id: BOOK, status: 'confirmed', practitioner_id: PRACT, service_id: 's', google_event_id: '467b10e843864671a9d8488c28ca584f',
      starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', customer_first_name: 'A', customer_last_name: 'L' },
    rdv_booking_holds: { id: HOLD, practitioner_id: PRACT, google_event_id: 'mdiabk' + 'a'.repeat(32), google_sync_attempt_count: 1 },
  } })
  const calls = []
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BOOK, getAccess: ready,
    fetchImpl: async (url, init) => { calls.push({ url, method: init.method }); return { ok: true, status: 204 } } })
  assert.equal(r.reason, 'booking_has_own_event')
  assert.deepEqual(calls.map(c => c.method), ['DELETE'], 'jamais de PATCH')
  assert.match(calls[0].url, /\/events\/mdiabk/, 'seul l\u2019événement jaune est supprimé')
  assert.ok(!calls.some(c => c.url.includes('467b10e843864671a9d8488c28ca584f')))
})

test('revue Codex : propriété vérifiée avant toute lecture de l\u2019agenda Google', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: { ...requestRow, hold: { ...requestRow.hold, practitioner: { owner_id: 'autre-proprietaire' } } } } })
  let googleRead = false
  const r = await moveBankRequest({ supabase: db, userId: USER, loadBusy: async () => { googleRead = true; return { ok: true, busy: [] } },
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(r.status, 403)
  assert.equal(googleRead, false, 'aucune information sur l\u2019agenda d\u2019un autre praticien')
  assert.equal(db.calls.rpc.length, 0)
})

test('revue Codex : les marges avant/après comptent face aux événements Google personnels', async () => {
  const db = fakeDb({ rows: { rdv_bank_booking_requests: requestRow } })
  let window
  // RDV 14:00–15:00 UTC, marge avant 15 min : un événement finissant à 13:50 empiète.
  const busy = async (args) => { window = args; return { ok: true, busy: [{ start: Date.parse('2027-01-08T13:00:00Z'), end: Date.parse('2027-01-08T13:50:00Z') }] } }
  const r = await moveBankRequest({ supabase: db, userId: USER, loadBusy: busy,
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(r.body.error, 'google_busy')
  assert.equal(window.timeMin, '2027-01-08T13:45:00.000Z')
  assert.equal(window.timeMax, '2027-01-08T15:10:00.000Z')
  const ok = await moveBankRequest({ supabase: fakeDb({ rows: { rdv_bank_booking_requests: requestRow }, rpc: {
      move_rdv_bank_booking_request: a => ({ data: { ok: true, hold_id: HOLD, starts_at: a.p_starts_at, ends_at: a.p_ends_at }, error: null }) } }),
    userId: USER, loadBusy: async () => ({ ok: true, busy: [{ start: Date.parse('2027-01-08T13:00:00Z'), end: Date.parse('2027-01-08T13:45:00Z') }] }),
    input: { request_id: REQ, starts_at_local: '2027-01-08T15:00', idempotency_key: 'bank-move:abc12345' } })
  assert.equal(ok.status, 200, 'pile à la limite de la marge : autorisé')
})

test('revue Codex : une date de réception future est refusée, jamais remplacée par aujourd\u2019hui', async () => {
  const now = new Date('2026-12-18T09:00:00Z')
  assert.equal(receivedDateToIso('2026-12-19', now), null)
  assert.equal(receivedDateToIso('2027-01-01', now), null)
  assert.equal(receivedDateToIso('2026-12-18', now), now.toISOString(), 'aujourd\u2019hui avant midi : instant présent')
  assert.equal(receivedDateToIso('2026-12-17', now), '2026-12-17T11:00:00.000Z')
  const db = regularizeDb(() => ({ ok: true }))
  const r = await regularizeBankRequest({ supabase: db, userId: USER,
    input: { request_id: REQ, received_date: '2099-01-01', idempotency_key: 'bank-regularize:abc123' } })
  assert.equal(r.status, 400)
  assert.equal(db.calls.rpc.length, 0, 'aucune écriture comptable')
})

test('revue Codex : déplacement concurrent pendant le recalage → renvoi aux nouvelles heures avant « synced »', async () => {
  const hold = { ...pendingHold }
  const db = fakeDb({ rows: { rdv_booking_holds: hold } })
  const sent = []
  const r = await rescheduleProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready,
    fetchImpl: async (url, init) => {
      sent.push(JSON.parse(init.body).start.dateTime)
      // Pendant le 1er PATCH, la secrétaire redéplace la demande.
      if (sent.length === 1) { hold.starts_at = '2027-01-09T09:00:00Z'; hold.ends_at = '2027-01-09T10:00:00Z' }
      return { ok: true, status: 200 }
    } })
  assert.deepEqual(sent, ['2027-01-08T14:00:00Z', '2027-01-09T09:00:00Z'], 'Google finit sur les dernières heures')
  assert.equal(r.status, 'rescheduled')
  assert.equal(db.calls.updates.at(-1)[1].google_sync_status, 'synced')
})

test('revue Codex : déplacements incessants → jamais « synced », le cron reprendra', async () => {
  const hold = { ...pendingHold }
  const db = fakeDb({ rows: { rdv_booking_holds: hold } })
  let n = 0
  const r = await rescheduleProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready,
    fetchImpl: async () => { n += 1; hold.starts_at = `2027-01-1${n}T09:00:00Z`; hold.ends_at = `2027-01-1${n}T10:00:00Z`; return { ok: true, status: 200 } } })
  assert.equal(n, 3)
  assert.equal(r.status, 'retry')
  assert.ok(!db.calls.updates.some(([, v]) => v.google_sync_status === 'synced'))
  assert.equal(db.calls.updates.at(-1)[1].google_sync_status, 'pending')
})

test('revue Codex : déplacement pendant la création (201) → l\u2019événement est recalé aux nouvelles heures', async () => {
  const hold = { ...pendingHold, google_event_id: null, customer_first_name: 'A', customer_last_name: 'L', selected_modality: 'video' }
  const db = fakeDb({ rows: { rdv_booking_holds: hold, booking_services: { title: 'Guidance' }, booking_practitioners: { slug: 'x' } } })
  const calls = []
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready,
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body)
      calls.push({ method: init.method, start: body.start.dateTime })
      if (init.method === 'POST') { hold.starts_at = '2027-01-09T09:00:00Z'; hold.ends_at = '2027-01-09T10:00:00Z'; return { ok: true, status: 201, json: async () => ({ id: 'ev-new' }) } }
      return { ok: true, status: 200 }
    } })
  assert.deepEqual(calls, [{ method: 'POST', start: '2027-01-08T14:00:00Z' }, { method: 'PATCH', start: '2027-01-09T09:00:00Z' }])
  assert.equal(r.status, 'synced')
})

test('revue Codex : déplacement pendant la création + recalage impossible → retry, pas synced', async () => {
  const hold = { ...pendingHold, google_event_id: null, customer_first_name: 'A', customer_last_name: 'L' }
  const db = fakeDb({ rows: { rdv_booking_holds: hold, booking_services: { title: 'Guidance' }, booking_practitioners: { slug: 'x' } } })
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready,
    fetchImpl: async (url, init) => {
      if (init.method === 'POST') { hold.starts_at = '2027-01-09T09:00:00Z'; hold.ends_at = '2027-01-09T10:00:00Z'; return { ok: true, status: 201, json: async () => ({ id: 'ev-new' }) } }
      return { ok: false, status: 503 }
    } })
  assert.equal(r.status, 'retry')
  assert.equal(db.calls.updates.at(-1)[1].google_sync_status, 'retry')
})

test('revue Codex : virement confirmé pendant le recalage → l\u2019événement est repromu aux heures du RDV', async () => {
  const hold = { ...pendingHold }
  const db = fakeDb({ rows: {
    rdv_booking_holds: hold,
    bookings: { id: BOOK, status: 'confirmed', practitioner_id: PRACT, service_id: 's', google_event_id: null,
      starts_at: '2027-01-09T09:00:00Z', ends_at: '2027-01-09T10:00:00Z', customer_first_name: 'A', customer_last_name: 'L' },
    booking_services: { title: 'Guidance' }, booking_practitioners: { slug: 'x' },
  } })
  const calls = []
  await rescheduleProvisionalGoogleEventForBankHold({ supabase: db, holdId: HOLD, getAccess: ready,
    fetchImpl: async (url, init) => {
      calls.push({ method: init.method, start: JSON.parse(init.body).start.dateTime })
      if (calls.length === 1) { hold.status = 'converted'; hold.converted_booking_id = BOOK }
      return { ok: true, status: 200, json: async () => ({}) }
    } })
  assert.equal(calls.length, 2)
  assert.equal(calls[1].method, 'PATCH')
  assert.equal(calls[1].start, '2027-01-09T09:00:00Z', 'heures du RDV confirmé réappliquées')
})

test('revue Codex : événement rattaché à la main jamais modifié, même après suppression du jaune', async () => {
  const { promoteProvisionalGoogleEventToBooking } = await import('../lib/rdvBankGoogleSync.js')
  const db = fakeDb({ rows: {
    bookings: { id: BOOK, status: 'confirmed', practitioner_id: PRACT, service_id: 's', google_event_id: '467b10e843864671a9d8488c28ca584f',
      starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', customer_first_name: 'A', customer_last_name: 'L' },
    rdv_booking_holds: { id: HOLD, practitioner_id: PRACT, google_event_id: null, google_sync_attempt_count: 0 },
    rdv_bank_request_actions: { id: 'action-1' },
  } })
  let called = false
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BOOK, getAccess: ready,
    fetchImpl: async () => { called = true; return { ok: true, status: 200, json: async () => ({}) } } })
  assert.equal(r.reason, 'attached_manual_event')
  assert.equal(called, false, 'aucun appel Google : l\u2019événement manuel reste intact')
})
