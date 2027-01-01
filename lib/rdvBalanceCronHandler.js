/* global process */
import { createHash, randomBytes } from 'node:crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { deleteBookingFromGoogleCalendar } from './googleCalendarEvents.js'
import { reconcilePaymentDescriptions } from './rdvPaymentCalendarProjection.js'
import { sweepIncompleteNotices } from './rdvIncompleteNotice.js'
import { sendEmail } from './transactionalEmail.js'
import { sendReviewRequests } from './rdvReviewRequests.js'
import { sendSessionsToConfirmReminder } from './rdvSessionsToConfirm.js'
import { sendAppointmentReminders } from './rdvAppointmentReminders.js'
import { sendAppointmentSmsReminders } from './rdvSmsReminders.js'
import { balanceSweepUpperBound } from './parisReminderDays.js'
import { sendDueGiftCards } from './giftCards.js'
import { balancePaymentForbidsCancel, flagUncertainPayment, reportUncertainBalancePayments } from './rdvBalanceSettlement.js'
import { retryPendingMoves } from './rdvClientMove.js'
import { reconcileStaleRdvCaptures } from './rdvDepositApiHandler.js'
import { sendDefiReminders } from './defiIntuitionServer.js'
import { sendWaitingLinks } from './campaigns.js'
import { syncBrevoUnsubscribes } from './brevoUnsubscribes.js'
import { syncLiveSubscriptions } from './formationPath.js'
import { processDueLumiaCalendarSyncJobs } from './lumiaCalendarSync.js'
import { sendOwnerBalanceAlert } from './rdvBalanceOwnerAlerts.js'
import { CRON_GOOGLE_TIMEOUT_MS, reconcilePendingRestorations, releaseStaleCancelClaims } from './rdvBalanceRestoreResume.js'
import { reconcileGoogleResyncs, resyncBookingEvent } from './rdvBalanceGoogleResync.js'
import {
  balancePaymentUrl,
  buildRdvBalanceAutoCancellation,
  buildRdvBalanceReminder,
} from './rdvBalanceEmail.js'

function publicError(res, code, status) {
  return res.status(status).json({ error: code })
}

// supabase.rpc() n'expose que then() : jamais .catch() directement dessus.
async function rpcQuietly(supabase, name, args) {
  try {
    return await supabase.rpc(name, args)
  } catch {
    return { data: null, error: { message: 'rpc_failed' } }
  }
}

// Durée maximale déclarée pour api/rdv-config.js (vercel.json → functions).
export const CRON_MAX_DURATION_S = 300
// Fin STRICTE des étapes Google de fin de cron, mesurée depuis le début du
// cron : aucun appel Google n'est lancé ni attendu au-delà (reporté au
// lendemain), quelle que soit la lenteur des tâches précédentes. Les alertes
// disposent ensuite de ALERT_GRACE_MS au plus. Total ≤ 70 s ≪ 300 s.
export const CRON_GOOGLE_PHASE_BUDGET_MS = 60_000
export const googlePhaseDeadline = (cronStartedAt) => cronStartedAt + CRON_GOOGLE_PHASE_BUDGET_MS

function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

function isCronAuthorized(req) {
  const secret = String(process.env.CRON_SECRET || '').trim()
  if (!secret) return { ok: false, configured: false }
  const authorization = String(req.headers?.authorization || '')
  return { ok: authorization === `Bearer ${secret}`, configured: true }
}

async function loadSweepCandidates(supabase, now) {
  // Dès le matin de J-3 (heure de Paris), même à plus de 72 h du rendez-vous.
  const upper = balanceSweepUpperBound(now).toISOString()
  const { data: bookings, error } = await supabase
    .from('bookings')
    .select('id, practitioner_id, service_id, customer_first_name, customer_last_name, customer_email, customer_phone, starts_at, ends_at, timezone, status, google_event_id, booked_price_cents, reservation_payment_cents, booking_source, balance_reminder_sent_at, balance_paid_at, balance_reminder_claimed_at, balance_payment_token_hash, balance_owner_decision, balance_late_payment_until')
    .eq('status', 'confirmed')
    .eq('booking_source', 'mediumia')
    .gt('starts_at', now.toISOString())
    .lte('starts_at', upper)

  if (error) throw new Error('balance_candidate_lookup_failed')
  if (!bookings?.length) return []

  const serviceIds = [...new Set(bookings.map(booking => booking.service_id))]
  const bookingIds = bookings.map(booking => booking.id)
  const [{ data: services, error: servicesError }, { data: entries, error: entriesError }] = await Promise.all([
    supabase.from('booking_services').select('id, title, modality').in('id', serviceIds),
    supabase.from('rdv_financial_entries').select('booking_id, direction, gross_cents').eq('source', 'mediumia').in('booking_id', bookingIds),
  ])
  if (servicesError || entriesError) throw new Error('balance_candidate_lookup_failed')

  const serviceMap = new Map((services || []).map(service => [service.id, service]))
  const paidMap = new Map()
  for (const entry of entries || []) {
    const delta = entry.direction === 'refund' ? -Number(entry.gross_cents || 0) : Number(entry.gross_cents || 0)
    paidMap.set(entry.booking_id, (paidMap.get(entry.booking_id) || 0) + delta)
  }

  return bookings.map(booking => {
    const service = serviceMap.get(booking.service_id)
    const paidCents = paidMap.get(booking.id) || 0
    const dueCents = Math.max(0, Number(booking.booked_price_cents || 0) - paidCents)
    return { booking, service, paidCents, dueCents }
  }).filter(item =>
    item.service?.modality?.includes('video')
    && Number(item.booking.reservation_payment_cents || 0) > 0
    && item.paidCents > 0
    && item.dueCents > 0
    && !item.booking.balance_paid_at
  )
}

// Enregistre l'envoi du rappel de solde, avec nouvel essai immédiat en cas de
// panne. Un « faux » peut aussi vouloir dire que le premier essai a réussi sans
// que la réponse arrive : on relit alors la ligne avant de réessayer.
export async function finalizeBalanceReminder(supabase, { bookingId, tokenHash, emailId, sentAt }, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const { data, error } = await supabase.rpc('finalize_rdv_balance_reminder', {
        p_booking_id: bookingId,
        p_token_hash: tokenHash,
        p_email_id: emailId,
        p_sent_at: sentAt,
      })
      if (!error && data === true) return true
      const { data: row } = await supabase
        .from('bookings')
        .select('balance_reminder_sent_at')
        .eq('id', bookingId)
        .maybeSingle()
      if (row?.balance_reminder_sent_at) return true
    } catch {
      // Panne passagère : nouvel essai.
    }
  }
  return false
}

// Libère une réservation de rappel dont l'e-mail n'est PAS parti (nouvel essai
// immédiat en cas de panne). Une réservation restée en place signifie ensuite
// « l'e-mail a pu partir » : voir la réconciliation dans processReminder.
async function releaseBalanceReminder(supabase, bookingId, tokenHash, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const { error } = await supabase.rpc('release_rdv_balance_reminder', { p_booking_id: bookingId, p_token_hash: tokenHash })
      if (!error) return true
    } catch {
      // Panne passagère : nouvel essai.
    }
  }
  return false
}

// L'e-mail de solde fait office de rappel J-3 : le rappel général ne doit plus
// partir, même si le client paie juste après ou si la tâche est relancée.
// Protection secondaire : la principale est dans sendAppointmentReminders, qui
// ignore tout rendez-vous ayant déjà un rappel de solde (envoyé ou en cours),
// même si cet UPDATE échoue.
async function markGeneralReminderCovered(supabase, bookingId, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ appointment_reminder_sent_at: new Date().toISOString() })
        .eq('id', bookingId)
        .is('appointment_reminder_sent_at', null)
      if (!error) return true
    } catch {
      // Panne passagère : nouvel essai.
    }
  }
  return false
}

async function processReminder(supabase, item, now) {
  const { booking, service, dueCents } = item
  const deadlineAt = new Date(new Date(booking.starts_at).getTime() - 12 * 3_600_000)
  if (booking.balance_reminder_sent_at || now >= deadlineAt) return { action: 'none' }

  // Tentative précédente jamais libérée : l'e-mail a pu être accepté sans que
  // son envoi soit enregistré. On ne renvoie JAMAIS d'e-mail et on ne crée pas
  // de nouveau jeton (le lien déjà envoyé reste valable) : on enregistre
  // seulement l'envoi existant.
  if (booking.balance_reminder_claimed_at && booking.balance_payment_token_hash) {
    if (now.getTime() - new Date(booking.balance_reminder_claimed_at).getTime() < 15 * 60_000) return { action: 'none' }
    const reconciled = await finalizeBalanceReminder(supabase, {
      bookingId: booking.id,
      tokenHash: booking.balance_payment_token_hash,
      emailId: null,
      sentAt: new Date(booking.balance_reminder_claimed_at).toISOString(),
    })
    if (!reconciled) console.error('[rdv-balance-cron] reminder reconciliation pending')
    else await markGeneralReminderCovered(supabase, booking.id)
    return { action: reconciled ? 'reminder_reconciled' : 'reminder_sent_unfinalized', bookingId: booking.id }
  }

  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const { data: claimed, error: claimError } = await supabase.rpc('claim_rdv_balance_reminder', {
    p_booking_id: booking.id,
    p_token_hash: tokenHash,
    p_token_expires_at: deadlineAt.toISOString(),
    p_now: now.toISOString(),
  })
  if (claimError || !claimed) return { action: 'none' }

  try {
    // A late deadline protects the held appointment until the extended link expires.
    // On failure, do not email a link that could auto-cancel at the old cutoff.
    const { data: extended, error: extensionError } = await supabase.from('bookings')
      .update({ balance_late_payment_until: deadlineAt.toISOString() })
      .eq('id', booking.id)
      .eq('balance_payment_token_hash', tokenHash)
      .is('balance_reminder_sent_at', null)
      .select('id').maybeSingle()
    if (extensionError || !extended) throw new Error('balance_deadline_extension_failed')
    const message = buildRdvBalanceReminder({
      firstName: booking.customer_first_name,
      serviceTitle: service.title,
      startsAt: booking.starts_at,
      timezone: booking.timezone || 'Europe/Paris',
      balanceCents: dueCents,
      deadlineAt,
      paymentUrl: balancePaymentUrl(token),
    })
    const sent = await sendEmail({
      to: booking.customer_email,
      ...message,
      idempotencyKey: `rdv-balance-reminder/${booking.id}`,
    })
    if (sent.status !== 'sent' && sent.uncertain) {
      // Réponse ambiguë (réseau coupé, idempotence Resend) : l'e-mail a pu
      // partir avec son lien. On garde la réservation et le jeton ; le passage
      // suivant réconciliera sans jamais renvoyer.
      console.error('[rdv-balance-cron] reminder send uncertain, kept for reconciliation')
      return { action: 'reminder_send_uncertain', bookingId: booking.id }
    }
    if (sent.status !== 'sent') {
      await releaseBalanceReminder(supabase, booking.id, tokenHash)
      return { action: 'reminder_failed', bookingId: booking.id }
    }

    // L'e-mail est parti avec son lien de paiement : on ne libère plus jamais le
    // jeton ici et on ne renvoie pas l'e-mail ; seule la finalisation est retentée.
    const finalized = await finalizeBalanceReminder(supabase, {
      bookingId: booking.id,
      tokenHash,
      emailId: sent.id || null,
      sentAt: new Date().toISOString(),
    })
    if (!finalized) {
      console.error('[rdv-balance-cron] reminder sent but not finalized')
      return { action: 'reminder_sent_unfinalized', bookingId: booking.id, amountCents: dueCents }
    }
    await markGeneralReminderCovered(supabase, booking.id)
    return { action: 'reminder_sent', bookingId: booking.id, amountCents: dueCents }
  } catch (error) {
    // Seules des étapes antérieures à l'envoi peuvent lever ici (l'envoi et la
    // finalisation ne lèvent pas) : l'e-mail n'est pas parti, on libère.
    await releaseBalanceReminder(supabase, booking.id, tokenHash)
    return { action: 'reminder_failed', bookingId: booking.id, error: error?.message || 'unknown_error' }
  }
}

async function processAutoCancel(supabase, item, now) {
  const { booking, service, dueCents } = item
  const deadlineAt = booking.balance_late_payment_until
    ? new Date(booking.balance_late_payment_until)
    : new Date(new Date(booking.starts_at).getTime() - 48 * 3_600_000)
  if (now < deadlineAt) return { action: 'none' }

  // Sans décision du propriétaire, la base bloque déjà dès qu'une commande
  // PayPal existe. Avec une annulation approuvée, on relit PayPal avant de
  // toucher au rendez-vous : jamais d'annulation d'un solde encaissé.
  if (booking.balance_owner_decision === 'cancel') {
    const payment = await balancePaymentForbidsCancel(supabase, booking.id)
    if (payment) {
      const alert = await flagUncertainPayment(supabase, payment, 'cancel_blocked_by_paypal_state', { now })
      return { action: 'cancel_blocked', bookingId: booking.id, reason: 'payment_uncertain', alert: alert?.status || null }
    }
  }

  const { data: claimed, error: claimError } = await supabase.rpc('claim_rdv_balance_auto_cancel', {
    p_booking_id: booking.id,
    p_now: now.toISOString(),
  })
  if (claimError) return { action: 'none' }
  if (!claimed?.ok) {
    // Refus motivé par la base (#147) : jamais d'annulation surprise. Les
    // situations à trancher sont signalées une fois au propriétaire.
    if (claimed?.error !== 'cancel_blocked') return { action: 'none' }
    const alert = REVIEW_ALERT_REASONS.has(claimed.reason)
      ? await sendOwnerBalanceAlert({ supabase, item, kind: 'review', reason: claimed.reason, now })
      : null
    return { action: 'cancel_blocked', bookingId: booking.id, reason: claimed.reason, alert: alert?.status || null }
  }

  // Le repère « événement Google à remettre » est posé par la revendication :
  // toute sortie sans finalisation remet l'événement (ici, ou au cron suivant).
  const google = await deleteBookingFromGoogleCalendar({
    supabase,
    practitionerId: booking.practitioner_id,
    googleEventId: booking.google_event_id,
  })
  if (!['deleted', 'already_deleted', 'not_synced'].includes(google.status)) {
    // Suppression incertaine (délai, coupure) ou refusée : l'événement a pu
    // disparaître. On libère puis on le remet ; l'annulation sera retentée.
    await rpcQuietly(supabase, 'release_rdv_balance_auto_cancel', { p_booking_id: booking.id })
    const resync = await resyncBookingEvent({ supabase, bookingId: booking.id, now, timeoutMs: CRON_GOOGLE_TIMEOUT_MS }).catch(() => ({ outcome: 'error' }))
    return { action: 'cancel_google_retry', bookingId: booking.id, google: resync.outcome }
  }

  const { data: finalized, error: finalError } = await rpcQuietly(supabase, 'finalize_rdv_balance_auto_cancel', {
    p_booking_id: booking.id,
    p_now: now.toISOString(),
  })
  if (finalError || !finalized?.ok) {
    // L'événement Google vient d'être supprimé (ou l'avait été par un passage
    // interrompu : already_deleted) mais la réservation reste confirmée
    // (décision « Maintenir » ou paiement apparu entre-temps) : on le remet
    // aussitôt et on prévient le propriétaire.
    await rpcQuietly(supabase, 'release_rdv_balance_auto_cancel', { p_booking_id: booking.id })
    const resync = await resyncBookingEvent({ supabase, bookingId: booking.id, now, timeoutMs: CRON_GOOGLE_TIMEOUT_MS }).catch(() => ({ outcome: 'error' }))
    const alert = await sendOwnerBalanceAlert({ supabase, item, kind: 'review', reason: 'cancel_aborted', now })
    return { action: 'cancel_aborted', bookingId: booking.id, google: resync.outcome, alert: alert.status }
  }

  try {
    const message = buildRdvBalanceAutoCancellation({
      firstName: booking.customer_first_name,
      serviceTitle: service.title,
      startsAt: booking.starts_at,
      timezone: booking.timezone || 'Europe/Paris',
    })
    const sent = await sendEmail({
      to: booking.customer_email,
      ...message,
      idempotencyKey: `rdv-balance-auto-cancel/${booking.id}`,
    })
    return {
      action: sent.status === 'sent' ? 'cancelled' : 'cancelled_email_failed',
      bookingId: booking.id,
      amountCents: dueCents,
    }
  } catch {
    return { action: 'cancelled_email_failed', bookingId: booking.id, amountCents: dueCents }
  }
}

// Situations signalées au propriétaire quand la base refuse d'annuler.
const REVIEW_ALERT_REASONS = new Set(['payment_uncertain', 'external_payment_recorded', 'awaiting_owner_decision'])
// L'alerte « annulation prévue » part au passage précédant l'échéance H-48
// (le cron passe une fois par jour) ; la base exige qu'elle soit partie au
// moins quelques heures avant d'accepter l'annulation.
const PRE_CANCEL_ALERT_LEAD_MS = 30 * 3_600_000

export function needsPreCancelAlert(item, now) {
  const { booking } = item
  if (booking.balance_owner_decision === 'hold') return false
  if (booking.balance_late_payment_until && now < new Date(booking.balance_late_payment_until)) return false
  const deadlineMs = booking.balance_late_payment_until
    ? new Date(booking.balance_late_payment_until).getTime()
    : new Date(booking.starts_at).getTime() - 48 * 3_600_000
  return now.getTime() >= deadlineMs - PRE_CANCEL_ALERT_LEAD_MS
}

export async function runDailySweep(supabase, now = new Date(), { sendAlert = sendOwnerBalanceAlert } = {}) {
  const candidates = await loadSweepCandidates(supabase, now)
  const results = []
  // Alertes internes comptées à part : elles ne changent pas le bilan rappels/annulations.
  const alertCounts = {}
  for (const item of candidates) {
    try {
      const startsMs = new Date(item.booking.starts_at).getTime()
      const deadlineMs = item.booking.balance_late_payment_until
        ? new Date(item.booking.balance_late_payment_until).getTime()
        : startsMs - 48 * 3_600_000
      if (needsPreCancelAlert(item, now)) {
        const alert = await sendAlert({ supabase, item, kind: 'pre_cancel', reason: 'pre_cancel', now })
        alertCounts[alert.status] = (alertCounts[alert.status] || 0) + 1
      }
      // Le secrétariat décide : aucun rendez-vous n'est annulé automatiquement.
      const reminder = await processReminder(supabase, item, now)
      results.push(reminder.action === 'none' && now.getTime() >= deadlineMs ? { action: 'payment_review', bookingId: item.booking.id, amountCents: item.dueCents } : reminder)
    } catch (error) {
      results.push({ action: 'error', bookingId: item.booking.id, error: error?.message || 'unknown_error' })
    }
  }

  const counts = results.reduce((acc, result) => {
    acc[result.action] = (acc[result.action] || 0) + 1
    return acc
  }, {})
  return { candidates: candidates.length, counts, results, ownerAlerts: alertCounts }
}

export async function runGoogleReconciliation({ supabase, deadline, clock = Date.now, fetchImpl, sendAlert }) {
  const options = { supabase, deadline, clock, ...(fetchImpl ? { fetchImpl } : {}), ...(sendAlert ? { sendAlert } : {}) }
  let googleResync
  try {
    googleResync = await reconcileGoogleResyncs(options)
  } catch (error) {
    googleResync = { error: error?.message || 'unknown_error' }
  }
  let restorations
  try {
    restorations = await reconcilePendingRestorations(options)
  } catch (error) {
    restorations = { error: error?.message || 'unknown_error' }
  }
  return { googleResync, restorations }
}

export async function handleRdvBalanceDailyCron(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return publicError(res, 'method_not_allowed', 405)

  const auth = isCronAuthorized(req)
  if (!auth.configured) return publicError(res, 'cron_not_configured', 503)
  if (!auth.ok) return publicError(res, 'unauthorized', 401)
  if (!isSupabaseConfigured()) return publicError(res, 'supabase_not_configured', 503)

  try {
    const supabase = getSupabaseAdmin()
    const cronStartedAt = Date.now()
    // Avant le passage (SQL seul, rapide) : annulations revendiquées puis abandonnées.
    let releasedCancelClaims = 0
    try {
      releasedCancelClaims = await releaseStaleCancelClaims({ supabase })
    } catch (error) {
      console.error(`[rdv-balance-cron] stale claims: ${error?.message || 'unknown_error'}`)
    }
    const result = await runDailySweep(supabase)
    console.info(`[rdv-balance-cron] candidates=${result.candidates} counts=${JSON.stringify(result.counts)} ownerAlerts=${JSON.stringify(result.ownerAlerts)}`)
    // Review requests run after the balance sweep and never make it fail.
    let reviews
    try {
      reviews = await sendReviewRequests(supabase)
      console.info(`[rdv-review-requests] ${JSON.stringify(reviews)}`)
    } catch (error) {
      reviews = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-review-requests] failed: ${reviews.error}`)
    }
    // Séances passées encore à confirmer : un e-mail au praticien, le matin.
    let sessionsToConfirm
    try {
      sessionsToConfirm = await sendSessionsToConfirmReminder(supabase)
      console.info(`[rdv-sessions-to-confirm] ${JSON.stringify(sessionsToConfirm)}`)
    } catch (error) {
      sessionsToConfirm = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-sessions-to-confirm] failed: ${sessionsToConfirm.error}`)
    }
    // Rappel de rendez-vous par e-mail à J-3 (un seul par rendez-vous ; les visios
    // avec solde reçoivent le rappel de solde ci-dessus à la place).
    let reminders
    try {
      reminders = await sendAppointmentReminders(supabase)
      console.info(`[rdv-appointment-reminders] ${JSON.stringify(reminders)}`)
    } catch (error) {
      reminders = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-appointment-reminders] failed: ${reminders.error}`)
    }
    // SMS de rappel J-1 : ignoré tant qu'aucun prestataire SMS n'est branché.
    let smsReminders
    try {
      smsReminders = await sendAppointmentSmsReminders(supabase)
      console.info(`[rdv-sms-reminders] ${JSON.stringify(smsReminders)}`)
    } catch (error) {
      smsReminders = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-sms-reminders] failed: ${smsReminders.error}`)
    }
    // Reprise des échecs de synchronisation Google des demandes de virement
    // (uniquement les NOUVELLES demandes où google_sync_status est pending ou
    // retry ; les anciennes à NULL ne sont jamais touchées sans rapprochement
    // humain préalable).
    let bankGoogleRetry
    try {
      const { retryBankHoldGoogleSync } = await import('./rdvBankGoogleSync.js')
      bankGoogleRetry = await retryBankHoldGoogleSync({ supabase, limit: 30 })
      console.info(`[rdv-bank-google-retry] ${JSON.stringify({ processed: bankGoogleRetry.processed })}`)
    } catch (error) {
      bankGoogleRetry = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-bank-google-retry] failed: ${bankGoogleRetry.error}`)
    }
    // Rendez-vous déplacés dont l'agenda Google n'a pas suivi du premier coup.
    let movedCalendar
    try {
      movedCalendar = await retryPendingMoves(supabase)
      console.info(`[rdv-move-google-retry] ${JSON.stringify(movedCalendar)}`)
    } catch (error) {
      movedCalendar = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-move-google-retry] failed: ${movedCalendar.error}`)
    }
    // Gift cards whose chosen delivery date has come.
    let giftCards
    try {
      giftCards = await sendDueGiftCards(supabase)
      console.info(`[gift-cards-due] ${JSON.stringify(giftCards)}`)
    } catch (error) {
      giftCards = { error: error?.message || 'unknown_error' }
      console.error(`[gift-cards-due] failed: ${giftCards.error}`)
    }
    // Le rapprochement des paiements dans ce cron reste en lecture seule.
    // Son application exige une action opérateur explicite sur la route protégée.
    let paymentReconcile
    try {
      const report = await reconcileStaleRdvCaptures(supabase, { apply: false })
      paymentReconcile = { apply: false, count: report.length, actions: report.map((entry) => entry.action) }
      console.info(`[rdv-payment-reconcile] ${JSON.stringify(paymentReconcile)}`)
      const { error: purgeError } = await supabase.from('rdv_checkout_events').delete().lt('created_at', new Date(Date.now() - 180 * 86_400_000).toISOString())
      if (purgeError) console.error(`[rdv-checkout] purge impossible : ${purgeError.code || 'unknown'}`)
    } catch (error) {
      paymentReconcile = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-payment-reconcile] failed: ${paymentReconcile.error}`)
    }
    // Soldes PayPal engagés mais non enregistrés : lecture seule + alerte interne.
    let balancePayments
    try {
      balancePayments = await reportUncertainBalancePayments(supabase)
      console.info(`[rdv-balance-payments] ${JSON.stringify(balancePayments)}`)
    } catch (error) {
      balancePayments = { error: error?.message || 'unknown_error' }
      console.error(`[rdv-balance-payments] failed: ${balancePayments.error}`)
    }
    // Défi Intuition: daily reminder for those who asked for it.
    let defi
    try {
      defi = await sendDefiReminders(supabase)
      console.info(`[defi-reminders] ${JSON.stringify(defi)}`)
    } catch (error) {
      defi = { error: error?.message || 'unknown_error' }
      console.error(`[defi-reminders] failed: ${defi.error}`)
    }
    // Désinscriptions et signalements faits chez Brevo (jamais bloquant, n'échoue jamais).
    const brevoUnsubscribes = await syncBrevoUnsubscribes(supabase)
    console.info(`[brevo-unsubscribes] ${JSON.stringify(brevoUnsubscribes)}`)
    // Campagnes : codes périmés et adresses en attente effacés (jamais bloquant).
    await rpcQuietly(supabase, 'mediumia_campaign_cleanup', {})
    // Lumia: retry durable Google cancel projections left pending/retry or stale-running.
    let lumiaCalendarSync
    try {
      lumiaCalendarSync = await processDueLumiaCalendarSyncJobs({ supabase, limit: 20 })
      console.info(`[lumia-calendar-sync] ${JSON.stringify(lumiaCalendarSync)}`)
    } catch (error) {
      lumiaCalendarSync = { error: error?.message || 'unknown_error' }
      console.error(`[lumia-calendar-sync] failed: ${lumiaCalendarSync.error}`)
    }

    // Parcours au mois: catch any PayPal payment whose notification was missed.
    let formationPath
    try {
      formationPath = await syncLiveSubscriptions(supabase)
      console.info(`[formation-path-sync] ${JSON.stringify(formationPath)}`)
    } catch (error) {
      formationPath = { error: error?.message || 'unknown_error' }
      console.error(`[formation-path-sync] failed: ${formationPath.error}`)
    }
    // En dernier, avec un budget strict : remise des événements Google après
    // une annulation interrompue, puis reprise des restaurations en attente.
    // Un Google lent ne retarde ainsi ni les rappels ni les annulations.
    const googlePhases = await runGoogleReconciliation({ supabase, deadline: googlePhaseDeadline(cronStartedAt) })
    console.info(`[rdv-balance-google] ${JSON.stringify(googlePhases)}`)
    const paymentCalendar = await reconcilePaymentDescriptions({ supabase, deadline: Math.min(Date.now() + 25000, cronStartedAt + 260000) })
    console.info(`[rdv-payment-calendar] ${JSON.stringify(paymentCalendar)}`)
    const incompleteNotices = process.env.RDV_INCOMPLETE_NOTICE_ENABLED === 'true'
      ? await sweepIncompleteNotices(supabase).catch(()=>({unavailable:true}))
      : {disabled:true}
    // Enveloppes : liens promis la veille. En tout dernier, pour ne retarder aucun rendez-vous.
    const waitingLinks = await sendWaitingLinks(supabase, { deadline: Math.min(Date.now() + 90_000, cronStartedAt + 250_000) }).catch(() => ({ error: 'failed' }))
    console.info(`[campagnes-attente] ${JSON.stringify(waitingLinks)}`)
    return res.status(200).json({ ok: true, paymentCalendar, incompleteNotices, candidates: result.candidates, counts: result.counts, ownerAlerts: result.ownerAlerts, releasedCancelClaims, googleResync: googlePhases.googleResync, restorations: googlePhases.restorations, reviews, sessionsToConfirm, reminders, smsReminders, giftCards, defi, lumiaCalendarSync, formationPath, paymentReconcile, balancePayments, bankGoogleRetry })
  } catch (error) {
    console.error(`[rdv-balance-cron] failed: ${error?.message || 'unknown_error'}`)
    return publicError(res, 'balance_cron_failed', 500)
  }
}
