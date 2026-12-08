import { rdvReplyStatus } from './lumiaMessageInbox.js'

const MESSAGE_CHANNELS = new Set(['sms', 'imessage', 'rcs'])

// A visible outgoing message is evidence of a reply, never of a changed booking.
// An absent message is not evidence that nobody replied outside the synced inbox.
export function requestReplyState(request, messages = [], outgoingFrom = null, complete = true) {
  if (!MESSAGE_CHANNELS.has(request.source_channel) || !request.source_conversation_id || !request.source_message_id || !request.source_message_at || !complete) return 'verify'
  const thread = messages.filter(row => row.source_conversation_id === request.source_conversation_id)
  if (!thread.some(row => row.source_message_id === request.source_message_id && !row.is_from_me)) return 'verify'
  const reply = rdvReplyStatus(thread, { outgoingFrom })
  if (reply?.rdv_status === 'repondu') return 'replied'
  if (reply?.rdv_status === 'en_attente' || reply?.rdv_status === 'sans_reponse_visible') return 'needs_contact'
  return 'verify'
}

export function requestCategory(request) {
  if (['handled', 'scheduled', 'rejected', 'cancelled'].includes(request.status)) return 'archive'
  if (request.intake_agent === 'waitlist') return 'waitlist'
  if (request.reply_state === 'replied') return 'replied'
  if (/\b(urgent|urgence|aujourd'hui même)\b/i.test(request.customer_message || '')) return 'urgent'
  if (request.request_kind === 'reschedule') return 'reschedule'
  if (request.status === 'contacted') return 'verify'
  if ((request.intake_agent && request.reply_state === 'verify') || request.identity_data_incomplete
    || request.customer_match === 'ambiguous' || request.related_booking_match === 'multiple') return 'verify'
  return 'new'
}

export async function enrichSecretariatRequests(db, ownerId, requests) {
  if (!requests.length) return requests
  const conversationIds = [...new Set(requests.filter(r => MESSAGE_CHANNELS.has(r.source_channel)).map(r => r.source_conversation_id).filter(Boolean))]
  let rows = []
  let outgoingFrom = null
  let complete = true
  if (conversationIds.length) {
    const [threadResult, coverageResult] = await Promise.all([
      db.from('lumia_message_inbox').select('source_conversation_id, source_message_id, message_sent_at, is_from_me, classification, message_text')
        .eq('owner_id', ownerId).in('source_conversation_id', conversationIds).order('message_sent_at', { ascending: true }).limit(3001),
      db.from('lumia_message_inbox').select('message_sent_at').eq('owner_id', ownerId).eq('is_from_me', true)
        .order('message_sent_at', { ascending: true }).limit(1),
    ])
    if (threadResult.error || coverageResult.error) complete = false
    else {
      rows = threadResult.data || []
      complete = rows.length <= 3000
      outgoingFrom = coverageResult.data?.[0]?.message_sent_at || null
    }
  }
  const bookingIds = [...new Set(requests.map(r => r.related_booking_id).filter(Boolean))]
  let bookingMap = new Map()
  let bookingError = false
  if (bookingIds.length) {
    const bookings = await db.from('bookings').select('id, practitioner_id, customer_first_name, customer_last_name, customer_phone, starts_at, ends_at, status').in('id', bookingIds)
    bookingError = !!bookings.error
    if (!bookingError) bookingMap = new Map((bookings.data || []).map(b => [b.id, b]))
  }
  const customerIds = [...new Set(requests.map(r => r.customer_id).filter(Boolean))]
  let customerMap = new Map()
  let customerError = false
  if (customerIds.length) {
    const customers = await db.from('mediumia_customers').select('id, practitioner_id, first_name, last_name, phone_e164, identity_status').in('id', customerIds)
    customerError = !!customers.error
    if (!customerError) customerMap = new Map((customers.data || []).map(c => [c.id, c]))
  }
  return requests.map(request => {
    const booking = bookingMap.get(request.related_booking_id)
    const related_booking = booking?.practitioner_id === request.practitioner_id ? booking : null
    const customer = customerMap.get(request.customer_id)
    const linked_customer = customer?.practitioner_id === request.practitioner_id && customer.identity_status === 'ok' ? customer : null
    const reply_state = requestReplyState(request, rows, outgoingFrom, complete)
    const identity_data_incomplete = (bookingError && !!request.related_booking_id) || (customerError && !!request.customer_id)
    return { ...request, related_booking, linked_customer, reply_state, identity_data_incomplete,
      secretariat_category: requestCategory({ ...request, reply_state, identity_data_incomplete }) }
  })
}
