import test from 'node:test'
import assert from 'node:assert/strict'
import { projectPaymentDescription, syncBookingPaymentDescription, reconcilePaymentDescriptions } from '../lib/rdvPaymentCalendarProjection.js'

const booking = { id: '11111111-2222-4333-8444-555555555555', practitioner_id: 'p', status: 'confirmed', booked_price_cents: 8000, google_event_id: 'event-1', starts_at: '2026-12-31T14:00:00Z' }
const marker = 'Identifiant MediumIA : ' + booking.id
const description = 'MediumIA Rendez-vous\n\nClient : Test\nArrhes réglées : 20.00 EUR\nSolde restant : 60.00 EUR\nVisio — WhatsApp\n' + marker + '\n\nNote de réservation :\nSolde restant : 999.00 EUR\nNe pas modifier'
const event = { id: booking.google_event_id, etag: '"etag"', description, status: 'confirmed', summary: 'Test', colorId: '10' }
const entry = (gross_cents, direction = 'income') => ({ id: String(gross_cents), booking_id: booking.id, currency: 'EUR', gross_cents, direction })

test('actualisation du solde PayPal, notes client intactes et idempotence', () => {
  const d = projectPaymentDescription(event, booking, [entry(2000), entry(6000)])
  assert.match(d, /Déjà réglé : 80.00 EUR\nSolde restant : 0.00 EUR/)
  assert.ok(d.endsWith(marker + '\n\nNote de réservation :\nSolde restant : 999.00 EUR\nNe pas modifier'))
  assert.equal(projectPaymentDescription({ ...event, description: d }, booking, [entry(2000), entry(6000)]), d)
})
test('paiement partiel, remboursement et modalités multiples : le registre fait foi', () => {
  const d = projectPaymentDescription(event, booking, [entry(2000), entry(2500), entry(1000, 'refund')])
  assert.match(d, /Déjà réglé : 35.00 EUR\nSolde restant : 45.00 EUR/)
})
test('événement sans marqueur, annulation, absence du registre et devise étrangère : aucun changement', () => {
  for (const e of [{...event, description: 'Autre rendez-vous'}, {...event, id: 'other'}, {...event, status: 'cancelled'}, {...event, etag: null}]) {
    assert.equal(projectPaymentDescription(e, booking, [entry(2000)]), null)
  }
  assert.equal(projectPaymentDescription(event, booking, []), null)
  assert.equal(projectPaymentDescription(event, booking, [{ ...entry(2000), currency: 'USD' }]), null)
})
function db(rows) {
  return { from(table) {
    const data = table === 'bookings' ? [booking] : rows
    const q = { select: () => q, eq: () => q, in: () => q, not: () => q, gte: () => q, lt: () => q, order: () => q, limit: () => q, gt: () => q, maybeSingle: async () => ({ data: data[0] }), then: (resolve) => resolve({data}) }
    return q
  } }
}
const getAccess = async () => ({ status: 'ready', accessToken: 'test', calendarId: 'calendar' })
test('PATCH conditionnel limité à la description ; aucune notification, pas de réécriture en cas de conflit', async () => {
  let calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({url, opts})
    return opts.method === 'PATCH' ? { ok: false, status: 412 } : { ok: true, json: async () => event }
  }
  const status = await syncBookingPaymentDescription({ supabase: db([entry(2000),entry(6000)]), bookingId: booking.id, getAccess, fetchImpl })
  assert.equal(status, 'retry')
  assert.equal(calls.length, 2)
  assert.equal(calls[1].opts.headers['If-Match'], event.etag)
  assert.match(calls[1].url, /sendUpdates=none/)
  assert.deepEqual(Object.keys(JSON.parse(calls[1].opts.body)), ['description'])
})
test('rattrapage des rendez-vous existants, sans nouveau paiement ou événement', async () => {
  let calls = 0
  const result = await reconcilePaymentDescriptions({
    supabase: db([entry(2000),entry(6000)]), now: new Date('2026-12-30T12:00:00Z'),
    getAccess, loadEvents: async () => ({ status: 'ready', calendarId: 'calendar', events: [event] }),
    fetchImpl: async (url, opts) => { calls++; assert.equal(opts.method, 'PATCH'); return {ok:true} }
  })
  assert.equal(result.updated, 1)
  assert.equal(result.incomplete, false)
  assert.equal(calls, 1)
})
