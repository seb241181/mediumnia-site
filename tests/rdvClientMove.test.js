import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CLIENT_MOVE_LIMIT, buildClientMoveEmail, buildOwnerMoveEmail, clientMoveState, moveBookingByClient, retryPendingMoves } from '../lib/rdvClientMove.js'
import { renewReminders } from '../lib/rdvAgendaOperations.js'
import { fetchFreeDays, groupByDay, loadFreeDays, moveRanges } from '../src/lib/rdvMoveDates.js'

const NOW = new Date('2026-12-28T09:00:00Z')
const ID = '00000000-0000-4000-8000-000000000001'
const booking = (over = {}) => ({
  id: ID, status: 'confirmed', booking_source: 'mediumia', customer_first_name: 'Camille', customer_last_name: 'Exemple', customer_email: 'camille@example.test', customer_phone: '0600000000',
  starts_at: '2027-01-08T09:00:00+00:00', updated_at: 'v1', reservation_payment_cents: 2000, modality: 'video', video_channel: 'whatsapp', service_modality: ['video'],
  service_title: 'Séance — Visio', service: { slug: 'seance-visio', is_active: true, booking_mode: 'instant' },
  practitioner: { slug: 'sebastien-seguin', owner_id: 'owner-1', is_active: true, booking_enabled: true, booking_horizon_days: 365 }, ...over,
})
const history = (n, error = null) => ({ from: () => { const q = { select: () => q, eq: () => q, like: async (_, v) => { assert.equal(v, 'client-move:%'); return { data: error ? null : Array(n).fill({ id: 1 }), error } } }; return q } })
const env = { VERCEL_ENV: 'production', BOOKING_NOTIFICATION_EMAIL: 'owner@example.test' }

function run(over = {}, opts = {}) {
  const calls = [], mails = []
  const reschedule = async (args) => { calls.push(args); return opts.result || { status: 200, body: { ok: true, google_sync: 'synced' } } }
  const send = async (m) => { mails.push(m); return { status: 'sent' } }
  return moveBookingByClient({ supabase: history(opts.used || 0), booking: booking(over), date: '2027-01-14', time: '10:00', manageUrl: 'https://mediumia.fr/rdv/annuler#token=x', now: NOW, reschedule, send, env, ...opts.args })
    .then(out => ({ out, calls, mails }))
}

test('un déplacement passe par le moteur du secrétariat, sans jamais forcer un créneau', async () => {
  const { out, calls, mails } = await run()
  assert.equal(out.status, 200)
  assert.equal(out.body.starts_at, '2027-01-14T09:00:00.000Z')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].userId, 'owner-1')
  assert.deepEqual(calls[0].input, { booking_id: ID, expected_updated_at: 'v1', starts_at_local: '2027-01-14T10:00', idempotency_key: `client-move:${ID}:1:202701141000` })
  assert.deepEqual(mails.map(m => m.to), ['camille@example.test', 'owner@example.test'])
  assert.notEqual(mails[0].idempotencyKey, mails[1].idempotencyKey)
})

test('hors Production, aucune adresse du propriétaire ne reçoit rien', async () => {
  const { mails } = await run({}, { args: { env: { VERCEL_ENV: 'preview', BOOKING_NOTIFICATION_EMAIL: 'owner@example.test' } } })
  assert.deepEqual(mails.map(m => m.to), ['camille@example.test'])
})

test('ce qui empêche le changement en ligne', async () => {
  const code = async (over, used = 0, error = null) => (await clientMoveState(history(used, error), booking(over), NOW)).code
  assert.equal(await code({}), undefined)
  assert.equal(await code({ starts_at: '2026-12-30T08:59:00Z' }), 'move_too_late')
  assert.equal(await code({}, CLIENT_MOVE_LIMIT), 'move_limit')
  assert.equal(await code({ status: 'cancelled' }), 'move_unavailable')
  assert.equal(await code({ booking_source: 'reservio' }), 'move_unavailable')
  assert.equal(await code({ service: { slug: 'x', is_active: false, booking_mode: 'instant' } }), 'move_unavailable')
  assert.equal(await code({}, 0, { code: 'x' }), 'move_unavailable')
  for (const [over, used] of [[{ starts_at: '2026-12-30T08:59:00Z' }, 0], [{}, 2], [{ status: 'cancelled' }, 0]]) {
    const { out, calls, mails } = await run(over, { used })
    assert.equal(out.status, 409)
    assert.deepEqual([calls.length, mails.length], [0, 0])
  }
})

test('dates invalides, trop lointaines, identiques', async () => {
  for (const [date, time, code] of [['2027-02-30', '10:00', 'move_failed'], ['x', '', 'move_failed'], ['2027-06-14', '10:00', 'move_too_far'], ['2027-01-08', '10:00', 'same_slot']]) {
    const { out, calls } = await run({}, { args: { date, time } })
    assert.equal(out.body.code, code)
    assert.equal(calls.length, 0)
  }
})

test('second appui après une réponse perdue : déjà fait, pas de second e-mail', async () => {
  for (const used of [1, 2]) {
    const { out, calls, mails } = await run({ starts_at: '2027-01-14T09:00:00Z' }, { used })
    assert.equal(out.body.already, true)
    assert.deepEqual([calls.length, mails.length], [0, 0])
  }
})

test('place prise, paiement en cours, base muette : rien n’est affirmé à tort et aucun e-mail', async () => {
  for (const [error, status, code] of [['booking_busy', 409, 'slot_taken'], ['google_busy', 409, 'slot_taken'], ['offer_busy', 409, 'slot_taken'], ['payment_busy', 409, 'move_busy'], ['reschedule_unavailable', 503, 'move_unsure'], ['google_calendar_unavailable', 503, 'move_failed']]) {
    const { out, mails } = await run({}, { result: { status: 409, body: { error } } })
    assert.deepEqual([out.status, out.body.code, mails.length], [status, code, 0])
  }
})

test('agenda Google muet : deux nouveaux essais, puis Sébastien est prévenu', async () => {
  let tries = 0
  const { out, mails } = await run({}, { result: { status: 200, body: { google_sync: 'retry' } }, args: { syncGoogle: async () => { tries += 1; return { body: { status: 'retry' } } } } })
  assert.equal(out.status, 200)
  assert.equal(tries, 2)
  assert.match(mails[1].text, /agenda Google n’a pas suivi/)
  assert.doesNotMatch(mails[1].text, /rien à faire/)
})

test('un e-mail en échec ne remet pas en cause le déplacement', async () => {
  const { out } = await run({}, { args: { send: async () => { throw new Error('x') } } })
  assert.equal(out.status, 200)
  assert.equal(out.body.email_status, 'error')
})

test('e-mails : ancienne et nouvelle date, règlement conservé, aucun tiret long', () => {
  const args = { booking: booking(), startsAt: '2027-01-14T09:00:00Z', manageUrl: 'https://mediumia.fr/rdv/annuler#token=x' }
  const client = buildClientMoveEmail(args)
  assert.match(client.text, /Nouvelle date : jeudi 14 janvier à 10 h 00/)
  assert.match(client.text, /Avant : vendredi 8 janvier à 10 h 00/)
  assert.match(client.text, /déjà réglé est conservé/)
  assert.match(client.text, /WhatsApp/)
  const free = buildClientMoveEmail({ ...args, booking: booking({ reservation_payment_cents: 0, customer_first_name: '<b>' }) })
  assert.doesNotMatch(free.text, /déjà réglé/)
  assert.doesNotMatch(free.html, /Bonjour <b>/)
  const owner = buildOwnerMoveEmail({ ...args, calendarOk: true })
  assert.match(owner.text, /rien à faire/)
  for (const m of [client, free, owner]) assert.doesNotMatch(m.subject + m.html + m.text, /—|–/)
})

test('la nouvelle date a ses propres rappels', async () => {
  const seen = []
  const db = { from: () => ({ update: (patch) => { const q = { patch, eq: () => q, is: () => q, not: () => q, then: (ok) => { seen.push(patch); ok({}) } }; return q } }) }
  await renewReminders(db, ID, '2027-01-14T09:00:00Z', NOW)
  assert.deepEqual(seen[0], { appointment_reminder_sent_at: null, appointment_sms_reminder_sent_at: null })
  assert.equal(seen[1].balance_reminder_sent_at, null)
  assert.equal(seen[1].balance_payment_token_hash, null)
  await renewReminders(db, ID, '2026-12-31T09:00:00Z', NOW)
  assert.deepEqual(seen[3], { balance_payment_token_expires_at: '2026-12-30T21:00:00.000Z', balance_late_payment_until: '2026-12-30T21:00:00.000Z' })
  await renewReminders({ from: () => { throw new Error('x') } }, ID, '2027-01-14T09:00:00Z', NOW)
})

test('reprise du matin : seulement les séances à venir', async () => {
  const seen = {}
  const q = { select: () => q, in: () => q, gt: (k, v) => { seen[k] = v; return q }, order: () => q, limit: async () => ({ data: [{ booking_id: ID, idempotency_key: 'k', practitioner: { owner_id: 'owner-1' } }], error: null }) }
  const counts = await retryPendingMoves({ from: () => q }, { now: NOW, syncGoogle: async (a) => { assert.equal(a.idempotencyKey, 'k'); return { body: { status: 'synced' } } } })
  assert.deepEqual(counts, { synced: 1 })
  assert.equal(seen.target_starts_at, NOW.toISOString())
})

test('dates proposées : groupées par jour, période après période, panne jamais prise pour « complet »', async () => {
  assert.deepEqual(groupByDay([{ date: '2027-01-05', time: '14:00' }, { date: '2027-01-04', time: '9:00' }, { date: '2027-01-05', time: '10:00' }]).map(d => [d.date, d.times.length]), [['2027-01-04', 1], ['2027-01-05', 2]])
  const today = new Date(2026, 11, 28)
  assert.equal(moveRanges(today, 90, '2026-12-01')[0].from, '2026-12-29')
  assert.equal(moveRanges(today, 90, '2027-02-01')[0].from, '2027-02-01')
  assert.equal(await fetchFreeDays({ practitionerSlug: 'a', serviceSlug: 'b', range: { from: '2027-01-01', days: 31 }, fetchImpl: async () => ({ ok: true, json: async () => ({ mode: 'mock' }) }) }), null)
  const asked = []
  const fetchImpl = async (url) => { asked.push(url); return { ok: true, json: async () => ({ mode: 'live', free: asked.length === 1 ? [] : [{ date: '2027-02-02', time: '10:00' }] }) } }
  const out = await loadFreeDays({ practitionerSlug: 'a', serviceSlug: 'b', fetchImpl, ranges: [{ from: '2027-01-01', days: 31 }, { from: '2027-02-01', days: 31 }], start: { days: [], next: 0, shown: 1 } })
  assert.deepEqual([out.status, out.days.length, asked.length], ['ready', 1, 2])
})

test('page, e-mails et agenda disent la même chose', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  const page = read('src/components/rdv/RdvCancellation.jsx')
  assert.match(page, /Changer la date/)
  assert.match(page, /Confirmer cette date/)
  assert.doesNotMatch(page + read('src/components/rdv/MoveDatePicker.jsx'), /—|–/)
  for (const p of ['api/rdv-book.js', 'api/rdv-admin.js', 'lib/rdvDepositConfirmationEmail.js']) {
    assert.match(read(p), /Changer la date ou annuler/)
    assert.doesNotMatch(read(p), /À moins de 24 heures/)
  }
  assert.match(read('src/components/rdv/UnifiedAgenda.jsx'), /Date changée par le client/)
  assert.match(read('src/components/LegalPages.jsx'), /deux fois au maximum/)
})
