// Secrétariat : création manuelle d'un rendez-vous (pris au téléphone…).
// Les garde-fous durs (chevauchement RDV / paiement / créneau proposé,
// doublon, idempotence) sont en base dans rdv_admin_create_manual_booking.
// Ici : règles d'horaires et Google Agenda, forçables par le propriétaire,
// puis création de l'événement Google. Aucun e-mail n'est envoyé.
import { checkSlotAvailability, loadAvailabilityData, loadGoogleBusy, parisDayBounds } from './rdvAvailability.js'
import { parseParisWallTime } from './rdvAgendaOperations.js'
import { syncBookingToGoogleCalendar } from './googleCalendarEvents.js'
import { CABINET_LOCATION, isCabinetAppointment } from './cabinetAddress.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY_RE = /^[A-Za-z0-9_.:-]{8,160}$/
const FORCEABLE = new Set(['outside_availability', 'exception_closed', 'max_per_day', 'min_advance', 'outside_horizon', 'google_busy'])
const HARD_DB_ERRORS = new Set(['booking_busy', 'payment_busy', 'slot_offered', 'duplicate_booking', 'idempotency_conflict'])

function result(status, body) { return { status, body } }
function iso(ms) { return new Date(ms).toISOString() }

export async function createManualBooking({ supabase, userId, input, now = new Date(), fetchImpl = fetch, syncBooking = syncBookingToGoogleCalendar, loadAvailability = loadAvailabilityData, loadBusy = loadGoogleBusy }) {
  const practitionerId = String(input?.practitioner_id || '')
  const serviceId = String(input?.service_id || '')
  const key = String(input?.idempotency_key || '')
  if (!UUID_RE.test(practitionerId) || !UUID_RE.test(serviceId) || !KEY_RE.test(key)) return result(400, { error: 'invalid_request' })
  const local = parseParisWallTime(input?.starts_at_local)
  if (!local) return result(400, { error: 'invalid_paris_local_time' })

  // Propriété vérifiée avant toute lecture Google.
  const { data: practitioner, error: pErr } = await supabase.from('booking_practitioners')
    .select('id, slug, owner_id, timezone, buffer_before_min, buffer_after_min, max_per_day, min_advance_hours, booking_horizon_days')
    .eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (pErr) return result(503, { error: 'practitioner_unavailable' })
  if (!practitioner) return result(403, { error: 'forbidden' })
  const { data: service, error: sErr } = await supabase.from('booking_services')
    .select('id, title, duration_min').eq('id', serviceId).eq('practitioner_id', practitionerId).maybeSingle()
  if (sErr) return result(503, { error: 'service_unavailable' })
  const durationMin = Number(service?.duration_min)
  if (!service || !Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600) return result(422, { error: 'service_not_found' })

  const startsAt = local.toUTC().toJSDate().toISOString()
  const force = input?.force === true

  // Un rejeu (même clé) ne refait pas les contrôles : la base renvoie le résultat enregistré.
  const { data: prior } = await supabase.from('rdv_manual_booking_actions')
    .select('booking_id').eq('actor_id', userId).eq('idempotency_key', key).maybeSingle()

  if (!prior) {
    const date = local.toISODate()
    const bounds = parisDayBounds(date)
    let availability
    try {
      availability = await loadAvailability({ db: supabase, practitionerId, fromDate: date, toDate: date, now })
    } catch {
      return result(503, { error: 'availability_unavailable' })
    }
    const google = await loadBusy({
      db: supabase, practitionerId,
      timeMin: new Date(bounds.start).toISOString(), timeMax: new Date(bounds.end).toISOString(), fetchImpl,
    })
    if (!google.ok) return result(503, { error: 'google_calendar_unavailable' })
    const time = local.toFormat('HH:mm')
    const slot = checkSlotAvailability({ date, time, practitioner, durationMin, ...availability, googleBusy: google.busy, now })
    if (!slot.free || iso(slot.start) !== startsAt) {
      if (!force || !FORCEABLE.has(slot.reason)) {
        return result(409, { error: slot.reason || 'slot_unavailable', forceable: FORCEABLE.has(slot.reason) })
      }
      // Forcé : on ne passe outre que les règles du praticien et Google.
      const strict = checkSlotAvailability({
        date, time, practitioner: { ...practitioner, max_per_day: null }, durationMin,
        ...availability, googleBusy: [], now, urgent: true,
      })
      if (!strict.free && !FORCEABLE.has(strict.reason)) return result(409, { error: strict.reason || 'slot_unavailable', forceable: false })
    }
  }

  const saved = await supabase.rpc('rdv_admin_create_manual_booking', {
    p_owner_id: userId, p_practitioner_id: practitionerId, p_service_id: serviceId, p_starts_at: startsAt,
    p_first_name: String(input?.first_name || ''), p_last_name: String(input?.last_name || ''),
    p_email: String(input?.email || ''), p_phone: String(input?.phone || ''),
    p_message: String(input?.message || ''), p_modality: String(input?.modality || ''),
    p_video_channel: String(input?.video_channel || ''), p_idempotency_key: key,
    p_note: String(input?.note || ''),
  })
  if (saved.error) return result(503, { error: 'manual_booking_unavailable' })
  if (!saved.data?.ok) {
    const code = saved.data?.error || 'manual_booking_failed'
    return result(HARD_DB_ERRORS.has(code) ? 409 : code === 'forbidden' ? 403 : 422, { error: code })
  }

  const google_sync = await syncManualBookingGoogle({ supabase, bookingId: saved.data.booking_id, service, practitioner, syncBooking })
  return result(200, { ...saved.data, google_sync })
}

async function syncManualBookingGoogle({ supabase, bookingId, service, practitioner, syncBooking }) {
  const { data: booking } = await supabase.from('bookings').select(`
    id, practitioner_id, status, starts_at, ends_at, timezone, customer_first_name, customer_last_name,
    customer_email, customer_phone, customer_message, modality, video_channel, google_event_id
  `).eq('id', bookingId).maybeSingle()
  if (!booking || booking.status !== 'confirmed') return 'skipped'
  const name = booking.customer_first_name + ' ' + booking.customer_last_name
  try {
    const out = await syncBooking({
      supabase, practitionerId: booking.practitioner_id, bookingId: booking.id,
      currentGoogleEventId: booking.google_event_id,
      event: {
        title: (service?.title || 'Prestation MediumIA') + ' — ' + name,
        startsAt: booking.starts_at, endsAt: booking.ends_at,
        timezone: practitioner?.timezone || booking.timezone || 'Europe/Paris',
        customerMessage: booking.customer_message,
        location: isCabinetAppointment({ practitionerSlug: practitioner?.slug, modality: booking.modality }) ? CABINET_LOCATION : undefined,
        description: ['MediumIA Rendez-vous', '', 'Rendez-vous saisi par le secrétariat',
          'Client : ' + name, 'Email : ' + booking.customer_email,
          ...(booking.customer_phone ? ['Téléphone : ' + booking.customer_phone] : []),
          ...(booking.modality === 'video' ? ['Visio : ' + (booking.video_channel || 'canal à confirmer')] : []),
          'Identifiant MediumIA : ' + booking.id].join('\n'),
      },
    })
    return out?.status === 'synced' || out?.status === 'already_synced' ? 'synced' : (out?.status || 'failed')
  } catch {
    return 'failed'
  }
}
