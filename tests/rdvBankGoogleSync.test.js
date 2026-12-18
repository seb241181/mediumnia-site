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
} from '../lib/rdvBankGoogleSync.js'

const PID = '11111111-1111-4111-8111-111111111111'
const HID = '22222222-2222-4222-8222-222222222222'
const BID = '33333333-3333-4333-8333-333333333333'
const SID = '44444444-4444-4444-8444-444444444444'

function makeHold(overrides = {}) {
  return {
    id: HID, practitioner_id: PID, service_id: SID, status: 'payment_pending',
    starts_at: '2027-01-08T14:00:00Z', ends_at: '2027-01-08T15:00:00Z',
    selected_modality: 'in-person', service_price_cents: 2000,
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
        in() { return q }, order() { return q }, limit() { return q },
        update(value) { q._update = value; updates.push([table, value]); return q },
        async maybeSingle() {
          if (table === 'rdv_booking_holds' && !q._update) return { data: hold, error: null }
          if (table === 'bookings') return { data: booking, error: null }
          if (table === 'booking_services') return { data: service, error: null }
          if (table === 'booking_practitioners') return { data: practitioner, error: null }
          return { data: null, error: null }
        },
        async single() { return { data: hold, error: null } },
        then(resolve, reject) { return Promise.resolve({ data: [], error: null }).then(resolve, reject) },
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
  assert.equal(body.location, '1, impasse des Capucines, 59143 Lederzeele')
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
  assert.equal(body.location, '1, impasse des Capucines, 59143 Lederzeele')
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

test('annulation : idempotente — ne supprime rien si pas d\u2019event, sinon DELETE sendUpdates=none', async () => {
  // Pas d'event : rien à faire.
  const noEvent = makeDb({ hold: makeHold() })
  const skipped = await cancelProvisionalGoogleEventForBankHold({ supabase: noEvent, holdId: HID, fetchImpl: async () => ({}), getAccess: readyAccess })
  assert.equal(skipped.status, 'already_cancelled')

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

test('agenda : les events provisoires restent visibles comme Google events (pas de doublon)', () => {
  const src = readFileSync(new URL('../lib/rdvUnifiedAgenda.js', import.meta.url), 'utf8')
  // Les holds provisoires ne sont PAS ajoutés à linkedIds : ils restent visibles
  // comme events Google (couleur jaune banane), jamais dupliqués côté MediumIA.
  assert.doesNotMatch(src, /rdv_booking_holds.*select.*google_event_id/, 'pas de masquage des holds dans linkedIds')
  assert.match(src, /Les événements provisoires des demandes de virement/, 'commentaire explicatif présent')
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
