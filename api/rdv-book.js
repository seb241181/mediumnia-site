import { titreSansTiret } from '../lib/sansTiretsLongs.js'
import { RDV_TERMS_URL } from '../lib/rdvCancellationTerms.js'
/* global process */
/**
 * POST /api/rdv-book
 *
 * Crée une réservation après validation serveur exhaustive.
 * Ne retourne 201 QUE si l'INSERT dans bookings a réussi côté base.
 *
 * Body JSON :
 *   practitioner_slug  string        slug du praticien
 *   service_slug       string        slug du service
 *   date               "YYYY-MM-DD"  date locale (Paris)
 *   time               "HH:MM"       heure de début locale (Paris)
 *   customer           { firstName, lastName, email, phone?, message? }
 *
 * Flux serveur (dans l'ordre) :
 *   1.  Validation des champs
 *   2.  Chargement praticien (is_active, booking_enabled, horizon, buffers, advance)
 *   3.  Vérification is_active
 *   4.  Vérification booking_enabled
 *   5.  Chargement service (duration_min)
 *   6.  Calcul UTC des bornes du créneau
 *   7.  Vérification min_advance_hours
 *   8.  Vérification booking_horizon_days
 *   9.  Chargement exception du jour → refus si closed
 *   10. Chargement règles de disponibilité → vérification que le créneau
 *       tient ENTIÈREMENT dans une plage autorisée (exception.slots ou règles hebdo)
 *       Un POST à 03h00 ou hors plage est refusé ici, même par curl.
 *   11. Google FreeBusy — FAIL CLOSED : si la connexion Google existe et que
 *       FreeBusy échoue (token, réseau, timeout), la réservation est refusée.
 *       On ne crée jamais un RDV potentiellement en conflit avec l'agenda Google.
 *   12. INSERT atomique via RPC create_booking
 *       (pg_advisory_xact_lock + buffer + max_per_day en base)
 *   13. Retour { booking_id, starts_at, ends_at, practitioner, service }
 */
import { createHmac } from 'node:crypto'
import { decrypt, refreshGoogleToken, encrypt, parisUTCOffsetMs } from '../lib/googleOAuth.js'
import { getSupabaseAdmin, isSupabaseConfigured } from '../lib/supabaseAdmin.js'
import { findUsableGiftCard, recordGiftRedemption, reserveGiftBalance, restoreGiftBalance, restoreGiftForCancelledBooking } from '../lib/giftCards.js'
import { escapeHtml, sendEmail } from '../lib/transactionalEmail.js'
import { assertSlotNotOffered, getPublicSlotOffer } from '../lib/rdvSlotOffers.js'
import { declineSlotChoices, getPublicSlotChoices } from '../lib/rdvSlotChoices.js'
import { joinSiteWaitlist } from '../lib/rdvSecretariat.js'
import { publicWorkshop, saveWorkshopInterest } from '../lib/newsletter.js'
import { deleteBookingFromGoogleCalendar, syncBookingToGoogleCalendar } from '../lib/googleCalendarEvents.js'
import { isVideoOnly, visioLabel, visioContactNote, VISIO_PENDING_NOTE } from '../lib/visioChannel.js'
import { accountSpaceEmailBlock, accountSpaceUrl, normalizeVideoChannel, saveBookingContactMode, singleModality } from '../lib/rdvContactMode.js'
import { CABINET_LOCATION, cabinetAddressEmailHtml, cabinetAddressEmailText, isCabinetAppointment } from '../lib/cabinetAddress.js'
import { recordBookingConsent } from '../lib/marketingConsent.js'
import { clientMoveState, moveBookingByClient } from '../lib/rdvClientMove.js'
import {
  bookingCancellationUrl,
  cancellationCutoff,
  canSelfCancel,
  createCancellationToken,
  hashCancellationToken,
} from '../lib/bookingCancellation.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DATE_RE  = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE  = /^\d{2}:\d{2}$/

const RDV_HOURLY_LIMIT = 5
const RDV_DAILY_LIMIT = 15

function extractClientIp(req) {
  const xff = req.headers['x-forwarded-for']
  if (!xff) return null
  return xff.split(',')[0].trim().toLowerCase()
}

// Anti-spam des demandes : au plus 5 par heure et 15 par jour depuis une même
// connexion. Si la vérification elle-même échoue (réglage manquant, adresse
// illisible, base indisponible), la demande passe : un vrai client n'est
// jamais bloqué par une panne (décision du 10/12/2026).
async function checkBookingRateLimit(req, res, supabase, endpoint = 'rdv_book') {
  const secret = (process.env.RDV_RATE_LIMIT_SECRET || '').trim()
  const clientIp = extractClientIp(req)
  if (!/^[0-9a-fA-F]{64}$/.test(secret) || !clientIp) {
    console.warn('[rdv-book] anti-spam non vérifié (réglage ou adresse absents) : demande acceptée')
    return false
  }

  const ipHash = createHmac('sha256', secret).update(clientIp).digest('hex')

  try {
    const { data, error } = await supabase.rpc('consume_api_rate_limit', {
      p_ip_hash: ipHash,
      p_endpoint: endpoint,
      p_hourly_limit: RDV_HOURLY_LIMIT,
      p_daily_limit: RDV_DAILY_LIMIT,
    })
    if (error) throw error
    if (data && data.allowed === false) {
      res.status(429).json({ error: 'Trop de demandes ont été envoyées. Merci de réessayer plus tard.' })
      return true
    }
  } catch {
    console.warn('[rdv-book] anti-spam indisponible : demande acceptée')
  }

  return false
}

function parisTimeToUTC(dateStr, timeStr, offsetMs) {
  const [h, m] = timeStr.split(':').map(Number)
  const parisMidnightUTC = new Date(dateStr + 'T00:00:00Z').getTime() + offsetMs
  return new Date(parisMidnightUTC + h * 3600_000 + m * 60_000)
}

// ── Email templates ───────────────────────────────────────────────────────────

function buildClientEmailHtml(firstName, svcTitle) {
  const BASE = 'font-family:Georgia,serif;color:#1A1535;'
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Votre demande MediumIA</title></head>
<body style="margin:0;padding:0;background:#FAFAF7;">
<div style="max-width:560px;margin:0 auto;padding:40px 24px;${BASE}">
  <p style="font-size:20px;font-weight:700;margin:0 0 32px;letter-spacing:0.12em;color:#C9A84C;">✦ MEDIUMIA</p>
  <p style="font-size:15px;line-height:1.75;margin:0 0 16px;">Bonjour ${firstName},</p>
  <p style="font-size:15px;line-height:1.75;margin:0 0 16px;">
    Votre demande pour <strong>« ${titreSansTiret(svcTitle)} »</strong> a bien été reçue.
  </p>
  <p style="font-size:15px;line-height:1.75;margin:0 0 16px;">
    Sébastien va prendre connaissance de votre demande et vous recontactera afin de convenir avec vous de la date et de l'heure de l'intervention.
  </p>
  <p style="font-size:15px;line-height:1.75;margin:0 0 16px;">
    Le tarif de base de la prestation est celui indiqué lors de votre demande. Si des frais de déplacement sont nécessaires, le montant total vous sera confirmé avant la validation définitive du rendez-vous.
  </p>
  <p style="font-size:15px;line-height:1.75;margin:0 0 32px;">
    Vous n'avez rien d'autre à faire pour le moment.
  </p>
  <p style="font-size:15px;line-height:1.75;margin:0;">À bientôt,<br><strong>Sébastien</strong><br>MediumIA</p>
</div>
</body></html>`
}

function buildClientEmailText(firstName, svcTitle) {
  return `Bonjour ${firstName},

Votre demande pour « ${titreSansTiret(svcTitle)} » a bien été reçue.

Sébastien va prendre connaissance de votre demande et vous recontactera afin de convenir avec vous de la date et de l'heure de l'intervention.

Le tarif de base de la prestation est celui indiqué lors de votre demande. Si des frais de déplacement sont nécessaires, le montant total vous sera confirmé avant la validation définitive du rendez-vous.

Vous n'avez rien d'autre à faire pour le moment.

À bientôt,
Sébastien
MediumIA`
}

function buildPractitionerEmailHtml({ firstName, lastName, emailDisplay, phoneDisplay, addr1, addr2, cpDisplay, cityDisplay, periodDisplay, msgDisplay, svcTitle, requestId }) {
  const row = (label, value) =>
    `<tr><td style="padding:6px 12px 6px 0;font-size:13px;color:#4A3F6B;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:6px 0;font-size:14px;color:#1A1535;">${value}</td></tr>`

  const addrLines = addr2
    ? `${addr1}<br>${addr2}<br>${cpDisplay} ${cityDisplay}`
    : `${addr1}<br>${cpDisplay} ${cityDisplay}`

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nouvelle demande MediumIA</title></head>
<body style="margin:0;padding:0;background:#FAFAF7;font-family:Georgia,serif;color:#1A1535;">
<div style="max-width:560px;margin:0 auto;padding:40px 24px;">
  <p style="font-size:20px;font-weight:700;margin:0 0 8px;letter-spacing:0.12em;color:#C9A84C;">✦ MEDIUMIA</p>
  <h1 style="font-size:18px;font-weight:600;margin:0 0 28px;color:#1A1535;">Nouvelle demande reçue</h1>
  <table style="border-collapse:collapse;width:100%;">
    ${row('Client', `${firstName} ${lastName}`)}
    ${row('Téléphone', phoneDisplay)}
    ${row('Email', emailDisplay)}
    ${row('Lieu', addrLines)}
    ${row('Prestation', `<strong>${svcTitle}</strong>`)}
    ${row('Préférence', periodDisplay)}
    ${row('Message', msgDisplay.replace(/\n/g, '<br>'))}
    ${row('Identifiant', `<span style="font-size:12px;font-family:monospace;">${escapeHtml(requestId)}</span>`)}
  </table>
</div>
</body></html>`
}

function buildPractitionerEmailText({ firstName, lastName, email, phone, addr1, addr2, postalCode, city, period, msg, svcTitle, requestId }) {
  const addrLines = [addr1, addr2, `${postalCode} ${city}`].filter(Boolean).join('\n')
  return `Nouvelle demande reçue

Client :
${firstName} ${lastName}

Téléphone :
${phone}

Email :
${email}

Lieu :
${addrLines}

Prestation :
${svcTitle}

Préférence :
${period}

Message :
${msg}

Identifiant demande :
${requestId}`
}

// ── Confirmations et annulation client ───────────────────────────────────────

function formatBookingDate(startsAt, timezone = 'Europe/Paris') {
  const date = new Date(startsAt)
  const dateText = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: timezone,
  }).format(date)
  const timeText = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit', minute: '2-digit', timeZone: timezone,
  }).format(date)
  return { dateText: dateText.charAt(0).toUpperCase() + dateText.slice(1), timeText }
}

function paymentInstructions(modality = []) {
  if (modality.includes('video')) {
    return 'Le règlement doit être effectué au plus tard 48 h avant la séance. Les informations nécessaires vous seront communiquées séparément.'
  }
  if (modality.includes('in-person')) return 'Vous pourrez régler sur place par chèque ou en espèces.'
  return null
}

function buildInstantConfirmationHtml({ firstName, svcTitle, startsAt, timezone, modality, cancelUrl, videoChannel = null, phone = null, accountUrl = null, practitionerSlug = null }) {
  const { dateText, timeText } = formatBookingDate(startsAt, timezone)
  const payment = paymentInstructions(modality)
  // Visio = WhatsApp ou FaceTime, jamais Google Meet : canal choisi, sinon à confirmer.
  const visio = isVideoOnly(modality) ? visioLabel(videoChannel || 'a_preciser') : null
  const contactNote = visioContactNote(visio, phone)
  const account = accountSpaceEmailBlock(accountUrl)
  const showCabinet = isCabinetAppointment({ practitionerSlug, modality })
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rendez-vous confirmé</title></head>
<body style="margin:0;padding:0;background:#FAFAF7;font-family:Georgia,serif;color:#1A1535;">
<div style="max-width:560px;margin:0 auto;padding:40px 24px;">
  <p style="font-size:20px;font-weight:700;margin:0 0 28px;letter-spacing:0.12em;color:#C9A84C;">✦ MEDIUMIA</p>
  <h1 style="font-size:22px;margin:0 0 20px;">Votre rendez-vous est confirmé</h1>
  <p style="font-size:15px;line-height:1.7;">Bonjour ${escapeHtml(firstName)},</p>
  <div style="background:#F0EDE8;border-radius:12px;padding:20px 24px;margin:22px 0;">
    <p style="margin:0;font-size:15px;font-weight:bold;">${escapeHtml(titreSansTiret(svcTitle))}</p>
    <p style="margin:8px 0 0;font-size:14px;color:#4A3F6B;"><strong>Date :</strong> ${escapeHtml(dateText)}</p>
    <p style="margin:4px 0 0;font-size:14px;color:#4A3F6B;"><strong>Heure :</strong> ${escapeHtml(timeText)}</p>
    ${visio ? `<p style="margin:4px 0 0;font-size:14px;color:#4A3F6B;"><strong>Modalité :</strong> ${escapeHtml(titreSansTiret(visio))}</p>` : ''}
  </div>
  ${visio ? `<p style="font-size:14px;line-height:1.7;color:#4A3F6B;">${escapeHtml(contactNote || VISIO_PENDING_NOTE)}</p>` : ''}
  ${payment ? `<p style="font-size:14px;line-height:1.7;color:#4A3F6B;">${escapeHtml(payment)}</p>` : ''}
  ${showCabinet ? cabinetAddressEmailHtml() : ''}
  ${account.html}
  <p style="font-size:14px;line-height:1.7;color:#4A3F6B;margin-top:24px;">Un empêchement ? Vous pouvez changer la date ou annuler vous-même jusqu’à 48 heures avant le rendez-vous.</p>
  <p style="margin:22px 0 30px;"><a href="${escapeHtml(cancelUrl)}" style="display:inline-block;background:#1A1535;color:#C9A84C;text-decoration:none;padding:13px 20px;border-radius:9px;font-weight:bold;">Changer la date ou annuler</a></p>
  <p style="font-size:12px;line-height:1.6;color:#756B89;">À moins de 48 heures, contactez directement Sébastien.</p>
  <p style="font-size:15px;line-height:1.7;margin-top:28px;">À bientôt,<br><strong>Sébastien</strong><br>MediumIA</p>
</div></body></html>`
}

function buildInstantConfirmationText({ firstName, svcTitle, startsAt, timezone, modality, cancelUrl, videoChannel = null, phone = null, accountUrl = null, practitionerSlug = null }) {
  const { dateText, timeText } = formatBookingDate(startsAt, timezone)
  const payment = paymentInstructions(modality)
  const visio = isVideoOnly(modality) ? visioLabel(videoChannel || 'a_preciser') : null
  const contactNote = visioContactNote(visio, phone)
  const account = accountSpaceEmailBlock(accountUrl)
  const showCabinet = isCabinetAppointment({ practitionerSlug, modality })
  return [
    `Bonjour ${firstName},`, '', 'Votre rendez-vous est confirmé.', '',
    `Prestation : ${titreSansTiret(svcTitle)}`, `Date : ${dateText}`, `Heure : ${timeText}`,
    ...(visio ? [`Modalité : ${titreSansTiret(visio)}`, contactNote || VISIO_PENDING_NOTE] : []),
    ...(payment ? ['', payment] : []), '',
    ...(showCabinet ? [cabinetAddressEmailText(), ''] : []),
    ...account.text,
    'Un empêchement ? Vous pouvez changer la date ou annuler vous-même jusqu’à 48 heures avant le rendez-vous :', cancelUrl, '',
    'À moins de 48 heures, contactez directement Sébastien.', '',
    'À bientôt,', 'Sébastien', 'MediumIA',
  ].join('\n')
}

function buildCancellationConfirmationHtml({ firstName, svcTitle, startsAt, timezone }) {
  const { dateText, timeText } = formatBookingDate(startsAt, timezone)
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Rendez-vous annulé</title></head>
<body style="margin:0;padding:0;background:#FAFAF7;font-family:Georgia,serif;color:#1A1535;">
<div style="max-width:560px;margin:0 auto;padding:40px 24px;">
  <p style="font-size:20px;font-weight:700;margin:0 0 28px;letter-spacing:0.12em;color:#C9A84C;">✦ MEDIUMIA</p>
  <h1 style="font-size:22px;margin:0 0 20px;">Votre rendez-vous est annulé</h1>
  <p style="font-size:15px;line-height:1.7;">Bonjour ${escapeHtml(firstName)},</p>
  <p style="font-size:15px;line-height:1.7;">Le rendez-vous « ${escapeHtml(titreSansTiret(svcTitle))} » prévu le ${escapeHtml(dateText)} à ${escapeHtml(timeText)} a bien été annulé. Le créneau est désormais libéré.</p>
  <p style="font-size:14px;line-height:1.7;">Si vous aviez déjà réglé ce rendez-vous, le remboursement éventuel sera traité séparément, selon les conditions acceptées et vos droits légaux. L'annulation ne déclenche pas de remboursement instantané.</p>
  <p style="font-size:13px;"><a href="${RDV_TERMS_URL}">Consulter les conditions des consultations</a></p>
  <p style="font-size:15px;line-height:1.7;margin-top:28px;">Sébastien<br>MediumIA</p>
</div></body></html>`
}

function buildCancellationConfirmationText({ firstName, svcTitle, startsAt, timezone }) {
  const { dateText, timeText } = formatBookingDate(startsAt, timezone)
  return `Bonjour ${firstName},\n\nLe rendez-vous « ${titreSansTiret(svcTitle)} » prévu le ${dateText} à ${timeText} a bien été annulé. Le créneau est désormais libéré.\n\nSi vous aviez déjà réglé ce rendez-vous, le remboursement éventuel sera traité séparément selon les conditions acceptées et vos droits légaux.\nConditions : ${RDV_TERMS_URL}\n\nSébastien\nMediumIA`
}

async function loadCancellationBooking(supabase, token) {
  const tokenHash = hashCancellationToken(token)
  if (!tokenHash) return null
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, practitioner_id, service_id, customer_first_name, customer_last_name, customer_email, customer_phone, starts_at, ends_at, updated_at, timezone, status, cancelled_at, google_event_id, booking_source, reservation_payment_cents, modality, video_channel')
    .eq('cancellation_token_hash', tokenHash)
    .maybeSingle()
  if (!booking) return null

  const [{ data: service }, { data: practitioner }] = await Promise.all([
    supabase.from('booking_services')
      .select('title, modality, slug, booking_mode, is_active').eq('id', booking.service_id).maybeSingle(),
    supabase.from('booking_practitioners')
      .select('slug, owner_id, is_active, booking_enabled, booking_horizon_days').eq('id', booking.practitioner_id).maybeSingle(),
  ])
  return {
    ...booking,
    service,
    practitioner,
    service_title: service?.title || 'Rendez-vous MediumIA',
    service_modality: service?.modality || [],
  }
}

function publicCancellationState(booking) {
  const cutoff = cancellationCutoff(booking.starts_at)
  return {
    status: booking.status,
    first_name: booking.customer_first_name,
    service: booking.service_title,
    starts_at: booking.starts_at,
    timezone: booking.timezone || 'Europe/Paris',
    cancellation_cutoff: cutoff?.toISOString() || null,
    can_cancel: booking.status === 'confirmed' && canSelfCancel(booking.starts_at),
  }
}

async function handleCancellation(req, res, supabase) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const token = req.body?.token
  const intent = req.body?.intent
  const booking = await loadCancellationBooking(supabase, token)
  if (!booking) return res.status(404).json({ error: 'Lien d’annulation invalide ou expiré.' })

  if (intent === 'inspect') return res.status(200).json({ ...publicCancellationState(booking), move: await clientMoveState(supabase, booking) })

  if (intent === 'move') {
    if (await checkBookingRateLimit(req, res, supabase, 'rdv_client_move')) return
    const moved = await moveBookingByClient({
      supabase, booking, date: String(req.body?.date || ''), time: String(req.body?.time || ''), manageUrl: bookingCancellationUrl(token),
    })
    return res.status(moved.status).json(moved.body)
  }

  // Passage de maintenance limité aux déploiements Preview. Le token secret
  // authentifie le rendez-vous et l'adresse destinataire vient exclusivement
  // de la réservation : aucun envoi vers une adresse fournie par la requête.
  if (intent === 'resend_confirmation') {
    if (process.env.VERCEL_ENV !== 'preview') {
      return res.status(404).json({ error: 'Action indisponible.' })
    }
    if (booking.status !== 'confirmed' || !booking.customer_email) {
      return res.status(409).json({ error: 'Ce rendez-vous ne peut pas recevoir de nouvelle confirmation.' })
    }

    const tokenHash = hashCancellationToken(token)
    const cancelUrl = bookingCancellationUrl(token)
    const email = await sendEmail({
      to: booking.customer_email,
      subject: 'MediumIA : votre rendez-vous est confirmé',
      html: buildInstantConfirmationHtml({
        firstName: booking.customer_first_name,
        svcTitle: booking.service_title,
        startsAt: booking.starts_at,
        timezone: booking.timezone || 'Europe/Paris',
        modality: booking.service_modality,
        cancelUrl,
      }),
      text: buildInstantConfirmationText({
        firstName: booking.customer_first_name,
        svcTitle: booking.service_title,
        startsAt: booking.starts_at,
        timezone: booking.timezone || 'Europe/Paris',
        modality: booking.service_modality,
        cancelUrl,
      }),
      idempotencyKey: `booking-confirmation-resend/${booking.id}/${tokenHash.slice(0, 16)}`,
    })

    if (email.status !== 'sent') {
      return res.status(502).json({
        error: 'La confirmation n’a pas pu être envoyée.',
        email_status: email.status,
        http_status: email.httpStatus || null,
      })
    }
    return res.status(200).json({ email_status: 'sent' })
  }

  if (intent !== 'cancel') return res.status(400).json({ error: 'Action d’annulation invalide.' })
  if (booking.status === 'cancelled') {
    return res.status(200).json({ ...publicCancellationState(booking), already_cancelled: true })
  }
  if (booking.status !== 'confirmed') {
    return res.status(409).json({ error: 'Ce rendez-vous ne peut plus être annulé automatiquement.' })
  }
  if (!canSelfCancel(booking.starts_at)) {
    return res.status(409).json({
      error: 'L’annulation automatique est fermée à moins de 48 heures du rendez-vous. Contactez directement Sébastien.',
      code: 'cancellation_too_late',
    })
  }

  // Supprimer Google d'abord. Si la DB échoue ensuite, MediumIA garde le
  // créneau bloqué : c'est le sens d'échec le plus sûr contre le double RDV.
  const googleDelete = await deleteBookingFromGoogleCalendar({
    supabase,
    practitionerId: booking.practitioner_id,
    googleEventId: booking.google_event_id,
  })
  if (booking.google_event_id && !['deleted', 'already_deleted'].includes(googleDelete.status)) {
    return res.status(503).json({
      error: 'Impossible de finaliser l’annulation pour le moment. Réessayez ou contactez Sébastien.',
      code: 'google_delete_failed',
    })
  }

  const cancelledAt = new Date().toISOString()
  const { data: cancelled, error: cancelErr } = await supabase
    .from('bookings')
    .update({ status: 'cancelled', cancelled_at: cancelledAt, cancel_reason: 'client_self_service', updated_at: cancelledAt })
    .eq('id', booking.id)
    .eq('status', 'confirmed')
    .select('id')
    .maybeSingle()
  if (cancelErr || !cancelled) {
    return res.status(503).json({
      error: 'L’annulation n’a pas pu être enregistrée. Le créneau reste bloqué ; contactez Sébastien.',
      code: 'booking_update_failed',
    })
  }

  // Gift card: cancelled in time, the amount goes back on the card.
  let giftRestoredCents = 0
  try {
    giftRestoredCents = await restoreGiftForCancelledBooking(supabase, booking)
  } catch {
    console.error('[rdv-book] gift card restore failed')
  }

  const email = await sendEmail({
    to: booking.customer_email,
    subject: 'MediumIA : votre rendez-vous est annulé',
    html: buildCancellationConfirmationHtml({ firstName: booking.customer_first_name, svcTitle: booking.service_title, startsAt: booking.starts_at, timezone: booking.timezone }),
    text: buildCancellationConfirmationText({ firstName: booking.customer_first_name, svcTitle: booking.service_title, startsAt: booking.starts_at, timezone: booking.timezone }),
    idempotencyKey: `booking-cancellation-client/${booking.id}`,
  })

  return res.status(200).json({
    ...publicCancellationState({ ...booking, status: 'cancelled', cancelled_at: cancelledAt }),
    cancelled: true,
    google_status: googleDelete.status,
    email_status: email.status,
    gift_restored_cents: giftRestoredCents,
  })
}

// ── « Prévenez-moi si une place se libère » ──────────────────────────────────

async function handleWaitlist(req, res, supabase) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const body = req.body || {}
  // Champ invisible : seul un robot le remplit. On répond comme si tout allait bien.
  if (body.website) return res.status(200).json({ ok: true })
  const { data: practitioner } = await supabase.from('booking_practitioners')
    .select('id, is_active, booking_enabled').eq('slug', String(body.practitioner_slug || '')).maybeSingle()
  if (!practitioner?.is_active || !practitioner.booking_enabled) return res.status(404).json({ error: 'practitioner_unavailable' })
  const { data: service } = await supabase.from('booking_services')
    .select('id, modality, is_active, booking_mode').eq('slug', String(body.service_slug || ''))
    .eq('practitioner_id', practitioner.id).maybeSingle()
  if (!service?.is_active || service.booking_mode !== 'instant') return res.status(404).json({ error: 'service_unavailable' })
  if (await checkBookingRateLimit(req, res, supabase, 'rdv_waitlist')) return
  const result = await joinSiteWaitlist(supabase, { practitionerId: practitioner.id, service, body })
  return res.status(result.status).json(result.body)
}

// ── handleBookingRequest ──────────────────────────────────────────────────────

async function handleBookingRequest(req, res, supabase, practitioner, service, customer) {
  const { phone, address_line1, address_line2, postal_code, city, preferred_period, message } = customer
  if (!phone?.trim()) return res.status(400).json({ error: 'Téléphone requis pour cette prestation' })
  if (!address_line1?.trim()) return res.status(400).json({ error: 'Adresse requise pour cette prestation en présentiel' })
  if (!postal_code?.trim()) return res.status(400).json({ error: 'Code postal requis' })
  if (!city?.trim()) return res.status(400).json({ error: 'Ville requise' })

  // ── Rate limit — avant tout INSERT ou email ───────────────────────────────
  if (await checkBookingRateLimit(req, res, supabase)) return

  // ── 1. INSERT booking_request ─────────────────────────────────────────────

  const { data, error } = await supabase.from('booking_requests').insert({
    practitioner_id:     practitioner.id,
    service_id:          service.id,
    customer_first_name: customer.firstName.trim(),
    customer_last_name:  customer.lastName.trim(),
    customer_email:      customer.email.trim().toLowerCase(),
    customer_phone:      phone.trim(),
    address_line1:       address_line1.trim(),
    address_line2:       address_line2?.trim() || null,
    postal_code:         postal_code.trim(),
    city:                city.trim(),
    customer_message:    message?.trim() || null,
    preferred_period:    preferred_period?.trim() || null,
    status:              'pending',
  }).select('id').single()

  if (error) {
    if (error.code === '42P01') {
      return res.status(503).json({ error: 'Table booking_requests non créée : appliquez la migration docs/rdv-requests-migration.sql.' })
    }
    return res.status(500).json({ error: "Erreur lors de l'enregistrement de la demande." })
  }

  const requestId = data.id

  // ── 2. Emails transactionnels (après INSERT réussi) ───────────────────────
  // Une panne Resend ne doit jamais masquer le succès de l'enregistrement.

  try {
    // Adresse du praticien : variable d'env en priorité, sinon google_email
    let practitionerTo = process.env.BOOKING_NOTIFICATION_EMAIL || null
    if (!practitionerTo) {
      const { data: conn } = await supabase
        .from('booking_calendar_connections')
        .select('google_email')
        .eq('practitioner_id', practitioner.id)
        .eq('is_active', true)
        .maybeSingle()
      practitionerTo = conn?.google_email || null
    }
    if (!practitionerTo) {
      console.warn(`[rdv-book] Aucune adresse praticien pour la demande ${requestId} — email praticien ignoré.`)
    }

    // Données échappées pour le HTML
    const firstName    = escapeHtml(customer.firstName.trim())
    const lastName     = escapeHtml(customer.lastName.trim())
    const emailDisplay = escapeHtml(customer.email.trim().toLowerCase())
    const phoneDisplay = escapeHtml(phone.trim())
    const addr1        = escapeHtml(address_line1.trim())
    const addr2        = address_line2?.trim() ? escapeHtml(address_line2.trim()) : null
    const cpDisplay    = escapeHtml(postal_code.trim())
    const cityDisplay  = escapeHtml(city.trim())
    const periodDisplay = preferred_period?.trim() ? escapeHtml(preferred_period.trim()) : 'Non précisée'
    const msgDisplay   = message?.trim() ? escapeHtml(message.trim()) : 'Aucun message'
    const svcTitle     = escapeHtml(service.title)

    const emailTasks = [
      sendEmail({
        to:             customer.email.trim().toLowerCase(),
        subject:        'MediumIA : votre demande a bien été reçue',
        html:           buildClientEmailHtml(firstName, svcTitle),
        text:           buildClientEmailText(customer.firstName.trim(), service.title),
        idempotencyKey: `booking-request-client/${requestId}`,
      }),
    ]

    if (practitionerTo) {
      emailTasks.push(sendEmail({
        to:             practitionerTo,
        subject:        `Nouvelle demande MediumIA — ${service.title}`,
        html:           buildPractitionerEmailHtml({ firstName, lastName, emailDisplay, phoneDisplay, addr1, addr2, cpDisplay, cityDisplay, periodDisplay, msgDisplay, svcTitle, requestId }),
        text:           buildPractitionerEmailText({ firstName: customer.firstName.trim(), lastName: customer.lastName.trim(), email: customer.email.trim().toLowerCase(), phone: phone.trim(), addr1: address_line1.trim(), addr2: address_line2?.trim() || null, postalCode: postal_code.trim(), city: city.trim(), period: preferred_period?.trim() || 'Non précisée', msg: message?.trim() || 'Aucun message', svcTitle: service.title, requestId }),
        idempotencyKey: `booking-request-practitioner/${requestId}`,
      }))
    }

    const results = await Promise.allSettled(emailTasks)
    for (const r of results) {
      if (r.status === 'rejected') {
        console.error(`[rdv-book] Email rejeté (inattendu) pour la demande ${requestId}:`, r.reason)
      } else if (r.value?.status === 'error') {
        console.error(`[rdv-book] Échec email pour la demande ${requestId}:`, r.value.httpStatus ?? r.value.message)
      }
    }
  } catch (emailErr) {
    console.error(`[rdv-book] Exception bloc emails pour la demande ${requestId}:`, emailErr?.message)
  }

  return res.status(202).json({ request_id: requestId })
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  if (!isSupabaseConfigured()) {
    return res.status(503).json({ error: 'supabase_not_configured' })
  }

  const supabase = getSupabaseAdmin()
  const action = req.query?.action || req.body?.action
  if (action === 'cancel') return handleCancellation(req, res, supabase)
  if (action === 'waitlist') return handleWaitlist(req, res, supabase)
  if (action === 'atelier') {
    if (req.method === 'GET') {
      const result = await publicWorkshop(supabase)
      return res.status(result.status).json(result.body)
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    if (req.body?.website) return res.status(200).json({ ok: true })
    if (await checkBookingRateLimit(req, res, supabase, 'workshop_interest')) return
    const result = await saveWorkshopInterest(supabase, req.body || {})
    return res.status(result.status).json(result.body)
  }
  // Lien personnel (créneau d'urgence) : le jeton voyage dans le corps de la
  // requête, jamais dans une adresse.
  if (action === 'offer') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const result = await getPublicSlotOffer({ db: supabase, token: req.body?.token, practitionerSlug: String(req.body?.practitioner_slug || '') })
    return res.status(result.status).json(result.body)
  }
  // Dates retenues par le secrétariat : les lire, ou dire qu'aucune ne convient.
  if (action === 'offer-choices') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
    const answer = req.body?.decline === true ? declineSlotChoices : getPublicSlotChoices
    const result = await answer({ db: supabase, token: req.body?.token, practitionerSlug: String(req.body?.practitioner_slug || '') })
    return res.status(result.status).json(result.body)
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  // ── 1. Validation des champs ──────────────────────────────────────────────

  const { practitioner_slug, service_slug, date, time, customer } = req.body || {}

  if (!practitioner_slug || !service_slug || !customer) {
    return res.status(400).json({ error: 'Champs requis : practitioner_slug, service_slug, customer' })
  }
  if (!customer.firstName?.trim()) return res.status(400).json({ error: 'customer.firstName requis' })
  if (!customer.lastName?.trim())  return res.status(400).json({ error: 'customer.lastName requis' })
  if (!EMAIL_RE.test(customer.email?.trim())) return res.status(400).json({ error: 'customer.email invalide' })

  // ── 2. Praticien ──────────────────────────────────────────────────────────

  const { data: practitioner, error: practErr } = await supabase
    .from('booking_practitioners')
    .select('id, slug, name, timezone, is_active, booking_enabled, booking_horizon_days, min_advance_hours, buffer_before_min, buffer_after_min, max_per_day')
    .eq('slug', practitioner_slug)
    .single()

  if (practErr || !practitioner) {
    return res.status(404).json({ error: 'Praticien introuvable' })
  }

  // ── 3. is_active ──────────────────────────────────────────────────────────
  // Obligatoire pour tous les modes — un profil inactif ne reçoit rien.

  if (!practitioner.is_active) {
    return res.status(409).json({ error: 'Ce profil praticien n\'est pas actif.' })
  }

  // ── 4. Service ────────────────────────────────────────────────────────────
  // Chargé avant booking_enabled : le mode (instant/request) détermine
  // si booking_enabled est pertinent.

  const { data: service, error: svcErr } = await supabase
    .from('booking_services')
    .select('id, title, duration_min, price_cents, modality, booking_mode, reservation_payment_kind, reservation_payment_cents')
    .eq('slug', service_slug)
    .eq('practitioner_id', practitioner.id)
    .eq('is_active', true)
    .single()

  if (svcErr || !service) {
    return res.status(404).json({ error: 'Service introuvable ou inactif' })
  }

  // ── 4b. Mode "request" : formulaire de demande (booking_enabled ignoré) ──
  // Les demandes sur site ne dépendent pas du calendrier en ligne.
  if (service.booking_mode === 'request') {
    return handleBookingRequest(req, res, supabase, practitioner, service, customer)
  }

  // ── 4c. booking_enabled — réservations instantanées uniquement ───────────

  if (!practitioner.booking_enabled) {
    return res.status(409).json({ error: 'Les réservations sont actuellement fermées pour ce praticien.' })
  }

  // ── 4d. Mode "instant" : valider date/time ────────────────────────────────
  if (!date || !DATE_RE.test(date)) return res.status(400).json({ error: 'date invalide (YYYY-MM-DD)' })
  if (!time || !TIME_RE.test(time)) return res.status(400).json({ error: 'time invalide (HH:MM)' })

  // ── 5b. Arrhes obligatoires / carte cadeau ────────────────────────────────
  // A service with a deposit is booked through PayPal (rdvDepositAction), never
  // here — except with a gift card whose balance covers at least the deposit.
  const giftCode = typeof req.body?.gift_code === 'string' ? req.body.gift_code : ''
  const requiresDeposit = service.reservation_payment_kind === 'arrhes' && Number(service.reservation_payment_cents) > 0
  let gift = null
  if (requiresDeposit || giftCode) {
    if (!giftCode) {
      return res.status(409).json({ error: 'Cette prestation se réserve avec un paiement en ligne.', code: 'online_payment_required' })
    }
    const found = await findUsableGiftCard(supabase, giftCode)
    if (!found.card) {
      const messages = {
        gift_code_invalid: 'Ce code de carte cadeau n’est pas reconnu.',
        gift_code_expired: 'Cette carte cadeau a expiré.',
        gift_code_used: 'Cette carte cadeau a déjà été entièrement utilisée.',
        gift_code_chronosphere_only: 'Cette carte cadeau offre ChronoSphère : elle s’utilise sur la page ChronoSphère.',
      }
      return res.status(found.error === 'gift_lookup_failed' ? 500 : 409).json({ error: messages[found.error] || 'Carte cadeau indisponible.', code: found.error })
    }
    const appliedCents = Math.min(found.card.balance_cents, service.price_cents)
    if (requiresDeposit && appliedCents < Number(service.reservation_payment_cents)) {
      return res.status(409).json({ error: 'Le solde de cette carte ne couvre pas les arrhes de cette prestation.', code: 'gift_balance_too_low' })
    }
    // Same rule as the PayPal checkout: a video appointment within 48 h must be
    // fully paid before it takes place.
    const isVideo = Array.isArray(service.modality) && service.modality.includes('video')
    const startsSoon = parisTimeToUTC(date, time, parisUTCOffsetMs(date)).getTime() <= Date.now() + 48 * 3_600_000
    if (requiresDeposit && isVideo && startsSoon && appliedCents < service.price_cents) {
      return res.status(409).json({ error: 'À moins de 48 heures d’une visioconférence, la carte cadeau doit couvrir la totalité de la séance.', code: 'gift_must_cover_full' })
    }
    gift = { card: found.card, appliedCents }
  }

  // ── 6. Calcul des bornes UTC ──────────────────────────────────────────────

  const offsetMs   = parisUTCOffsetMs(date)
  const startsAtUTC = parisTimeToUTC(date, time, offsetMs)
  const endsAtUTC   = new Date(startsAtUTC.getTime() + service.duration_min * 60_000)

  // ── 7. min_advance_hours ──────────────────────────────────────────────────

  const minAdvanceMs = (practitioner.min_advance_hours ?? 0) * 3600_000
  if (startsAtUTC.getTime() < Date.now() + minAdvanceMs) {
    const h = practitioner.min_advance_hours ?? 0
    return res.status(409).json({
      error: `Ce créneau est trop proche. Réservation minimum ${h}h à l'avance.`,
    })
  }

  // ── 8. booking_horizon_days ───────────────────────────────────────────────

  if (practitioner.booking_horizon_days) {
    const maxDate = new Date()
    maxDate.setDate(maxDate.getDate() + practitioner.booking_horizon_days)
    if (startsAtUTC > maxDate) {
      return res.status(409).json({
        error: `Ce créneau dépasse l'horizon de réservation (${practitioner.booking_horizon_days} jours).`,
      })
    }
  }

  // ── 9. Exception du jour ──────────────────────────────────────────────────

  const { data: exception } = await supabase
    .from('booking_exceptions')
    .select('exception_type, slots')
    .eq('practitioner_id', practitioner.id)
    .eq('exception_date', date)
    .maybeSingle()

  if (exception?.exception_type === 'closed') {
    return res.status(409).json({ error: 'Le praticien n\'est pas disponible ce jour (fermeture exceptionnelle).' })
  }

  // ── 10. Validation que le créneau tient dans les plages autorisées ─────────
  // On lit les règles effectives du jour (exception.slots si modified, sinon DB).
  // Le créneau doit tenir ENTIÈREMENT dans une seule plage — pas de fractionnement.
  // Cela empêche tout POST manuel hors horaires, même sans passer par l'UI.

  let effectiveRules
  if (exception?.exception_type === 'modified' && exception.slots?.length) {
    effectiveRules = exception.slots
  } else {
    const jsDay = new Date(date + 'T12:00:00Z').getDay() // 0=Dim en JS
    const dbDay = (jsDay + 6) % 7                        // 0=Lun en base

    const { data: dbRules, error: rulesErr } = await supabase
      .from('booking_availability_rules')
      .select('start_time, end_time')
      .eq('practitioner_id', practitioner.id)
      .eq('day_of_week', dbDay)
      .order('start_time')

    if (rulesErr || !dbRules?.length) {
      return res.status(409).json({ error: 'Aucune disponibilité configurée pour ce jour.' })
    }
    effectiveRules = dbRules
  }

  const fitsInRule = effectiveRules.some(rule => {
    const ruleStart = parisTimeToUTC(date, rule.start_time, offsetMs)
    const ruleEnd   = parisTimeToUTC(date, rule.end_time,   offsetMs)
    return startsAtUTC >= ruleStart && endsAtUTC <= ruleEnd
  })

  if (!fitsInRule) {
    return res.status(409).json({ error: 'Ce créneau ne correspond pas aux horaires de disponibilité.' })
  }

  // Créneau proposé à une personne qui n'a pas encore dit non : il lui est gardé.
  try {
    await assertSlotNotOffered({ supabase, practitioner, startsAt: startsAtUTC, endsAt: endsAtUTC })
  } catch (error) {
    return error.message === 'slot_unavailable'
      ? res.status(409).json({ error: 'Ce créneau n’est plus disponible. Choisissez un autre horaire.' })
      : res.status(503).json({ error: 'Impossible de confirmer la disponibilité pour le moment. Réessayez dans quelques instants.' })
  }

  // ── 10b. Rate limit — avant tout effet externe ────────────────────────────
  if (await checkBookingRateLimit(req, res, supabase)) return

  // ── 11. Google FreeBusy — FAIL CLOSED ─────────────────────────────────────
  // Une connexion Google active EST OBLIGATOIRE pour confirmer une réservation.
  // Cohérence avec rdv-config et rdv-availability : si Google n'est pas connecté,
  // aucun créneau n'est affiché → aucune réservation ne doit pouvoir aboutir.
  // Toute erreur (token, réseau, timeout, refresh) → refus. Jamais de fallback silencieux.

  const { data: conn } = await supabase
    .from('booking_calendar_connections')
    .select('access_token_enc, refresh_token_enc, token_expiry, google_calendar_id')
    .eq('practitioner_id', practitioner.id)
    .eq('is_active', true)
    .single()

  if (!conn) {
    return res.status(503).json({
      error: 'Réservations temporairement indisponibles : Google Agenda n\'est pas connecté.',
    })
  }
  if (!conn.google_calendar_id || conn.google_calendar_id === 'primary') {
    return res.status(503).json({
      error: 'Réservations temporairement indisponibles : aucun calendrier Google n’est configuré.',
    })
  }

  {
    let accessToken
    try {
      const expiry = new Date(conn.token_expiry).getTime()
      if (Date.now() > expiry - 60_000) {
        const refreshed = await refreshGoogleToken(conn.refresh_token_enc)
        accessToken = refreshed.access_token
        await supabase.from('booking_calendar_connections').update({
          access_token_enc: encrypt(accessToken),
          token_expiry: refreshed.expires_at,
          updated_at: new Date().toISOString(),
        }).eq('practitioner_id', practitioner.id)
      } else {
        accessToken = decrypt(conn.access_token_enc)
      }
    } catch {
      return res.status(503).json({
        error: 'Impossible de confirmer la disponibilité Google pour le moment. Réessayez dans quelques instants.',
      })
    }

    // Fenêtre de vérification = créneau + buffers des deux côtés
    const bufferBeforeMs = (practitioner.buffer_before_min ?? 0) * 60_000
    const bufferAfterMs  = (practitioner.buffer_after_min  ?? 0) * 60_000
    const checkStart = new Date(startsAtUTC.getTime() - bufferBeforeMs).toISOString()
    const checkEnd   = new Date(endsAtUTC.getTime()   + bufferAfterMs).toISOString()

    let freeBusyData
    try {
      const freeBusyRes = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeMin: checkStart,
          timeMax: checkEnd,
          timeZone: 'Europe/Paris',
          items: [{ id: conn.google_calendar_id }],
        }),
      })

      if (!freeBusyRes.ok) {
        return res.status(503).json({
          error: 'Impossible de confirmer la disponibilité Google pour le moment. Réessayez dans quelques instants.',
        })
      }
      freeBusyData = await freeBusyRes.json()
    } catch {
      return res.status(503).json({
        error: 'Impossible de confirmer la disponibilité Google pour le moment. Réessayez dans quelques instants.',
      })
    }

    const calKey = conn.google_calendar_id
    const busy   = freeBusyData.calendars?.[calKey]?.busy ?? []
    if (busy.length > 0) {
      return res.status(409).json({ error: 'Ce créneau est déjà occupé dans votre Google Agenda.' })
    }
  }

  // ── 12. INSERT atomique via RPC (anti-double-booking, buffers, max_per_day) ─
  // La fonction create_booking utilise pg_advisory_xact_lock(hashtext(practitioner_id))
  // et vérifie buffers + max_per_day côté base sous le même verrou.

  if (gift && !(await reserveGiftBalance(supabase, gift.card, gift.appliedCents))) {
    return res.status(409).json({ error: 'Cette carte cadeau vient d’être utilisée. Vérifiez son solde.', code: 'gift_code_used' })
  }

  const { data: rpcResult, error: rpcErr } = await supabase.rpc('create_booking', {
    p_practitioner_id:      practitioner.id,
    p_service_id:           service.id,
    p_starts_at:            startsAtUTC.toISOString(),
    p_ends_at:              endsAtUTC.toISOString(),
    p_customer_first_name:  customer.firstName.trim(),
    p_customer_last_name:   customer.lastName.trim(),
    p_customer_email:       customer.email.trim().toLowerCase(),
    p_customer_phone:       customer.phone?.trim() || null,
    p_customer_message:     customer.message?.trim() || null,
    p_timezone:             practitioner.timezone || 'Europe/Paris',
  })

  if (gift && (rpcErr || !rpcResult || rpcResult.conflict)) {
    await restoreGiftBalance(supabase, gift.card.id, gift.appliedCents)
  }

  if (rpcErr) {
    if (rpcErr.code === 'PGRST202') {
      return res.status(503).json({
        error: 'La fonction create_booking n\'existe pas encore : appliquez la migration docs/rdv-migration-v2.sql.',
      })
    }
    return res.status(500).json({ error: 'Erreur lors de la création de la réservation.', code: rpcErr.code })
  }

  if (!rpcResult || rpcResult.conflict) {
    return res.status(409).json({ error: rpcResult?.error || 'Ce créneau vient d\'être réservé. Choisissez un autre horaire.' })
  }

  // ── 13. Succès — INSERT confirmé ──────────────────────────────────────────

  const instantBookingId = rpcResult.booking_id

  // Mode de consultation : en présence, ou à distance par WhatsApp / FaceTime.
  const videoChannel = normalizeVideoChannel(customer.videoChannel)
  await saveBookingContactMode(supabase, instantBookingId, { modality: singleModality(service.modality), videoChannel })
  // Consentement marketing (case facultative) : journalisé, ne bloque jamais la réservation.
  await recordBookingConsent(supabase, { email: customer.email, optIn: customer.marketingOptIn, bookingId: instantBookingId })

  if (gift) {
    await supabase.from('bookings')
      .update({ booked_price_cents: service.price_cents, reservation_payment_cents: gift.appliedCents })
      .eq('id', instantBookingId)
    await recordGiftRedemption(supabase, {
      card: gift.card,
      bookingId: instantBookingId,
      practitionerId: practitioner.id,
      serviceId: service.id,
      servicePriceCents: service.price_cents,
      appliedCents: gift.appliedCents,
      startsAt: startsAtUTC.toISOString(),
      customerName: `${customer.firstName.trim()} ${customer.lastName.trim()}`,
      customerEmail: customer.email.trim().toLowerCase(),
    })
  }
  const cancellation = createCancellationToken()
  const { error: tokenErr } = await supabase
    .from('bookings')
    .update({
      cancellation_token_hash: cancellation.tokenHash,
      cancellation_token_created_at: new Date().toISOString(),
    })
    .eq('id', instantBookingId)
    .eq('practitioner_id', practitioner.id)

  // Sync Google Calendar (fail open — ne bloque pas la réponse 201)
  const googleSync = await syncBookingToGoogleCalendar({
    supabase,
    practitionerId:       practitioner.id,
    bookingId:            instantBookingId,
    currentGoogleEventId: null,
    event: {
      title:       `${service.title} — ${customer.firstName.trim()} ${customer.lastName.trim()}`,
      startsAt:    startsAtUTC.toISOString(),
      endsAt:      endsAtUTC.toISOString(),
      timezone:    practitioner.timezone || 'Europe/Paris',
      location:    isCabinetAppointment({ practitionerSlug: practitioner.slug, modality: service.modality }) ? CABINET_LOCATION : undefined,
      customerMessage: customer.message?.trim() || null,
      description: [
        'MediumIA Rendez-vous', '',
        `Client : ${customer.firstName.trim()} ${customer.lastName.trim()}`,
        `Téléphone : ${customer.phone?.trim() || 'Non renseigné'}`,
        `Email : ${customer.email.trim()}`,
        `Prestation : ${service.title}`,
        ...(isVideoOnly(service.modality) ? [visioLabel(videoChannel || 'a_preciser')] : []),
        `Identifiant MediumIA : ${instantBookingId}`,
      ].join('\n'),
    },
  })

  const gStatus = (googleSync.status === 'synced' || googleSync.status === 'already_synced')
    ? 'synced' : googleSync.status

  // L'email avec lien secret n'est envoyé que si le hash a bien été stocké.
  // Le token brut n'est jamais écrit en base ni journalisé.
  let emailStatus = 'not_sent_token_error'
  if (!tokenErr) {
    const cancelUrl = bookingCancellationUrl(cancellation.token)
    const confirmationEmail = await sendEmail({
      to: customer.email.trim().toLowerCase(),
      subject: 'MediumIA : votre rendez-vous est confirmé',
      html: buildInstantConfirmationHtml({
        firstName: customer.firstName.trim(),
        svcTitle: service.title,
        startsAt: startsAtUTC.toISOString(),
        timezone: practitioner.timezone || 'Europe/Paris',
        modality: service.modality || [],
        cancelUrl,
        videoChannel,
        phone: customer.phone?.trim() || null,
        accountUrl: accountSpaceUrl(),
        practitionerSlug: practitioner.slug,
      }),
      text: buildInstantConfirmationText({
        firstName: customer.firstName.trim(),
        svcTitle: service.title,
        startsAt: startsAtUTC.toISOString(),
        timezone: practitioner.timezone || 'Europe/Paris',
        modality: service.modality || [],
        cancelUrl,
        videoChannel,
        phone: customer.phone?.trim() || null,
        accountUrl: accountSpaceUrl(),
        practitionerSlug: practitioner.slug,
      }),
      idempotencyKey: `booking-confirmation-client/${instantBookingId}`,
    })
    emailStatus = confirmationEmail.status
  } else {
    console.error(`[rdv-book] Échec stockage token d'annulation pour booking ${instantBookingId}: ${tokenErr.code}`)
  }

  return res.status(201).json({
    booking_id:      instantBookingId,
    starts_at:       startsAtUTC.toISOString(),
    ends_at:         endsAtUTC.toISOString(),
    practitioner:    practitioner.name,
    service:         service.title,
    google_sync:     gStatus,
    google_event_id: googleSync.google_event_id,
    email_confirmation: emailStatus,
    ...(gift ? { gift_applied_cents: gift.appliedCents, service_price_cents: service.price_cents, balance_due_cents: service.price_cents - gift.appliedCents } : {}),
  })
}

// Exposé pour les tests uniquement.
export { checkBookingRateLimit as __checkBookingRateLimitForTests }
