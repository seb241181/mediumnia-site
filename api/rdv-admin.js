import { handleIgnoredContacts } from '../lib/rdvRequestTriage.js'
import { titreSansTiret } from '../lib/sansTiretsLongs.js'
import { getIncompleteReservations, setIncompleteFollowup } from '../lib/rdvIncompleteReservations.js'
import { getBookingBalances, getDayPayments } from '../lib/rdvDayPayments.js'
import { getManualPaymentBookings } from '../lib/rdvManualPaymentsAdmin.js'
import { handleCollectionList } from '../lib/rdvCollectionList.js'
import { handleBankBookingAdmin } from '../lib/rdvBankBooking.js'
import { handlePaymentTransferAdmin } from '../lib/paymentTransfer.js'
import { listChequeDeposits, trackChequeEntry, updateChequeDeposit } from '../lib/rdvChequeDeposits.js'
import { attachGoogleEvent, listAttachableGoogleEvents } from '../lib/rdvGoogleEventAttach.js'
import { createManualBooking } from '../lib/rdvManualBooking.js'
import { markAgendaNoShow } from '../lib/rdvNoShow.js'
import { setAgendaSessionOutcome } from '../lib/rdvSessionOutcomes.js'
import { getReviewRequestStats } from '../lib/rdvReviewRequestStats.js'
import { getPilotageConferenceStats } from '../lib/pilotageConference.js'
import { oracleIncome } from '../lib/oracleIncome.js'
import { handleNewsletterAdmin } from '../lib/newsletter.js'
import { handleCampaignsAdmin } from '../lib/campaignsAdmin.js'
import { getChronosphereIncome } from '../lib/chronosphereFinance.js'
import { setFicheAssistantPublic } from '../lib/publicAssistant.js'
import { cancelSlotOffer, createSlotOffer, listSlotOffers, pendingOffers, sameOfferPerson, updateSlotOfferContact } from '../lib/rdvSlotOffers.js'
import { createSlotChoices, getNextSessionContext, releaseSlotChoices } from '../lib/rdvSlotChoices.js'
import { listDepositSettlements, refundBookingDeposit, retainBookingDeposit, transferBookingDeposit } from '../lib/rdvDepositSettlements.js'
import { handleLumiaApi } from '../lib/lumiaRdvIntake.js'
import { handleLumiaInboxApi } from '../lib/lumiaMessageInbox.js'
import { getRdvMessageHistory } from '../lib/rdvMessageHistory.js'
import { createWaitlistRequest, enrichSecretariatRequests } from '../lib/rdvSecretariat.js'
import { getSecretariatToday } from '../lib/rdvSecretariatToday.js'
import { getSessionReminders, setSessionReminder } from '../lib/rdvReminderList.js'
import { handleLumiaBookingCancelApi } from '../lib/lumiaBookingCancelApi.js'
import { handleEmailQuestionsAdmin } from '../lib/emailQuestions.js'
import { handleEmailDeliveryAdmin } from '../lib/emailDelivery.js'
import { VIDEO_CHANNELS, requestCalendarSync, requestLocation } from '../lib/requestCalendarEvent.js'
import { inviteProMember, isPlatformAdmin as isProPlatformAdmin, listProMembers, revokeProInvitation } from '../lib/proWorkspace.js'
import { abandonBalanceRestoration, dismissGoogleResync, listBalanceWatch, restoreBalanceBooking, resumeBalanceRestoration, retryGoogleResync, rotateBalanceLink, renewConfirmedBalanceLink, setBalanceDecision } from '../lib/rdvBalanceReviewAdmin.js'
/**
 * /api/rdv-admin?action=<action>
 * En-tête requis : Authorization: Bearer <supabase_access_token>
 *
 * Endpoint unique pour toutes les opérations d'administration RDV.
 * (Contrainte Vercel Hobby : 12 Serverless Functions max.)
 *
 * Actions :
 *   GET  action=me                                           → tout l'espace pro
 *   GET  action=services&practitioner_id=X                  → liste services
 *   POST action=services                                     → créer service
 *   PUT  action=services                                     → modifier service
 *   DEL  action=services&id=X&practitioner_id=X             → supprimer service
 *   GET  action=availability&practitioner_id=X              → règles hebdo
 *   PUT  action=availability                                 → remplacer règles
 *   GET  action=settings&practitioner_id=X                  → paramètres
 *   PUT  action=settings                                     → modifier paramètres
 *   GET  action=exceptions&practitioner_id=X                → congés/exceptions
 *   PUT  action=exceptions                                   → ajouter/modifier exception
 *   DEL  action=exceptions&id=X&practitioner_id=X           → supprimer exception
 *
 * Sécurité : chaque action vérifie requireAuth (JWT Supabase) puis
 * que booking_practitioners.owner_id === auth.userId avant toute mutation.
 */
import { requireAuth, getSupabaseAdmin } from '../lib/supabaseAdmin.js'
import { getQuizCommercial } from '../lib/quizCommercial.js'
import { decrypt, encrypt, refreshGoogleToken } from '../lib/googleOAuth.js'
import { sendEmail, escapeHtml } from '../lib/transactionalEmail.js'
import { syncBookingToGoogleCalendar } from '../lib/googleCalendarEvents.js'
import { getUnifiedAgenda, resolveAgendaModality } from '../lib/rdvUnifiedAgenda.js'
import { handleDayNote, searchByPhone, setRequestFollowup } from '../lib/rdvSecretariatTools.js'
import { changeAgendaBookingService, getAgendaBookingHistory, getOwnedAgendaBooking, processRdvCalendarSyncJob, rescheduleAgendaBooking } from '../lib/rdvAgendaOperations.js'
import { bookingCancellationUrl, createCancellationToken } from '../lib/bookingCancellation.js'

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,58}[a-z0-9]$|^[a-z0-9]{2}$/
const TIME_RE = /^\d{2}:\d{2}(:\d{2})?$/
const ALLOWED_MODALITIES = ['video', 'phone', 'in-person']
const SETTINGS_FIELDS = [
  'booking_horizon_days', 'buffer_before_min', 'buffer_after_min',
  'min_advance_hours', 'max_per_day', 'booking_enabled', 'timezone',
]

async function verifyOwner(supabase, userId, practitionerId) {
  const { data } = await supabase
    .from('booking_practitioners')
    .select('id')
    .eq('id', practitionerId)
    .eq('owner_id', userId)
    .single()
  return !!data
}

function resendSenderUsesVerifiedDomain() {
  const configured = process.env.RESEND_FROM_EMAIL?.trim() || ''
  const bracketed = configured.match(/<\s*([^<>]+)\s*>$/)
  const address = (bracketed?.[1] || configured).trim().toLowerCase()
  return address.endsWith('@mail.mediumia.fr')
}

// ── action=me ─────────────────────────────────────────────────────────────────

async function handleMe(req, res, supabase, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const { data: practitioners, error } = await supabase
    .from('booking_practitioners')
    .select(`
      id, slug, name, role, photo_url, tagline, timezone, is_active,
      booking_horizon_days, buffer_before_min, buffer_after_min,
      min_advance_hours, max_per_day, booking_enabled
    `)
    .eq('owner_id', userId)
    .order('slug')

  if (error) return res.status(500).json({ error: 'db_error', code: error.code })
  if (!practitioners?.length) return res.status(200).json({ practitioners: [] })

  const ids = practitioners.map(p => p.id)
  const now = new Date().toISOString()

  const [
    { data: services },
    { data: rules },
    { data: connections },
    { data: bookings },
    { data: exceptions },
    { data: requests },
  ] = await Promise.all([
    supabase.from('booking_services')
      .select('id, slug, title, description, duration_min, price_cents, currency, modality, is_active, sort_order, booking_mode, practitioner_id')
      .in('practitioner_id', ids).order('sort_order'),
    supabase.from('booking_availability_rules')
      .select('id, practitioner_id, day_of_week, start_time, end_time')
      .in('practitioner_id', ids).order('day_of_week').order('start_time'),
    supabase.from('booking_calendar_connections')
      .select('practitioner_id, google_email, google_calendar_id, token_expiry, is_active')
      .in('practitioner_id', ids),
    supabase.from('bookings')
      .select('id, practitioner_id, service_id, customer_first_name, customer_last_name, customer_email, starts_at, ends_at, status')
      .in('practitioner_id', ids).eq('status', 'confirmed').gte('starts_at', now)
      .order('starts_at').limit(20),
    supabase.from('booking_exceptions')
      .select('id, practitioner_id, exception_date, exception_type, slots, note')
      .in('practitioner_id', ids).order('exception_date'),
    supabase.from('booking_requests')
      .select('*')
      .in('practitioner_id', ids)
      .in('status', ['pending', 'contacted', 'scheduled', 'handled'])
      .order('created_at', { ascending: false })
      .limit(100),
  ])

  // Phase 2 : récupérer google_event_id pour les demandes planifiées
  const scheduledWithBooking = (requests || []).filter(r => r.status === 'scheduled' && r.confirmed_booking_id)
  let googleEventMap = {}
  const secretariatRequests = await enrichSecretariatRequests(supabase, userId, requests || [])
  if (scheduledWithBooking.length) {
    const { data: syncedBookings } = await supabase
      .from('bookings')
      .select('id, google_event_id')
      .in('id', scheduledWithBooking.map(r => r.confirmed_booking_id))
    googleEventMap = Object.fromEntries((syncedBookings || []).map(b => [b.id, b.google_event_id || null]))
  }

  // Owner-only dashboard: resolve each future booking's actual chosen mode.
  // Multi-mode services never imply a particular modality without a saved choice.
  const upcomingIds = (bookings || []).map(booking => booking.id)
  const requestModes = new Map()
  const holdModes = new Map()
  for (let offset = 0; offset < upcomingIds.length; offset += 100) {
    const batch = upcomingIds.slice(offset, offset + 100)
    const [chosenRequests, chosenHolds] = await Promise.all([
      supabase.from('booking_requests').select('confirmed_booking_id, requested_modality').in('confirmed_booking_id', batch),
      supabase.from('rdv_booking_holds').select('converted_booking_id, selected_modality').in('converted_booking_id', batch),
    ])
    if (chosenRequests.error || chosenHolds.error) return res.status(503).json({ error: 'upcoming_modality_unavailable' })
    for (const item of chosenRequests.data || []) {
      requestModes.set(item.confirmed_booking_id, [...(requestModes.get(item.confirmed_booking_id) || []), item.requested_modality])
    }
    for (const item of chosenHolds.data || []) {
      holdModes.set(item.converted_booking_id, [...(holdModes.get(item.converted_booking_id) || []), item.selected_modality])
    }
  }
  const serviceModes = new Map((services || []).map(s => [s.id, s.modality || []]))
  const upcomingWithModality = (bookings || []).map(booking => ({
    ...booking,
    ...resolveAgendaModality({
      requests: requestModes.get(booking.id) || [],
      holds: holdModes.get(booking.id) || [],
      serviceModalities: serviceModes.get(booking.service_id) || [],
    }),
  }))

  const result = practitioners.map(p => ({
    ...p,
    services:          (services    || []).filter(s => s.practitioner_id === p.id),
    availability_rules:(rules       || []).filter(r => r.practitioner_id === p.id),
    calendar:          (connections || []).find(c  => c.practitioner_id  === p.id) || null,
    upcoming_bookings: upcomingWithModality.filter(b => b.practitioner_id === p.id),
    exceptions:        (exceptions  || []).filter(e => e.practitioner_id === p.id),
    pending_requests:  secretariatRequests.filter(r => r.practitioner_id === p.id).map(r => ({
      ...r,
      google_event_id: r.confirmed_booking_id ? (googleEventMap[r.confirmed_booking_id] ?? null) : null,
    })),
  }))

  return res.status(200).json({ practitioners: result })
}

// ── action=attention : petits compteurs propriétaire (lecture seule) ──────────
// Les chiffres suivent les statuts réels, pas les e-mails Gmail et pas les
// événements analytiques. Aucune information personnelle n'est retournée.
async function handleAttention(req, res, supabase, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const { data: practitioners, error: ownerError } = await supabase
    .from('booking_practitioners')
    .select('id, slug')
    .eq('owner_id', userId)
  if (ownerError) return res.status(503).json({ error: 'attention_owner_unavailable' })
  if (!practitioners?.length) return res.status(200).json({ rdv_pending: {}, email_pending: null })

  const hasEmailAccess = practitioners.some(p => p.slug === 'sebastien-seguin')
  const emailQuery = hasEmailAccess
    ? supabase.from('mediumia_email_questions')
      .select('id', { count: 'exact', head: true })
      .in('status', ['paid', 'in_progress', 'manual_review', 'refund_pending'])
    : Promise.resolve({ count: null, error: null })

  const [emailResult, ...rdvResults] = await Promise.all([
    emailQuery,
    ...practitioners.map(p => supabase.from('booking_requests')
      .select('id', { count: 'exact', head: true })
      .eq('practitioner_id', p.id)
      .eq('status', 'pending')),
  ])
  if (emailResult.error || rdvResults.some(r => r.error)) {
    return res.status(503).json({ error: 'attention_counts_unavailable' })
  }
  // Clients qui ne reçoivent pas les e-mails (#219). Une panne de ce compteur
  // ne masque jamais les autres : il vaut alors null.
  let deliveryIssues = null
  if (hasEmailAccess) {
    const delivery = await supabase.from('email_delivery_issues')
      .select('recipient', { count: 'exact', head: true }).is('resolved_at', null)
    deliveryIssues = delivery.error ? null : Number(delivery.count || 0)
  }

  return res.status(200).json({
    email_delivery_issues: deliveryIssues,
    email_pending: hasEmailAccess ? Number(emailResult.count || 0) : null,
    rdv_pending: Object.fromEntries(practitioners.map((p, i) => [p.id, Number(rdvResults[i].count || 0)])),
  })
}

// ── action=services ───────────────────────────────────────────────────────────

async function handleServices(req, res, supabase, userId) {
  if (req.method === 'GET') {
    const pid = req.query.practitioner_id
    if (!pid) return res.status(400).json({ error: 'practitioner_id requis' })
    if (!await verifyOwner(supabase, userId, pid)) return res.status(403).json({ error: 'forbidden' })
    const { data, error } = await supabase.from('booking_services').select('*').eq('practitioner_id', pid).order('sort_order')
    if (error) return res.status(500).json({ error: 'db_error', code: error.code })
    return res.status(200).json({ services: data })
  }

  if (req.method === 'POST') {
    const { practitioner_id, title, slug, description, duration_min, price_cents, modality, is_active, sort_order, booking_mode } = req.body || {}
    if (!practitioner_id || !title || !slug || !duration_min) return res.status(400).json({ error: 'practitioner_id, title, slug, duration_min requis' })
    if (!SLUG_RE.test(slug)) return res.status(400).json({ error: 'slug invalide (a-z, 0-9, tirets, 2-60 chars)' })
    if (typeof duration_min !== 'number' || duration_min <= 0) return res.status(400).json({ error: 'duration_min doit être un entier positif' })
    if (modality && !modality.every(m => ALLOWED_MODALITIES.includes(m))) return res.status(400).json({ error: 'modality invalide' })
    if (booking_mode && !['instant', 'request'].includes(booking_mode)) return res.status(400).json({ error: 'booking_mode invalide (instant | request)' })
    if (!await verifyOwner(supabase, userId, practitioner_id)) return res.status(403).json({ error: 'forbidden' })
    const { data, error } = await supabase.from('booking_services').insert({
      practitioner_id, title, slug, description: description || '',
      duration_min, price_cents: price_cents ?? null, currency: 'EUR',
      modality: modality || [], is_active: is_active !== false, sort_order: sort_order || 0,
      booking_mode: booking_mode || 'instant',
    }).select().single()
    if (error) return res.status(400).json({ error: error.message, code: error.code })
    return res.status(201).json({ service: data })
  }

  if (req.method === 'PUT') {
    const { id, practitioner_id, ...fields } = req.body || {}
    if (!id || !practitioner_id) return res.status(400).json({ error: 'id et practitioner_id requis' })
    if (!await verifyOwner(supabase, userId, practitioner_id)) return res.status(403).json({ error: 'forbidden' })
    const ALLOWED = ['title', 'slug', 'description', 'duration_min', 'price_cents', 'modality', 'is_active', 'sort_order', 'booking_mode']
    const update = {}
    for (const k of ALLOWED) if (k in fields) update[k] = fields[k]
    if (update.slug && !SLUG_RE.test(update.slug)) return res.status(400).json({ error: 'slug invalide' })
    if (update.modality && !update.modality.every(m => ALLOWED_MODALITIES.includes(m))) return res.status(400).json({ error: 'modality invalide' })
    if (update.booking_mode && !['instant', 'request'].includes(update.booking_mode)) return res.status(400).json({ error: 'booking_mode invalide (instant | request)' })
    const { data, error } = await supabase.from('booking_services')
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq('id', id).eq('practitioner_id', practitioner_id).select().single()
    if (error) return res.status(400).json({ error: error.message, code: error.code })
    return res.status(200).json({ service: data })
  }

  if (req.method === 'DELETE') {
    const { id, practitioner_id } = req.query
    if (!id || !practitioner_id) return res.status(400).json({ error: 'id et practitioner_id requis' })
    if (!await verifyOwner(supabase, userId, practitioner_id)) return res.status(403).json({ error: 'forbidden' })
    const { error } = await supabase.from('booking_services').delete().eq('id', id).eq('practitioner_id', practitioner_id)
    if (error) return res.status(400).json({ error: error.message })
    return res.status(200).json({ deleted: true })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}

// ── action=availability ───────────────────────────────────────────────────────

async function handleAvailability(req, res, supabase, userId) {
  const pid = req.query.practitioner_id || req.body?.practitioner_id
  if (!pid) return res.status(400).json({ error: 'practitioner_id requis' })
  if (!await verifyOwner(supabase, userId, pid)) return res.status(403).json({ error: 'forbidden' })

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('booking_availability_rules')
      .select('id, day_of_week, start_time, end_time').eq('practitioner_id', pid)
      .order('day_of_week').order('start_time')
    if (error) return res.status(500).json({ error: 'db_error', code: error.code })
    return res.status(200).json({ rules: data })
  }

  if (req.method === 'PUT') {
    const { rules } = req.body || {}
    if (!Array.isArray(rules)) return res.status(400).json({ error: 'rules (tableau) requis' })
    for (const r of rules) {
      if (typeof r.day_of_week !== 'number' || r.day_of_week < 0 || r.day_of_week > 6)
        return res.status(400).json({ error: 'day_of_week doit être entre 0 (Lun) et 6 (Dim)' })
      if (!r.start_time || !TIME_RE.test(r.start_time))
        return res.status(400).json({ error: 'start_time invalide (HH:MM)' })
      if (!r.end_time || !TIME_RE.test(r.end_time))
        return res.status(400).json({ error: 'end_time invalide (HH:MM)' })
      if (r.start_time >= r.end_time)
        return res.status(400).json({ error: `Créneau invalide jour ${r.day_of_week}: end_time doit être après start_time` })
    }
    const { error: delErr } = await supabase.from('booking_availability_rules').delete().eq('practitioner_id', pid)
    if (delErr) return res.status(500).json({ error: 'db_error_delete', code: delErr.code })
    if (rules.length === 0) return res.status(200).json({ rules: [] })
    const { data, error: insErr } = await supabase.from('booking_availability_rules')
      .insert(rules.map(r => ({ practitioner_id: pid, day_of_week: r.day_of_week, start_time: r.start_time, end_time: r.end_time })))
      .select('id, day_of_week, start_time, end_time')
    if (insErr) return res.status(500).json({ error: 'db_error_insert', code: insErr.code })
    return res.status(200).json({ rules: data })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}

// ── action=settings ───────────────────────────────────────────────────────────

async function handleSettings(req, res, supabase, userId) {
  const pid = req.query.practitioner_id || req.body?.practitioner_id
  if (!pid) return res.status(400).json({ error: 'practitioner_id requis' })
  if (!await verifyOwner(supabase, userId, pid)) return res.status(403).json({ error: 'forbidden' })

  const SELECT = 'id, booking_horizon_days, buffer_before_min, buffer_after_min, min_advance_hours, max_per_day, booking_enabled, timezone'

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('booking_practitioners').select(SELECT).eq('id', pid).single()
    if (error) return res.status(500).json({ error: 'db_error', code: error.code })
    return res.status(200).json({ settings: data })
  }

  if (req.method === 'PUT') {
    const body = req.body || {}
    const update = {}
    for (const k of SETTINGS_FIELDS) if (k in body) update[k] = body[k]
    if (!Object.keys(update).length) return res.status(400).json({ error: 'Aucun champ modifiable fourni' })
    for (const f of ['booking_horizon_days', 'buffer_before_min', 'buffer_after_min', 'min_advance_hours']) {
      if (f in update && (typeof update[f] !== 'number' || update[f] < 0 || !Number.isInteger(update[f])))
        return res.status(400).json({ error: `${f} doit être un entier ≥ 0` })
    }
    if ('max_per_day' in update && update.max_per_day !== null && (typeof update.max_per_day !== 'number' || update.max_per_day < 1))
      return res.status(400).json({ error: 'max_per_day doit être un entier ≥ 1 ou null' })
    if ('booking_enabled' in update && typeof update.booking_enabled !== 'boolean')
      return res.status(400).json({ error: 'booking_enabled doit être un booléen' })
    const { data, error } = await supabase.from('booking_practitioners')
      .update({ ...update, updated_at: new Date().toISOString() }).eq('id', pid).select(SELECT).single()
    if (error) return res.status(400).json({ error: error.message, code: error.code })
    return res.status(200).json({ settings: data })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}

// ── action=exceptions ─────────────────────────────────────────────────────────

async function handleExceptions(req, res, supabase, userId) {
  const pid = req.query.practitioner_id || req.body?.practitioner_id
  if (!pid) return res.status(400).json({ error: 'practitioner_id requis' })
  if (!await verifyOwner(supabase, userId, pid)) return res.status(403).json({ error: 'forbidden' })

  if (req.method === 'GET') {
    const { data, error } = await supabase.from('booking_exceptions')
      .select('id, exception_date, exception_type, slots, note').eq('practitioner_id', pid).order('exception_date')
    if (error) return res.status(500).json({ error: 'db_error', code: error.code })
    return res.status(200).json({ exceptions: data || [] })
  }

  if (req.method === 'PUT') {
    const { exception_date, exception_type, slots, note } = req.body || {}
    if (!exception_date || !/^\d{4}-\d{2}-\d{2}$/.test(exception_date))
      return res.status(400).json({ error: 'exception_date requis (YYYY-MM-DD)' })
    if (!['closed', 'modified'].includes(exception_type))
      return res.status(400).json({ error: 'exception_type doit être "closed" ou "modified"' })
    const { data, error } = await supabase.from('booking_exceptions')
      .upsert({ practitioner_id: pid, exception_date, exception_type, slots: slots || null, note: note || null },
               { onConflict: 'practitioner_id,exception_date' })
      .select().single()
    if (error) return res.status(400).json({ error: error.message, code: error.code })
    return res.status(200).json({ exception: data })
  }

  if (req.method === 'DELETE') {
    const { id } = req.query
    if (!id) return res.status(400).json({ error: 'id requis' })
    const { error } = await supabase.from('booking_exceptions').delete().eq('id', id).eq('practitioner_id', pid)
    if (error) return res.status(400).json({ error: error.message })
    return res.status(200).json({ deleted: true })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}

// ── Emails de confirmation booking (action=requests confirm) ──────────────────

function buildConfirmationHtml({ firstName, svcTitle, dateStr, timeStr, location, finalPrice, cancelUrl }) {
  const locLine = location
    ? `<p style="margin:8px 0 0;font-size:13px;color:#4A3F6B;"><strong>Lieu :</strong><br>${escapeHtml(location)}</p>`
    : ''
  const priceLine = finalPrice != null
    ? `<p style="margin:8px 0 0;font-size:13px;color:#4A3F6B;"><strong>Montant total :</strong> ${(finalPrice / 100).toFixed(2)} € TTC</p>`
    : ''
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Rendez-vous confirmé</title></head>
<body style="margin:0;padding:0;background:#F5F4EF;font-family:Georgia,serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F5F4EF;padding:32px 16px;">
<tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="background:#FAFAF7;border-radius:16px;overflow:hidden;border:1px solid #E8E2D9;">
<tr><td style="background:#1A1535;padding:28px 32px;">
<p style="margin:0;font-size:22px;color:#C9A84C;font-family:Georgia,serif;">MediumIA</p>
</td></tr>
<tr><td style="padding:32px;">
<h1 style="margin:0 0 8px;font-size:20px;color:#1A1535;font-family:Georgia,serif;">Votre rendez-vous est confirmé</h1>
<p style="margin:0 0 24px;font-size:14px;color:#4A3F6B;">Bonjour ${escapeHtml(firstName)},</p>
<div style="background:#F0EDE8;border-radius:12px;padding:20px 24px;margin-bottom:24px;">
<p style="margin:0;font-size:14px;color:#1A1535;font-weight:bold;">${escapeHtml(titreSansTiret(svcTitle))}</p>
<p style="margin:8px 0 0;font-size:13px;color:#4A3F6B;"><strong>Date :</strong> ${escapeHtml(dateStr)}</p>
<p style="margin:4px 0 0;font-size:13px;color:#4A3F6B;"><strong>Heure :</strong> ${escapeHtml(timeStr)}</p>
${locLine}${priceLine}
</div>
<p style="margin:0;font-size:13px;color:#4A3F6B;line-height:1.6;">
Si vous avez des questions, n'hésitez pas à nous contacter en répondant directement à cet email.
</p>
<p style="margin:20px 0 0;font-size:13px;color:#4A3F6B;line-height:1.6;">Un empêchement ? Vous pouvez changer la date ou annuler vous-même jusqu’à 48 heures avant le rendez-vous.</p>
<p style="margin:16px 0 0;"><a href="${escapeHtml(cancelUrl)}" style="display:inline-block;background:#1A1535;color:#C9A84C;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold;">Changer la date ou annuler</a></p>
<p style="margin:14px 0 0;font-size:11px;color:#9C8E7A;line-height:1.5;">À moins de 48 heures, contactez directement Sébastien.</p>
<p style="margin:24px 0 0;font-size:13px;color:#4A3F6B;">À bientôt,<br><strong>L'équipe MediumIA</strong></p>
</td></tr>
<tr><td style="background:#F0EDE8;padding:16px 32px;">
<p style="margin:0;font-size:11px;color:#9C8E7A;text-align:center;">Vous recevez cet email car vous avez effectué une demande de rendez-vous sur notre plateforme.</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`
}

function buildConfirmationText({ firstName, svcTitle, dateStr, timeStr, location, finalPrice, cancelUrl }) {
  const lines = [
    `Bonjour ${firstName},`,
    '',
    'Votre rendez-vous est confirmé.',
    '',
    `Prestation : ${titreSansTiret(svcTitle)}`,
    `Date : ${dateStr}`,
    `Heure : ${timeStr}`,
  ]
  if (location) lines.push(`Lieu : ${location}`)
  if (finalPrice != null) lines.push(`Montant total : ${(finalPrice / 100).toFixed(2)} € TTC`)
  lines.push('', 'Un empêchement ? Vous pouvez changer la date ou annuler vous-même jusqu’à 48 heures avant le rendez-vous :', cancelUrl)
  lines.push('', 'À moins de 48 heures, contactez directement Sébastien.', '', "L'équipe MediumIA")
  return lines.join('\n')
}

async function sendConfirmationEmailClient({ customerEmail, firstName, svcTitle, startsAt, timezone, location, finalPrice, bookingId, cancelUrl, idempotencyKey }) {
  const tz = timezone || 'Europe/Paris'
  const d = new Date(startsAt)
  const dateStr = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(d)
  const timeStr = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(d)
  const capDate = dateStr.charAt(0).toUpperCase() + dateStr.slice(1)
  return sendEmail({
    to:             customerEmail,
    subject:        'MediumIA : votre rendez-vous est confirmé',
    html:           buildConfirmationHtml({ firstName, svcTitle, dateStr: capDate, timeStr, location, finalPrice, cancelUrl }),
    text:           buildConfirmationText({ firstName, svcTitle, dateStr: capDate, timeStr, location, finalPrice, cancelUrl }),
    idempotencyKey: idempotencyKey || `booking-confirmation-client/${bookingId}`,
  })
}

// ── action=bookings ───────────────────────────────────────────────────────────

async function handleBookings(req, res, supabase, userId) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  if (process.env.VERCEL_ENV !== 'preview') {
    return res.status(403).json({ error: 'Cette opération est réservée à la Preview.' })
  }

  const { id, practitioner_id, operation } = req.body || {}
  if (operation !== 'resend_confirmation') {
    return res.status(400).json({ error: 'operation invalide' })
  }
  if (!id || !practitioner_id) {
    return res.status(400).json({ error: 'id et practitioner_id requis' })
  }
  if (!await verifyOwner(supabase, userId, practitioner_id)) {
    return res.status(403).json({ error: 'forbidden' })
  }

  // Contrôle booléen uniquement : l'adresse complète n'est jamais renvoyée ni journalisée.
  if (!resendSenderUsesVerifiedDomain()) {
    return res.status(503).json({
      error: 'L’expéditeur Resend Preview n’utilise pas le domaine vérifié mail.mediumia.fr.',
      sender_domain_valid: false,
    })
  }

  const { data: booking, error: bookingErr } = await supabase
    .from('bookings')
    .select('id, practitioner_id, service_id, customer_first_name, customer_email, starts_at, timezone, status')
    .eq('id', id)
    .eq('practitioner_id', practitioner_id)
    .single()

  if (bookingErr || !booking) return res.status(404).json({ error: 'Rendez-vous introuvable.' })
  if (booking.status !== 'confirmed') {
    return res.status(409).json({ error: 'Seul un rendez-vous confirmé peut recevoir une nouvelle confirmation.' })
  }
  if (!booking.customer_email) {
    return res.status(409).json({ error: 'Aucune adresse e-mail n’est associée à ce rendez-vous.' })
  }

  const { data: service } = await supabase
    .from('booking_services')
    .select('title')
    .eq('id', booking.service_id)
    .maybeSingle()

  // Le token brut ne quitte jamais cette invocation serveur. Seul son hash est stocké.
  const cancellation = createCancellationToken()
  const tokenCreatedAt = new Date().toISOString()
  const { data: updatedBooking, error: tokenErr } = await supabase
    .from('bookings')
    .update({
      cancellation_token_hash: cancellation.tokenHash,
      cancellation_token_created_at: tokenCreatedAt,
    })
    .eq('id', booking.id)
    .eq('practitioner_id', practitioner_id)
    .eq('status', 'confirmed')
    .select('id, cancellation_token_created_at')
    .single()

  if (tokenErr || !updatedBooking) {
    return res.status(500).json({ error: 'Impossible de régénérer le lien d’annulation.' })
  }

  const emailResult = await sendConfirmationEmailClient({
    customerEmail: booking.customer_email,
    firstName: booking.customer_first_name,
    svcTitle: service?.title || 'Rendez-vous MediumIA',
    startsAt: booking.starts_at,
    timezone: booking.timezone || 'Europe/Paris',
    location: null,
    finalPrice: null,
    bookingId: booking.id,
    cancelUrl: bookingCancellationUrl(cancellation.token),
    idempotencyKey: `booking-confirmation-client/${booking.id}/resend/${cancellation.tokenHash.slice(0, 16)}`,
  })

  if (emailResult.status !== 'sent') {
    return res.status(502).json({
      error: 'Le nouveau lien a été sécurisé, mais Resend n’a pas accepté l’e-mail.',
      sender_domain_valid: true,
      token_hash_updated: true,
      email_confirmation: emailResult.status,
    })
  }

  return res.status(200).json({
    sender_domain_valid: true,
    token_hash_updated: true,
    email_confirmation: 'sent',
  })
}

// ── action=requests ───────────────────────────────────────────────────────────

async function handleRequests(req, res, supabase, userId) {
  const pid = req.query.practitioner_id || req.body?.practitioner_id
  if (!pid) return res.status(400).json({ error: 'practitioner_id requis' })
  if (!await verifyOwner(supabase, userId, pid)) return res.status(403).json({ error: 'forbidden' })

  if (req.method === 'GET') {
    const status = req.query.status
    let q = supabase.from('booking_requests').select('*').eq('practitioner_id', pid)
    if (status) q = q.eq('status', status)
    q = q.order('created_at', { ascending: false }).limit(100)
    const { data, error } = await q
    if (error) return res.status(500).json({ error: 'db_error', code: error.code })
    return res.status(200).json({ requests: await enrichSecretariatRequests(supabase, userId, data || []) })
  }

  if (req.method === 'POST') {
    const result = await createWaitlistRequest(supabase, pid, req.body)
    return res.status(result.status).json(result.body)
  }

  if (req.method === 'PUT') {
    const { id, status, operation, practitioner_notes, travel_fee_cents, final_price_cents, scheduled_at } = req.body || {}
    if (!id) return res.status(400).json({ error: 'id requis' })

    const VALID_STATUSES = ['pending', 'contacted', 'scheduled', 'rejected', 'cancelled', 'handled']
    if (status && !VALID_STATUSES.includes(status)) return res.status(400).json({ error: 'status invalide' })

    const { data: request, error: reqErr } = await supabase
      .from('booking_requests').select('*').eq('id', id).eq('practitioner_id', pid).single()
    if (reqErr || !request) return res.status(404).json({ error: 'Demande introuvable' })

    // Owner-only reversible archive for Lumia / site requests already dealt with.
    // Changing this label must NEVER create a booking, modify Google Calendar,
    // take payment, or notify a customer.
    if (status === 'handled' || request.status === 'handled') {
      const allowed = Object.keys(req.body || {})
        .every((field) => ['id', 'practitioner_id', 'status'].includes(field))
      const archiveAllowed = status === 'handled'
        && ['pending', 'contacted'].includes(request.status)
        && !request.confirmed_booking_id
      const reopenAllowed = status === 'pending'
        && request.status === 'handled'
        && !request.confirmed_booking_id
      if (!allowed || (!archiveAllowed && !reopenAllowed)) {
        return res.status(409).json({ error: 'transition_archivage_interdite' })
      }
      const { data: changed, error: changeError } = await supabase
        .from('booking_requests')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('practitioner_id', pid)
        .eq('status', request.status)
        .is('confirmed_booking_id', null)
        .select('*').maybeSingle()
      if (changeError) return res.status(503).json({ error: 'archivage_indisponible' })
      if (!changed) return res.status(409).json({ error: 'demande_modifiee_entre_temps' })
      return res.status(200).json({ request: changed })
    }

    // ── operation=sync_google : retry synchronisation Google Calendar ──────────
    if (operation === 'sync_google') {
      if (!request.confirmed_booking_id || request.status !== 'scheduled') {
        return res.status(400).json({ error: 'Demande non confirmée ou déjà planifiée introuvable.' })
      }

      const [{ data: booking }, { data: svcSync }] = await Promise.all([
        supabase.from('bookings')
          .select('id, google_event_id, customer_first_name, customer_last_name, customer_phone, customer_email, customer_message, starts_at, ends_at, timezone')
          .eq('id', request.confirmed_booking_id).single(),
        supabase.from('booking_services').select('title').eq('id', request.service_id).single(),
      ])

      if (!booking) return res.status(404).json({ error: 'Booking introuvable.' })

      // Jamais de Google Meet : la visio passe par WhatsApp ou FaceTime.
      const syncResult = await syncBookingToGoogleCalendar(requestCalendarSync({
        supabase, practitionerId: pid, booking, request, serviceTitle: svcSync?.title,
      }))

      let gStatus
      if (syncResult.status === 'synced' || syncResult.status === 'already_synced') {
        gStatus = 'synced'
      } else if (syncResult.reason === 'insufficientPermissions' || syncResult.reason === 'forbidden') {
        gStatus = 'permission_missing'
      } else {
        gStatus = syncResult.status // not_connected | failed
      }
      return res.status(200).json({ google_sync: gStatus, google_event_id: syncResult.google_event_id })
    }

    if (status === 'scheduled') {
      if (!scheduled_at) return res.status(400).json({ error: 'scheduled_at requis pour confirmer le RDV' })
      const scheduledDate = new Date(scheduled_at)
      if (isNaN(scheduledDate.getTime())) return res.status(400).json({ error: 'scheduled_at invalide (ISO 8601 attendu)' })

      // Validation des montants — entier strict (1250.7 est refusé, pas arrondi)
      const travelFeeRaw  = travel_fee_cents  != null ? Number(travel_fee_cents)  : 0
      const finalPriceRaw = final_price_cents != null ? Number(final_price_cents) : null
      if (!Number.isFinite(travelFeeRaw) || !Number.isInteger(travelFeeRaw) || travelFeeRaw < 0) {
        return res.status(400).json({ error: 'travel_fee_cents invalide (entier >= 0 requis)' })
      }
      if (finalPriceRaw != null && (!Number.isFinite(finalPriceRaw) || !Number.isInteger(finalPriceRaw) || finalPriceRaw < 0)) {
        return res.status(400).json({ error: 'final_price_cents invalide (entier >= 0 requis)' })
      }
      const travelFee  = travelFeeRaw
      const finalPrice = finalPriceRaw

      // Garde anti-double-confirmation (le RPC refait cette vérification sous verrou)
      if (request.confirmed_booking_id || request.status === 'scheduled') {
        return res.status(409).json({ error: 'Cette demande a déjà été confirmée.', booking_id: request.confirmed_booking_id })
      }
      if (['rejected', 'cancelled'].includes(request.status)) {
        return res.status(409).json({ error: `Impossible de confirmer une demande en statut "${request.status}".` })
      }
      if (!request.service_id) {
        return res.status(409).json({ error: 'Choisissez d’abord la prestation de cette demande.' })
      }
      if (!request.customer_first_name || !request.customer_last_name || !request.customer_email) {
        return res.status(409).json({ error: 'Complétez le prénom, le nom et l’e-mail du client avant de confirmer.' })
      }

      // Créneau déjà proposé à quelqu'un d'autre qui n'a pas dit non : on ne le
      // donne pas à cette demande.
      try {
        const { data: svcOffer } = await supabase.from('booking_services').select('duration_min').eq('id', request.service_id).single()
        const offered = await pendingOffers({ supabase, practitionerId: pid, fromMs: scheduledDate.getTime(), toMs: scheduledDate.getTime() + (svcOffer?.duration_min || 60) * 60_000 })
        const other = offered.find(o => !sameOfferPerson(o, request))
        if (other) return res.status(409).json({ error: `Ce créneau est déjà proposé${other.customer_first_name ? ` à ${other.customer_first_name}` : ' à une autre personne'}. Notez d’abord sa réponse négative dans « Proposer un créneau ».` })
      } catch {
        return res.status(503).json({ error: 'Impossible de vérifier les créneaux déjà proposés. Réessayez dans un instant.' })
      }

      // ── Google FreeBusy (optionnel — fail open si non connecté ou erreur réseau) ──
      const { data: conn } = await supabase.from('booking_calendar_connections')
        .select('access_token_enc, refresh_token_enc, token_expiry, google_calendar_id')
        .eq('practitioner_id', pid).eq('is_active', true).single()

      if (conn) {
        if (!conn.google_calendar_id || conn.google_calendar_id === 'primary') {
          return res.status(503).json({ error: 'Aucun calendrier Google dédié n’est configuré.' })
        }
        try {
          const [{ data: svcFB }, { data: practFB }] = await Promise.all([
            supabase.from('booking_services').select('duration_min').eq('id', request.service_id).single(),
            supabase.from('booking_practitioners').select('buffer_before_min, buffer_after_min').eq('id', pid).single(),
          ])
          const durationMin = svcFB?.duration_min || 60
          const endsAtFB    = new Date(scheduledDate.getTime() + durationMin * 60_000)
          const bufBefore   = (practFB?.buffer_before_min ?? 0) * 60_000
          const bufAfter    = (practFB?.buffer_after_min  ?? 0) * 60_000

          let accessToken
          if (Date.now() > new Date(conn.token_expiry).getTime() - 60_000) {
            const refreshed = await refreshGoogleToken(conn.refresh_token_enc)
            accessToken = refreshed.access_token
            await supabase.from('booking_calendar_connections').update({
              access_token_enc: encrypt(accessToken),
              token_expiry:     refreshed.expires_at,
              updated_at:       new Date().toISOString(),
            }).eq('practitioner_id', pid)
          } else {
            accessToken = decrypt(conn.access_token_enc)
          }

          const fbRes = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              timeMin:  new Date(scheduledDate.getTime() - bufBefore).toISOString(),
              timeMax:  new Date(endsAtFB.getTime()     + bufAfter).toISOString(),
              timeZone: 'Europe/Paris',
              items: [{ id: conn.google_calendar_id }],
            }),
          })
          if (fbRes.ok) {
            const fbData = await fbRes.json()
            const busy = fbData.calendars?.[conn.google_calendar_id]?.busy ?? []
            if (busy.length > 0) {
              return res.status(409).json({ error: 'Ce créneau est déjà occupé dans votre Google Agenda. Choisissez une autre plage.' })
            }
          }
          // Si FreeBusy échoue (réseau, token) : on laisse passer — planification manuelle
        } catch { /* fail open */ }
      }

      // ── Confirmation atomique via RPC (verrou + anti-doublons + anti-chevauchement) ─
      const { data: rpcResult, error: rpcErr } = await supabase.rpc('confirm_booking_request', {
        p_request_id:         id,
        p_practitioner_id:    pid,
        p_scheduled_at:       scheduledDate.toISOString(),
        p_travel_fee_cents:   travelFee,
        p_final_price_cents:  finalPrice,
        p_practitioner_notes: practitioner_notes?.trim() || null,
      })

      if (rpcErr) {
        if (rpcErr.code === 'PGRST202') {
          return res.status(503).json({ error: 'Fonction confirm_booking_request non créée — appliquez docs/rdv-confirm-request-migration.sql.' })
        }
        return res.status(500).json({ error: 'Erreur lors de la confirmation.', code: rpcErr.code })
      }

      if (rpcResult?.error) {
        const MAP = {
          already_confirmed: [409, 'Cette demande a déjà été confirmée.'],
          request_not_found: [404, 'Demande introuvable.'],
          request_closed:    [409, 'Impossible de confirmer une demande clôturée.'],
          service_not_found: [500, 'Service introuvable.'],
          conflict:          [409, rpcResult.message || 'Conflit de créneau MediumIA.'],
        }
        const [httpStatus, msg] = MAP[rpcResult.error] || [500, rpcResult.error]
        return res.status(httpStatus).json({ error: msg })
      }

      // ── Post-confirmation : Google Calendar + email client ─────────────────
      const bookingId = rpcResult.booking_id

      const [{ data: confirmedBooking }, { data: confirmedSvc }] = await Promise.all([
        supabase.from('bookings')
          .select('id, google_event_id, customer_first_name, customer_last_name, customer_email, customer_phone, customer_message, starts_at, ends_at, timezone')
          .eq('id', bookingId).single(),
        supabase.from('booking_services').select('title').eq('id', request.service_id).single(),
      ])

      const locationConf = requestLocation(request)
      // Jamais de Google Meet : la visio passe par WhatsApp ou FaceTime.
      const googleSync = await syncBookingToGoogleCalendar(requestCalendarSync({
        supabase, practitionerId: pid, booking: confirmedBooking, request, serviceTitle: confirmedSvc?.title, finalPrice,
      }))

      const cancellation = createCancellationToken()
      const { error: tokenErr } = await supabase.from('bookings').update({
        cancellation_token_hash: cancellation.tokenHash,
        cancellation_token_created_at: new Date().toISOString(),
      }).eq('id', bookingId).eq('practitioner_id', pid)

      let emailStatus = tokenErr ? 'not_sent_token_error' : 'skipped'
      if (confirmedBooking?.customer_email && !tokenErr) {
        const emailRes = await sendConfirmationEmailClient({
          customerEmail: confirmedBooking.customer_email,
          firstName:     confirmedBooking.customer_first_name,
          svcTitle:      confirmedSvc?.title || '',
          startsAt:      confirmedBooking.starts_at,
          timezone:      confirmedBooking.timezone || 'Europe/Paris',
          location:      locationConf,
          finalPrice,
          bookingId,
          cancelUrl: bookingCancellationUrl(cancellation.token),
        })
        emailStatus = emailRes.status === 'sent' ? 'sent' : emailRes.status === 'not_configured' ? 'not_configured' : 'error'
      } else if (tokenErr) {
        console.error(`[rdv-admin] Échec stockage token d'annulation pour booking ${bookingId}: ${tokenErr.code}`)
      }

      const gSyncStatus = (googleSync.status === 'synced' || googleSync.status === 'already_synced')
        ? 'synced'
        : googleSync.status === 'not_connected' ? 'not_connected' : 'failed'

      return res.status(200).json({
        booking_id:         bookingId,
        scheduled_at:       scheduledDate.toISOString(),
        google_sync:        gSyncStatus,
        google_event_id:    googleSync.google_event_id,
        email_confirmation: emailStatus,
      })
    }

    const update = { updated_at: new Date().toISOString() }
    if (status) update.status = status
    if ('practitioner_notes' in (req.body || {})) update.practitioner_notes = practitioner_notes ?? null

    // Compléter une demande encore ouverte (ex. détectée dans un message) :
    // prestation réelle du praticien et coordonnées du client.
    const body = req.body || {}
    const CONTACT_FIELDS = ['customer_first_name', 'customer_last_name', 'customer_email', 'customer_phone']
    const editsContact = CONTACT_FIELDS.some(f => f in body) || 'service_id' in body || 'video_channel' in body
    if (editsContact) {
      if (!['pending', 'contacted'].includes(request.status)) {
        return res.status(409).json({ error: 'Seule une demande ouverte peut être complétée.' })
      }
      if ('service_id' in body) {
        const { data: svcEdit } = await supabase.from('booking_services')
          .select('id').eq('id', body.service_id).eq('practitioner_id', pid).eq('is_active', true).maybeSingle()
        if (!svcEdit) return res.status(400).json({ error: 'Prestation inconnue pour ce praticien.' })
        update.service_id = svcEdit.id
      }
      for (const field of CONTACT_FIELDS) {
        if (!(field in body)) continue
        const value = String(body[field] ?? '').trim().slice(0, field === 'customer_email' ? 254 : 80)
        if (field === 'customer_email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          return res.status(400).json({ error: 'Adresse e-mail invalide.' })
        }
        update[field] = value ? (field === 'customer_email' ? value.toLowerCase() : value) : null
      }
      if ('video_channel' in body) {
        if (!('video_channel' in request) || request.requested_modality !== 'video') {
          return res.status(400).json({ error: 'Le canal visio ne concerne qu’une demande en visio.' })
        }
        if (!VIDEO_CHANNELS.includes(body.video_channel)) return res.status(400).json({ error: 'Canal visio invalide.' })
        update.video_channel = body.video_channel
      }
      if ('needs_review' in request) {
        const next = { ...request, ...update }
        update.needs_review = !next.service_id || !next.customer_first_name || !next.customer_last_name || !next.customer_email
      }
    }
    if ('travel_fee_cents' in (req.body || {})) {
      const v = travel_fee_cents != null ? Number(travel_fee_cents) : 0
      if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) {
        return res.status(400).json({ error: 'travel_fee_cents invalide (entier >= 0 requis)' })
      }
      update.travel_fee_cents = v
    }
    if ('final_price_cents' in (req.body || {})) {
      if (final_price_cents == null) {
        update.final_price_cents = null
      } else {
        const v = Number(final_price_cents)
        if (!Number.isFinite(v) || !Number.isInteger(v) || v < 0) {
          return res.status(400).json({ error: 'final_price_cents invalide (entier >= 0 requis)' })
        }
        update.final_price_cents = v
      }
    }

    const { data, error } = await supabase.from('booking_requests')
      .update(update).eq('id', id).select().single()
    if (error) return res.status(400).json({ error: error.message, code: error.code })
    return res.status(200).json({ request: data })
  }

  return res.status(405).json({ error: 'Method not allowed' })
}

// ── Router principal ──────────────────────────────────────────────────────────

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  // Lumia Intake : jeton dédié (LUMIA_INTAKE_TOKEN), pas de compte Supabase.
  // Seulement importer une demande et lister les prestations ; jamais Google.
  if (req.query.action === 'lumia-rdv-intake' || req.query.action === 'lumia-services') {
    const result = await handleLumiaApi({ req, action: req.query.action })
    return res.status(result.status).json(result.body)
  }

  // Boîte de réception Lumia (V2) : jeton distinct (LUMIA_INBOX_TOKEN), écriture
  // seule d'un message texte reçu ; sans ce secret, 503 et rien n'est stocké.
  if (req.query.action === 'lumia-message-intake') {
    const result = await handleLumiaInboxApi({ req })
    return res.status(result.status).json(result.body)
  }

  const auth = await requireAuth(req)
  if (auth.error) return res.status(auth.status).json({ error: auth.error })

  const supabase = getSupabaseAdmin()
  const { userId } = auth
  const action = req.query.action || 'me'

  switch (action) {
    case 'agenda': {
      let result
      if (req.method === 'GET') result = await getUnifiedAgenda({ supabase, userId, query: req.query })
      else if (req.method === 'POST' && req.body?.op === 'reschedule') result = await rescheduleAgendaBooking({ supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'google_candidates') result = await listAttachableGoogleEvents({ supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'attach_google') result = await attachGoogleEvent({ supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'create_manual') result = await createManualBooking({ supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'change_service') result = await changeAgendaBookingService({ supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'no_show') result = await markAgendaNoShow({ supabase, userId, input: req.body })
       else if (req.method === 'POST' && req.body?.op === 'session_outcome') result = await setAgendaSessionOutcome({ supabase, userId, input: req.body })
      else result = { status: 405, body: { error: 'Method not allowed' } }
      return res.status(result.status).json(result.body)
    }
    case 'agenda-history': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getAgendaBookingHistory({ supabase, userId, bookingId: String(req.query.booking_id || '') })
      return res.status(result.status).json(result.body)
    }
    case 'agenda-sync': {
      if (req.method !== 'POST' || req.body?.op !== 'retry') return res.status(405).json({ error: 'Method not allowed' })
      const bookingId = String(req.body.booking_id || '')
      const owned = await getOwnedAgendaBooking(supabase, userId, bookingId)
      if (owned.error) return res.status(503).json({ error: 'booking_unavailable' })
      if (!owned.data || !owned.data.google_event_id || owned.data.booking_source !== 'mediumia') return res.status(404).json({ error: 'booking_not_found' })
      const result = await processRdvCalendarSyncJob({ supabase, userId, bookingId, idempotencyKey: req.body.idempotency_key })
      return res.status(result.status).json(result.body)
    }
    case 'me':           return handleMe(req, res, supabase, userId)
    case 'attention':    return handleAttention(req, res, supabase, userId)
    case 'review-request-stats': {
      const result = await getReviewRequestStats({ db: supabase, userId, method: req.method })
      return res.status(result.status).json(result.body)
    }
    case 'quiz-commercial': {
      const result = await getQuizCommercial({db:supabase,userId,method:req.method,period:req.query.period})
      return res.status(result.status).json(result.body)
    }
    case 'services':     return handleServices(req, res, supabase, userId)
    case 'availability': return handleAvailability(req, res, supabase, userId)
    case 'settings':     return handleSettings(req, res, supabase, userId)
    case 'exceptions':   return handleExceptions(req, res, supabase, userId)
    case 'rdv-message-history': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getRdvMessageHistory({ db: supabase, userId, query: req.query })
      return res.status(result.status).json(result.body)
    }
    case 'requests':     return handleRequests(req, res, supabase, userId)
    case 'bookings':     return handleBookings(req, res, supabase, userId)
    case 'collection-bookings': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getManualPaymentBookings({ supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
      return res.status(result.status).json(result.body)
    }
    case 'collection-list': {
      const result = await handleCollectionList({ supabase, userId, method: req.method, query: req.query || {}, body: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'booking-balances': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getBookingBalances({ supabase, userId, practitionerId: req.query.practitioner_id, ids: req.query.ids })
      return res.status(result.status).json(result.body)
    }
    case 'secretariat-today': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getSecretariatToday({ supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
      return res.status(result.status).json(result.body)
    }
    case 'session-reminders': {
      if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' })
      const result = req.method === 'GET'
        ? await getSessionReminders({ supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
        : await setSessionReminder({ supabase, userId, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'day-note': {
      const result = await handleDayNote({ db: supabase, userId, method: req.method, query: req.query, body: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'phone-search': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await searchByPhone({ db: supabase, userId, query: req.query })
      return res.status(result.status).json(result.body)
    }
    case 'ignored-contacts': {
      const result = await handleIgnoredContacts({ db: supabase, userId, method: req.method, query: req.query, body: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'request-followup': {
      if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' })
      const result = await setRequestFollowup({ db: supabase, userId, body: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'incomplete-reservations': {
      if (req.method === 'PUT') {
        const result = await setIncompleteFollowup({supabase,userId,practitionerId:req.query.practitioner_id,input:req.body || {}})
        return res.status(result.status).json(result.body)
      }
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getIncompleteReservations({ supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
      return res.status(result.status).json(result.body)
    }
    case 'payment-transfers': {
      const result = await handlePaymentTransferAdmin({ supabase, userId, method: req.method, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'bank-bookings': {
      const result = await handleBankBookingAdmin({supabase,userId,method:req.method,query:req.query||{},input:req.body||{}})
      return res.status(result.status).json(result.body)
    }
    case 'cheque-deposits': {
      let result
      if (req.method === 'GET') result = await listChequeDeposits({ supabase, userId, query: req.query || {} })
      else if (req.method === 'POST' && req.body?.op === 'track') result = await trackChequeEntry({ supabase, userId, input: req.body })
      else if (req.method === 'POST') result = await updateChequeDeposit({ supabase, userId, input: req.body || {} })
      else result = { status: 405, body: { error: 'Method not allowed' } }
      return res.status(result.status).json(result.body)
    }
    case 'day-payments': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getDayPayments({ supabase, userId, practitionerId: req.query.practitioner_id, day: req.query.day })
      return res.status(result.status).json(result.body)
    }
    case 'nouvelles': {
      // Nouvelles aux abonnés et intérêt pour les ateliers : administration seulement.
      const access = await isProPlatformAdmin(supabase, userId)
      if (access.error) return res.status(500).json({ error: access.error })
      if (!access.allowed) return res.status(403).json({ error: 'pilotage_forbidden' })
      const result = await handleNewsletterAdmin({ db: supabase, userId, method: req.method, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'campaigns': {
      // Campagnes événementielles (cadeaux ChronoSphère) : administration seulement.
      const access = await isProPlatformAdmin(supabase, userId)
      if (access.error) return res.status(500).json({ error: access.error })
      if (!access.allowed) return res.status(403).json({ error: 'pilotage_forbidden' })
      const result = await handleCampaignsAdmin({ db: supabase, userId, method: req.method, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'pro-members': {
      // Invitations MediumIA Pro (Réseau) : réservé à l'administration.
      const access = await isProPlatformAdmin(supabase, userId)
      if (access.error) return res.status(500).json({ error: access.error })
      if (!access.allowed) return res.status(403).json({ error: 'pilotage_forbidden' })
      let result
      if (req.method === 'GET') result = await listProMembers({ db: supabase })
      else if (req.method === 'POST' && req.body?.op === 'invite') result = await inviteProMember({ db: supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'revoke') result = await revokeProInvitation({ db: supabase, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'publish') result = await setFicheAssistantPublic({ db: supabase, userId, input: req.body })
      else result = { status: 400, body: { error: 'invalid_request' } }
      return res.status(result.status).json(result.body)
    }
    case 'slot-offers': {
      // Créneaux d'urgence proposés par lien personnel (propriétaire du profil).
      let result
      if (req.method === 'GET' && req.query.booking_id) result = await getNextSessionContext({ db: supabase, userId, practitionerId: String(req.query.practitioner_id || ''), bookingId: String(req.query.booking_id) })
      else if (req.method === 'GET') result = await listSlotOffers({ db: supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
      else if (req.method === 'POST' && req.body?.op === 'create') result = await createSlotOffer({ db: supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'choices') result = await createSlotChoices({ db: supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'release') result = await releaseSlotChoices({ db: supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'cancel') result = await cancelSlotOffer({ db: supabase, userId, input: req.body })
      else if (req.method === 'POST' && req.body?.op === 'contact') result = await updateSlotOfferContact({ db: supabase, userId, input: req.body })
      else result = { status: 400, body: { error: 'invalid_request' } }
      return res.status(result.status).json(result.body)
    }
    case 'oracle-finance': {
      if (req.method !== 'GET') return res.status(405).end()
      const result = await oracleIncome({ supabase, userId, query: req.query })
      res.setHeader('Cache-Control', 'no-store')
      return res.status(result.status).json(result.body)
    }
    case 'chronosphere-finance': {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
      const result = await getChronosphereIncome({ supabase, userId, query: req.query })
      return res.status(result.status).json(result.body)
    }
    case 'conference-stats': {
      const result = await getPilotageConferenceStats({ supabase, userId, method: req.method })
      return res.status(result.status).json(result.body)
    }
    case 'deposit-settlements': {
      // Arrhes des RDV annulés : rembourser, transférer, conserver (administration).
      const input = req.body || {}
      let result
      if (req.method === 'GET') result = await listDepositSettlements({ supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
      else if (req.method === 'POST' && input.op === 'refund') result = await refundBookingDeposit({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'transfer') result = await transferBookingDeposit({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'retain') result = await retainBookingDeposit({ supabase, userId, input })
      else result = { status: 400, body: { error: 'invalid_request' } }
      return res.status(result.status).json(result.body)
    }
    case 'email-delivery': {
      // Clients qui ne reçoivent pas les e-mails (webhook Resend, #219).
      const result = await handleEmailDeliveryAdmin({ db: supabase, userId, method: req.method, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'email-questions': {
      const result = await handleEmailQuestionsAdmin({ db: supabase, userId, method: req.method, query: req.query || {}, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'lumia-booking-cancel': {
      // Phase 3B is deliberately dormant: the helper refuses before any RPC
      // while LUMIA_ALLOWED_ACTIONS remains [].  It derives owner_id from this
      // authenticated request and never trusts ownership from the body.
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
      const result = await handleLumiaBookingCancelApi({ db: supabase, userId, input: req.body || {} })
      return res.status(result.status).json(result.body)
    }
    case 'balance-watch': {
      // Soldes des visios (#147) : alerte, décision du propriétaire, restauration.
      const input = req.body || {}
      let result
      if (req.method === 'GET') result = await listBalanceWatch({ supabase, userId, practitionerId: String(req.query.practitioner_id || '') })
      else if (req.method === 'POST' && input.op === 'decision') result = await setBalanceDecision({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'restore') result = await restoreBalanceBooking({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'rotate') result = await rotateBalanceLink({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'renew') result = await renewConfirmedBalanceLink({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'resume') result = await resumeBalanceRestoration({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'abandon') result = await abandonBalanceRestoration({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'google-resync') result = await retryGoogleResync({ supabase, userId, input })
      else if (req.method === 'POST' && input.op === 'google-dismiss') result = await dismissGoogleResync({ supabase, userId, input })
      else result = { status: 400, body: { error: 'invalid_request' } }
      return res.status(result.status).json(result.body)
    }
    default:             return res.status(400).json({ error: `action inconnue: ${action}` })
  }
}
