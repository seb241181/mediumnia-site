import test from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { readFileSync } from 'node:fs'
import { encrypt } from '../lib/googleOAuth.js'
import { assertSlotNotOffered, markOfferUsed, validateOfferSlot } from '../lib/rdvSlotOffers.js'
import { createSlotChoices, declineSlotChoices, getNextSessionContext, getPublicSlotChoices, releaseSlotChoices } from '../lib/rdvSlotChoices.js'

// Demande de Sébastien : une date proposée par Aurélie n'est plus disponible et
// n'est jamais proposée à deux personnes en même temps.

process.env.CALENDAR_TOKEN_ENCRYPTION_KEY = '0'.repeat(64)
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const NOW = new Date('2026-12-28T08:00:00Z')
const LATER = new Date('2027-01-01T08:00:00Z')
const P = 'pract-1'
const [R1, R2] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
const google = async () => ({ ok: true, json: async () => ({ items: [] }) })
const A = { date: '2027-01-05', time: '09:30' }
const B = { date: '2027-01-12', time: '08:00' }
const C = { date: '2027-01-14', time: '16:30' }

function memoryDb({ paying = new Set(), holds = [], failInsertAt = 0 } = {}) {
  const service = { practitioner_id: P, duration_min: 60, booking_mode: 'instant', reservation_payment_kind: 'arrhes', reservation_payment_cents: 2000, is_active: true }
  const tables = {
    booking_practitioners: [{ id: P, slug: 'sebastien-seguin', owner_id: 'owner', buffer_before_min: 0, buffer_after_min: 0, max_per_day: null }],
    booking_services: [{ ...service, id: 'svc-1', slug: 'guidance' }, { ...service, id: 'svc-2', slug: 'medium' }],
    booking_calendar_connections: [{ practitioner_id: P, is_active: true, google_calendar_id: 'cal@group', access_token_enc: encrypt('tok'), token_expiry: '2099-01-01T00:00:00Z' }],
    booking_requests: [
      { id: R1, practitioner_id: P, customer_first_name: 'Sophie', customer_phone: '06 11 11 11 11', customer_email: 'pas une adresse' },
      { id: R2, practitioner_id: P, customer_first_name: 'Paul', customer_phone: '', customer_email: 'paul@x.fr' },
    ],
    booking_slot_offers: [], bookings: [], rdv_booking_holds: holds,
  }
  let n = 0
  return {
    tables,
    open: () => tables.booking_slot_offers.filter((o) => o.status === 'open'),
    from(table) {
      const tests = []
      let inserted = null
      let update = null
      const run = () => {
        if (inserted) return [inserted]
        const rows = (tables[table] || []).filter((row) => tests.every((t) => t(row)))
        if (update) rows.forEach((r) => Object.assign(r, update))
        return rows
      }
      const q = {
        select() { return q }, order() { return q }, limit() { return q },
        eq(k, v) { tests.push((r) => r[k] === v); return q },
        in(k, v) { tests.push((r) => v.includes(r[k])); return q },
        gt(k, v) { tests.push((r) => r[k] > v); return q },
        gte(k, v) { tests.push((r) => r[k] >= v); return q },
        lt(k, v) { tests.push((r) => r[k] < v); return q },
        update(v) { update = v; return q },
        insert(values) { inserted = { id: `o${++n}`, status: 'open', ...values }; if (n !== failInsertAt) tables[table].push(inserted); return q },
        maybeSingle: async () => ({ data: run()[0] || null, error: null }),
        single: async () => (inserted && n === failInsertAt ? { data: null, error: { code: 'X' } } : { data: run()[0] || null, error: null }),
        then(resolve) { return resolve({ data: run(), error: null }) },
      }
      return q
    },
    async rpc(name, args) {
      assert.equal(name, 'cancel_slot_offer')
      const offer = tables.booking_slot_offers.find((o) => o.id === args.p_offer_id)
      if (offer.status !== 'open') return { data: { ok: false, error: 'offer_not_open' }, error: null }
      if (paying.has(offer.id)) return { data: { ok: false, error: 'offer_payment_in_progress' }, error: null }
      offer.status = 'cancelled'
      return { data: { ok: true }, error: null }
    },
  }
}
const propose = (db, request_id, slots, extra = {}, now = NOW) => createSlotChoices({ db, userId: 'owner', now, env: {}, fetchImpl: google, input: { practitioner_id: P, request_id, service_id: 'svc-1', slots, ...extra } })
const tokenOf = (result) => result.body.url.split('#choix=')[1]
const publicChoices = (db, token, now = NOW) => getPublicSlotChoices({ db, token, practitionerSlug: 'sebastien-seguin', now })
const isFree = (db, startsAt) => assertSlotNotOffered({ supabase: db, practitioner: { id: P }, startsAt: new Date(startsAt), endsAt: new Date(Date.parse(startsAt) + 3_600_000), now: NOW }).then(() => true, () => false)

test('les dates proposées quittent le site et ne vont à personne d’autre', async () => {
  const db = memoryDb()
  const first = await propose(db, R1, [A, B])
  assert.equal(first.status, 201)
  assert.match(first.body.url, /^https:\/\/mediumia\.fr\/rdv\/sebastien-seguin\?src=secretariat#choix=[\w-]{32}$/)
  assert.equal(await isFree(db, '2027-01-05T08:30:00Z'), false)
  assert.equal(await isFree(db, '2027-01-14T15:30:00Z'), true)
  // Paul ne peut pas recevoir la date de Sophie, et sa date libre n'est pas gardée à moitié.
  const second = await propose(db, R2, [C, B])
  assert.deepEqual([second.status, second.body.error, second.body.offered_to, second.body.time], [409, 'slot_already_offered', 'Sophie', '08:00'])
  assert.equal(db.open().length, 2)
  assert.equal((await propose(db, R2, [C])).status, 201)
})

test('le lien montre les dates de la personne, et elles seules', async () => {
  const db = memoryDb()
  const mine = tokenOf(await propose(db, R1, [B, A]))
  await propose(db, R2, [C])
  const { status, body } = await publicChoices(db, mine)
  assert.equal(status, 200)
  assert.deepEqual(body.choices.map(({ date, time }) => ({ date, time })), [A, B])
  assert.deepEqual([body.first_name, body.service_slug, body.duration_min], ['Sophie', 'guidance', 60])
  assert.doesNotMatch(JSON.stringify(body), /0611111111|pract-1/)
  assert.equal((await publicChoices(db, 'x'.repeat(32))).status, 404)
  assert.equal((await publicChoices(db, '<b>')).status, 404)
})

test('une date réservée libère les autres ; le lien ne sert plus', async () => {
  const db = memoryDb()
  const token = tokenOf(await propose(db, R1, [A, B, C]))
  const chosen = db.tables.booking_slot_offers[1]
  db.tables.rdv_booking_holds.push({ converted_booking_id: 'bk', slot_offer_id: chosen.id })
  await markOfferUsed(db, { id: 'bk' })
  assert.deepEqual(db.tables.booking_slot_offers.map((o) => o.status), ['cancelled', 'used', 'cancelled'])
  assert.equal(await isFree(db, '2027-01-05T08:30:00Z'), true)
  assert.equal((await publicChoices(db, token)).body.error, 'offer_used')
})

test('lien expiré : les dates restent gardées jusqu’au non, dit par Aurélie ou par la personne', async () => {
  const db = memoryDb()
  const token = tokenOf(await propose(db, R1, [A, B]))
  assert.equal((await publicChoices(db, token, LATER)).body.error, 'offer_expired')
  assert.equal((await propose(db, R2, [A], {}, LATER)).body.error, 'slot_already_offered')
  assert.deepEqual((await releaseSlotChoices({ db, userId: 'owner', input: { practitioner_id: P, request_id: R1 } })).body, { ok: true, released: 2 })
  const paul = tokenOf(await propose(db, R2, [A], {}, LATER))
  assert.equal((await declineSlotChoices({ db, token: paul, practitionerSlug: 'autre', now: LATER })).status, 404)
  assert.equal((await declineSlotChoices({ db, token: paul, practitionerSlug: 'sebastien-seguin', now: LATER })).status, 200)
  assert.equal(db.open().length, 0)
  assert.equal((await declineSlotChoices({ db, token: paul, practitionerSlug: 'sebastien-seguin', now: LATER })).status, 200)
})

test('relance de la même personne : nouvelles dates à la place des anciennes', async () => {
  const db = memoryDb()
  const old = tokenOf(await propose(db, R1, [A, B]))
  assert.equal((await propose(db, R1, [B, C])).status, 201)
  assert.deepEqual(db.open().map((o) => o.starts_at).sort(), ['2027-01-12T07:00:00.000Z', '2027-01-14T15:30:00.000Z'])
  assert.equal((await publicChoices(db, old)).body.error, 'offer_cancelled')
})

test('paiement en cours : ni date reprise à quelqu’un, ni date libérée', async () => {
  const held = memoryDb({ holds: [{ practitioner_id: P, status: 'payment_pending', expires_at: '2026-12-28T08:20:00Z', starts_at: '2027-01-05T08:30:00.000Z', ends_at: '2027-01-05T09:30:00.000Z' }] })
  assert.equal((await propose(held, R1, [B, A])).body.error, 'slot_being_paid')
  assert.equal(held.open().length, 0)
  const paying = new Set()
  const db = memoryDb({ paying })
  await propose(db, R1, [A])
  paying.add('o1')
  assert.equal((await propose(db, R1, [B])).body.error, 'offer_payment_in_progress')
  assert.deepEqual(db.open().map((o) => o.id), ['o1'])
  assert.equal((await releaseSlotChoices({ db, userId: 'owner', input: { practitioner_id: P, request_id: R1 } })).status, 409)
})

test('échec en cours de route : rien n’est gardé à moitié, l’ancien lien reste valable', async () => {
  const db = memoryDb({ failInsertAt: 3 })
  const old = tokenOf(await propose(db, R1, [A]))
  assert.equal((await propose(db, R1, [A, B, C])).status, 500)
  assert.equal((await publicChoices(db, old)).status, 200)
  assert.equal(db.open().length, 1)
})

test('séance laissée au choix : même durée seulement, et seulement si Aurélie l’a permis', async () => {
  const now = new Date()
  const day = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10)
  const practitioner = { id: P, is_active: true, buffer_before_min: 0, buffer_after_min: 0 }
  const run = async (flexible, service) => {
    const db = memoryDb()
    const made = await propose(db, R1, [{ date: day, time: '09:30' }], { service_flexible: flexible }, now)
    const { body } = await publicChoices(db, tokenOf(made), now)
    const slot = await validateOfferSlot({ supabase: db, practitioner, service, date: day, time: '09:30', token: body.choices[0].token, fetchImpl: google }).then((s) => s.offerId, (e) => e.message)
    return [body.service_slug, slot]
  }
  const other = { id: 'svc-2', duration_min: 60, booking_mode: 'instant' }
  assert.deepEqual(await run(true, other), [null, 'o1'])
  assert.deepEqual(await run(false, other), ['guidance', 'offer_invalid'])
  assert.deepEqual(await run(true, { ...other, duration_min: 90 }), [null, 'offer_invalid'])
})

const BK = '44444444-4444-4444-8444-444444444444'
const booking = (extra = {}) => ({ id: BK, practitioner_id: P, service_id: 'svc-2', status: 'confirmed', starts_at: '2026-12-28T07:00:00Z', customer_first_name: 'Hélène', customer_phone: '06 33 33 33 33', customer_email: 'h@x.fr', ...extra })

test('proposer la suite : la séance suivante, sans toucher aux demandes du secrétariat', async () => {
  const db = memoryDb()
  db.tables.bookings.push(booking(), booking({ id: 'plus-tard', starts_at: '2027-02-10T07:00:00Z', customer_email: 'H@x.fr ', customer_phone: null }), booking({ id: 'autre', starts_at: '2027-01-02T07:00:00Z', customer_email: 'z@x.fr', customer_phone: '0644444444' }))
  await propose(db, R1, [A])
  const made = await propose(db, undefined, [B], { booking_id: BK })
  assert.equal(made.status, 201)
  assert.match(made.body.url, /\?src=suite#choix=/)
  assert.equal((await publicChoices(db, tokenOf(made))).body.first_name, 'Hélène')
  const context = (booking_id = BK, userId = 'owner') => getNextSessionContext({ db, userId, practitionerId: P, bookingId: booking_id, now: NOW })
  assert.deepEqual((await context()).body, { first_name: 'Hélène', phone: '06 33 33 33 33', email: 'h@x.fr', service_slug: 'medium', next_booking_at: '2027-02-10T07:00:00Z', held: [B] })
  assert.equal((await context(BK, 'intrus')).status, 403)
  assert.equal((await context('33333333-3333-4333-8333-333333333333')).status, 404)
  // Une nouvelle proposition remplace la sienne ; celle de Sophie reste gardée.
  assert.equal((await propose(db, undefined, [C], { booking_id: BK })).status, 201)
  assert.deepEqual(db.open().map((o) => o.customer_first_name), ['Sophie', 'Hélène'])
  assert.equal((await propose(db, undefined, [A], { booking_id: BK })).body.error, 'slot_already_offered')
  const group_id = db.open()[1].group_id
  assert.equal((await releaseSlotChoices({ db, userId: 'owner', input: { practitioner_id: P, group_id } })).body.released, 1)
})

test('proposer la suite : pas après une séance annulée ni sans coordonnées', async () => {
  const db = memoryDb()
  db.tables.bookings.push(booking({ status: 'cancelled' }))
  assert.equal((await propose(db, undefined, [A], { booking_id: BK })).status, 404)
  db.tables.bookings[0] = booking({ customer_phone: null, customer_email: null })
  assert.equal((await propose(db, undefined, [A], { booking_id: BK })).body.error, 'contact_required')
  assert.equal(db.open().length, 0)
})

test('accès et entrées refusés', async () => {
  const db = memoryDb()
  assert.equal((await createSlotChoices({ db, userId: 'intrus', input: { practitioner_id: P, request_id: R1, service_id: 'svc-1', slots: [A] }, now: NOW, fetchImpl: google })).status, 403)
  assert.equal((await releaseSlotChoices({ db, userId: 'intrus', input: { practitioner_id: P, request_id: R1 } })).status, 403)
  for (const slots of [[], [A, A], [A, B, C, { date: '2027-01-15', time: '08:00' }]]) assert.equal((await propose(db, R1, slots)).status, 400)
  assert.equal((await propose(db, '33333333-3333-4333-8333-333333333333', [A])).status, 404)
  assert.equal(db.open().length, 0)
})

test('branchement : page publique, espace praticien, migration qui ne supprime rien', () => {
  assert.match(read('api/rdv-admin.js'), /op === 'choices'\) result = await createSlotChoices/)
  assert.match(read('api/rdv-book.js'), /action === 'offer-choices'\) \{\s+if \(req\.method !== 'POST'\)/)
  assert.match(read('src/components/rdv/RdvPublic.jsx'), /<SlotChoices/)
  const sql = read('supabase/migrations/20261228090000_slot_offer_choices.sql')
  assert.doesNotMatch(sql, /drop|delete from|update /i)
})
