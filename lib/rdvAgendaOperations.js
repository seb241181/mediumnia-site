import { DateTime } from 'luxon'
import process from 'node:process'
import { checkSlotAvailability, loadAvailabilityData, loadGoogleBusy, parisDayBounds } from './rdvAvailability.js'
import { moveBookingGoogleEvent } from './googleCalendarEvents.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const KEY_RE = /^[A-Za-z0-9_.:-]{8,160}$/
const TZ = 'Europe/Paris'
// Rendez-vous modifiables depuis l'agenda : réservations MediumIA et saisies du secrétariat.
const EDITABLE_SOURCES = new Set(['mediumia', 'manual'])
const FORCEABLE_REASONS = new Set(['outside_availability', 'exception_closed', 'max_per_day', 'min_advance', 'outside_horizon', 'google_busy'])
const TEST_SUPABASE_REF = 'wnbwhnqiulsdjcvkuwos'
const TEST_VERCEL_PROJECT_ID = 'prj_nN2EVd745rBErLSi8PPo9qz6Lu5l'
const TEST_INTERFACE_EMAIL_RE = /^qa-interface-[a-z0-9-]+@example\.invalid$/i

export function isAgendaTestSimulationAllowed({ booking, practitioner, env = process.env } = {}) {
  if (env.RDV_AGENDA_TEST_SIMULATION !== 'true'
      || env.VERCEL_ENV !== 'preview'
      || env.VERCEL_PROJECT_ID !== TEST_VERCEL_PROJECT_ID
      || practitioner?.slug !== 'seb-test'
      || !TEST_INTERFACE_EMAIL_RE.test(String(booking?.customer_email || ''))
      || booking?.google_event_id !== null) return false

  try {
    const supabaseUrl = new URL(env.SUPABASE_URL)
    return supabaseUrl.protocol === 'https:' && supabaseUrl.hostname === `${TEST_SUPABASE_REF}.supabase.co`
  } catch {
    return false
  }
}

export function parseParisWallTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const parsed = DateTime.fromFormat(value, "yyyy-MM-dd'T'HH:mm", { zone: TZ, setZone: true })
  if (!parsed.isValid || parsed.toFormat("yyyy-MM-dd'T'HH:mm") !== value || parsed.getPossibleOffsets().length !== 1) return null
  return parsed
}

function result(status, body) { return { status, body } }
function iso(milliseconds) { return new Date(milliseconds).toISOString() }

async function getOwnedBooking(db, userId, bookingId) {
  return db.from('bookings').select(`
    id, practitioner_id, service_id, starts_at, ends_at, updated_at, status, customer_email,
    booking_source, google_event_id,
    service:booking_services!inner(id, duration_min),
    practitioner:booking_practitioners!inner(id, slug, owner_id, buffer_before_min, buffer_after_min, max_per_day, min_advance_hours, booking_horizon_days)
  `).eq('id', bookingId).eq('practitioner.owner_id', userId).maybeSingle()
}

async function findRescheduleReplay(db, userId, bookingId, key, startsAt) {
  const found = await db.from('rdv_booking_action_history')
    .select('id, booking_id, next_starts_at, next_ends_at, result')
    .eq('actor_id', userId).eq('idempotency_key', key).maybeSingle()
  if (found.error) return { error: true }
  if (!found.data) return { replay: false }
  const row = found.data
  const sameInstant = (left, right) => Number.isFinite(Date.parse(left)) && Date.parse(left) === Date.parse(right)
  if (row.booking_id !== bookingId || !sameInstant(row.next_starts_at, startsAt)) {
    return { conflict: true }
  }
  return { replay: true, row }
}

export { getOwnedBooking as getOwnedAgendaBooking }

// Une nouvelle date a droit à ses propres rappels. Au mieux : un échec ici ne
// remet jamais en cause le déplacement, déjà enregistré.
const HOUR = 3_600_000
export async function renewReminders(supabase, bookingId, startsAt, now = new Date()) {
  const start = Date.parse(startsAt)
  const fresh = { appointment_reminder_sent_at: null, appointment_sms_reminder_sent_at: null }
  // Rappel de solde déjà parti : à plus de quatre jours, il repartira à J-3 avec
  // un lien neuf ; sinon le lien déjà reçu reste valable pour la nouvelle date.
  const deadline = new Date(start - 12 * HOUR).toISOString()
  const balance = start - now.getTime() > 96 * HOUR
    ? { balance_reminder_sent_at: null, balance_reminder_claimed_at: null, balance_reminder_email_id: null, balance_payment_token_hash: null, balance_payment_token_expires_at: null, balance_late_payment_until: null }
    : { balance_payment_token_expires_at: deadline, balance_late_payment_until: deadline }
  try {
    await supabase.from('bookings').update(fresh).eq('id', bookingId).eq('status', 'confirmed')
    await supabase.from('bookings').update(balance).eq('id', bookingId).eq('status', 'confirmed')
      .is('balance_paid_at', null).not('balance_reminder_sent_at', 'is', null)
  } catch {
    console.error('[rdv-agenda] rappels non renouvelés après un déplacement')
  }
}

export async function rescheduleAgendaBooking({ supabase, userId, input, now = new Date(), fetchImpl = fetch, env = process.env }) {
  const bookingId = String(input?.booking_id || '')
  const key = String(input?.idempotency_key || '')
  if (!UUID_RE.test(bookingId) || !KEY_RE.test(key) || typeof input?.expected_updated_at !== 'string') return result(400, { error: 'invalid_request' })
  const targetLocal = parseParisWallTime(input.starts_at_local)
  if (!targetLocal) return result(400, { error: 'invalid_paris_local_time' })

  const lookup = await getOwnedBooking(supabase, userId, bookingId)
  if (lookup.error) return result(503, { error: 'booking_unavailable' })
  const booking = lookup.data
  if (!booking) return result(409, { error: 'booking_not_movable' })
  const startsAt = targetLocal.toUTC().toJSDate().toISOString()

  // A retry can arrive after PostgreSQL committed but its HTTP response was lost.
  // Resolve the owner's durable idempotency record before comparing the stale version
  // or recalculating availability, which may now describe a different slot state.
  const replay = await findRescheduleReplay(supabase, userId, booking.id, key, startsAt)
  if (replay.error) return result(503, { error: 'reschedule_unavailable' })
  if (replay.conflict) return result(409, { error: 'idempotency_conflict' })
  if (replay.replay) {
    const saved = replay.row.result || {}
    let sync = saved.google_sync || 'not_required'
    if (sync === 'pending') {
      const job = await processRdvCalendarSyncJob({
        supabase, userId, bookingId: booking.id,
        idempotencyKey: `rdv.google.update:${replay.row.id}`, fetchImpl,
      })
      sync = job.body?.status || 'retry'
    }
    return result(200, { ...saved, idempotent: true, google_sync: sync })
  }
  if (booking.status !== 'confirmed' || !EDITABLE_SOURCES.has(booking.booking_source)) return result(409, { error: 'booking_not_movable' })

  const practitioner = booking.practitioner
  const durationMin = Number(booking.service?.duration_min)
  if (!practitioner || !Number.isInteger(durationMin) || durationMin < 1 || durationMin > 600) return result(503, { error: 'booking_configuration_unavailable' })
  const targetEnd = targetLocal.plus({ minutes: durationMin })
  if (!targetEnd.isValid || targetEnd.toISODate() !== targetLocal.toISODate()) return result(400, { error: 'invalid_target_duration' })
  const endsAt = targetEnd.toUTC().toJSDate().toISOString()
  if (booking.updated_at !== input.expected_updated_at) return result(409, { error: 'booking_changed' })

  const date = targetLocal.toISODate()
  const dayStart = parisDayBounds(date).start
  const dayEnd = parisDayBounds(date).end

  let availability
  try {
    availability = await loadAvailabilityData({ db: supabase, practitionerId: booking.practitioner_id, fromDate: date, toDate: date, now, excludeBookingId: booking.id })
  } catch {
    return result(503, { error: 'availability_unavailable' })
  }
  let googleBusy = []
  if (!isAgendaTestSimulationAllowed({ booking, practitioner, env })) {
    const google = await loadGoogleBusy({
      db: supabase, practitionerId: booking.practitioner_id,
      timeMin: new Date(dayStart).toISOString(), timeMax: new Date(dayEnd).toISOString(),
      excludeGoogleEventId: booking.google_event_id || null, fetchImpl,
    })
    if (!google.ok) return result(503, { error: 'google_calendar_unavailable' })
    googleBusy = google.busy
  }
  const time = targetLocal.toFormat('HH:mm')
  const slot = checkSlotAvailability({ date, time, practitioner, durationMin, ...availability, googleBusy, now })
  const force = input?.force === true
  if (iso(slot.start) !== startsAt || iso(slot.end) !== endsAt) return result(409, { error: 'slot_unavailable' })
  if (!slot.free) {
    // Le propriétaire peut passer outre ses propres règles (horaires, jour
    // fermé, journée pleine, délai, événement Google personnel), jamais un
    // autre rendez-vous, un paiement en cours ou un créneau déjà proposé.
    if (!force || !FORCEABLE_REASONS.has(slot.reason)) {
      return result(409, { error: slot.reason || 'slot_unavailable', forceable: FORCEABLE_REASONS.has(slot.reason) })
    }
    const strict = checkSlotAvailability({
      date, time, practitioner: { ...practitioner, max_per_day: null }, durationMin,
      ...availability, googleBusy: [], now, urgent: true,
    })
    if (!strict.free) return result(409, { error: strict.reason || 'slot_unavailable', forceable: false })
  }

  const saved = await supabase.rpc('rdv_admin_reschedule_booking', {
    p_owner_id: userId, p_booking_id: booking.id, p_expected_updated_at: input.expected_updated_at,
    p_starts_at: startsAt, p_ends_at: endsAt, p_idempotency_key: key,
    ...(force ? { p_force: true } : {}),
  })
  if (saved.error) return result(503, { error: 'reschedule_unavailable' })
  if (!saved.data?.ok) {
    const status = ['booking_changed', 'booking_busy', 'payment_busy', 'google_sync_pending', 'slot_unavailable'].includes(saved.data?.error) ? 409 : 422
    const forceable = !force && ['outside_availability', 'exception_closed', 'daily_limit_reached', 'outside_booking_horizon'].includes(saved.data?.error)
    return result(status, forceable ? { ...saved.data, forceable } : saved.data)
  }

  await renewReminders(supabase, booking.id, startsAt, now)

  let sync = saved.data.google_sync || 'not_required'
  if (sync === 'pending') {
    const job = await processRdvCalendarSyncJob({ supabase, userId, bookingId: booking.id, fetchImpl })
    sync = job.body?.status || 'retry'
  }
  return result(200, { ...saved.data, google_sync: sync })
}

export async function processRdvCalendarSyncJob({ supabase, userId, bookingId, idempotencyKey, fetchImpl = fetch, moveEvent = moveBookingGoogleEvent, now = new Date() }) {
  if (!UUID_RE.test(String(bookingId || ''))) return result(400, { error: 'invalid_booking' })
  let query = supabase.from('rdv_calendar_sync_jobs').select('*').eq('booking_id', bookingId).order('created_at', { ascending: false }).limit(1)
  if (idempotencyKey) query = query.eq('idempotency_key', idempotencyKey)
  const found = await query.maybeSingle()
  if (found.error || !found.data) return result(404, { error: 'sync_job_not_found' })
  const job = found.data
  if (job.status === 'synced' || job.status === 'superseded') return result(200, { status: job.status })
  if (job.status === 'review') return result(409, { status: 'review', error: job.last_error_code })
  if (job.status === 'running' && now.getTime() - new Date(job.claimed_at).getTime() < 120_000) return result(202, { status: 'running' })

  const claimTime = now.toISOString()
  let claim = supabase.from('rdv_calendar_sync_jobs').update({
    status: 'running', claimed_at: claimTime, attempt_count: Number(job.attempt_count || 0) + 1,
    updated_at: claimTime, last_error_code: null,
  }).eq('id', job.id)
  if (job.status === 'running') claim = claim.eq('claimed_at', job.claimed_at)
  else claim = claim.eq('status', job.status)
  const claimed = await claim.select('*').maybeSingle()
  if (claimed.error || !claimed.data) return result(202, { status: 'running' })

  const bookingResult = await getOwnedBooking(supabase, userId, bookingId)
  const booking = bookingResult.data
  if (bookingResult.error || !booking) return finishJob(supabase, claimed.data, 'review', 'booking_unavailable', now)
  if (booking.status !== 'confirmed' || !EDITABLE_SOURCES.has(booking.booking_source)) return finishJob(supabase, claimed.data, 'superseded', 'booking_no_longer_confirmed', now)
  if (booking.starts_at !== job.target_starts_at || booking.ends_at !== job.target_ends_at) return finishJob(supabase, claimed.data, 'superseded', null, now)

  const moved = await moveEvent({
    supabase, practitionerId: job.practitioner_id, googleEventId: job.google_event_id,
    previous: { starts_at: job.previous_starts_at, ends_at: job.previous_ends_at },
    target: { starts_at: job.target_starts_at, ends_at: job.target_ends_at }, fetchImpl,
  })
  const status = moved.status === 'done' ? 'synced' : moved.status === 'manual_review' || claimed.data.attempt_count >= 8 ? 'review' : 'retry'
  return finishJob(supabase, claimed.data, status, moved.reason || null, now)
}

async function finishJob(supabase, job, status, errorCode, now) {
  const patch = {
    status, last_error_code: errorCode, updated_at: now.toISOString(),
    completed_at: ['synced', 'superseded'].includes(status) ? now.toISOString() : null,
  }
  const update = await supabase.from('rdv_calendar_sync_jobs').update(patch)
    .eq('id', job.id).eq('status', 'running').eq('claimed_at', job.claimed_at).select('status').maybeSingle()
  if (update.error || !update.data) return result(503, { status: 'retry', error: 'outbox_update_unavailable' })
  return result(status === 'synced' ? 200 : status === 'superseded' ? 200 : 503, { status, error: errorCode })
}

export async function getAgendaBookingHistory({ supabase, userId, bookingId }) {
  if (!UUID_RE.test(String(bookingId || ''))) return result(400, { error: 'invalid_booking' })
  const owned = await getOwnedBooking(supabase, userId, bookingId)
  if (owned.error) return result(503, { error: 'booking_unavailable' })
  if (!owned.data) return result(404, { error: 'booking_not_found' })
  const [moves, cancellations, noShows] = await Promise.all([
    supabase.from('rdv_booking_action_history').select('id, operation, previous_starts_at, previous_ends_at, next_starts_at, next_ends_at, result, created_at, idempotency_key')
      .eq('booking_id', bookingId).order('created_at', { ascending: false }).limit(50),
    supabase.from('lumia_action_intents').select('id, status, execution_result, created_at, executed_at')
      .eq('owner_id', userId).eq('target_source', 'mediumia_booking').eq('target_id', bookingId)
      .eq('action_type', 'mediumia.booking.cancel').order('created_at', { ascending: false }).limit(20),
    supabase.from('rdv_booking_no_show_events').select('id, booking_id, occurred_at, retained_cents')
      .eq('booking_id', bookingId).limit(1),
  ])
  if (moves.error || cancellations.error || noShows.error) return result(503, { error: 'history_unavailable' })
  const history = [
    ...(moves.data || []).map(({ idempotency_key: key, ...row }) => ({ ...row, kind: 'reschedule', source: 'agenda', by_client: String(key || '').startsWith('client-move:') })),
    ...(cancellations.data || []).map(row => ({ ...row, occurred_at: row.executed_at || row.created_at, kind: 'cancel', source: 'lumia' })),
    ...(noShows.data || []).map(row => ({ ...row, created_at: row.occurred_at, kind: 'no_show', source: 'agenda' })),
  ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
  return result(200, { history })
}

// Changement de prestation d'un rendez-vous confirmé, par le propriétaire.
// La durée ne change jamais : la nouvelle prestation doit avoir la même durée.
// Le prix du rendez-vous devient celui de la nouvelle prestation ; les
// règlements déjà encaissés restent, seul le reste à payer est recalculé.
// Aucun e-mail au client. Le titre Google est mis à jour s'il n'a pas été
// modifié à la main.
export async function changeAgendaBookingService({ supabase, userId, input, fetchImpl = fetch, renameGoogle }) {
  const bookingId = String(input?.booking_id || '')
  const serviceId = String(input?.service_id || '')
  if (!UUID_RE.test(bookingId) || !UUID_RE.test(serviceId) || typeof input?.expected_updated_at !== 'string') return result(400, { error: 'invalid_request' })
  const lookup = await supabase.from('bookings').select(`
    id, practitioner_id, service_id, starts_at, ends_at, updated_at, status, booking_source, booked_price_cents, google_event_id,
    customer_first_name, customer_last_name,
    service:booking_services!inner(id, title),
    practitioner:booking_practitioners!inner(id, owner_id)
  `).eq('id', bookingId).eq('practitioner.owner_id', userId).maybeSingle()
  if (lookup.error) return result(503, { error: 'booking_unavailable' })
  const booking = lookup.data
  if (!booking || booking.status !== 'confirmed' || !EDITABLE_SOURCES.has(booking.booking_source)) return result(409, { error: 'booking_not_movable' })
  if (booking.updated_at !== input.expected_updated_at) return result(409, { error: 'booking_changed' })
  if (booking.service_id === serviceId) return result(409, { error: 'same_service' })

  const next = await supabase.from('booking_services').select('id, title, duration_min, price_cents, is_active, practitioner_id')
    .eq('id', serviceId).eq('practitioner_id', booking.practitioner_id).maybeSingle()
  if (next.error) return result(503, { error: 'service_unavailable' })
  if (!next.data || next.data.is_active === false) return result(409, { error: 'service_not_available' })
  const bookedMinutes = Math.round((Date.parse(booking.ends_at) - Date.parse(booking.starts_at)) / 60000)
  if (Number(next.data.duration_min) !== bookedMinutes) return result(409, { error: 'service_duration_mismatch' })
  if (!Number.isInteger(next.data.price_cents) || next.data.price_cents <= 0) return result(409, { error: 'service_price_missing' })

  // Un paiement PayPal du solde en cours garde l'ancien montant : on attend.
  const balance = await supabase.from('rdv_balance_payments').select('status').eq('booking_id', booking.id)
  if (balance.error) return result(503, { error: 'payment_lookup_unavailable' })
  if ((balance.data || []).some(row => ['order_pending', 'capture_in_progress'].includes(row.status))) return result(409, { error: 'payment_busy' })

  const saved = await supabase.from('bookings')
    .update({ service_id: next.data.id, booked_price_cents: next.data.price_cents })
    .eq('id', booking.id).eq('status', 'confirmed').eq('updated_at', input.expected_updated_at)
    .select('id, updated_at').maybeSingle()
  if (saved.error) return result(503, { error: 'service_change_unavailable' })
  if (!saved.data) return result(409, { error: 'booking_changed' })

  let googleTitle = 'not_linked'
  if (booking.google_event_id) {
    const rename = renameGoogle || (await import('./googleCalendarEvents.js')).renameBookingGoogleEvent
    const renamed = await rename({
      supabase, practitionerId: booking.practitioner_id, googleEventId: booking.google_event_id,
      previousTitle: booking.service?.title, nextTitle: next.data.title, fetchImpl,
    })
    googleTitle = renamed.status
  }
  return result(200, {
    ok: true, booking_id: booking.id, updated_at: saved.data.updated_at,
    service_title: next.data.title, previous_price_cents: booking.booked_price_cents, price_cents: next.data.price_cents,
    google_title: googleTitle,
  })
}
