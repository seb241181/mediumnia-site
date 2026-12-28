// « Changer la date » : la personne déplace elle-même son rendez-vous depuis le
// lien personnel reçu par e-mail. Le déplacement passe par le même moteur que
// l'agenda du secrétariat (créneau, agenda Google, paiements en cours, places
// déjà proposées) : jamais de créneau forcé, jamais de montant modifié.
import { DateTime } from 'luxon'
import { canSelfCancel } from './bookingCancellation.js'
import { cabinetAddressEmailHtml, cabinetAddressEmailText, isCabinetAppointment } from './cabinetAddress.js'
import { productionOwnerEmail } from './mediumiaOwnerEmail.js'
import { processRdvCalendarSyncJob, rescheduleAgendaBooking } from './rdvAgendaOperations.js'
import { titreSansTiret } from './sansTiretsLongs.js'
import { escapeHtml, sendEmail } from './transactionalEmail.js'
import { isVideoOnly, visioContactNote, visioLabel, VISIO_PENDING_NOTE } from './visioChannel.js'

export const CLIENT_MOVE_LIMIT = 2
export const CLIENT_MOVE_MAX_DAYS = 90
export const CLIENT_MOVE_KEY = 'client-move:'
const ZONE = 'Europe/Paris'
const MOVABLE_SOURCES = ['mediumia', 'manual']

const ERRORS = {
  move_too_late: 'La date ne peut plus être changée en ligne à moins de 48 heures du rendez-vous. Contactez directement Sébastien.',
  move_limit: 'Vous avez déjà changé la date deux fois. Pour un nouveau changement, contactez directement Sébastien.',
  move_unavailable: 'La date de ce rendez-vous ne peut pas être changée en ligne. Contactez directement Sébastien.',
  move_too_far: 'Choisissez une date dans les trois mois à venir.',
  same_slot: 'Votre rendez-vous est déjà à cette date.',
  slot_taken: 'Cette place vient d’être prise. Votre rendez-vous n’a pas changé : choisissez une autre date.',
  move_busy: 'Votre rendez-vous est en cours de mise à jour. Il n’a pas changé : réessayez dans quelques minutes.',
  move_unsure: 'Nous n’avons pas pu vérifier le changement. Rechargez cette page : la date affichée sera la bonne.',
  move_failed: 'La date n’a pas pu être changée. Votre rendez-vous reste à la date prévue : réessayez dans un instant.',
}
const refuse = (status, code) => ({ status, body: { error: ERRORS[code], code } })

const BUSY = new Set(['booking_changed', 'payment_busy', 'google_sync_pending'])
const TAKEN = new Set(['slot_unavailable', 'outside_availability', 'exception_closed', 'max_per_day', 'daily_limit_reached', 'min_advance',
  'outside_horizon', 'outside_booking_horizon', 'google_busy', 'booking_busy', 'hold_busy', 'offer_busy'])

async function countClientMoves(supabase, bookingId) {
  const { data, error } = await supabase.from('rdv_booking_action_history')
    .select('id').eq('booking_id', bookingId).like('idempotency_key', `${CLIENT_MOVE_KEY}%`)
  return error ? null : (data || []).length
}

// Ce que la page a le droit de proposer. Un doute : rien n'est proposé, l'annulation reste possible.
export async function clientMoveState(supabase, booking, now = new Date()) {
  const { service, practitioner } = booking
  const none = (code) => ({ allowed: false, code })
  if (booking.status !== 'confirmed' || !MOVABLE_SOURCES.includes(booking.booking_source)
    || !service?.is_active || service.booking_mode !== 'instant'
    || !practitioner?.owner_id || !practitioner.is_active || !practitioner.booking_enabled) return none('move_unavailable')
  if (!canSelfCancel(booking.starts_at, now)) return none('move_too_late')
  const used = await countClientMoves(supabase, booking.id)
  if (used === null) return none('move_unavailable')
  if (used >= CLIENT_MOVE_LIMIT) return none('move_limit')
  return {
    allowed: true,
    used,
    left: CLIENT_MOVE_LIMIT - used,
    practitioner: practitioner.slug,
    service: service.slug,
    horizon_days: Math.min(CLIENT_MOVE_MAX_DAYS, practitioner.booking_horizon_days || CLIENT_MOVE_MAX_DAYS),
  }
}

export async function moveBookingByClient({
  supabase, booking, date, time, manageUrl, now = new Date(),
  reschedule = rescheduleAgendaBooking, syncGoogle = processRdvCalendarSyncJob, send = sendEmail, env,
}) {
  const wall = `${date}T${time}`
  const target = DateTime.fromFormat(wall, "yyyy-MM-dd'T'HH:mm", { zone: ZONE })
  if (!target.isValid || target.toFormat("yyyy-MM-dd'T'HH:mm") !== wall) return refuse(400, 'move_failed')

  const state = await clientMoveState(supabase, booking, now)
  if (target.toMillis() === new Date(booking.starts_at).getTime()) {
    // Second appui après une réponse perdue : le déplacement est déjà fait.
    return state.used > 0 || state.code === 'move_limit'
      ? { status: 200, body: { moved: true, already: true, starts_at: booking.starts_at, email_status: 'already_sent' } }
      : refuse(409, 'same_slot')
  }
  if (!state.allowed) return refuse(409, state.code)
  if (target > DateTime.fromJSDate(now).setZone(ZONE).endOf('day').plus({ days: CLIENT_MOVE_MAX_DAYS })) return refuse(409, 'move_too_far')

  const ownerId = booking.practitioner.owner_id
  const result = await reschedule({
    supabase, userId: ownerId, now,
    input: {
      booking_id: booking.id, expected_updated_at: booking.updated_at, starts_at_local: wall,
      idempotency_key: `${CLIENT_MOVE_KEY}${booking.id}:${state.used + 1}:${target.toFormat('yyyyMMddHHmm')}`,
    },
  })
  if (result.status !== 200) {
    const code = result.body?.error
    if (TAKEN.has(code)) return refuse(409, 'slot_taken')
    if (BUSY.has(code)) return refuse(409, 'move_busy')
    // La base n'a pas répondu : le déplacement a pu être enregistré, on ne l'affirme ni ne le nie.
    return refuse(503, code === 'reschedule_unavailable' ? 'move_unsure' : 'move_failed')
  }

  // Google muet : on réessaie tout de suite, puis la tâche du matin reprend. Sébastien est prévenu.
  let google = result.body.google_sync
  for (let attempt = 0; attempt < 2 && google === 'retry'; attempt += 1) {
    const job = await syncGoogle({ supabase, userId: ownerId, bookingId: booking.id }).catch(() => null)
    google = job?.body?.status || 'retry'
  }
  const calendarOk = ['synced', 'not_required', 'superseded'].includes(google)
  const startsAt = target.toUTC().toISO()
  const key = `${booking.id}/${state.used + 1}`
  const owner = productionOwnerEmail(env)
  const deliver = async (message) => {
    try { return (await send(message)).status } catch { return 'error' }
  }
  const [emailStatus] = await Promise.all([
    booking.customer_email
      ? deliver({ to: booking.customer_email, ...buildClientMoveEmail({ booking, startsAt, manageUrl }), idempotencyKey: `booking-moved-client/${key}` })
      : 'skipped',
    owner
      ? deliver({ to: owner, ...buildOwnerMoveEmail({ booking, startsAt, calendarOk }), idempotencyKey: `booking-moved-owner/${key}` })
      : 'skipped',
  ])
  return { status: 200, body: { moved: true, starts_at: startsAt, email_status: emailStatus, moves_left: state.left - 1 } }
}

// Déplacements dont l'agenda Google n'a pas suivi : repris chaque matin, tant que la séance est à venir.
export async function retryPendingMoves(supabase, { now = new Date(), limit = 10, syncGoogle = processRdvCalendarSyncJob } = {}) {
  const { data, error } = await supabase.from('rdv_calendar_sync_jobs')
    .select('booking_id, idempotency_key, practitioner:booking_practitioners!inner(owner_id)')
    .in('status', ['pending', 'retry', 'running'])
    .gt('target_starts_at', now.toISOString())
    .order('created_at').limit(limit)
  if (error) throw new Error('move_sync_lookup_failed')
  const counts = {}
  for (const job of data || []) {
    const done = await syncGoogle({ supabase, userId: job.practitioner.owner_id, bookingId: job.booking_id, idempotencyKey: job.idempotency_key }).catch(() => null)
    const status = done?.body?.status || 'error'
    counts[status] = (counts[status] || 0) + 1
  }
  return counts
}

export function formatMoveDate(startsAt) {
  const start = new Date(startsAt)
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONE }).format(start)
  const hour = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: ZONE }).format(start).replace(':', ' h ')
  return { day, hour, full: `${day} à ${hour}` }
}

const page = (subject, body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#FAFAF7;font-family:Georgia,serif;color:#1A1535;">
<div style="max-width:560px;margin:0 auto;padding:40px 24px;font-size:15px;line-height:1.7;">
  <p style="font-size:20px;font-weight:700;letter-spacing:.12em;color:#C9A84C;margin:0 0 26px;">✦ MEDIUMIA</p>
${body}
</div></body></html>`

export function buildClientMoveEmail({ booking, startsAt, manageUrl }) {
  const before = formatMoveDate(booking.starts_at)
  const after = formatMoveDate(startsAt)
  const service = titreSansTiret(booking.service_title)
  const hello = booking.customer_first_name ? `Bonjour ${booking.customer_first_name},` : 'Bonjour,'
  const modality = booking.modality ? [booking.modality].flat() : booking.service_modality
  const visio = isVideoOnly(modality) ? visioLabel(booking.video_channel || 'a_preciser') : null
  const contact = visio ? visioContactNote(visio, booking.customer_phone) || VISIO_PENDING_NOTE : null
  const cabinet = isCabinetAppointment({ practitionerSlug: booking.practitioner?.slug, modality })
  const paid = Number(booking.reservation_payment_cents) > 0 ? 'Ce que vous avez déjà réglé est conservé pour cette nouvelle date.' : null
  const subject = `MediumIA : votre nouveau rendez-vous, ${after.full}`
  const manage = 'Un empêchement ? Ce lien reste valable jusqu’à 48 heures avant le rendez-vous.'
  const p = (value) => (value ? `  <p style="margin:0 0 16px;">${escapeHtml(value)}</p>\n` : '')
  const html = page(subject, `  <h1 style="font-size:24px;line-height:1.3;margin:0 0 18px;">Votre rendez-vous a changé de date</h1>
${p(hello)}  <div style="background:#F0EDE8;border-radius:12px;padding:20px 24px;margin:0 0 20px;">
    <p style="margin:0 0 8px;font-weight:bold;">${escapeHtml(service)}</p>
    <p style="margin:0;font-size:17px;"><strong>${escapeHtml(after.full)}</strong></p>
    <p style="margin:8px 0 0;font-size:14px;color:#4A3F6B;">Avant : ${escapeHtml(before.full)}</p>
  </div>
${p(contact)}${p(paid)}${cabinet ? cabinetAddressEmailHtml() : ''}${p(manage)}  <p style="margin:0 0 26px;"><a href="${escapeHtml(manageUrl)}" style="display:inline-block;border:1px solid #C9A84C;color:#1A1535;text-decoration:none;padding:12px 18px;border-radius:9px;font-weight:bold;">Gérer mon rendez-vous</a></p>
  <p style="margin:0;">À bientôt,<br><strong>Sébastien</strong><br>MediumIA</p>`)
  const text = [hello, '', 'Votre rendez-vous a changé de date.', '', service, `Nouvelle date : ${after.full}`, `Avant : ${before.full}`, '',
    ...[contact, paid].filter(Boolean).flatMap((line) => [line, '']), ...(cabinet ? [cabinetAddressEmailText(), ''] : []),
    manage, manageUrl, '', 'À bientôt,', 'Sébastien', 'MediumIA'].join('\n')
  return { subject, html, text }
}

export function buildOwnerMoveEmail({ booking, startsAt, calendarOk }) {
  const before = formatMoveDate(booking.starts_at)
  const after = formatMoveDate(startsAt)
  const name = `${booking.customer_first_name || ''} ${booking.customer_last_name || ''}`.trim() || 'Un client'
  const subject = `Rendez-vous déplacé : ${name}, ${after.full}`
  const lines = [
    `${name} a changé la date de son rendez-vous.`,
    titreSansTiret(booking.service_title),
    `Avant : ${before.full}. Cette place est de nouveau libre.`,
    `Maintenant : ${after.full}.`,
    calendarOk
      ? 'Votre agenda Google est à jour. Vous n’avez rien à faire.'
      : 'À faire : votre agenda Google n’a pas suivi. Mettez ce rendez-vous à la nouvelle date dans Google Agenda.',
  ]
  const html = page(subject, lines.map((line, i) => `  <p style="margin:0 0 12px;">${i === 0 || (i === 4 && !calendarOk) ? `<strong>${escapeHtml(line)}</strong>` : escapeHtml(line)}</p>`).join('\n'))
  return { subject, html, text: lines.join('\n\n') }
}
