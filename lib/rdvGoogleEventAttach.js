// Secrétariat : rattacher un événement Google Agenda existant à un rendez-vous
// MediumIA. L'événement Google n'est jamais modifié ; seul son identifiant est
// enregistré (RPC rdv_admin_attach_google_event, garde-fous en base).
import { listAgendaGoogleEvents } from './googleCalendarEvents.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY_RE = /^[A-Za-z0-9_.:-]{8,160}$/
const EVENT_RE = /^[A-Za-z0-9_-]{5,1024}$/
const CONFLICTS = new Set(['booking_already_linked', 'booking_changed', 'google_event_already_linked', 'google_sync_pending', 'idempotency_conflict', 'booking_not_attachable', 'provisional_event_not_attachable'])

function result(status, body) { return { status, body } }
const DAY = 24 * 3600_000

function eventTimes(event) {
  const start = Date.parse(event?.start?.dateTime || '')
  const end = Date.parse(event?.end?.dateTime || '')
  return Number.isFinite(start) && Number.isFinite(end) ? { start, end } : null
}

// Événements Google non liés qui chevauchent le rendez-vous (± 1 jour de recherche).
export async function listAttachableGoogleEvents({ supabase, userId, input, list = listAgendaGoogleEvents }) {
  const bookingId = String(input?.booking_id || '')
  if (!UUID_RE.test(bookingId)) return result(400, { error: 'invalid_request' })
  const booking = await loadOwnedBooking(supabase, userId, bookingId)
  if (booking.error) return result(503, { error: 'booking_unavailable' })
  if (!booking.data) return result(404, { error: 'booking_not_found' })
  const b = booking.data
  const start = Date.parse(b.starts_at); const end = Date.parse(b.ends_at)
  const google = await list({ supabase, practitionerId: b.practitioner_id, start: new Date(start - DAY).toISOString(), end: new Date(end + DAY).toISOString() })
  if (google.status !== 'ready') return result(503, { error: 'google_calendar_unavailable', google: google.status })
  const ids = google.events.map(e => e.id).filter(Boolean)
  const linked = new Set()
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('bookings').select('google_event_id').in('google_event_id', ids.slice(i, i + 100))
    if (error) return result(503, { error: 'calendar_links_unavailable' })
    for (const row of data || []) linked.add(row.google_event_id)
  }
  const candidates = google.events
    .filter(e => e.id && e.status !== 'cancelled' && !linked.has(e.id) && !String(e.id).startsWith('mdiabk'))
    .map(e => ({ e, t: eventTimes(e) }))
    .filter(({ t }) => t && t.start < end && t.end > start)
    .map(({ e, t }) => ({ id: e.id, title: e.summary || 'Événement Google', start: new Date(t.start).toISOString(), end: new Date(t.end).toISOString(), exact: t.start === start && t.end === end }))
    .sort((a, b2) => Number(b2.exact) - Number(a.exact) || a.start.localeCompare(b2.start))
  return result(200, { booking_id: b.id, linked: Boolean(b.google_event_id), candidates })
}

export async function attachGoogleEvent({ supabase, userId, input, list = listAgendaGoogleEvents }) {
  const bookingId = String(input?.booking_id || '')
  const eventId = String(input?.google_event_id || '').trim()
  const key = String(input?.idempotency_key || '')
  if (!UUID_RE.test(bookingId) || !KEY_RE.test(key) || typeof input?.expected_updated_at !== 'string') return result(400, { error: 'invalid_request' })
  if (!EVENT_RE.test(eventId)) return result(400, { error: 'invalid_google_event_id' })
  if (eventId.startsWith('mdiabk')) return result(409, { error: 'provisional_event_not_attachable' })

  // Propriété vérifiée avant toute lecture Google.
  const booking = await loadOwnedBooking(supabase, userId, bookingId)
  if (booking.error) return result(503, { error: 'booking_unavailable' })
  if (!booking.data) return result(404, { error: 'booking_not_found' })
  const b = booking.data
  const force = input?.force === true

  // Rejeu : la base renvoie le résultat enregistré, sans relire Google.
  const { data: prior } = await supabase.from('rdv_google_event_links')
    .select('booking_id').eq('actor_id', userId).eq('idempotency_key', key).maybeSingle()
  if (!prior) {
    const start = Date.parse(b.starts_at); const end = Date.parse(b.ends_at)
    const google = await list({ supabase, practitionerId: b.practitioner_id, start: new Date(start - DAY).toISOString(), end: new Date(end + DAY).toISOString() })
    if (google.status !== 'ready') return result(503, { error: 'google_calendar_unavailable' })
    const event = google.events.find(e => e.id === eventId)
    if (!event || event.status === 'cancelled') return result(404, { error: 'google_event_not_found' })
    const t = eventTimes(event)
    if (!t) return result(409, { error: 'google_event_all_day', forceable: false })
    if (t.start !== start || t.end !== end) {
      if (!(t.start < end && t.end > start)) return result(409, { error: 'google_event_not_overlapping', forceable: false })
      if (!force) return result(409, { error: 'google_time_mismatch', forceable: true, google_start: new Date(t.start).toISOString(), google_end: new Date(t.end).toISOString() })
    }
  }

  // Un règlement déjà saisi pour cet événement ne suivrait pas le rendez-vous :
  // le client pourrait être relancé pour une séance payée.
  if (!prior) {
    const paid = await supabase.from('rdv_financial_entries').select('id')
      .eq('practitioner_id', b.practitioner_id).eq('external_booking_ref', `google-calendar:${eventId}`).limit(1)
    if (paid.error) return result(503, { error: 'finance_lookup_error' })
    if (paid.data?.length) return result(409, { error: 'google_event_has_payment' })
  }

  const saved = await supabase.rpc('rdv_admin_attach_google_event', {
    p_owner_id: userId, p_booking_id: b.id, p_expected_updated_at: input.expected_updated_at,
    p_google_event_id: eventId, p_idempotency_key: key, p_forced_time_mismatch: force,
  })
  if (saved.error) return result(503, { error: 'attach_unavailable' })
  if (!saved.data?.ok) {
    const code = saved.data?.error || 'attach_failed'
    return result(CONFLICTS.has(code) ? 409 : code === 'forbidden' ? 403 : 422, { error: code })
  }
  return result(200, saved.data)
}

function loadOwnedBooking(supabase, userId, bookingId) {
  return supabase.from('bookings').select(`
    id, practitioner_id, starts_at, ends_at, updated_at, status, booking_source, google_event_id,
    practitioner:booking_practitioners!inner(id, owner_id)
  `).eq('id', bookingId).eq('practitioner.owner_id', userId).maybeSingle()
}
