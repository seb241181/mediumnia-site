import { rdvReplyStatus } from './lumiaMessageInbox.js'
import { normalizePhone } from './lumiaRdvIntake.js'
import { bookingFacts, threadSummary, wroteBack } from './rdvRequestTriage.js'

const MESSAGE_CHANNELS = new Set(['sms', 'imessage', 'rcs'])
// Le relais Messages range les RCS sous « other » : ce sont bien des messages.
const isMessage = request => MESSAGE_CHANNELS.has(request.source_channel)
  || (request.source_channel === 'other' && request.intake_agent === 'lumia')

// A visible outgoing message is evidence of a reply, never of a changed booking.
// An absent message is not evidence that nobody replied outside the synced inbox.
export function requestReplyState(request, messages = [], outgoingFrom = null, complete = true) {
  if (!isMessage(request) || !request.source_conversation_id || !request.source_message_id || !request.source_message_at || !complete) return 'verify'
  const thread = messages.filter(row => row.source_conversation_id === request.source_conversation_id)
  if (!thread.some(row => row.source_message_id === request.source_message_id && !row.is_from_me)) return 'verify'
  const reply = rdvReplyStatus(thread, { outgoingFrom })
  if (reply?.rdv_status === 'repondu') return 'replied'
  if (reply?.rdv_status === 'en_attente' || reply?.rdv_status === 'sans_reponse_visible') return 'needs_contact'
  return 'verify'
}

const phoneTail = value => String(value || '').replace(/\D/g, '').slice(-9)

export function slotOfferWarning(request, offers = []) {
  const mine = offers.filter(o => o.practitioner_id === request.practitioner_id)
  const phone = phoneTail(request.customer_phone)
  const toCustomer = phone.length === 9 ? mine.find(o => phoneTail(o.customer_phone) === phone) : null
  if (toCustomer) return { kind: 'customer', starts_at: toCustomer.starts_at }
  const at = Date.parse(request.proposed_starts_at || '')
  if (Number.isFinite(at)) {
    const taken = mine.find(o => Date.parse(o.starts_at) <= at && at < Date.parse(o.ends_at))
    if (taken) return { kind: 'slot', starts_at: taken.starts_at, customer_first_name: taken.customer_first_name || null }
  }
  return null
}

export function requestCategory(request) {
  if (['handled', 'scheduled', 'rejected', 'cancelled'].includes(request.status)) return 'archive'
  if (request.intake_agent === 'waitlist' || request.followup_state === 'waitlist') return 'waitlist'
  if (request.booked_since) return 'booked'
  // Elle a écrit depuis : la demande revient à traiter, même avec un suivi noté.
  if (!request.wrote_back) {
    if (request.followup_state === 'awaiting_reply') return 'awaiting_reply'
    if (request.followup_state === 'awaiting_booking') return 'awaiting_booking'
    if (request.reply_state === 'replied' || request.answered_at) return 'replied'
  }
  if (request.believes_booked) return 'believes_booked'
  if (/\b(liste d.attente|en cas de d[eé]sistement|si une place se lib[eè]re)\b/i.test(`${request.customer_message || ''} ${request.preferred_period || ''}`)) return 'waitlist'
  if (/\b(urgent|urgence|aujourd'hui même)\b/i.test(request.customer_message || '')) return 'urgent'
  if (request.request_kind === 'reschedule') return 'reschedule'
  if (request.upcoming_booking_at) return 'has_booking'
  if (request.wrote_back) return 'new'
  if (request.status === 'contacted') return 'verify'
  if ((request.intake_agent && request.reply_state === 'verify') || request.identity_data_incomplete
    || request.customer_match === 'ambiguous' || request.related_booking_match === 'multiple') return 'verify'
  return 'new'
}

export async function createWaitlistRequest(db, pid, body = {}, now = new Date()) {
  const key = String(body.idempotency_key || '')
  const first = String(body.customer_first_name || '').trim()
  const last = String(body.customer_last_name || '').trim()
  const phone = normalizePhone(body.customer_phone)
  const email = String(body.customer_email || '').trim().toLowerCase()
  const preference = String(body.preferred_period || '').trim()
  const message = String(body.customer_message || '').trim()
  const preferredAt = body.proposed_starts_at || null
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(key) || !first || !last || first.length > 80 || last.length > 80
    || (!phone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || email.length > 254
    || preference.length > 240 || message.length > 500
    || (preferredAt && (!Number.isFinite(Date.parse(preferredAt)) || Date.parse(preferredAt) < now.getTime()))) {
    return { status: 400, body: { error: 'waitlist_invalid' } }
  }
  const sourceId = `waitlist:${key}`
  const record = {
    practitioner_id: pid, intake_agent: 'waitlist', source_channel: 'other', source_message_id: sourceId,
    customer_first_name: first, customer_last_name: last, customer_phone: phone, customer_email: email || null,
    preferred_period: preference || null, customer_message: message || null,
    proposed_starts_at: preferredAt, request_kind: 'followup', status: 'pending', needs_review: true,
    customer_match: 'none',
  }
  const { data, error } = await db.from('booking_requests').insert(record).select('*').single()
  if (!error) return { status: 201, body: { request: data } }
  if (error.code !== '23505') return { status: 503, body: { error: 'waitlist_unavailable' } }
  const existing = await db.from('booking_requests').select('*').eq('source_channel', 'other')
    .eq('source_message_id', sourceId).eq('practitioner_id', pid).maybeSingle()
  if (existing.error || !existing.data) return { status: 503, body: { error: 'waitlist_unavailable' } }
  const immutable = ['customer_first_name', 'customer_last_name', 'customer_phone', 'customer_email', 'preferred_period', 'customer_message']
  const same = immutable.every(field => (existing.data[field] || null) === (record[field] || null))
    && (existing.data.proposed_starts_at && record.proposed_starts_at
      ? Date.parse(existing.data.proposed_starts_at) === Date.parse(record.proposed_starts_at)
      : !existing.data.proposed_starts_at && !record.proposed_starts_at)
  return same ? { status: 200, body: { request: existing.data, idempotent: true } }
    : { status: 409, body: { error: 'waitlist_key_conflict' } }
}

// « Prévenez-moi si une place se libère » (page publique de réservation).
// La personne rejoint la liste d'attente du secrétariat ; aucun message n'est
// envoyé, aucun rendez-vous n'est créé. Une deuxième inscription avec les mêmes
// coordonnées met à jour la première. La réponse ne dit jamais si la personne
// était déjà inscrite.
export const SITE_WAITLIST_PERIODS = Object.freeze({ any: null, morning: 'Plutôt le matin', afternoon: 'Plutôt l’après-midi', late: 'Plutôt dès 16 h' })

export async function joinSiteWaitlist(db, { practitionerId, service, body = {}, now = new Date() }) {
  const key = String(body.idempotency_key || '')
  const first = String(body.first_name || '').trim()
  const rawPhone = String(body.phone || '').trim()
  const phone = normalizePhone(rawPhone)
  const email = String(body.email || '').trim().toLowerCase()
  const period = String(body.period || 'any')
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27,36}$/i.test(key) || !Object.hasOwn(SITE_WAITLIST_PERIODS, period)) return { status: 400, body: { error: 'invalid_request' } }
  if (!first || first.length > 80) return { status: 400, body: { error: 'first_name_required' } }
  if (!rawPhone && !email) return { status: 400, body: { error: 'contact_required' } }
  if (rawPhone && !phone) return { status: 400, body: { error: 'invalid_phone' } }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email))) return { status: 400, body: { error: 'invalid_email' } }

  const modality = Array.isArray(service.modality) && service.modality.length === 1 && ['video', 'in-person'].includes(service.modality[0])
    ? service.modality[0] : null
  const wish = {
    service_id: service.id, customer_first_name: first, preferred_period: SITE_WAITLIST_PERIODS[period], requested_modality: modality,
  }
  const unavailable = { status: 503, body: { error: 'waitlist_unavailable' } }

  for (const [column, value] of [['customer_phone', phone], ['customer_email', email]]) {
    if (!value) continue
    const known = await db.from('booking_requests').select('id').eq('practitioner_id', practitionerId)
      .eq('intake_agent', 'waitlist').eq('source_channel', 'form').eq('status', 'pending').eq(column, value).limit(1)
    if (known.error) return unavailable
    if (!known.data?.length) continue
    const updated = await db.from('booking_requests').update({
      ...wish, ...(phone ? { customer_phone: phone } : {}), ...(email ? { customer_email: email } : {}), updated_at: now.toISOString(),
    }).eq('id', known.data[0].id).eq('status', 'pending')
    return updated.error ? unavailable : { status: 200, body: { ok: true } }
  }

  const { error } = await db.from('booking_requests').insert({
    ...wish, practitioner_id: practitionerId, intake_agent: 'waitlist', source_channel: 'form', source_message_id: `site:${key}`,
    customer_phone: phone, customer_email: email || null, request_kind: 'new', status: 'pending', needs_review: true, customer_match: 'none',
  })
  // 23505 : même envoi répété par le navigateur, déjà enregistré.
  if (error && error.code !== '23505') return unavailable
  return { status: 200, body: { ok: true } }
}

export async function enrichSecretariatRequests(db, ownerId, requests) {
  if (!requests.length) return requests
  const conversationIds = [...new Set(requests.filter(r => isMessage(r) && ['pending', 'contacted'].includes(r.status)).map(r => r.source_conversation_id).filter(Boolean))]
  // Demandes ouvertes seulement, messages les plus récents d'abord : la base ne rend
  // jamais plus de 1000 lignes, les dernières réponses doivent en faire partie.
  let rows = []
  let outgoingFrom = null
  let complete = true
  if (conversationIds.length) {
    const [threadResult, coverageResult] = await Promise.all([
      db.from('lumia_message_inbox').select('source_conversation_id, source_message_id, message_sent_at, is_from_me, classification, message_text')
        .eq('owner_id', ownerId).in('source_conversation_id', conversationIds).order('message_sent_at', { ascending: false }).limit(1000),
      db.from('lumia_message_inbox').select('message_sent_at').eq('owner_id', ownerId).eq('is_from_me', true)
        .order('message_sent_at', { ascending: true }).limit(1),
    ])
    if (threadResult.error || coverageResult.error) complete = false
    else {
      rows = threadResult.data || []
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
  // Créneaux proposés, sans refus noté : avertir quand l'heure demandée est
  // déjà proposée à quelqu'un, ou qu'un lien a déjà été envoyé à ce client.
  const practitionerIds = [...new Set(requests.map(r => r.practitioner_id).filter(Boolean))]
  let openOffers = []
  if (practitionerIds.length) {
    try {
      const offers = await db.from('booking_slot_offers').select('id, practitioner_id, starts_at, ends_at, customer_phone, customer_first_name')
        .in('practitioner_id', practitionerIds).eq('status', 'open').gt('starts_at', new Date().toISOString()).limit(300)
      if (!offers.error) openOffers = offers.data || []
    } catch { openOffers = [] } // avertissement facultatif : jamais bloquant
  }
  // Réservations du site : la personne a-t-elle déjà, ou depuis, un rendez-vous ?
  const open = requests.filter(r => ['pending', 'contacted'].includes(r.status) && r.intake_agent !== 'waitlist')
  let contactBookings = null
  if (open.length) {
    try {
      const oldest = open.map(r => r.created_at).filter(Boolean).sort()[0] || new Date().toISOString()
      const recent = new Date(Date.now() - 2 * 86_400_000).toISOString()
      const found = await db.from('bookings').select('practitioner_id, created_at, starts_at, customer_phone, customer_email')
        .in('practitioner_id', practitionerIds).eq('status', 'confirmed').or(`created_at.gte.${oldest},starts_at.gte.${recent}`)
        .order('created_at', { ascending: false }).limit(1000)
      if (!found.error) contactBookings = found.data || []
    } catch { contactBookings = null } // lecture impossible : aucune conclusion
  }
  const handled = requests.filter(r => r.status === 'handled')
  return requests.map(request => {
    const slot_offer_warning = slotOfferWarning(request, openOffers)
    const booking = bookingMap.get(request.related_booking_id)
    const related_booking = booking?.practitioner_id === request.practitioner_id ? booking : null
    const customer = customerMap.get(request.customer_id)
    const linked_customer = customer?.practitioner_id === request.practitioner_id && customer.identity_status === 'ok' ? customer : null
    const reply_state = requestReplyState(request, rows, outgoingFrom, complete)
    const isOpen = open.includes(request)
    const thread = isOpen && complete ? threadSummary(request, rows) : null
    const triage = isOpen ? {
      answered_at: thread?.answered_at || null, last_received_at: thread?.received_at || null, last_received_text: thread?.received_text || null,
      wrote_back: wroteBack(request, thread),
      ...(contactBookings ? bookingFacts(request, contactBookings, { thread }) : {}),
      handled_before_at: handled.filter(r => (r.source_conversation_id && r.source_conversation_id === request.source_conversation_id)
        || (phoneTail(r.customer_phone).length === 9 && phoneTail(r.customer_phone) === phoneTail(request.customer_phone)))
        .map(r => r.created_at).filter(at => at < request.created_at).sort().at(-1) || null,
    } : {}
    const identity_data_incomplete = (bookingError && !!request.related_booking_id) || (customerError && !!request.customer_id)
    return { ...request, related_booking, linked_customer, reply_state, identity_data_incomplete, slot_offer_warning, ...triage,
      secretariat_category: requestCategory({ ...request, ...triage, reply_state, identity_data_incomplete }) }
  })
}
