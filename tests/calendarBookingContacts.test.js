import test from 'node:test'
import assert from 'node:assert/strict'
import { bankBookingCalendarSync, requestCalendarSync } from '../lib/requestCalendarEvent.js'

const booking = { id: 'test-booking', practitioner_id: 'test-practitioner',
  customer_first_name: 'Client', customer_last_name: 'Fictif',
  customer_phone: '+33600000000', customer_email: 'client@example.test',
  customer_message: 'Note fictive', starts_at: '2027-01-05T10:00:00Z',
  ends_at: '2027-01-05T11:00:00Z', modality: 'video', video_channel: 'facetime' }

test('bank confirmation keeps contact, video channel and existing note', () => {
  const { event } = bankBookingCalendarSync({ booking, practitioner: { timezone: 'Europe/Paris' }, service: { title: 'Libération' } })
  assert.match(event.description, /Virement validé par le praticien/)
  assert.match(event.description, /Téléphone : \+33600000000/)
  assert.match(event.description, /Email : client@example.test/)
  assert.match(event.description, /Visio — FaceTime/)
  assert.equal(event.customerMessage, booking.customer_message)
  assert.equal(event.location, null)
  assert.equal(event.startsAt, booking.starts_at)
})
test('on-site booking puts the recorded address in location and description', () => {
  const { event } = requestCalendarSync({ booking, request: {
    address_line1: '1 rue Fictive', address_line2: 'Bâtiment A', postal_code: '75000', city: 'Paris',
  }, serviceTitle: 'Dégagement de lieu' })
  assert.equal(event.location, '1 rue Fictive, Bâtiment A, 75000 Paris')
  assert.ok(event.description.includes('Adresse : ' + event.location))
})
test('incomplete address does not fabricate undefined fields', () => {
  const { event } = requestCalendarSync({ booking, request: { address_line1: '1 rue Fictive' } })
  assert.equal(event.location, '1 rue Fictive')
  assert.doesNotMatch(event.description, /Adresse : .*undefined/)
})
