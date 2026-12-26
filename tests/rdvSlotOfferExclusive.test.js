import test from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { readFileSync } from 'node:fs'
import { encrypt } from '../lib/googleOAuth.js'
import { assertSlotNotOffered, cancelSlotOffer, createSlotOffer, listSlotOffers, sameOfferPerson } from '../lib/rdvSlotOffers.js'
import { buildSecretariat } from '../lib/rdvSecretariatToday.js'

// Règle de Sébastien : un créneau proposé (désistement ou urgence) ne peut pas
// l'être à quelqu'un d'autre tant que la personne n'a pas dit non.

process.env.CALENDAR_TOKEN_ENCRYPTION_KEY = '0'.repeat(64)
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const NOW = new Date('2026-09-29T08:00:00Z')
const P = 'pract-1'
const google = async () => ({ ok: true, json: async () => ({ items: [] }) })
const input = { practitioner_id: P, service_id: 'svc-1', date: '2026-10-01', time: '14:00', validity_hours: 2, customer_first_name: 'Marie', customer_phone: '06 11 11 11 11' }
const other = { ...input, customer_first_name: 'Paul', customer_phone: '06 22 22 22 22' }

// Base en mémoire : les filtres sont réellement appliqués.
function memoryDb({ offers = [], onInsert = null, paying = new Set(), failOffers = false } = {}) {
  const tables = {
    booking_practitioners: [{ id: P, slug: 'sebastien-seguin', owner_id: 'owner', buffer_before_min: 0, buffer_after_min: 0, max_per_day: null }],
    booking_services: [{ id: 'svc-1', practitioner_id: P, title: 'Guidance', duration_min: 60, booking_mode: 'instant', reservation_payment_kind: 'arrhes', reservation_payment_cents: 2000, is_active: true }],
    booking_calendar_connections: [{ practitioner_id: P, is_active: true, google_calendar_id: 'cal@group', access_token_enc: encrypt('tok'), token_expiry: '2099-01-01T00:00:00Z' }],
    booking_slot_offers: offers, bookings: [],
  }
  let n = 0
  return {
    offers,
    from(table) {
      const tests = []
      let inserted = null
      const run = () => inserted ? [inserted] : (tables[table] || []).filter((row) => tests.every((t) => t(row)))
      const q = {
        select() { return q }, order() { return q }, limit() { return q },
        eq(k, v) { tests.push((r) => r[k] === v); return q },
        gt(k, v) { tests.push((r) => r[k] > v); return q },
        gte(k, v) { tests.push((r) => r[k] >= v); return q },
        lt(k, v) { tests.push((r) => r[k] < v); return q },
        insert(values) {
          inserted = { id: `new-${++n}`, status: 'open', created_at: NOW.toISOString(), ...values }
          offers.push(inserted)
          onInsert?.(offers)
          return q
        },
        maybeSingle: async () => ({ data: run()[0] || null, error: null }),
        single: async () => ({ data: run()[0] || null, error: null }),
        then(resolve) { return resolve(table === 'booking_slot_offers' && failOffers ? { data: null, error: { code: 'X' } } : { data: run(), error: null }) },
      }
      return q
    },
    async rpc(name, args) {
      assert.equal(name, 'cancel_slot_offer')
      const offer = offers.find((o) => o.id === args.p_offer_id)
      if (paying.has(offer.id)) return { data: { ok: false, error: 'offer_payment_in_progress' }, error: null }
      offer.status = 'cancelled'
      return { data: { ok: true }, error: null }
    },
  }
}
const create = (db, body, now = NOW) => createSlotOffer({ db, userId: 'owner', now, env: {}, fetchImpl: google, input: body })

test('a proposed slot cannot be proposed to someone else, and the answer says to whom', async () => {
  const db = memoryDb()
  assert.equal((await create(db, input)).status, 201)
  const second = await create(db, other)
  assert.equal(second.status, 409)
  assert.deepEqual(second.body, { error: 'slot_already_offered', offered_to: 'Marie', starts_at: '2026-10-01T12:00:00.000Z' })
  // Même un créneau qui ne fait que déborder dessus.
  assert.equal((await create(db, { ...other, time: '14:30' })).body.error, 'slot_already_offered')
  assert.equal((await create(db, { ...other, time: '15:00' })).status, 201)
})

test('an expired link is not a refusal: only « A dit non » frees the slot', async () => {
  const db = memoryDb()
  const first = await create(db, input)
  const later = new Date('2026-09-30T08:00:00Z') // lien de 2 h expiré la veille
  const list = await listSlotOffers({ db, userId: 'owner', practitionerId: P, now: later })
  assert.deepEqual([list.body.offers[0].status, list.body.offers[0].blocking], ['expired', true])
  assert.equal((await create(db, other, later)).body.error, 'slot_already_offered')
  assert.equal((await cancelSlotOffer({ db, userId: 'owner', input: { id: first.body.offer.id, practitioner_id: P } })).status, 200)
  assert.equal((await create(db, other, later)).status, 201)
})

test('the same person can get a fresh link, which replaces the previous one', async () => {
  const db = memoryDb()
  await create(db, input)
  assert.equal((await create(db, { ...input, customer_phone: '+33 6 11 11 11 11' })).status, 201)
  assert.deepEqual(db.offers.map((o) => o.status), ['cancelled', 'open'])
  assert.equal(sameOfferPerson({ customer_first_name: 'Marie' }, { customer_first_name: 'Marie' }), false)
  assert.equal(sameOfferPerson({ customer_email: 'A@x.fr' }, { customer_email: 'a@x.fr' }), true)
})

test('no new link while the person is paying with the previous one', async () => {
  const paying = new Set()
  const db = memoryDb({ paying })
  paying.add((await create(db, input)).body.offer.id)
  assert.equal((await create(db, input)).body.error, 'offer_payment_in_progress')
  assert.deepEqual(db.offers.map((o) => o.status), ['open', 'cancelled'])
})

test('two proposals created at the same instant never both survive; an unreadable list refuses', async () => {
  const db = memoryDb({ onInsert: (offers) => { if (offers.length === 1) offers.push({ id: 'rival', practitioner_id: P, status: 'open', starts_at: '2026-10-01T12:00:00.000Z', ends_at: '2026-10-01T13:00:00.000Z', customer_first_name: 'Paul' }) } })
  assert.equal((await create(db, input)).body.error, 'slot_already_offered')
  assert.equal(db.offers.find((o) => o.id !== 'rival').status, 'cancelled')
  assert.equal((await create(memoryDb({ failOffers: true }), input)).status, 503)
})

test('public booking refuses a proposed slot, margins included, on every payment path', async () => {
  const db = memoryDb()
  await create(db, input)
  const at = (start) => assertSlotNotOffered({ supabase: db, practitioner: { id: P, buffer_before_min: 15, buffer_after_min: 15 }, startsAt: new Date(start), endsAt: new Date(Date.parse(start) + 3_600_000), now: NOW })
  await assert.rejects(at('2026-10-01T12:00:00Z'), /slot_unavailable/)
  await assert.rejects(at('2026-10-01T13:15:00Z'), /slot_unavailable/)
  await at('2026-10-01T13:30:00Z')
  await assert.rejects(assertSlotNotOffered({ supabase: memoryDb({ failOffers: true }), practitioner: { id: P }, startsAt: NOW, endsAt: NOW }), /slot_check_failed/)
  for (const file of ['lib/rdvDepositApiHandler.js', 'lib/rdvFullPaymentApiHandler.js', 'api/rdv-book.js']) assert.match(read(file), /await assertSlotNotOffered\(\{ supabase, practitioner,/)
  assert.match(read('api/rdv-admin.js'), /offered\.find\(o => !sameOfferPerson\(o, request\)\)/)
})

test('the kept slot stays visible: today panel line and « A dit non » button', () => {
  const body = buildSecretariat({ now: NOW, unansweredOffers: [{ id: 'o1', customer_first_name: 'Marie', customer_phone: '+33611111111', starts_at: '2026-10-01T12:00:00Z', expires_at: '2026-09-29T07:00:00Z' }] })
  assert.deepEqual([body.todo[0].kind, body.todo[0].title], ['offer_unanswered', 'Place gardée sans réponse : Marie'])
  assert.match(read('src/components/rdv/SlotOfferModal.jsx'), /\{o\.blocking && \([\s\S]{0,260}A dit non<\/button>/)
  assert.match(read('scripts/apply-secretariat-today.mjs'), /target === 'proposer'/)
})
