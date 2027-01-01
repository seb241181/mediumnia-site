import { handleOraclePurchase } from '../lib/lumiaOraclePurchase.js'
import { handleLumiaOracle } from '../lib/lumiaOracle.js'
import { handleConferencePassPayPal } from '../lib/conferencePassPayPal.js'
/**
 * GET /api/rdv-config?practitioner=<slug>
 *
 * Configuration publique pour la page de réservation.
 * Retourne les données dont RdvPublic.jsx a besoin sans auth.
 */
import { isSupabaseConfigured, getSupabaseAdmin } from '../lib/supabaseAdmin.js'
import { handlePayPalSandbox, handlePayPalCheckout } from '../lib/paypalSandbox.js'
import { handleReseauApply } from '../lib/reseauApply.js'
import { handleChronospherePayPal } from '../lib/chronospherePayPal.js'
import { handleMediumiaAnalytics } from '../lib/mediumiaAnalytics.js'
import { handleRdvDepositApi } from '../lib/rdvDepositApiHandler.js'
import { handleBankBookingPublic } from '../lib/rdvBankBooking.js'
import { handleRdvFullPaymentCreate } from '../lib/rdvFullPaymentApiHandler.js'
import { handleRdvBalanceApi } from '../lib/rdvBalanceApiHandler.js'
import { handleMarketingApi } from '../lib/marketingConsent.js'
import { handleRdvBalanceDailyCron } from '../lib/rdvBalanceCronHandler.js'
import { handleCustomerReviews } from '../lib/customerReviews.js'
import { handleGoogleBusinessAction } from '../lib/googleBusinessProfile.js'
import { handleGiftCards } from '../lib/giftCards.js'
import { handleFormationPath } from '../lib/formationPath.js'
import { handleFormationRencontres } from '../lib/formationRencontresApi.js'
import { handleDefi } from '../lib/defiIntuitionServer.js'
import { handleCampaigns } from '../lib/campaigns.js'
import { handleCspReport } from '../lib/cspReport.js'
import { handleEmailQuestions } from '../lib/emailQuestions.js'
import { handlePaymentHelp } from '../lib/paymentHelp.js'
import { handleKeepBooking } from '../lib/rdvKeepBooking.js'
import { handleAccountApi } from '../lib/accountApiHandler.js'
import { handleAvailabilityCalendarSync } from '../lib/availabilityCalendarSyncHandler.js'
import essaiBrevo from '../lib/essaiBrevo.js'

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/

const CONFIG_REQUIRED = (notice, practitioner = null, services = []) => ({
  mode: 'configuration_required',
  availableWeekdays: null,
  horizonDays: null,
  notice: notice || 'Réservations temporairement indisponibles : configuration en cours.',
  practitioner,
  services,
})

export default async function handler(req, res) {
  if (req.query?.essaiBrevo) return essaiBrevo(req, res) // TEMPORAIRE, branche de test
  if (req.query?.oraclePurchaseAction) return handleOraclePurchase(req, res, req.query.oraclePurchaseAction)
  if (req.query?.lumiaOracleAction) return handleLumiaOracle(req, res, req.query.lumiaOracleAction)
  if (req.query?.bankBookingAction) return handleBankBookingPublic(req, res, req.query.bankBookingAction)
  if (req.query.conferencePassAction) return handleConferencePassPayPal(req, res, req.query.conferencePassAction)
  res.setHeader('Cache-Control', 'no-store')

  // Rapports CSP (en-tête Content-Security-Policy-Report-Only, vercel.json)
  if (req.query?.cspReport) return handleCspReport(req, res)

  if (req.query?.paymentHelpAction === 'run') return handlePaymentHelp(req, res)
  if (req.query?.keepBookingAction) return handleKeepBooking(req, res)

  const questionAction = req.query?.questionAction
  if (questionAction) return handleEmailQuestions(req, res, questionAction)

  // Espace client : rendez-vous et règlements du compte connecté.
  const accountAction = req.query?.accountAction
  if (accountAction) return handleAccountApi(req, res, accountAction)

  // Désactivé par défaut : ce chemin ne peut appeler Google qu'après
  // configuration explicite du calendrier secondaire Production.
  if (req.query?.availabilityCalendarAction === 'sync') {
    return handleAvailabilityCalendarSync(req, res)
  }

  // Consentement marketing : confirmation, désinscription, préférences.
  const marketingAction = req.query?.marketingAction
  if (marketingAction) return handleMarketingApi(req, res, marketingAction)

  const rdvBalanceAction = req.query?.rdvBalanceAction
  if (rdvBalanceAction === 'cron') {
    return handleRdvBalanceDailyCron(req, res)
  }
  if (rdvBalanceAction) {
    return handleRdvBalanceApi(req, res, rdvBalanceAction)
  }

  const rdvDepositAction = req.query?.rdvDepositAction
  if (rdvDepositAction === 'createFull') {
    return handleRdvFullPaymentCreate(req, res)
  }
  if (rdvDepositAction) {
    return handleRdvDepositApi(req, res, rdvDepositAction)
  }

  const analyticsAction = req.query?.analyticsAction
  if (analyticsAction) {
    return handleMediumiaAnalytics(req, res, analyticsAction)
  }

  if (req.query?.action === 'reseau-apply') {
    return handleReseauApply(req, res)
  }

  const formationPathAction = req.query?.formationPathAction
  if (formationPathAction) {
    return handleFormationPath(req, res, formationPathAction)
  }

  const rencontresAction = req.query?.rencontresAction
  if (rencontresAction) {
    return handleFormationRencontres(req, res, rencontresAction)
  }

  const defiAction = req.query?.defiAction
  if (defiAction) {
    return handleDefi(req, res, defiAction)
  }

  const campaignAction = req.query?.campaignAction
  if (campaignAction) {
    return handleCampaigns(req, res, campaignAction)
  }

  const giftCardAction = req.query?.giftCardAction
  if (giftCardAction) {
    return handleGiftCards(req, res, giftCardAction)
  }

  const reviewsAction = req.query?.reviewsAction
  if (reviewsAction) {
    return handleCustomerReviews(req, res, reviewsAction)
  }

  // Connexion Google Business Profile (avis) — distincte de Google Agenda.
  const googleBusinessAction = req.query?.googleBusinessAction
  if (googleBusinessAction) {
    return handleGoogleBusinessAction(req, res, googleBusinessAction)
  }

  const chronospherePayPalAction = req.query?.chronospherePayPalAction
  if (chronospherePayPalAction) {
    return handleChronospherePayPal(req, res, chronospherePayPalAction)
  }

  const paypalSandboxAction = req.query?.paypalSandboxAction
  if (paypalSandboxAction) {
    return handlePayPalSandbox(req, res, paypalSandboxAction)
  }

  const paypalAction = req.query?.paypalAction
  if (paypalAction) {
    return handlePayPalCheckout(req, res, paypalAction)
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const slug = req.query.practitioner
  if (!slug || !SLUG_RE.test(slug)) {
    return res.status(400).json({ error: 'Paramètre practitioner manquant ou invalide' })
  }

  if (!isSupabaseConfigured()) {
    return res.status(200).json(CONFIG_REQUIRED('Réservations temporairement indisponibles : configuration en cours.'))
  }

  const supabase = getSupabaseAdmin()

  const { data: practitioner } = await supabase
    .from('booking_practitioners')
    .select('id, name, role, photo_url, tagline, booking_horizon_days, is_active, booking_enabled')
    .eq('slug', slug)
    .single()

  if (!practitioner || !practitioner.is_active) {
    return res.status(200).json(CONFIG_REQUIRED('Réservations temporairement indisponibles : configuration en cours.'))
  }

  const practitionerPublic = {
    name: practitioner.name,
    role: practitioner.role,
    photo_url: practitioner.photo_url,
    tagline: practitioner.tagline,
  }

  const { data: services } = await supabase
    .from('booking_services')
    .select('id, slug, title, description, duration_min, price_cents, currency, modality, is_active, sort_order, booking_mode, reservation_payment_kind, reservation_payment_cents, vat_rate_bps')
    .eq('practitioner_id', practitioner.id)
    .eq('is_active', true)
    .order('sort_order')

  const activeServices = services || []

  if (!practitioner.booking_enabled) {
    return res.status(200).json(CONFIG_REQUIRED(
      'Les réservations sont actuellement fermées.',
      practitionerPublic,
      activeServices,
    ))
  }

  const { data: conn } = await supabase
    .from('booking_calendar_connections')
    .select('id')
    .eq('practitioner_id', practitioner.id)
    .eq('is_active', true)
    .single()

  if (!conn) {
    return res.status(200).json(CONFIG_REQUIRED(
      'Réservations temporairement indisponibles : configuration en cours.',
      practitionerPublic,
      activeServices,
    ))
  }

  if (!practitioner.booking_horizon_days) {
    return res.status(200).json(CONFIG_REQUIRED(
      'Réservations temporairement indisponibles : configuration en cours.',
      practitionerPublic,
      activeServices,
    ))
  }

  const { data: rules, error: rulesErr } = await supabase
    .from('booking_availability_rules')
    .select('day_of_week')
    .eq('practitioner_id', practitioner.id)

  if (rulesErr || !rules?.length) {
    return res.status(200).json(CONFIG_REQUIRED(
      'Réservations temporairement indisponibles : configuration en cours.',
      practitionerPublic,
      activeServices,
    ))
  }

  const availableWeekdays = [...new Set(rules.map(r => (r.day_of_week + 1) % 7))].sort()

  return res.status(200).json({
    mode: 'live',
    availableWeekdays,
    horizonDays: practitioner.booking_horizon_days,
    notice: null,
    practitioner: practitionerPublic,
    services: activeServices,
  })
}
