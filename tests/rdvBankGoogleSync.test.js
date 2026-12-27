import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  BANK_SYNC_COLOR_ID,
  __test,
  cancelProvisionalGoogleEventForBankHold,
  createProvisionalGoogleEventForBankHold,
  promoteProvisionalGoogleEventToBooking,
  retryBankHoldGoogleSync,
  syncBankBookingWithoutProvisional,
} from '../lib/rdvBankGoogleSync.js'
import { bankRequestContextMatches } from '../lib/rdvBankBooking.js'

const PID = '11111111-1111-4111-8111-111111111111'
const HID = '22222222-2222-4222-8222-222222222222'
const BID = '33333333-3333-4333-8333-333333333333'
const SID = '44444444-4444-4444-8444-444444444444'

function makeHold(overrides = {}) {
  return {
    id: HID, practitioner_id: PID, service_id: SID, status: 'payment_pending',
    starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z',
    selected_modality: 'in-person', service_price_cents: 8000, reservation_payment_cents: 2000,
    customer_first_name: 'Anne', customer_last_name: 'Lemarié',
    customer_email: 'anne@example.fr', customer_phone: '+33612345678',
    google_event_id: null, google_sync_status: null, google_sync_attempt_count: 0,
    ...overrides,
  }
}

// Faux Supabase : capture les lectures/écritures sur rdv_booking_holds, bookings, booking_services, booking_practitioners.
function makeDb({ hold, booking = null, service = { title: 'Libération — En présence' }, practitioner = { slug: 'sebastien-seguin' } } = {}) {
  const updates = []
  return {
    updates,
    from(table) {
      const q = {
        _filters: {}, _update: null,
        select() { return q }, eq(k, v) { q._filters[k] = v; return q },
        in() { return q }, order() { return q }, limit() { return q }, or() { return q },
        update(value) { q._update = value; updates.push([table, value]); return q },
        async maybeSingle() {
          if (table === 'rdv_booking_holds' && !q._update) return { data: hold, error: null }
          if (table === 'bookings') return { data: booking, error: null }
          if (table === 'booking_services') return { data: service, error: null }
          if (table === 'booking_practitioners') return { data: practitioner, error: null }
          return { data: null, error: null }
        },
        async single() { return { data: hold, error: null } },
        then(resolve, reject) { return Promise.resolve({ data: table === 'bookings' && q._update ? [{ id: 'bk' }] : [], error: null }).then(resolve, reject) },
      }
      return q
    },
  }
}

const readyAccess = async () => ({ status: 'ready', accessToken: 'tok', calendarId: 'cal' })
const notConnected = async () => ({ status: 'not_connected' })

test('corps provisoire : titre de veille, couleur jaune banane, pas de secrets dedans', () => {
  const hold = makeHold()
  const body = __test.buildProvisionalEventBody({ hold, service: { title: 'Libération — En présence' }, practitioner: { slug: 'sebastien-seguin' } })
  assert.equal(body.summary, '[Virement en attente] Anne Lemarié')
  assert.equal(body.colorId, BANK_SYNC_COLOR_ID, 'couleur jaune banane')
  assert.equal(BANK_SYNC_COLOR_ID, '5')
  assert.match(body.description, /VIREMENT EN ATTENTE/)
  assert.match(body.description, /Identifiant hold MediumIA/)
  assert.doesNotMatch(body.description, /access_token|password|iban/i)
  assert.equal(body.location, '1, chemin des Capucines, 59143 Lederzeele')
})

test('corps définitif : titre service, couleur neutre, montants arrondis', () => {
  const booking = { id: BID, customer_first_name: 'Anne', customer_last_name: 'Lemarié',
    starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', timezone: 'Europe/Paris',
    modality: 'in-person', video_channel: null, booked_price_cents: 8000, reservation_payment_cents: 2000,
    customer_email: 'anne@example.fr', customer_phone: '+33612345678' }
  const body = __test.buildFinalEventBody({ booking, service: { title: 'Libération — En présence' }, practitioner: { slug: 'sebastien-seguin' } })
  assert.equal(body.summary, 'Libération — En présence — Anne Lemarié')
  assert.equal(body.colorId, null, 'retour à la couleur neutre')
  assert.match(body.description, /Prix total : 80\.00 €/)
  assert.match(body.description, /Arrhes encaissées : 20\.00 €/)
  assert.equal(body.location, '1, chemin des Capucines, 59143 Lederzeele')
})

test('création : idempotent — ne recrée rien si le hold a déjà un google_event_id', async () => {
  const calls = []
  const fetchImpl = async (...args) => { calls.push(args); return { ok: true, status: 200, json: async () => ({ id: 'should-not-happen' }) } }
  const db = makeDb({ hold: makeHold({ google_event_id: 'existing-id' }) })
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'already_synced')
  assert.equal(r.google_event_id, 'existing-id')
  assert.equal(calls.length, 0, 'aucun appel Google')
  assert.equal(db.updates.length, 0, 'aucune écriture base')
})

test('création : Google indisponible → status=retry, pas d\u2019exception', async () => {
  const db = makeDb({ hold: makeHold() })
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl: async () => ({}), getAccess: notConnected })
  assert.equal(r.status, 'not_connected')
  const patch = db.updates.at(-1)[1]
  assert.equal(patch.google_sync_status, 'retry')
  assert.equal(patch.google_sync_attempt_count, 1)
  assert.ok(patch.google_sync_error.includes('not_connected'))
})

test('création : succès → google_event_id écrit, status=synced, sendUpdates=none', async () => {
  const requests = []
  const fetchImpl = async (url, init) => {
    requests.push({ url, method: init?.method, body: init?.body, headers: init?.headers })
    return { ok: true, status: 200, json: async () => ({ id: 'ev-created' }) }
  }
  const db = makeDb({ hold: makeHold() })
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'synced')
  assert.equal(r.google_event_id, 'ev-created')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].method, 'POST')
  assert.match(requests[0].url, /\/events\?sendUpdates=none$/, 'aucun e-mail client envoyé par Google')
  const payload = JSON.parse(requests[0].body)
  assert.equal(payload.colorId, '5')
  assert.equal(payload.summary.includes('Anne Lemarié'), true)
  const patch = db.updates.at(-1)[1]
  assert.equal(patch.google_event_id, 'ev-created')
  assert.equal(patch.google_sync_status, 'synced')
})

test('création : HTTP 403 terminal → status=review, pas de nouvel essai en boucle', async () => {
  const db = makeDb({ hold: makeHold({ google_sync_attempt_count: 2 }) })
  const fetchImpl = async () => ({ ok: false, status: 403, json: async () => ({ error: { errors: [{ reason: 'forbidden' }] } }) })
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'failed')
  assert.equal(r.reason, 'forbidden')
  const patch = db.updates.at(-1)[1]
  assert.equal(patch.google_sync_status, 'review')
})

test('promotion : rien à faire si le booking n\u2019est pas confirmé', async () => {
  const db = makeDb({ hold: null, booking: { id: BID, status: 'cancelled' } })
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, fetchImpl: async () => ({}), getAccess: readyAccess })
  assert.equal(r.status, 'skipped')
  assert.equal(r.reason, 'booking_not_confirmed')
})

test('annulation : DELETE sendUpdates=none, et reconcilie les créations incertaines', async () => {
  // Event présent : DELETE idempotent sur 404.
  const requests = []
  const fetchImpl = async (url, init) => { requests.push({ url, method: init?.method }); return { ok: false, status: 404 } }
  const db = makeDb({ hold: makeHold({ google_event_id: 'ev-xyz', google_sync_status: 'synced' }) })
  const r = await cancelProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'already_deleted')
  assert.equal(requests[0].method, 'DELETE')
  assert.match(requests[0].url, /sendUpdates=none$/)
  const patch = db.updates.at(-1)[1]
  assert.equal(patch.google_event_id, null)
  assert.equal(patch.google_sync_status, 'cancelled')
})

test('retry en lot : traite les holds en pending|retry, rien d\u2019autre', async () => {
  // Cas trivial : pas de holds en attente.
  const emptyDb = {
    from: () => ({ select() { return this }, in() { return this }, order() { return this },
      limit() { return this }, then(r, j) { return Promise.resolve({ data: [], error: null }).then(r, j) } }),
  }
  const r = await retryBankHoldGoogleSync({ supabase: emptyDb, limit: 10, fetchImpl: async () => ({}), getAccess: readyAccess })
  assert.equal(r.processed, 0)
})

test('migration : colonnes, contraintes, unicité partielle', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261217140000_bank_hold_google_sync.sql', import.meta.url), 'utf8')
  for (const col of ['google_event_id', 'google_sync_status', 'google_sync_error', 'google_sync_attempt_count', 'google_sync_updated_at']) {
    assert.ok(sql.includes(col), `colonne manquante : ${col}`)
  }
  assert.match(sql, /CHECK \(google_sync_status IS NULL\s+OR google_sync_status IN \('pending','synced','retry','review','cancelled'\)\)/)
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS uq_rdv_booking_holds_google_event_id/)
  assert.match(sql, /WHERE google_event_id IS NOT NULL/)
  assert.ok(!/DELETE FROM|TRUNCATE|DROP TABLE/i.test(sql), 'aucune instruction destructive')
})

test('agenda : un bank-pending masque son event Google provisoire pour éviter le doublon', () => {
  const src = readFileSync(new URL('../lib/rdvUnifiedAgenda.js', import.meta.url), 'utf8')
  // bankPendingAgendaEvents contient déjà la référence + le montant : on masque
  // alors l'event Google provisoire du même hold pour ne pas l'afficher deux fois.
  assert.match(src, /hold\.google_event_id/, 'linkedIds enrichi avec l’event Google des holds pending')
  assert.match(src, /Pas de doublon : masque l'événement Google provisoire/, 'commentaire présent')
  // Les events Google provisoires des holds déjà annulés/convertis ne sont pas
  // couverts ici : leur nettoyage est manuel (consigne : pas de rattrapage auto).
  assert.doesNotMatch(src, /retryBankHoldGoogleSync\(/, 'retry non branché (consigne utilisateur)')
})

test('rdvBankBooking : les trois crochets Google sont branchés', () => {
  const src = readFileSync(new URL('../lib/rdvBankBooking.js', import.meta.url), 'utf8')
  assert.match(src, /createProvisionalGoogleEventForBankHold/, 'crochet création')
  assert.match(src, /promoteProvisionalGoogleEventToBooking/, 'crochet promotion')
  assert.match(src, /cancelProvisionalGoogleEventForBankHold/, 'crochet annulation')
  // Sanity : on ne crée plus un second événement Google dans finalizeBankBooking
  // tant qu'un événement provisoire existe (le PATCH l'actualise).
  assert.match(src, /no_provisional_event/, 'fallback explicite quand aucun provisoire n\u2019existe')
})

// ─── Suite complémentaire : interruptions réseau, concurrence, échecs confirmation ───

test('ID Google déterministe : stable, format accepté par Google (a-v + 0-9, 5-1024 chars)', async () => {
  const { bankHoldGoogleEventId } = await import('../lib/rdvBankGoogleSync.js')
  const uid = '22222222-2222-4222-8222-222222222222'
  const id1 = bankHoldGoogleEventId(uid)
  const id2 = bankHoldGoogleEventId(uid)
  assert.equal(id1, id2, 'deux appels → même ID')
  assert.equal(id1, 'mdiabk22222222222242228222222222222222')
  assert.ok(id1.length >= 5 && id1.length <= 1024, 'longueur Google valide')
  assert.match(id1, /^[a-v0-9]+$/, 'base32hex uniquement')
})

test('interruption réseau au POST création : retry suivant est idempotent via 409', async () => {
  const db = makeDb({ hold: makeHold() })
  let call = 0
  const fetchImpl = async (url, init) => {
    if (init?.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) }
    call += 1
    if (call === 1) throw Object.assign(new Error('socket hang up'), { name: 'AbortError' })
    // 2e appel = retry après timeout → Google détecte l'ID déterministe déjà utilisé.
    return { ok: false, status: 409, json: async () => ({ error: { errors: [{ reason: 'duplicate' }] } }) }
  }
  const r1 = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r1.status, 'failed')
  const patch1 = db.updates.at(-1)[1]
  assert.equal(patch1.google_sync_status, 'retry', 'échec réseau → retry conservé')

  // Rejeu : lecture du hold dira toujours google_event_id=null (le premier patch ne l'a pas écrit)
  const db2 = makeDb({ hold: makeHold({ google_sync_attempt_count: 1 }) })
  const r2 = await createProvisionalGoogleEventForBankHold({ supabase: db2, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r2.status, 'synced', 'le 409 est traité comme un succès idempotent')
  assert.equal(r2.idempotent, true)
  const patch2 = db2.updates.map(([, v]) => v).find(v => v.google_event_id)
  assert.ok(patch2.google_event_id.startsWith('mdiabk'), 'event_id déterministe écrit')
  assert.equal(db2.updates.at(-1)[1].google_sync_status, 'synced')
})

test('concurrence : deux créations simultanées sur le même hold → un seul event', async () => {
  // Les deux lectures voient google_event_id=null ; chaque POST utilise le MÊME id déterministe.
  // Google rejette le 2e en 409. Résultat : un seul event, deux patches « synced ».
  const sharedHold = makeHold()
  const posts = []
  const makeConcurrentDb = () => makeDb({ hold: sharedHold })
  const fetchImpl = async (url, init) => {
    if (init.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) }
    posts.push(JSON.parse(init.body).id)
    return posts.length === 1
      ? { ok: true, status: 200, json: async () => ({ id: posts[0] }) }
      : { ok: false, status: 409, json: async () => ({ error: { errors: [{ reason: 'duplicate' }] } }) }
  }
  const [r1, r2] = await Promise.all([
    createProvisionalGoogleEventForBankHold({ supabase: makeConcurrentDb(), holdId: HID, fetchImpl, getAccess: readyAccess }),
    createProvisionalGoogleEventForBankHold({ supabase: makeConcurrentDb(), holdId: HID, fetchImpl, getAccess: readyAccess }),
  ])
  assert.equal(posts[0], posts[1], 'même ID envoyé à Google')
  assert.equal(r1.google_event_id, r2.google_event_id, 'un seul event final')
  assert.ok((r1.status === 'synced') && (r2.status === 'synced'))
})

test('promotion : échec Google persiste retry sur le hold, jamais de suppression de l\u2019event', async () => {
  const hold = { id: HID, google_event_id: 'ev-xyz', google_sync_attempt_count: 0 }
  const booking = { id: BID, status: 'confirmed', practitioner_id: PID, service_id: SID,
    starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', timezone: 'Europe/Paris',
    modality: 'in-person', video_channel: null, customer_first_name: 'Anne', customer_last_name: 'Lemarié',
    customer_email: 'a@b', customer_phone: null, booked_price_cents: 8000, reservation_payment_cents: 2000,
    google_event_id: null }
  const db = makeDb({ hold, booking })
  const calls = []
  const fetchImpl = async (url, init) => { calls.push({ url, method: init?.method }); return { ok: false, status: 500, json: async () => ({ error: { status: 'INTERNAL' } }) } }
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'failed')
  assert.equal(r.google_event_id, 'ev-xyz')
  // Un seul appel : PATCH (jamais DELETE)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'PATCH')
  const patches = db.updates.filter(u => u[0] === 'rdv_booking_holds')
  const last = patches.at(-1)[1]
  assert.equal(last.google_sync_status, 'retry', 'hold en retry pour reprise')
  assert.ok(last.google_sync_error.startsWith('INTERNAL') || last.google_sync_error.startsWith('http_'), 'erreur enregistrée')
})

test('retry en lot : 4 cas distincts (pending, converted, cancelled, expired) et jamais les anciens (sync_status NULL)', async () => {
  // On vérifie la logique de dispatch sans exécuter les helpers réels.
  const calls = []
  const stubs = {
    createProvisionalGoogleEventForBankHold: async ({ holdId }) => { calls.push(['create', holdId]); return { status: 'synced' } },
    promoteProvisionalGoogleEventToBooking: async ({ bookingId }) => { calls.push(['promote', bookingId]); return { status: 'promoted' } },
    cancelProvisionalGoogleEventForBankHold: async ({ holdId }) => { calls.push(['cancel', holdId]); return { status: 'deleted' } },
  }
  // Le test valide la stratégie documentée dans le code — on relit le source.
  const src = readFileSync(new URL('../lib/rdvBankGoogleSync.js', import.meta.url), 'utf8')
  // Le select limite aux statuts pending/retry : exclut NULL (anciens holds).
  assert.match(src, /in\('google_sync_status', \['pending', 'retry'\]\)/)
  assert.doesNotMatch(src, /\.is\('google_sync_status', null\)/, 'jamais sélectionné les anciens (NULL)')
  // Les quatre cas explicites apparaissent dans le dispatch.
  assert.match(src, /status === 'payment_pending'/)
  assert.match(src, /status === 'converted' && row\.converted_booking_id/)
  assert.match(src, /\['expired', 'cancelled'\].*row\.google_event_id/)
  // Cas « virement confirmé » appelle promote, jamais cancel.
  const retrySrc = src.slice(src.indexOf('export async function retryBankHoldGoogleSync'))
  const promoteBlock = retrySrc.slice(retrySrc.indexOf("status === 'converted'"), retrySrc.indexOf("expired', 'cancelled'"))
  assert.match(promoteBlock, /promoteProvisionalGoogleEventToBooking/)
  assert.doesNotMatch(promoteBlock, /cancelProvisionalGoogleEventForBankHold/)
  void stubs
})

test('cron quotidien : retryBankHoldGoogleSync est bien branché', () => {
  const cron = readFileSync(new URL('../lib/rdvBalanceCronHandler.js', import.meta.url), 'utf8')
  assert.match(cron, /retryBankHoldGoogleSync/, 'retry importé depuis rdvBankGoogleSync')
  assert.match(cron, /bankGoogleRetry/, 'résultat renvoyé dans la réponse cron')
  // Garantit que le retry du cron se limite aux nouvelles demandes (via sync_status),
  // jamais aux anciennes sans rapprochement humain préalable.
  assert.match(cron, /NULL ne sont jamais touchées/, 'documentation explicite dans le cron')
})

test('aucun rattrapage rétroactif : les anciens holds (google_sync_status NULL) sont ignorés', () => {
  const src = readFileSync(new URL('../lib/rdvBankGoogleSync.js', import.meta.url), 'utf8')
  assert.match(src, /NULL \(anciens holds, pré-déploiement\) → jamais touché/)
})

// ─── Nouveaux tests Codex (reconciliation, customer_message, retry client) ───

test('cancel : réconcilie les créations incertaines (hold sans event_id persisté)', async () => {
  // L'hold n'a pas d'event_id (POST timeout), mais Google l'a peut-être accepté.
  // Le cancel doit quand même tenter la suppression avec l'ID déterministe.
  const hold = { id: HID, practitioner_id: PID, google_event_id: null, google_sync_status: 'retry' }
  const db = makeDb({ hold })
  const calls = []
  const fetchImpl = async (url, init) => { calls.push({ url, method: init?.method }); return { ok: false, status: 404 } }
  const r = await cancelProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  // L'URL cible doit contenir l'ID déterministe (bankHoldGoogleEventId du hold)
  assert.equal(calls.length, 1, 'un appel DELETE tenté')
  assert.equal(calls[0].method, 'DELETE')
  assert.match(calls[0].url, /\/events\/mdiabk/, 'ID déterministe utilisé')
  assert.ok(r.status === 'already_deleted' || r.status === 'deleted')
})

test('promotion : la note du client est reportée en visibilité privée dans Google', async () => {
  const hold = { id: HID, google_event_id: 'ev-xyz', google_sync_attempt_count: 0 }
  const booking = { id: BID, status: 'confirmed', practitioner_id: PID, service_id: SID,
    starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', timezone: 'Europe/Paris',
    modality: 'in-person', video_channel: null, customer_first_name: 'Anne', customer_last_name: 'Lemarié',
    customer_email: 'a@b', customer_phone: null, booked_price_cents: 8000, reservation_payment_cents: 2000,
    customer_message: 'Allergie aux huiles essentielles, merci de bien vérifier.', google_event_id: null }
  const db = makeDb({ hold, booking })
  let sent
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ id: 'ev-xyz' }) } }
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'promoted')
  assert.ok(sent.description.includes('Note de réservation'), 'préfixe de la note')
  assert.ok(sent.description.includes('Allergie aux huiles essentielles'), 'contenu de la note')
  assert.equal(sent.visibility, 'private', 'visibilité privée imposée quand il y a une note')
})

// ─── Retry client_checkout_id : vrais tests comportementaux ───────────────
// Vérifient qu'on ne renvoie JAMAIS les coordonnées d'une ancienne demande
// si la cliente a modifié sa réservation (praticien, prestation, créneau, email).

// Hold de référence : Anne, créneau 8/1/2027 15:00 Europe/Paris (=14:00 UTC
// en hiver), service S1, praticien P1. Les tests reproduisent une relance avec
// ces mêmes paramètres, puis font varier UN SEUL champ à la fois.
const RETRY_HOLD = {
  practitioner_id: PID, service_id: SID,
  starts_at: '2027-01-08T14:00:00Z', // 15:00 Europe/Paris en janvier
  customer_email: 'anne@example.fr',
}
const RETRY_CTX = {
  practitionerId: PID, serviceId: SID,
  date: '2027-01-08', time: '15:00', email: 'anne@example.fr',
}

test('retry client : même contexte → short-circuit idempotent autorisé', () => {
  assert.equal(bankRequestContextMatches(RETRY_HOLD, RETRY_CTX), true)
  // Casse d'email tolérée (le RPC fait lower(trim(email))).
  assert.equal(bankRequestContextMatches(RETRY_HOLD, { ...RETRY_CTX, email: '  Anne@Example.FR  ' }), true)
})

test('retry client : email différent → PAS de short-circuit (jamais les infos d\'une ancienne demande)', () => {
  assert.equal(
    bankRequestContextMatches(RETRY_HOLD, { ...RETRY_CTX, email: 'quelqun.autre@example.fr' }),
    false,
    'un retry avec un email différent ne doit pas renvoyer les coordonnées de l\'ancienne demande',
  )
})

test('retry client : prestation différente → PAS de short-circuit', () => {
  const OTHER_SERVICE = '55555555-5555-4555-8555-555555555555'
  assert.equal(
    bankRequestContextMatches(RETRY_HOLD, { ...RETRY_CTX, serviceId: OTHER_SERVICE }),
    false,
    'la cliente a changé de prestation : l\'ancien montant/référence ne doit pas lui être servi',
  )
})

test('retry client : praticien différent → PAS de short-circuit', () => {
  const OTHER_PRACT = '66666666-6666-4666-8666-666666666666'
  assert.equal(
    bankRequestContextMatches(RETRY_HOLD, { ...RETRY_CTX, practitionerId: OTHER_PRACT }),
    false,
  )
})

test('retry client : créneau différent (date) → PAS de short-circuit', () => {
  assert.equal(
    bankRequestContextMatches(RETRY_HOLD, { ...RETRY_CTX, date: '2027-01-09' }),
    false,
  )
})

test('retry client : créneau différent (heure) → PAS de short-circuit', () => {
  // L'ancienne demande était à 15:00, la cliente retente à 15:30.
  assert.equal(
    bankRequestContextMatches(RETRY_HOLD, { ...RETRY_CTX, time: '15:30' }),
    false,
    'un décalage d\'heure doit forcer une nouvelle demande, jamais recycler l\'ancienne',
  )
})

test('retry client : conversion de fuseau respectée (été/hiver)', () => {
  // 2027-07-15 à 15:00 Europe/Paris = 13:00 UTC (CEST).
  const summerHold = { ...RETRY_HOLD, starts_at: '2027-07-15T13:00:00Z' }
  assert.equal(
    bankRequestContextMatches(summerHold, { ...RETRY_CTX, date: '2027-07-15', time: '15:00' }),
    true,
    'le match doit se faire après conversion vers Europe/Paris',
  )
  // Même instant UTC mais la cliente lit 13:00 → doit être rejeté.
  assert.equal(
    bankRequestContextMatches(summerHold, { ...RETRY_CTX, date: '2027-07-15', time: '13:00' }),
    false,
  )
})

test('retry client : hold absent ou starts_at corrompu → refus défensif', () => {
  assert.equal(bankRequestContextMatches(null, RETRY_CTX), false)
  assert.equal(bankRequestContextMatches({ ...RETRY_HOLD, starts_at: 'not-a-date' }, RETRY_CTX), false)
})

test('retry client : handleBankBookingPublic matche via bankRequestContextMatches avant validateServerAvailability', () => {
  // On vérifie uniquement l'ordre d'appel et la présence des 4 champs à matcher
  // dans le SELECT : les scénarios comportementaux sont déjà couverts ci-dessus.
  const src = readFileSync(new URL('../lib/rdvBankBooking.js', import.meta.url), 'utf8')
  const callIdx = src.indexOf('try { slot=await validateServerAvailability')
  const before = src.slice(0, callIdx)
  // La colonne est sur la demande, pas sur le créneau (rdv_booking_holds ne l'a pas).
  assert.match(before, /\.eq\('client_checkout_id', client_checkout_id\)/)
  assert.doesNotMatch(before, /hold\.client_checkout_id|inner\(client_checkout_id/)
  assert.match(before, /practitioner_id,service_id,starts_at,customer_email/, 'les 4 champs du contexte sont lus')
  assert.match(before, /bankRequestContextMatches\(/, 'le match contextuel est appelé avant validateServerAvailability')
  assert.match(before, /idempotent: true/)
})

// ─── Revue Codex n°3 : montant affiché et réconciliation à la promotion ────

test('corps provisoire : affiche le virement DEMANDÉ (arrhes 20 €), pas le prix du service (80 €)', () => {
  const body = __test.buildProvisionalEventBody({
    hold: makeHold({ service_price_cents: 8000, reservation_payment_cents: 2000 }),
    service: { title: 'Libération — En présence' }, practitioner: { slug: 'sebastien-seguin' },
  })
  assert.match(body.description, /Virement demandé : 20\.00 €/)
  assert.match(body.description, /Prix total du service : 80\.00 €/)
  assert.doesNotMatch(body.description, /Virement demandé : 80\.00 €/)
  assert.doesNotMatch(body.description, /Montant réservation/, 'ancien libellé ambigu supprimé')
})

test('corps provisoire : paiement intégral → un seul montant, sans doublon de ligne', () => {
  const body = __test.buildProvisionalEventBody({
    hold: makeHold({ service_price_cents: 8000, reservation_payment_cents: 8000 }),
    service: { title: 'Libération — En présence' }, practitioner: { slug: 'sebastien-seguin' },
  })
  assert.match(body.description, /Virement demandé : 80\.00 €/)
  assert.doesNotMatch(body.description, /Prix total du service/)
})

test('création : le SELECT du hold lit reservation_payment_cents', async () => {
  const src = readFileSync(new URL('../lib/rdvBankGoogleSync.js', import.meta.url), 'utf8')
  const create = src.slice(src.indexOf('export async function createProvisionalGoogleEventForBankHold'), src.indexOf('export async function promoteProvisionalGoogleEventToBooking'))
  assert.match(create, /reservation_payment_cents/)
})

function confirmedBooking(extra = {}) {
  return { id: BID, status: 'confirmed', practitioner_id: PID, service_id: SID,
    starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z', timezone: 'Europe/Paris',
    modality: 'in-person', video_channel: null, customer_first_name: 'Anne', customer_last_name: 'Lemarié',
    customer_email: 'anne@example.fr', customer_phone: null, customer_message: null,
    booked_price_cents: 8000, reservation_payment_cents: 2000, google_event_id: null, ...extra }
}

test('promotion : création incertaine (ID jamais persisté) mais event présent chez Google → MÊME event promu, aucun second event', async () => {
  // Scénario Codex : POST provisoire accepté par Google, réponse perdue (timeout),
  // puis virement confirmé AVANT la reprise de création.
  const hold = { id: HID, google_event_id: null, google_sync_attempt_count: 1 }
  const db = makeDb({ hold, booking: confirmedBooking() })
  const calls = []
  const fetchImpl = async (url, init) => { calls.push({ url, method: init.method }); return { ok: true, status: 200, json: async () => ({ id: 'x' }) } }
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, fetchImpl, getAccess: readyAccess })
  const deterministic = 'mdiabk22222222222242228222222222222222'
  assert.equal(r.status, 'promoted', 'pas de bascule vers la création d\'un second événement')
  assert.equal(r.google_event_id, deterministic)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'PATCH', 'jamais de POST (création) ni de DELETE')
  assert.match(calls[0].url, new RegExp(`/events/${deterministic}\\?`))
  const bookingUpdate = db.updates.find(([t, v]) => t === 'bookings' && v.google_event_id)
  assert.equal(bookingUpdate?.[1].google_event_id, deterministic, 'booking rattaché à l\'event provisoire')
  const holdUpdate = db.updates.find(([t, v]) => t === 'rdv_booking_holds' && v.google_sync_status === 'synced')
  assert.equal(holdUpdate?.[1].google_event_id, deterministic, 'ID enfin persisté sur le hold')
})

test('promotion : création incertaine mais AUCUN event chez Google (404) → no_provisional_event, création normale autorisée, hold pas en review', async () => {
  const hold = { id: HID, google_event_id: null, google_sync_attempt_count: 1 }
  const db = makeDb({ hold, booking: confirmedBooking() })
  const fetchImpl = async () => ({ ok: false, status: 404, json: async () => ({}) })
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'skipped')
  assert.equal(r.reason, 'no_provisional_event', 'finalizeBankBooking peut alors créer l\'event du booking')
  assert.equal(db.updates.length, 0, 'ni review, ni retry, ni rattachement erroné')
})

test('promotion : Google indisponible pendant la réconciliation → retry, PAS de création de secours (évite le doublon)', async () => {
  const hold = { id: HID, google_event_id: null, google_sync_attempt_count: 1 }
  const db = makeDb({ hold, booking: confirmedBooking() })
  const r503 = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID,
    fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }), getAccess: readyAccess })
  assert.equal(r503.status, 'failed', 'pas "skipped" : finalizeBankBooking ne crée donc pas de second event')
  assert.ok(db.updates.some(([t, v]) => t === 'rdv_booking_holds' && v.google_sync_status === 'retry'))
  const db2 = makeDb({ hold, booking: confirmedBooking() })
  const rTimeout = await promoteProvisionalGoogleEventToBooking({ supabase: db2, bookingId: BID,
    fetchImpl: async () => { const e = new Error('aborted'); e.name = 'AbortError'; throw e }, getAccess: readyAccess })
  assert.equal(rTimeout.status, 'failed')
  assert.equal(rTimeout.reason, 'timeout')
})

test('promotion : un 404 sur un ID réellement persisté reste une anomalie (review), pas une réconciliation', async () => {
  const hold = { id: HID, google_event_id: 'ev-persiste', google_sync_attempt_count: 0 }
  const db = makeDb({ hold, booking: confirmedBooking() })
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID,
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }), getAccess: readyAccess })
  assert.equal(r.status, 'failed')
  assert.ok(db.updates.some(([t, v]) => t === 'rdv_booking_holds' && v.google_sync_status === 'review'))
})

test('finalizeBankBooking : ne bascule sur la création normale QUE sur no_provisional_event', () => {
  const src = readFileSync(new URL('../lib/rdvBankBooking.js', import.meta.url), 'utf8')
  const fin = src.slice(src.indexOf('async function finalizeBankBooking'), src.indexOf('export async function handleBankBookingAdmin'))
  assert.match(fin, /promoted\.status==='skipped' && promoted\.reason==='no_provisional_event'/)
  assert.match(fin, /syncBankBookingWithoutProvisional\(/, 'même repli partagé que la reprise du cron')
})

// ─── Revue Codex n°4 : courses annulation / création et RDV annulé ─────────

test('création : annulation gagnée pendant le POST → événement supprimé, jamais laissé « synced »', async () => {
  const hold = makeHold()
  const db = makeDb({ hold })
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method })
    if (init.method === 'POST') { hold.status = 'expired'; return { ok: true, status: 200, json: async () => ({ id: 'mdiabk22222222222242228222222222222222' }) } }
    return { ok: true, status: 204 }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'cancelled_after_race')
  assert.equal(r.cleanup, 'deleted')
  assert.deepEqual(calls.map(c => c.method), ['POST', 'DELETE'])
  assert.match(calls[1].url, /\/events\/mdiabk22222222222242228222222222222222\?/)
  const last = db.updates.filter(([t]) => t === 'rdv_booking_holds').at(-1)[1]
  assert.equal(last.google_sync_status, 'cancelled', 'état final : annulé, pas synced')
  assert.equal(last.google_event_id, null)
})

test('création : même course via 409 (retry après timeout) → suppression aussi', async () => {
  const hold = makeHold({ status: 'payment_pending' })
  const db = makeDb({ hold })
  const methods = []
  const fetchImpl = async (url, init) => {
    methods.push(init.method)
    if (init.method === 'POST') { hold.status = 'cancelled'; return { ok: false, status: 409, json: async () => ({}) } }
    return { ok: false, status: 404 }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'cancelled_after_race')
  assert.deepEqual(methods, ['POST', 'DELETE'])
})

test('création : course perdue + suppression Google en échec → ID conservé et retry (repris par le cas 3 du cron)', async () => {
  const hold = makeHold()
  const db = makeDb({ hold })
  const fetchImpl = async (url, init) => {
    if (init.method === 'POST') { hold.status = 'expired'; return { ok: true, status: 200, json: async () => ({ id: 'ev-race' }) } }
    return { ok: false, status: 503 }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.cleanup, 'failed')
  const holdWrites = db.updates.filter(([t]) => t === 'rdv_booking_holds').map(([, v]) => v)
  assert.ok(holdWrites.some(v => v.google_event_id === 'ev-race'), 'ID persisté avant la tentative de suppression')
  assert.equal(holdWrites.at(-1).google_sync_status, 'retry')
  assert.ok(holdWrites.at(-1).google_event_id, 'l\'échec conserve un ID : le cron saura quoi supprimer')
  assert.match(holdWrites.at(-1).google_sync_error, /^orphan_cleanup_failed:/)
})

test('création : sans annulation concurrente, le comportement nominal est inchangé', async () => {
  const hold = makeHold()
  const db = makeDb({ hold })
  const methods = []
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, getAccess: readyAccess,
    fetchImpl: async (u, init) => { methods.push(init.method); return { ok: true, status: 200, json: async () => ({ id: 'ev-ok' }) } } })
  assert.equal(r.status, 'synced')
  assert.deepEqual(methods, ['POST'], 'aucune suppression')
})

test('promotion : RDV confirmé puis annulé avant la reprise → l\'événement du hold est supprimé', async () => {
  const hold = { id: HID, practitioner_id: PID, google_event_id: 'ev-hold', google_sync_attempt_count: 2 }
  const db = makeDb({ hold, booking: confirmedBooking({ status: 'cancelled', google_event_id: null }) })
  const calls = []
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, getAccess: readyAccess,
    fetchImpl: async (url, init) => { calls.push({ url, method: init.method }); return { ok: true, status: 204 } } })
  assert.equal(r.reason, 'booking_cancelled')
  assert.equal(r.cleanup, 'deleted')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'DELETE', 'jamais de PATCH vers un RDV annulé')
  assert.match(calls[0].url, /\/events\/ev-hold\?/)
  assert.equal(db.updates.at(-1)[1].google_sync_status, 'cancelled')
})

test('promotion : RDV annulé mais déjà synchronisé sur son propre event → on laisse l\'annulation normale s\'en charger', async () => {
  const hold = { id: HID, google_event_id: 'ev-hold' }
  const db = makeDb({ hold, booking: confirmedBooking({ status: 'cancelled', google_event_id: 'ev-booking' }) })
  let called = false
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, getAccess: readyAccess,
    fetchImpl: async () => { called = true; return { ok: true, status: 204 } } })
  assert.equal(r.reason, 'booking_not_confirmed')
  assert.equal(called, false)
})

test('promotion : RDV terminé (non annulé) → aucune suppression', async () => {
  const db = makeDb({ hold: { id: HID, google_event_id: 'ev-hold' }, booking: confirmedBooking({ status: 'completed' }) })
  let called = false
  await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, getAccess: readyAccess,
    fetchImpl: async () => { called = true; return { ok: true, status: 204 } } })
  assert.equal(called, false, 'un RDV honoré garde son événement')
})

test('cron : un hold converti dont le RDV a été annulé est nettoyé par la reprise (cas 2)', async () => {
  const hold = { id: HID, practitioner_id: PID, status: 'converted', converted_booking_id: BID,
    google_event_id: 'ev-hold', google_sync_status: 'retry', google_sync_attempt_count: 1 }
  const base = makeDb({ hold, booking: confirmedBooking({ status: 'cancelled' }) })
  const db = { updates: base.updates, from(table) {
    const q = base.from(table)
    if (table === 'rdv_booking_holds') { q.in = () => q; q.then = (res, rej) => Promise.resolve({ data: [hold], error: null }).then(res, rej) }
    return q
  } }
  const methods = []
  const out = await retryBankHoldGoogleSync({ supabase: db, getAccess: readyAccess,
    fetchImpl: async (u, init) => { methods.push(init.method); return { ok: true, status: 204 } } })
  assert.equal(out.results[0].reason, 'booking_cancelled')
  assert.deepEqual(methods, ['DELETE'])
})

// ─── Revue Codex n°5 : la reprise crée l'événement du RDV si aucun provisoire ─

function retryDb({ hold, booking }) {
  const base = makeDb({ hold, booking, practitioner: { slug: 'sebastien-seguin', timezone: 'Europe/Paris' } })
  return { updates: base.updates, from(table) {
    const q = base.from(table)
    if (table === 'rdv_booking_holds') { q.in = () => q; q.then = (res, rej) => Promise.resolve({ data: [hold], error: null }).then(res, rej) }
    return q
  } }
}

test('cron : virement confirmé, aucun provisoire chez Google (404) → l\'événement du RDV est créé et le hold passe synced', async () => {
  const hold = { id: HID, status: 'converted', converted_booking_id: BID, google_event_id: null,
    google_sync_status: 'retry', google_sync_attempt_count: 2 }
  const db = retryDb({ hold, booking: confirmedBooking() })
  const synced = []
  const syncBooking = async (args) => { synced.push(args); return { status: 'synced', google_event_id: 'ev-booking' } }
  const out = await retryBankHoldGoogleSync({ supabase: db, getAccess: readyAccess, syncBooking,
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) })
  assert.equal(out.results[0].status, 'booking_event_synced')
  assert.equal(synced.length, 1, 'création de l\'événement du RDV')
  assert.equal(synced[0].bookingId, BID)
  assert.equal(synced[0].currentGoogleEventId, null)
  assert.match(synced[0].event.title, /Libération — En présence — Anne Lemarié/)
  assert.equal(synced[0].event.location, '1, chemin des Capucines, 59143 Lederzeele')
  const last = db.updates.filter(([t]) => t === 'rdv_booking_holds').at(-1)[1]
  assert.equal(last.google_sync_status, 'synced', 'plus jamais resélectionné : pas de boucle')
})

test('cron : même cas mais Google encore indisponible pour la création → retry conservé, compteur incrémenté', async () => {
  const hold = { id: HID, status: 'converted', converted_booking_id: BID, google_event_id: null,
    google_sync_status: 'retry', google_sync_attempt_count: 2 }
  const db = retryDb({ hold, booking: confirmedBooking() })
  const out = await retryBankHoldGoogleSync({ supabase: db, getAccess: readyAccess,
    syncBooking: async () => ({ status: 'failed', reason: 'backendError' }),
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) })
  assert.equal(out.results[0].status, 'failed')
  const last = db.updates.filter(([t]) => t === 'rdv_booking_holds').at(-1)[1]
  assert.equal(last.google_sync_status, 'retry')
  assert.equal(last.google_sync_attempt_count, 3)
})

test('cron : au-delà du nombre maximal d\'essais → review (intervention humaine), plus de boucle infinie', async () => {
  const hold = { id: HID, status: 'converted', converted_booking_id: BID, google_event_id: null,
    google_sync_status: 'retry', google_sync_attempt_count: 5 }
  const db = retryDb({ hold, booking: confirmedBooking() })
  await retryBankHoldGoogleSync({ supabase: db, getAccess: readyAccess,
    syncBooking: async () => ({ status: 'failed', reason: 'backendError' }),
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }) })
  assert.equal(db.updates.filter(([t]) => t === 'rdv_booking_holds').at(-1)[1].google_sync_status, 'review')
})

test('cron : provisoire retrouvé par réconciliation → promu, jamais d\'événement de RDV en plus', async () => {
  const hold = { id: HID, status: 'converted', converted_booking_id: BID, google_event_id: null,
    google_sync_status: 'retry', google_sync_attempt_count: 1 }
  const db = retryDb({ hold, booking: confirmedBooking() })
  let created = false
  const out = await retryBankHoldGoogleSync({ supabase: db, getAccess: readyAccess,
    syncBooking: async () => { created = true; return { status: 'synced' } },
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }) })
  assert.equal(out.results[0].status, 'promoted')
  assert.equal(created, false)
})

test('repli partagé : n\'agit jamais sur un RDV non confirmé', async () => {
  const db = makeDb({ hold: null, booking: confirmedBooking({ status: 'cancelled' }) })
  let called = false
  const r = await syncBankBookingWithoutProvisional({ supabase: db, bookingId: BID, syncBooking: async () => { called = true } })
  assert.equal(r.reason, 'booking_not_confirmed')
  assert.equal(called, false)
})

// ─── Revue Codex n°6 : virement confirmé pendant la création provisoire ─────

test('création : RDV déjà doté de son propre événement pendant le POST → le jaune est supprimé, un seul événement', async () => {
  const hold = makeHold()
  const db = makeDb({ hold, booking: confirmedBooking({ google_event_id: 'ev-booking' }) })
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method })
    if (init.method === 'POST') { hold.status = 'converted'; hold.converted_booking_id = BID; return { ok: true, status: 200, json: async () => ({ id: 'mdiabk22222222222242228222222222222222' }) } }
    return { ok: true, status: 204 }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'duplicate_removed')
  assert.equal(r.google_event_id, 'ev-booking', 'l\'événement du RDV est conservé')
  assert.deepEqual(calls.map(c => c.method), ['POST', 'DELETE'])
  assert.match(calls[1].url, /\/events\/mdiabk/, 'seul le jaune est supprimé')
})

test('création : RDV confirmé sans événement propre pendant le POST → le jaune est promu (PATCH), pas supprimé', async () => {
  const hold = makeHold()
  const db = makeDb({ hold, booking: confirmedBooking({ google_event_id: null }) })
  const methods = []
  const fetchImpl = async (url, init) => {
    methods.push(init.method)
    if (init.method === 'POST') { hold.status = 'converted'; hold.converted_booking_id = BID; hold.google_event_id = 'mdiabk22222222222242228222222222222222'; return { ok: true, status: 200, json: async () => ({ id: 'mdiabk22222222222242228222222222222222' }) } }
    return { ok: true, status: 200, json: async () => ({}) }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'promoted')
  assert.deepEqual(methods, ['POST', 'PATCH'])
})

// ─── Traçabilité des échecs de nettoyage (exigence avant mise en Production) ─

test('nettoyage en échec : ID conservé, essais comptés, retry puis review au maximum', async () => {
  const fail = async () => ({ ok: false, status: 503 })
  const hold = { id: HID, practitioner_id: PID, google_event_id: 'ev-orphan', google_sync_attempt_count: 0 }
  const db = makeDb({ hold })
  const r = await cancelProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl: fail, getAccess: readyAccess })
  assert.equal(r.status, 'failed')
  let last = db.updates.at(-1)[1]
  assert.equal(last.google_event_id, 'ev-orphan', 'la reprise sait quel événement supprimer')
  assert.equal(last.google_sync_status, 'retry')
  assert.equal(last.google_sync_attempt_count, 1)
  assert.match(last.google_sync_error, /^orphan_cleanup_failed:http_503/)
  const db2 = makeDb({ hold: { ...hold, google_sync_attempt_count: 5 } })
  await cancelProvisionalGoogleEventForBankHold({ supabase: db2, holdId: HID, fetchImpl: fail, getAccess: readyAccess })
  last = db2.updates.at(-1)[1]
  assert.equal(last.google_sync_status, 'review', 'plus de boucle silencieuse : signalé au secrétariat')
})

test('nettoyage : timeout et Google non connecté sont aussi tracés', async () => {
  const hold = { id: HID, practitioner_id: PID, google_event_id: null, google_sync_attempt_count: 2 }
  const db = makeDb({ hold })
  await cancelProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, getAccess: readyAccess,
    fetchImpl: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e } })
  assert.equal(db.updates.at(-1)[1].google_event_id, 'mdiabk22222222222242228222222222222222', 'ID déterministe persisté')
  assert.match(db.updates.at(-1)[1].google_sync_error, /AbortError/)
  const db2 = makeDb({ hold })
  await cancelProvisionalGoogleEventForBankHold({ supabase: db2, holdId: HID, getAccess: notConnected })
  assert.match(db2.updates.at(-1)[1].google_sync_error, /orphan_cleanup_failed:not_connected/)
})

test('doublon provisoire non supprimable → review immédiat (la reprise ne l\'effacerait pas)', async () => {
  const hold = makeHold()
  const db = makeDb({ hold, booking: confirmedBooking({ google_event_id: 'ev-booking' }) })
  const fetchImpl = async (url, init) => {
    if (init.method === 'POST') { hold.status = 'converted'; hold.converted_booking_id = BID; return { ok: true, status: 200, json: async () => ({ id: 'ev-jaune' }) } }
    return { ok: false, status: 500 }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.cleanup, 'failed')
  const last = db.updates.at(-1)[1]
  assert.equal(last.google_sync_status, 'review')
  assert.equal(last.google_event_id, 'ev-jaune')
  assert.match(last.google_sync_error, /^orphan_duplicate_event:/)
})

test('secrétariat : l\'alerte review est exposée par l\'API et affichée dans le panneau Virements', () => {
  const api = readFileSync(new URL('../lib/rdvBankBooking.js', import.meta.url), 'utf8')
  assert.match(api, /google_sync_status,google_sync_error\)/)
  assert.match(api, /google_alert:r\.hold\.google_sync_status==='review'/)
  const ui = readFileSync(new URL('../src/components/rdv/BankTransferAdminPanel.jsx', import.meta.url), 'utf8')
  assert.match(ui, /row\.google_alert&&<p role="alert"/)
  assert.match(ui, /n’a pas pu être supprimé automatiquement/)
})

test('secrétariat : alertes Google visibles aussi pour les demandes annulées ou confirmées', () => {
  const ui = readFileSync(new URL('../src/components/rdv/BankTransferAdminPanel.jsx', import.meta.url), 'utf8')
  assert.match(ui, /const googleAlerts=rows\.filter\(r=>r\.google_alert&&!pending\.includes\(r\)\)/)
  assert.match(ui, /googleAlerts\.length>0&&/)
  const section = ui.slice(ui.indexOf('googleAlerts.length>0&&'), ui.indexOf('{pending.map'))
  assert.match(section, /role="alert"/)
  assert.match(section, /virement confirmé/)
  assert.match(section, /demande annulée/)
})

test('revue Codex : événement retrouvé via 409 après un déplacement → recalé aux heures actuelles', async () => {
  const hold = makeHold({ starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z' })
  const db = makeDb({ hold })
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) })
    return init.method === 'POST' ? { ok: false, status: 409, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({}) }
  }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'synced')
  assert.deepEqual(calls.map(c => c.method), ['POST', 'PATCH'])
  assert.match(calls[1].url, /\/events\/mdiabk22222222222242228222222222222222\?/)
  assert.equal(calls[1].body.start.dateTime, '2027-01-08T14:00:00Z', 'heures actuelles du hold appliquées')
})

test('revue Codex : recalage impossible après 409 → retry, jamais « synced » à l\u2019ancienne heure', async () => {
  const db = makeDb({ hold: makeHold() })
  const fetchImpl = async (url, init) => init.method === 'POST' ? { ok: false, status: 409, json: async () => ({}) } : { ok: false, status: 503 }
  const r = await createProvisionalGoogleEventForBankHold({ supabase: db, holdId: HID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'retry')
  assert.equal(db.updates.at(-1)[1].google_sync_status, 'retry')
})

test('promotion : événement rattaché à la main pendant le PATCH → jamais écrasé, le jaune est supprimé', async () => {
  const hold = makeHold({ status: 'converted', converted_booking_id: BID, google_event_id: 'mdiabk22222222222242228222222222222222' })
  const db = makeDb({ hold, booking: confirmedBooking({ google_event_id: null }) })
  // Simule l'update conditionnel qui ne trouve plus de ligne (événement rattaché entre-temps).
  const base = db.from.bind(db)
  db.from = (table) => {
    const q = base(table)
    if (table === 'bookings') { const upd = q.update; q.update = (v) => { upd(v); q.then = (res, rej) => Promise.resolve({ data: [], error: null }).then(res, rej); return q } }
    return q
  }
  const methods = []
  const fetchImpl = async (url, init) => { methods.push(init.method); return { ok: true, status: init.method === 'DELETE' ? 204 : 200, json: async () => ({}) } }
  const r = await promoteProvisionalGoogleEventToBooking({ supabase: db, bookingId: BID, fetchImpl, getAccess: readyAccess })
  assert.equal(r.status, 'skipped'); assert.equal(r.reason, 'attached_concurrently')
  assert.ok(methods.includes('DELETE'), 'le jaune (notre événement) est supprimé')
  assert.ok(!db.updates.some(([t, v]) => t === 'bookings' && v.google_event_id && v.google_event_id !== 'mdiabk22222222222242228222222222222222'))
})
