import { listAgendaGoogleEvents } from './googleCalendarEvents.js'
import { getBookingBalances } from './rdvDayPayments.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fail = (status, error) => ({ status, body: { error } })
const readonly = Object.freeze({ move: false, cancel: false, refund: false })
const knownModalities = new Set(['video', 'in-person', 'phone'])

// A service lists possible modes; only a saved request or converted hold
// proves which mode a client chose when more than one was offered.
export function resolveAgendaModality({ requests = [], holds = [], booked = [], serviceModalities = [] } = {}) {
  const explicit = [...new Set([...requests, ...holds, ...booked].filter(mode => knownModalities.has(mode)))]
  if (explicit.length > 1) return { modality: null, source: 'conflict' }
  if (explicit.length === 1) return { modality: explicit[0], source: 'selected' }
  const offered = [...new Set(serviceModalities.filter(mode => knownModalities.has(mode)))]
  return offered.length === 1
    ? { modality: offered[0], source: 'service' }
    : { modality: null, source: 'unknown' }
}

export function agendaRange(from, to) {
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/
  if (!iso.test(String(from)) || !iso.test(String(to))) return null
  const start = Date.parse(from), end = Date.parse(to)
  if (!Number.isFinite(start) || !Number.isFinite(end) || new Date(start).toISOString().slice(0, 10) !== from.slice(0, 10) || new Date(end).toISOString().slice(0, 10) !== to.slice(0, 10) || end <= start || end - start > 62 * 86400000) return null
  return { start: new Date(start).toISOString(), end: new Date(end).toISOString() }
}

export function offerAgendaEvents(offers) {
  return offers.map(offer => ({
    id: `offer:${offer.id}`, offer_id: offer.id, source: 'offer',
    title: `⚠ Créneau proposé${offer.customer_first_name ? ` · ${offer.customer_first_name}` : ''}`,
    start: offer.starts_at, end: offer.ends_at, allDay: false, status: 'offered',
    offer_expires_at: offer.expires_at, offer_created_at: offer.created_at,
    customer_phone: typeof offer.customer_phone === 'string' ? offer.customer_phone.trim() || null : null,
  }))
}

export function bankPendingAgendaEvents(rows) {
  return rows.filter(r=>r.hold).map(r=>({
    id:'bank:'+r.id, bank_request_id:r.id, source:'bank', status:'pending',
    title:[r.hold.customer_first_name,r.hold.customer_last_name].filter(Boolean).join(' ')+' · Virement à vérifier',
    start:r.hold.starts_at,end:r.hold.ends_at,allDay:false,
    customer_phone:r.hold.customer_phone||null,modality:r.hold.selected_modality,
    service_id:r.hold.service_id,bank_reference:r.transfer_reference,bank_amount_cents:r.amount_cents,
    payment:null,permissions:readonly,
  }))
}

export function mergeAgendaEvents({ bookings, balances = {}, syncJobs = {}, chosenModalities = {}, googleEvents, linkedIds, calendarId }) {
  const mediumia = bookings.map(b => ({
    id: `booking:${b.id}`, booking_id: b.id, source: 'mediumia',
    title: [b.customer_first_name, b.customer_last_name].filter(Boolean).join(' ') || 'Rendez-vous MediumIA',
    start: b.starts_at, end: b.ends_at, allDay: false,
    status: b.status, updated_at: b.updated_at, service_id: b.service_id || null,
    session_outcome: b.session_outcome || 'pending',
    review_request_sent_at: b.review_request_sent_at || null,
    customer_message: typeof b.customer_message === 'string' && b.customer_message.trim() ? b.customer_message : null,
    customer_phone: typeof b.customer_phone === 'string' ? b.customer_phone.trim() || null : null,
    modality: chosenModalities[b.id]?.modality || null,
    modality_source: chosenModalities[b.id]?.source || 'unknown',
    google_linked: Boolean(b.google_event_id),
    google_sync: syncJobs[b.id] || null,
    payment: balances[b.id] ? { ...balances[b.id], evidence: 'mediumia_ledger', provider_verified: false } : null,
    permissions: readonly,
  }))
  const seen = new Set()
  const external = googleEvents.filter(e => {
    if (!e.id || e.status === 'cancelled' || linkedIds.has(e.id) || seen.has(e.id)) return false
    seen.add(e.id)
    return Boolean(e.start?.dateTime || e.start?.date) && Boolean(e.end?.dateTime || e.end?.date)
  }).map(e => ({
    id: `google:${calendarId}:${e.id}`, source: 'google', title: e.summary || 'Événement Google',
    start: e.start.dateTime || e.start.date, end: e.end.dateTime || e.end.date,
    allDay: Boolean(e.start.date), status: e.status || 'confirmed',
    modality: null, modality_source: 'unknown', payment: null, permissions: readonly,
  }))
  return [...mediumia, ...external].sort((a, b) => a.start.localeCompare(b.start))
}

export async function getUnifiedAgenda({ supabase, userId, query, loadGoogle = listAgendaGoogleEvents, loadBalances = getBookingBalances }) {
  const practitionerId = String(query.practitioner_id || '')
  const range = agendaRange(query.from, query.to)
  if (!uuid.test(practitionerId) || !range) return fail(400, 'invalid_agenda_range')
  const owner = await supabase.from('booking_practitioners').select('id').eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (owner.error) return fail(503, 'owner_lookup_unavailable')
  if (!owner.data) return fail(403, 'forbidden')

  const bookings = []
  for (let offset = 0; ; offset += 500) {
    const page = await supabase.from('bookings')
    .select('id, starts_at, ends_at, status, updated_at, customer_first_name, customer_last_name, customer_message, customer_phone, google_event_id, service_id, session_outcome, review_request_sent_at, booking_source, modality')
      .eq('practitioner_id', practitionerId).lt('starts_at', range.end).gt('ends_at', range.start)
      .order('id').range(offset, offset + 499)
    if (page.error) return fail(503, 'bookings_unavailable')
    bookings.push(...(page.data || []))
    if ((page.data || []).length < 500) break
    if (offset >= 4500) return fail(422, 'agenda_range_too_dense')
  }

  const balances = {}
  let financeStatus = 'ready'
  for (let offset = 0; offset < bookings.length; offset += 100) {
    const result = await loadBalances({ supabase, userId, practitionerId, ids: bookings.slice(offset, offset + 100).map(b => b.id).join(',') })
    if (result.status !== 200) { financeStatus = 'unavailable'; break }
    Object.assign(balances, result.body.balances)
  }
  const syncJobs = {}
  const bookingIds = bookings.map(b => b.id)
  for (let offset = 0; offset < bookingIds.length; offset += 100) {
    const batch = bookingIds.slice(offset, offset + 100)
    const jobs = await supabase.from('rdv_calendar_sync_jobs')
      .select('booking_id, status, last_error_code, attempt_count, updated_at')
      .in('booking_id', batch).in('status', ['pending', 'running', 'retry', 'review'])
      .order('created_at', { ascending: false })
    if (jobs.error) return fail(503, 'sync_jobs_unavailable')
    for (const job of jobs.data || []) {
      if (!syncJobs[job.booking_id]) syncJobs[job.booking_id] = { status: job.status, error: job.last_error_code, attempts: job.attempt_count, updated_at: job.updated_at }
    }
  }

  // Resolve modes from the client's saved choice where available.
  // Do not treat a multi-choice service or an unrelated Google event as proof.
  const requestsByBooking = new Map()
  const holdsByBooking = new Map()
  for (let offset = 0; offset < bookingIds.length; offset += 100) {
    const batch = bookingIds.slice(offset, offset + 100)
    const [requests, holds] = await Promise.all([
      supabase.from('booking_requests').select('confirmed_booking_id, requested_modality').in('confirmed_booking_id', batch),
      supabase.from('rdv_booking_holds').select('converted_booking_id, selected_modality').in('converted_booking_id', batch),
    ])
    if (requests.error || holds.error) return fail(503, 'agenda_modality_unavailable')
    for (const request of requests.data || []) {
      const values = requestsByBooking.get(request.confirmed_booking_id) || []
      values.push(request.requested_modality)
      requestsByBooking.set(request.confirmed_booking_id, values)
    }
    for (const hold of holds.data || []) {
      const values = holdsByBooking.get(hold.converted_booking_id) || []
      values.push(hold.selected_modality)
      holdsByBooking.set(hold.converted_booking_id, values)
    }
  }
  const serviceModalities = new Map()
  const serviceIds = [...new Set(bookings.map(booking => booking.service_id).filter(Boolean))]
  for (let offset = 0; offset < serviceIds.length; offset += 100) {
    const services = await supabase.from('booking_services')
      .select('id, modality').in('id', serviceIds.slice(offset, offset + 100))
    if (services.error) return fail(503, 'agenda_modality_unavailable')
    for (const service of services.data || []) serviceModalities.set(service.id, service.modality || [])
  }
  const chosenModalities = Object.fromEntries(bookings.map(booking => [
    booking.id,
    resolveAgendaModality({
      requests: requestsByBooking.get(booking.id) || [],
      holds: holdsByBooking.get(booking.id) || [],
      // Choix saisi par le secrétariat sur un rendez-vous manuel.
      booked: booking.booking_source === 'manual' && booking.modality ? [booking.modality] : [],
      serviceModalities: serviceModalities.get(booking.service_id) || [],
    }),
  ]))

  const google = await loadGoogle({ supabase, practitionerId, ...range })
  const linkedIds = new Set(bookings.map(b => b.google_event_id).filter(Boolean))
  // Search links independently of date/status filters: a moved/cancelled booking
  // must not reappear as an unrelated Google-only event.
  if (google.status === 'ready') {
    const ids = [...new Set(google.events.map(e => e.id).filter(Boolean))]
    for (let offset = 0; offset < ids.length; offset += 100) {
      const batch = ids.slice(offset, offset + 100)
      const links = await supabase.from('bookings').select('google_event_id').eq('practitioner_id', practitionerId).in('google_event_id', batch)
      if (links.error) return fail(503, 'calendar_links_unavailable')
      for (const link of links.data || []) linkedIds.add(link.google_event_id)
    }
  }
  // Les événements provisoires des demandes de virement (holds en
  // payment_pending avec un google_event_id) ne sont pas listés ici : ils
  // s'affichent naturellement dans les events Google (couleur jaune banane).
  // Aucun doublon n'est possible puisque confirm/cancel PATCHent ou suppriment
  // le MÊME événement.
  // Créneaux déjà proposés par lien personnel, encore ouverts : affichés avec
  // un avertissement pour ne pas proposer deux fois la même heure.
  let offers
  try {
    offers = await supabase.from('booking_slot_offers')
      .select('id, starts_at, ends_at, expires_at, customer_first_name, customer_phone, created_at')
      .eq('practitioner_id', practitionerId).eq('status', 'open')
      .gt('expires_at', new Date().toISOString())
      .lt('starts_at', range.end).gt('ends_at', range.start).limit(200)
  } catch { offers = { error: true } } // affichage facultatif : jamais bloquant
  // Les réservations par virement non validées ne sont pas des écritures de caisse.
  let bankPending
  try {
    bankPending = await supabase.from('rdv_bank_booking_requests')
      .select('id,transfer_reference,amount_cents,hold:rdv_booking_holds!inner(practitioner_id,status,expires_at,starts_at,ends_at,customer_first_name,customer_last_name,customer_phone,selected_modality,service_id,google_event_id)')
      .eq('status','pending').eq('hold.practitioner_id',practitionerId).eq('hold.status','payment_pending')
      .gt('hold.expires_at',new Date().toISOString()).lt('hold.starts_at',range.end).gt('hold.ends_at',range.start).limit(500)
  } catch { bankPending={error:true} }
  // Prestations proposables lors d'un changement de prestation (agenda).
  let practitionerServices = []
  try {
    const list = await supabase.from('booking_services').select('id, title, duration_min, price_cents, is_active')
      .eq('practitioner_id', practitionerId).order('sort_order')
    if (!list.error) practitionerServices = (list.data || []).filter(service => service.is_active !== false)
      .map(({ id, title, duration_min, price_cents }) => ({ id, title, duration_min, price_cents }))
  } catch { practitionerServices = [] }
  // Pas de doublon : masque l'événement Google provisoire quand il est déjà
  // listé par bankPendingAgendaEvents (plus riche : référence, montant).
  if (!bankPending.error) {
    for (const row of bankPending.data || []) {
      if (row.hold?.google_event_id) linkedIds.add(row.hold.google_event_id)
    }
  }
  return { status: 200, body: {
    services: practitionerServices,
    ...range, timezone: 'Europe/Paris', sources: { mediumia: 'ready', finance: financeStatus, google: google.status, offers: offers.error ? 'unavailable' : 'ready', bank: bankPending.error ? 'unavailable' : 'ready' },
    events: [
      ...mergeAgendaEvents({ bookings, balances: financeStatus === 'ready' ? balances : {}, syncJobs, chosenModalities, googleEvents: google.status === 'ready' ? google.events : [], linkedIds, calendarId: google.calendarId }),
      ...(offers.error ? [] : offerAgendaEvents(offers.data || [])),
      ...(bankPending.error ? [] : bankPendingAgendaEvents(bankPending.data || [])),
    ],
  } }
}
