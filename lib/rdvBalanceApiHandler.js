/* global process */
import { isVideoOnly, visioLabel } from './visioChannel.js'
import { createHash, randomBytes } from 'node:crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { postSessionLinkSandboxEnabled } from './rdvPostSessionLink.js'
import { requireVerifiedAccount } from './accountApiHandler.js'
import { deleteBookingFromGoogleCalendar } from './googleCalendarEvents.js'
import { resyncBookingEvent } from './rdvBalanceGoogleResync.js'
import { sendEmail } from './transactionalEmail.js'
import {
  balancePaymentUrl,
  buildRdvBalanceAutoCancellation,
  buildRdvBalancePaidConfirmation,
  buildRdvBalanceReminder,
} from './rdvBalanceEmail.js'
import { classifyRdvBalanceOrder, inspectRdvBalancePayPalOrder, rdvBalancePayPalConfig, runtimeRdvBalancePayPalConfig } from './rdvBalancePayPal.js'
import { loadBalancePayment, prepareBalanceOrder, recoverBalancePayment, REFUSED_CODES, settleBalanceOrder } from './rdvBalanceSettlement.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const ORDER_RE = /^[A-Za-z0-9_-]{5,80}$/

function publicError(res, code, status = 409) {
  return res.status(status).json({ error: code })
}

function hashToken(token) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 256) return null
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

function moneyState({ booking, paidCents }) {
  const priceCents = Number(booking.booked_price_cents || 0)
  const dueCents = Math.max(0, priceCents - Number(paidCents || 0))
  return { priceCents, paidCents: Number(paidCents || 0), dueCents }
}

async function paidCentsForBooking(supabase, bookingId) {
  const { data, error } = await supabase.rpc('rdv_booking_paid_cents', { p_booking_id: bookingId })
  if (error) throw new Error('balance_lookup_failed')
  return Number(data || 0)
}

async function loadBookingByBalanceToken(supabase, tokenHash, bookingId = null) {
  const { data: booking, error } = await supabase
    .from('bookings')
    .select('id, practitioner_id, service_id, customer_first_name, customer_email, starts_at, ends_at, timezone, status, cancelled_at, cancel_reason, google_event_id, booked_price_cents, reservation_payment_cents, booking_source, balance_payment_token_expires_at, balance_paid_at, balance_late_payment_until' + (postSessionLinkSandboxEnabled() ? ', balance_post_session_link_at, session_outcome, modality' : ''))
    .eq(bookingId ? 'id' : 'balance_payment_token_hash', bookingId || tokenHash)
    .maybeSingle()
  if (error) throw new Error('balance_lookup_failed')
  if (!booking) return null

  const { data: service } = await supabase
    .from('booking_services')
    .select('id, title, modality, vat_rate_bps')
    .eq('id', booking.service_id)
    .maybeSingle()
  if (!service) throw new Error('service_not_found')

  const paidCents = await paidCentsForBooking(supabase, booking.id)
  return { booking, service, ...moneyState({ booking, paidCents }) }
}

// Espace client : la preuve d'accès est la session du compte (adresse
// vérifiée) au lieu du jeton du lien. Rendez-vous inconnu ou d'un autre
// compte : même réponse, rien n'est révélé.
async function accountBookingAccess(req, res, supabase) {
  const auth = await requireVerifiedAccount(req, supabase)
  if (!auth.user) { publicError(res, auth.error, auth.status); return null }
  const bookingId = String(req.body?.bookingId || '').trim()
  if (!UUID_RE.test(bookingId)) { publicError(res, 'invalid_balance_payment_request', 400); return null }
  const { data: owned, error } = await supabase.rpc('mediumia_account_owns_booking', { p_user_id: auth.user.id, p_booking_id: bookingId })
  if (error) { publicError(res, 'balance_lookup_failed', 500); return null }
  if (owned !== true) { publicError(res, 'balance_token_not_found', 404); return null }
  return { userId: auth.user.id, bookingId }
}

// Paiement PayPal déjà engagé pour ce rendez-vous ? Lecture seule chez PayPal :
// un encaissement interrompu est enregistré, jamais provoqué. Une panne PayPal
// n'empêche pas d'afficher le solde (la création revérifie de toute façon).
async function engagedPaymentState(supabase, bookingId) {
  let payment
  try {
    payment = await loadBalancePayment(supabase, 'booking_id', bookingId)
  } catch {
    return null
  }
  if (!payment?.paypal_order_id || !['order_pending', 'capture_in_progress'].includes(payment.status)) return null
  const inProgress = payment.status === 'capture_in_progress'
  let order
  try {
    if (payment.paypal_env !== runtimeRdvBalancePayPalConfig().env) return inProgress ? 'VERIFYING' : null
    order = await inspectRdvBalancePayPalOrder(payment.paypal_order_id, { timeoutMs: 8_000 })
  } catch {
    return inProgress ? 'VERIFYING' : null
  }
  const state = classifyRdvBalanceOrder(order, { bookingId, amountCents: Number(payment.amount_cents), currency: payment.currency })
  if (state === 'captured') {
    const recorded = await recoverBalancePayment(supabase, payment, {
      paypal: { inspect: async () => order },
      onPaid: (id, cents) => sendBalancePaidEmail(supabase, id, cents),
    })
    return recorded.ok ? 'PAID' : 'VERIFYING'
  }
  if (state === 'pending' || state === 'uncertain') return 'VERIFYING'
  // Approbation refusée par PayPal : le clic préparera une nouvelle commande.
  if (state === 'approved' && !inProgress && REFUSED_CODES.has(payment.last_error_code)) return null
  if (state === 'approved') return 'APPROVED'
  return inProgress && Date.now() - new Date(payment.capture_claimed_at || 0).getTime() < 10 * 60_000 ? 'VERIFYING' : null
}

async function handleStatus(req, res, supabase, { account = false } = {}) {
  if (req.method !== 'POST') return publicError(res, 'method_not_allowed', 405)
  let tokenHash = null
  let access = null
  if (account) {
    access = await accountBookingAccess(req, res, supabase)
    if (!access) return undefined
  } else {
    tokenHash = hashToken(req.body?.token)
    if (!tokenHash) return publicError(res, 'invalid_balance_token', 400)
  }

  let context
  try {
    context = await loadBookingByBalanceToken(supabase, tokenHash, access?.bookingId || null)
  } catch (error) {
    return publicError(res, error.message || 'balance_lookup_failed', 500)
  }
  if (!context) return publicError(res, 'balance_token_not_found', 404)
  if (account && context.booking.booking_source !== 'mediumia') return publicError(res, 'booking_not_payable', 409)

  const { booking, service, priceCents, paidCents, dueCents } = context
  // Après une restauration (#147), le lien reste valable jusqu'à la fenêtre
  // tardive choisie par le propriétaire au lieu de H-48.
  const deadlineAt = booking.balance_post_session_link_at && booking.balance_payment_token_expires_at
    ? new Date(booking.balance_payment_token_expires_at)
    : booking.balance_late_payment_until
    ? new Date(booking.balance_late_payment_until)
    : new Date(new Date(booking.starts_at).getTime() - 48 * 3_600_000)
  const common = {
    bookingId: booking.id,
    firstName: booking.customer_first_name,
    serviceTitle: service.title,
    startsAt: booking.starts_at,
    timezone: booking.timezone || 'Europe/Paris',
    priceCents,
    paidCents,
    balanceCents: dueCents,
    deadlineAt: deadlineAt.toISOString(),
  }

  if (dueCents <= 0 || booking.balance_paid_at) {
    return res.status(200).json({ status: 'PAID', ...common, balanceCents: 0 })
  }
  const engaged = await engagedPaymentState(supabase, booking.id)
  if (engaged === 'PAID') return res.status(200).json({ status: 'PAID', ...common, balanceCents: 0 })
  if (engaged === 'VERIFYING') return res.status(200).json({ status: 'VERIFYING', ...common })
  if (booking.status !== 'confirmed') {
    return res.status(200).json({ status: 'CANCELLED', ...common })
  }
  const postSession = postSessionLinkSandboxEnabled() && !account && booking.balance_post_session_link_at && booking.session_outcome === 'completed'
    && Date.parse(booking.ends_at) <= Date.now() && (!booking.modality || booking.modality === 'in-person')
    && Array.isArray(service.modality) && service.modality.length === 1 && service.modality[0] === 'in-person'
    && runtimeRdvBalancePayPalConfig().env === 'sandbox'
  if (booking.balance_post_session_link_at ? !postSession : (!Array.isArray(service.modality) || !service.modality.includes('video'))) {
    return publicError(res, 'balance_video_only', 409)
  }
  // Depuis l'espace, seule l'échéance du rendez-vous compte (pas celle du lien).
  if (Date.now() >= deadlineAt.getTime() || (!account && booking.balance_payment_token_expires_at && Date.now() >= new Date(booking.balance_payment_token_expires_at).getTime())) {
    return res.status(200).json({ status: 'EXPIRED', ...common })
  }

  try {
    const config = await rdvBalancePayPalConfig()
    return res.status(200).json({ status: 'PAYABLE', ...common, clientId: config.clientId, env: config.env, currency: config.currency, approved: engaged === 'APPROVED' })
  } catch (error) {
    return publicError(res, error.message || 'paypal_not_configured', 503)
  }
}

async function handleCreate(req, res, supabase, { account = false } = {}) {
  if (req.method !== 'POST') return publicError(res, 'method_not_allowed', 405)
  const checkoutId = req.body?.client_checkout_id
  let tokenHash = null
  let access = null
  if (account) {
    if (!UUID_RE.test(checkoutId || '')) return publicError(res, 'invalid_balance_payment_request', 400)
    access = await accountBookingAccess(req, res, supabase)
    if (!access) return undefined
  } else {
    tokenHash = hashToken(req.body?.token)
    if (!tokenHash || !UUID_RE.test(checkoutId || '')) return publicError(res, 'invalid_balance_payment_request', 400)
  }

  let cfg
  try {
    cfg = runtimeRdvBalancePayPalConfig()
  } catch (error) {
    return publicError(res, error.message || 'paypal_not_configured', 503)
  }

  // Même paiement unique par rendez-vous, que l'on vienne du lien ou de l'espace.
  const { data: intent, error: intentError } = account
    ? await supabase.rpc('create_or_get_rdv_balance_payment_for_account', {
      p_user_id: access.userId,
      p_booking_id: access.bookingId,
      p_client_checkout_id: checkoutId,
      p_paypal_env: cfg.env,
    })
    : await supabase.rpc('create_or_get_rdv_balance_payment', {
      p_token_hash: tokenHash,
      p_client_checkout_id: checkoutId,
      p_paypal_env: cfg.env,
    })
  if (intentError) return publicError(res, 'balance_payment_unavailable', 500)

  let payment
  let expectedCents
  let serviceTitle
  if (intent?.ok) {
    if (intent.already_paid) return res.status(200).json({ status: 'PAID', bookingId: intent.booking_id, balanceCents: 0 })
    payment = await loadBalancePayment(supabase, 'id', intent.payment_id)
    expectedCents = Number(intent.amount_cents)
    serviceTitle = intent.service_title
  } else if (intent?.error === 'balance_payment_intent_mismatch') {
    // Tous les contrôles d'accès et d'échéance sont passés en base ; seul le
    // montant préparé ne correspond plus au solde exact (règlement partiel
    // enregistré depuis, par exemple). Le lien doit rester utilisable.
    const context = await loadBookingByBalanceToken(supabase, tokenHash, access?.bookingId || null)
    if (!context || context.dueCents <= 0) return publicError(res, intent.error, 409)
    payment = await loadBalancePayment(supabase, 'booking_id', context.booking.id)
    expectedCents = context.dueCents
    serviceTitle = context.service.title
  } else {
    return publicError(res, intent?.error || 'balance_payment_unavailable', 409)
  }
  if (!payment || payment.paypal_env !== cfg.env || payment.currency !== 'EUR') {
    return publicError(res, 'balance_payment_review_required', 409)
  }

  const prepared = await prepareBalanceOrder(supabase, payment, {
    expectedCents,
    serviceTitle,
    onPaid: (id, cents) => sendBalancePaidEmail(supabase, id, cents),
  })
  if (!prepared.ok) return publicError(res, prepared.error, prepared.http)
  if (prepared.paid) return res.status(200).json({ status: 'PAID', bookingId: payment.booking_id, balanceCents: 0 })
  return res.status(200).json({
    id: prepared.id,
    ...(prepared.approved ? { status: 'APPROVED' } : { approveUrl: prepared.approveUrl }),
    bookingId: payment.booking_id,
    amountCents: prepared.amountCents,
    currency: payment.currency,
    reused: !!prepared.reused,
  })
}

async function sendBalancePaidEmail(supabase, bookingId, paidCents) {
  const { data: booking } = await supabase
    .from('bookings')
    .select('id, service_id, customer_first_name, customer_email, starts_at, timezone')
    .eq('id', bookingId)
    .single()
  if (!booking) return 'booking_not_found'
  const { data: service } = await supabase.from('booking_services').select('title, modality').eq('id', booking.service_id).single()
  if (!service) return 'service_not_found'
  const message = buildRdvBalancePaidConfirmation({
    firstName: booking.customer_first_name,
    serviceTitle: service.title,
    startsAt: booking.starts_at,
    timezone: booking.timezone || 'Europe/Paris',
    paidCents,
    // Le solde ne concerne que la visio : canal (WhatsApp / FaceTime) à confirmer.
    visio: isVideoOnly(service.modality) ? visioLabel('a_preciser') : null,
  })
  const sent = await sendEmail({
    to: booking.customer_email,
    ...message,
    idempotencyKey: `rdv-balance-paid/${booking.id}`,
  })
  return sent.status
}

async function handleCapture(req, res, supabase) {
  if (req.method !== 'POST') return publicError(res, 'method_not_allowed', 405)
  const orderId = String(req.body?.orderId || '').trim()
  if (!ORDER_RE.test(orderId)) return publicError(res, 'invalid_paypal_order', 400)

  const settled = await settleBalanceOrder(supabase, orderId, {
    onPaid: (id, cents) => sendBalancePaidEmail(supabase, id, cents),
  })
  if (!settled.ok) return publicError(res, settled.error, settled.http)
  return res.status(200).json({
    status: 'COMPLETED',
    bookingId: settled.bookingId,
    amountCents: settled.amountCents,
    balanceCents: 0,
    emailStatus: settled.emailStatus,
    alreadyCaptured: settled.alreadyCaptured,
  })
}

async function loadSweepCandidates(supabase, now, practitionerSlug = null) {
  let practitionerId = null
  if (practitionerSlug) {
    const { data: practitioner } = await supabase.from('booking_practitioners').select('id').eq('slug', practitionerSlug).maybeSingle()
    if (!practitioner) return []
    practitionerId = practitioner.id
  }

  const upper = new Date(now.getTime() + 72 * 3_600_000).toISOString()
  let query = supabase
    .from('bookings')
    .select('id, practitioner_id, service_id, customer_first_name, customer_email, starts_at, timezone, status, google_event_id, booked_price_cents, reservation_payment_cents, booking_source, balance_reminder_sent_at, balance_paid_at')
    .eq('status', 'confirmed')
    .eq('booking_source', 'mediumia')
    .gt('starts_at', now.toISOString())
    .lte('starts_at', upper)
  if (practitionerId) query = query.eq('practitioner_id', practitionerId)
  const { data: bookings, error } = await query
  if (error || !bookings?.length) return []

  const serviceIds = [...new Set(bookings.map(b => b.service_id))]
  const bookingIds = bookings.map(b => b.id)
  const [{ data: services }, { data: entries }] = await Promise.all([
    supabase.from('booking_services').select('id, title, modality').in('id', serviceIds),
    supabase.from('rdv_financial_entries').select('booking_id, direction, gross_cents').eq('source', 'mediumia').in('booking_id', bookingIds),
  ])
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

async function processReminder(supabase, item, now, dryRun) {
  const { booking, service, dueCents } = item
  const deadlineAt = new Date(new Date(booking.starts_at).getTime() - 48 * 3_600_000)
  if (booking.balance_reminder_sent_at || now >= deadlineAt) return { action: 'none' }
  if (dryRun) return { action: 'reminder_due', bookingId: booking.id, amountCents: dueCents }

  const token = randomBytes(32).toString('base64url')
  const tokenHash = hashToken(token)
  const { data: claimed, error: claimError } = await supabase.rpc('claim_rdv_balance_reminder', {
    p_booking_id: booking.id,
    p_token_hash: tokenHash,
    p_token_expires_at: deadlineAt.toISOString(),
    p_now: now.toISOString(),
  })
  if (claimError || !claimed) return { action: 'none' }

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
  if (sent.status !== 'sent') {
    await supabase.rpc('release_rdv_balance_reminder', { p_booking_id: booking.id, p_token_hash: tokenHash }).then(null, () => {})
    return { action: 'reminder_failed', bookingId: booking.id }
  }

  await supabase.rpc('finalize_rdv_balance_reminder', {
    p_booking_id: booking.id,
    p_token_hash: tokenHash,
    p_email_id: sent.id || null,
    p_sent_at: new Date().toISOString(),
  })
  return { action: 'reminder_sent', bookingId: booking.id, amountCents: dueCents }
}

async function processAutoCancel(supabase, item, now, dryRun) {
  const { booking, service, dueCents } = item
  const deadlineAt = new Date(new Date(booking.starts_at).getTime() - 48 * 3_600_000)
  if (now < deadlineAt) return { action: 'none' }
  if (dryRun) return { action: 'cancel_due', bookingId: booking.id, amountCents: dueCents }

  const { data: claimed, error: claimError } = await supabase.rpc('claim_rdv_balance_auto_cancel', {
    p_booking_id: booking.id,
    p_now: now.toISOString(),
  })
  if (claimError) return { action: 'none' }
  // Refus motivé par la base (#147) : alerte et rattrapage sont faits par le cron quotidien.
  if (!claimed?.ok) return claimed?.error === 'cancel_blocked' ? { action: 'cancel_blocked', bookingId: booking.id, reason: claimed.reason } : { action: 'none' }

  const google = await deleteBookingFromGoogleCalendar({
    supabase,
    practitionerId: booking.practitioner_id,
    googleEventId: booking.google_event_id,
  })
  if (!['deleted', 'already_deleted', 'not_synced'].includes(google.status)) {
    await supabase.rpc('release_rdv_balance_auto_cancel', { p_booking_id: booking.id }).then(null, () => {})
    const resync = await resyncBookingEvent({ supabase, bookingId: booking.id, now }).catch(() => ({ outcome: 'error' }))
    return { action: 'cancel_google_retry', bookingId: booking.id, google: resync.outcome }
  }

  const { data: finalized, error: finalError } = await supabase.rpc('finalize_rdv_balance_auto_cancel', {
    p_booking_id: booking.id,
    p_now: now.toISOString(),
  })
  if (finalError || !finalized?.ok) {
    // Événement supprimé, réservation maintenue : il est remis aussitôt.
    await supabase.rpc('release_rdv_balance_auto_cancel', { p_booking_id: booking.id }).then(null, () => {})
    const resync = await resyncBookingEvent({ supabase, bookingId: booking.id, now }).catch(() => ({ outcome: 'error' }))
    return { action: 'cancel_finalize_retry', bookingId: booking.id, google: resync.outcome }
  }

  const message = buildRdvBalanceAutoCancellation({
    firstName: booking.customer_first_name,
    serviceTitle: service.title,
    startsAt: booking.starts_at,
    timezone: booking.timezone || 'Europe/Paris',
  })
  await sendEmail({
    to: booking.customer_email,
    ...message,
    idempotencyKey: `rdv-balance-auto-cancel/${booking.id}`,
  })
  return { action: 'cancelled', bookingId: booking.id, amountCents: dueCents }
}

async function runSweep(supabase, { now = new Date(), practitionerSlug = null, dryRun = false } = {}) {
  const candidates = await loadSweepCandidates(supabase, now, practitionerSlug)
  const results = []
  for (const item of candidates) {
    const startsMs = new Date(item.booking.starts_at).getTime()
    const deadlineMs = startsMs - 48 * 3_600_000
    if (now.getTime() >= deadlineMs) results.push(await processAutoCancel(supabase, item, now, dryRun))
    else results.push(await processReminder(supabase, item, now, dryRun))
  }
  const counts = results.reduce((acc, result) => {
    acc[result.action] = (acc[result.action] || 0) + 1
    return acc
  }, {})
  return { candidates: candidates.length, counts, results }
}

async function handleSweep(req, res, supabase) {
  if (req.method !== 'POST') return publicError(res, 'method_not_allowed', 405)
  const raw = String(req.body?.sweepToken || '')
  const tokenHash = hashToken(raw)
  if (!tokenHash) return publicError(res, 'unauthorized', 401)
  const { data: claimed, error } = await supabase.rpc('claim_rdv_balance_sweep_token', { p_token_hash: tokenHash })
  if (error || !claimed) return publicError(res, 'unauthorized', 401)
  const result = await runSweep(supabase)
  return res.status(200).json({ ok: true, candidates: result.candidates, counts: result.counts })
}

async function handleTestSweep(req, res, supabase) {
  if (req.method !== 'POST') return publicError(res, 'method_not_allowed', 405)
  if (process.env.VERCEL_ENV !== 'preview') return publicError(res, 'not_available', 404)
  if (req.body?.practitioner_slug !== 'test-seb-arrhes') return publicError(res, 'test_practitioner_required', 400)
  const parsedNow = req.body?.now ? new Date(req.body.now) : new Date()
  if (!Number.isFinite(parsedNow.getTime())) return publicError(res, 'invalid_test_time', 400)
  const result = await runSweep(supabase, {
    now: parsedNow,
    practitionerSlug: 'test-seb-arrhes',
    dryRun: req.body?.dry_run !== false,
  })
  return res.status(200).json({ ok: true, dryRun: req.body?.dry_run !== false, candidates: result.candidates, counts: result.counts, results: result.results })
}

export async function handleRdvBalanceApi(req, res, action) {
  res.setHeader('Cache-Control', 'no-store')
  if (!isSupabaseConfigured()) return publicError(res, 'supabase_not_configured', 503)
  const supabase = getSupabaseAdmin()

  try {
    if (action === 'status') return await handleStatus(req, res, supabase)
    if (action === 'create') return await handleCreate(req, res, supabase)
    if (action === 'accountStatus') return await handleStatus(req, res, supabase, { account: true })
    if (action === 'accountCreate') return await handleCreate(req, res, supabase, { account: true })
    if (action === 'capture') return await handleCapture(req, res, supabase)
    if (action === 'sweep') return await handleSweep(req, res, supabase)
    if (action === 'testSweep') return await handleTestSweep(req, res, supabase)
    return publicError(res, 'unknown_balance_action', 404)
  } catch (error) {
    console.error(`[rdv-balance] ${action} failed: ${error?.message || 'unknown_error'}`)
    return publicError(res, 'balance_payment_unavailable', 500)
  }
}
