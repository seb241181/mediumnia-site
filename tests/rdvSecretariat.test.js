import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createWaitlistRequest, requestCategory, requestReplyState, enrichSecretariatRequests } from '../lib/rdvSecretariat.js'

const request = {
  id: 'r1', practitioner_id: 'p1', status: 'pending', source_channel: 'sms', source_conversation_id: 'thread-1',
  source_message_id: 'in-1', source_message_at: '2026-12-01T10:00:00Z',
}
const incoming = { source_conversation_id: 'thread-1', source_message_id: 'in-1', message_sent_at: request.source_message_at,
  is_from_me: false, classification: 'probable', message_text: 'Je souhaite un rendez-vous' }
const outgoing = { source_conversation_id: 'thread-1', source_message_id: 'out-1', message_sent_at: '2026-12-01T11:00:00Z',
  is_from_me: true, classification: null, message_text: 'Bonjour, voici ma réponse' }

test('secretariat waitlist hooks are declared before contact actions render', async () => {
  const ui = await readFile(new URL('../src/components/rdv/RdvDashboard.jsx', import.meta.url), 'utf8')
  const component = ui.split('function RequestsSection(')[1]
  const beforeActions = component.split('async function saveContact(')[0]
  const contactAction = component.split('async function saveContact(')[1].split('async function addToWaitlist(')[0]
  assert.match(beforeActions, /const \[freeSlot, setFreeSlot\] = useState\(''\)/)
  assert.match(beforeActions, /const waitlistKey = useRef\(null\)/)
  assert.doesNotMatch(contactAction, /\buse(?:State|Ref|Effect|Memo)\s*\(/)
})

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
  assert.equal(requestCategory({ status: 'pending', customer_message: 'En cas de désistement, merci de me prévenir' }), 'waitlist')
  assert.equal(requestCategory({ status: 'pending', request_kind: 'reschedule' }), 'reschedule')
  assert.equal(requestCategory({ status: 'contacted', source_channel: 'form' }), 'verify')
  assert.equal(requestCategory({ status: 'pending', customer_message: 'Urgence pour ce rendez-vous' }), 'urgent')
  assert.equal(requestCategory({ status: 'pending', source_channel: 'form' }), 'new')
})

test('manual waitlist retries the same operation and rejects a reused key with changed identity', async () => {
  let saved = null
  let inserts = 0
  const db = { from(table) {
    assert.equal(table, 'booking_requests')
    const chain = {}
    chain.insert = row => { inserts++; chain.pending = row; return chain }
    chain.select = () => chain
    chain.eq = () => chain
    chain.single = async () => saved
      ? { data: null, error: { code: '23505' } }
      : (saved = chain.pending, { data: saved, error: null })
    chain.maybeSingle = async () => ({ data: saved, error: null })
    return chain
  } }
  const body = { idempotency_key: '12345678-1234-1234-1234-123456789abc', customer_first_name: 'Ada',
    customer_last_name: 'Test', customer_phone: '06 12 34 56 78', preferred_period: 'mercredi après-midi' }
  const first = await createWaitlistRequest(db, 'practitioner-test', body)
  assert.equal(first.status, 201)
  assert.equal(first.body.request.customer_phone, '+33612345678')
  assert.equal(first.body.request.status, 'pending')
  assert.equal(first.body.request.intake_agent, 'waitlist')
  saved = { ...saved, status: 'contacted' }
  assert.equal((await createWaitlistRequest(db, 'practitioner-test', body)).body.idempotent, true)
  assert.equal((await createWaitlistRequest(db, 'practitioner-test', { ...body, customer_first_name: 'Autre' })).status, 409)
  assert.equal(inserts, 3)
  assert.equal((await createWaitlistRequest(db, 'practitioner-test', { ...body, idempotency_key: 'bad' })).status, 400)
  assert.equal(inserts, 3)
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
