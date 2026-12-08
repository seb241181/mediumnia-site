import test from 'node:test'
import assert from 'node:assert/strict'
import { requestCategory, requestReplyState, enrichSecretariatRequests } from '../lib/rdvSecretariat.js'

const request = {
  id: 'r1', practitioner_id: 'p1', status: 'pending', source_channel: 'sms', source_conversation_id: 'thread-1',
  source_message_id: 'in-1', source_message_at: '2026-12-01T10:00:00Z',
}
const incoming = { source_conversation_id: 'thread-1', source_message_id: 'in-1', message_sent_at: request.source_message_at,
  is_from_me: false, classification: 'probable', message_text: 'Je souhaite un rendez-vous' }
const outgoing = { source_conversation_id: 'thread-1', source_message_id: 'out-1', message_sent_at: '2026-12-01T11:00:00Z',
  is_from_me: true, classification: null, message_text: 'Bonjour, voici ma réponse' }

test('a visible reply suppresses the contact proposal but never claims the booking changed', () => {
  assert.equal(requestReplyState(request, [incoming, outgoing], request.source_message_at), 'replied')
  assert.equal(requestCategory({ ...request, reply_state: 'replied', request_kind: 'reschedule' }), 'replied')
  const later = { ...incoming, source_message_id: 'in-2', message_sent_at: '2026-12-02T10:00:00Z' }
  assert.equal(requestReplyState(request, [incoming, outgoing, later], request.source_message_at), 'needs_contact')
})

test('missing source, missing coverage and ambiguous identity stay to verify', () => {
  assert.equal(requestReplyState(request, [], request.source_message_at), 'verify')
  assert.equal(requestReplyState(request, [incoming], null), 'verify')
  assert.equal(requestReplyState(request, [incoming, outgoing], request.source_message_at, false), 'verify')
  assert.equal(requestCategory({ ...request, intake_agent: 'lumia', reply_state: 'verify' }), 'verify')
  assert.equal(requestCategory({ status: 'pending', source_channel: 'form', customer_match: 'ambiguous' }), 'verify')
})

test('categories preserve archives, waitlist, explicit urgency and reports', () => {
  assert.equal(requestCategory({ status: 'handled', intake_agent: 'waitlist' }), 'archive')
  assert.equal(requestCategory({ status: 'pending', intake_agent: 'waitlist' }), 'waitlist')
  assert.equal(requestCategory({ status: 'pending', request_kind: 'reschedule' }), 'reschedule')
  assert.equal(requestCategory({ status: 'contacted', source_channel: 'form' }), 'verify')
  assert.equal(requestCategory({ status: 'pending', customer_message: 'Urgence pour ce rendez-vous' }), 'urgent')
  assert.equal(requestCategory({ status: 'pending', source_channel: 'form' }), 'new')
})

test('related booking and customer data are scoped to the same practitioner', async () => {
  const db = { from(table) {
    const chain = {}
    for (const method of ['select', 'eq', 'in', 'order', 'limit']) chain[method] = () => chain
    chain.then = resolve => Promise.resolve({ data: table === 'bookings'
      ? [{ id: 'b1', practitioner_id: 'other', starts_at: '2026-12-02T10:00:00Z' }]
      : table === 'mediumia_customers'
        ? [{ id: 'c1', practitioner_id: 'other', first_name: 'Wrong', identity_status: 'ok' }]
        : [], error: null }).then(resolve)
    return chain
  } }
  const [result] = await enrichSecretariatRequests(db, 'owner', [{ ...request, intake_agent: 'lumia', related_booking_id: 'b1', customer_id: 'c1' }])
  assert.equal(result.related_booking, null)
  assert.equal(result.linked_customer, null)
  assert.equal(result.secretariat_category, 'verify')
})
