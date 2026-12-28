import { useCallback, useEffect, useMemo, useState } from 'react'
import ConferenceRegistrationsCard from './ConferenceRegistrationsCard'
import CommercialPilotage from './CommercialPilotage'
import ReviewRequestPilotage from './ReviewRequestPilotage'
import ProMembersAdmin from './ProMembersAdmin'
import { SiteVisitsPilotageCard } from '../SiteVisitsCounter.jsx'

const RANGE_OPTIONS = [7, 30, 90]
// Les compteurs sont incrémentés en continu : on les relit toutes les 5 minutes
// tant que l'onglet est visible, et au retour sur l'onglet.
const ANALYTICS_REFRESH_MS = 5 * 60 * 1000

const ERROR_LABELS = {
  pilotage_forbidden: 'Cet espace est réservé à l’administration de la plateforme MediumIA.',
  pilotage_access_error: 'La vérification de votre accès a échoué. Réessayez dans un instant.',
  pilotage_data_error: 'Les compteurs n’ont pas pu être lus. Réessayez dans un instant.',
}

const LABELS = {
  home_view: 'Visites accueil',
  site_visit: 'Visites du site',
  home_door_click: 'Clics depuis l’accueil',
  ecosystem_door_click: 'Passerelles internes',
  chronosphere_example_view: 'Vues exemple Chronosphère',
  chronosphere_example_cta: 'Clics depuis l’exemple',
  chronosphere_view: 'Visites Chronosphère',
  chronosphere_home_cards: 'Chronosphère · trois cartes posées sur l’accueil',
  chronosphere_offer_chosen: 'Chronosphère · offres choisies',
  chronosphere_form_ready: 'Chronosphère · formulaires complétés',
  chronosphere_payment_opened: 'Paiements Chronosphère ouverts',
  chronosphere_order_created: 'Chronosphère · commandes PayPal ouvertes',
  chronosphere_purchase_completed: 'Chronosphère · achats terminés',
  chronosphere_reading_shown: 'Chronosphère · lectures affichées',
  chronosphere_calendar_added: 'Chronosphère · périodes mises à l’agenda',
  chronosphere_max_view: 'Visites Chronosphère MAX',
  chronosphere_max_order_created: 'Chronosphère MAX · commandes PayPal ouvertes',
  chronosphere_max_purchase_completed: 'Chronosphère MAX · achats terminés',
  question_view: 'Visites Guidances e-mail',
  question_payment_started: 'Paiements Guidances e-mail ouverts',
  question_purchase_completed: 'Guidances e-mail commandées',
  rdv_view: 'Visites prise de rendez-vous',
  rdv_booking_started: 'Prestations RDV choisies',
  rdv_funnel_service: 'RDV payants · prestations sélectionnées',
  rdv_funnel_dates: 'RDV payants · dates libres affichées',
  rdv_funnel_day: 'RDV payants · jour ouvert dans le calendrier',
  rdv_funnel_slot: 'RDV payants · créneaux choisis',
  rdv_funnel_contact_started: 'RDV payants · coordonnées commencées',
  rdv_funnel_contact_missing: 'RDV payants · coordonnées incomplètes au moment de valider',
  rdv_funnel_contact: 'RDV payants · coordonnées validées',
  rdv_funnel_paypal_buttons: 'RDV payants · boutons PayPal affichés',
  rdv_funnel_arrhes_order: 'RDV · commandes arrhes PayPal',
  rdv_funnel_full_order: 'RDV · commandes paiement intégral',
  rdv_funnel_paypal_cancel: 'RDV · annulations dans PayPal',
  rdv_funnel_paypal_error: 'RDV · erreurs PayPal',
  rdv_funnel_confirmed: 'RDV payants · réservations confirmées',
  oracle_box_home_click: 'Coffret Oracle · clics depuis l’accueil',
  oracle_box_shop_click: 'Coffret Oracle · clics depuis la boutique',
  oracle_box_draw_click: 'Coffret Oracle · clics après un tirage offert',
  oracle_page_view: 'Coffret Oracle · visites de la page',
  oracle_order_started: 'Coffret Oracle · formulaires commencés',
  oracle_paypal_opened: 'Coffret Oracle · passages chez PayPal',
  oracle_paypal_cancelled: 'Coffret Oracle · abandons dans PayPal',
  oracle_payment_refused: 'Coffret Oracle · paiements refusés',
  oracle_order_error: 'Coffret Oracle · commandes bloquées par une erreur',
  gift_home_click: 'Cartes cadeaux · clics depuis l’accueil',
  gift_shop_click: 'Cartes cadeaux · clics depuis la boutique',
  gift_page_view: 'Cartes cadeaux · visites de la page',
  gift_order_started: 'Cartes cadeaux · formulaires commencés',
  gift_paypal_opened: 'Cartes cadeaux · passages chez PayPal',
  gift_paypal_cancelled: 'Cartes cadeaux · abandons dans PayPal',
  gift_order_error: 'Cartes cadeaux · paiements bloqués par une erreur',
  gift_payment_declined: 'Cartes cadeaux · cartes bancaires refusées',
  question_payment_declined: 'Guidances e-mail · cartes bancaires refusées',
  chronosphere_payment_declined: 'ChronoSphère · cartes bancaires refusées',
  rdv_booking_completed: 'Rendez-vous réservés',
  rdv_request_sent: 'Demandes RDV envoyées',
  rdv_next_slot_chosen: 'RDV · prochains créneaux choisis en un geste',
  rdv_resume_opened: 'RDV · réservations reprises depuis le rappel',
  rdv_moment_chosen: 'RDV · moment de la journée choisi',
  rdv_nearby_chosen: 'RDV · heure choisie un jour voisin',
  rdv_waitlist_joined: 'RDV · inscriptions « Prévenez-moi »',
}

function authHeader(session) {
  return session ? { Authorization: `Bearer ${session.access_token}` } : {}
}

function makePreviewData(days) {
  const factor = days === 7 ? 0.28 : days === 90 ? 2.7 : 1
  const round = value => Math.max(0, Math.round(value * factor))
  const totals = {
    home_view: round(428),
    home_door_click: round(173),
    oracle_box_home_click: round(21),
    oracle_box_shop_click: round(9),
    oracle_box_draw_click: round(12),
    oracle_page_view: round(88),
    oracle_order_started: round(17),
    oracle_paypal_opened: round(11),
    oracle_paypal_cancelled: round(3),
    oracle_payment_refused: round(1),
    oracle_order_error: round(1),
    oracle_box_sold: round(6),
    gift_home_click: round(14),
    gift_shop_click: round(6),
    gift_page_view: round(52),
    gift_order_started: round(13),
    gift_paypal_opened: round(7),
    gift_paypal_cancelled: round(2),
    gift_order_error: round(1),
    gift_cards_sold: round(4),
    ecosystem_door_click: round(61),
    chronosphere_example_view: round(96),
    chronosphere_example_cta: round(41),
    chronosphere_payment_opened: round(24),
    question_view: round(36),
    question_payment_started: round(8),
    question_purchase_completed: round(3),
    rdv_view: round(96),
    rdv_booking_started: round(42),
    rdv_funnel_service: round(35),
    rdv_funnel_slot: round(29),
    rdv_funnel_contact: round(22),
    rdv_funnel_paypal_buttons: round(18),
    rdv_funnel_arrhes_order: round(14),
    rdv_funnel_full_order: round(2),
    rdv_funnel_paypal_cancel: round(3),
    rdv_funnel_paypal_error: round(1),
    rdv_funnel_confirmed: round(12),
    rdv_booking_completed: round(24),
    rdv_request_sent: round(4),
  }
  const home_doors = {
    oracle: round(58),
    chronosphere: round(67),
    reseau: round(24),
    formation: round(24),
  }
  const rdv_sources = {
    'home-hero': { views: round(28), started: round(14), completed: round(8), requests: round(1) },
    'home-consultations': { views: round(24), started: round(13), completed: round(8), requests: round(1) },
    'google-business': { views: round(17), started: round(7), completed: round(4), requests: 0 },
    solocal: { views: round(11), started: round(5), completed: round(2), requests: 0 },
    direct: { views: round(16), started: round(3), completed: round(2), requests: round(2) },
  }
  const daily = []
  const today = new Date()
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setUTCDate(date.getUTCDate() - offset)
    daily.push({ date: date.toISOString().slice(0, 10), total: 9 + ((offset * 7 + days) % 11) })
  }
  return { preview: true, days, totals, home_doors, rdv_sources, daily }
}

// Une décimale sous 10 % : « 0 % » ne masque plus 3 paiements sur 400 visites.
function pct(value, total) {
  if (!total) return '—'
  const ratio = (value / total) * 100
  const rounded = ratio > 0 && ratio < 10 ? Math.round(ratio * 10) / 10 : Math.round(ratio)
  return `${rounded.toLocaleString('fr-FR')} %`
}

function MetricCard({ eyebrow, value, note }) {
  return (
    <article className="rounded-2xl border border-gold/20 bg-white/65 p-5 shadow-[0_8px_24px_rgba(26,21,53,.04)]">
      <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">{eyebrow}</p>
      <p className="mt-2 font-georgia text-3xl font-medium text-deep">{Number(value || 0).toLocaleString('fr-FR')}</p>
      {note && <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">{note}</p>}
    </article>
  )
}

function FunnelRow({ label, value, reference, detail }) {
  const width = reference > 0 ? Math.max(5, Math.min(100, (value / reference) * 100)) : 0
  return (
    <div className="space-y-2">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="font-georgia text-sm font-medium text-deep">{label}</p>
          {detail && <p className="mt-0.5 font-georgia text-[11px] text-mist">{detail}</p>}
        </div>
        <p className="font-georgia text-sm font-semibold text-deep">{Number(value || 0).toLocaleString('fr-FR')}</p>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-deep/[.06]">
        <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${width}%` }} />
      </div>
    </div>
  )
}

// Même lecture pour les cartes cadeaux : ventes comptées sur les cartes payées.
function GiftSalesFunnel({ totals }) {
  const n = (event) => Number(totals[event] || 0)
  const views = n('gift_page_view')
  const started = n('gift_order_started')
  const opened = n('gift_paypal_opened')
  const stops = [
    ['abandon dans PayPal', 'abandons dans PayPal', n('gift_paypal_cancelled')],
    ['paiement bloqué par une erreur', 'paiements bloqués par une erreur', n('gift_order_error')],
    ['carte bancaire refusée', 'cartes bancaires refusées', n('gift_payment_declined')],
  ].filter(([, , count]) => count > 0).map(([one, many, count]) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`)
  return (
    <section className="rounded-2xl border border-gold/20 bg-white/65 p-6">
      <div className="mb-6">
        <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">CARTES CADEAUX</p>
        <h3 className="mt-1 font-georgia text-xl font-medium text-deep">De la visite à la carte offerte</h3>
        <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">Clics vers les cartes : {n('gift_home_click')} depuis l’accueil, {n('gift_shop_click')} depuis la boutique.</p>
      </div>
      <div className="space-y-5">
        <FunnelRow label="Page des cartes vue" value={views} reference={views} />
        <FunnelRow label="Formulaire commencé" value={started} reference={views} detail={pct(started, views)} />
        <FunnelRow label="Passage chez PayPal" value={opened} reference={views} detail={pct(opened, started)} />
        {typeof totals.gift_cards_sold !== 'number'
          ? <p className="font-georgia text-sm text-mist">Ventes : lecture impossible pour le moment.</p>
          : <FunnelRow label="Carte vendue" value={totals.gift_cards_sold} reference={views} detail={pct(totals.gift_cards_sold, opened)} />}
      </div>
      {stops.length > 0 && <p className="mt-5 border-t border-gold/20 pt-4 font-georgia text-xs text-mist">À surveiller : {stops.join(' · ')}.</p>}
    </section>
  )
}

// Le parcours d'achat du coffret. Les ventes viennent des commandes réellement
// payées, jamais du navigateur : un client qui ne revient pas de PayPal compte aussi.
function OracleSalesFunnel({ totals }) {
  const n = (event) => Number(totals[event] || 0)
  const views = n('oracle_page_view')
  const started = n('oracle_order_started')
  const opened = n('oracle_paypal_opened')
  const stops = [
    ['abandon dans PayPal', 'abandons dans PayPal', n('oracle_paypal_cancelled')],
    ['paiement refusé', 'paiements refusés', n('oracle_payment_refused')],
    ['commande bloquée par une erreur', 'commandes bloquées par une erreur', n('oracle_order_error')],
  ].filter(([, , count]) => count > 0).map(([one, many, count]) => `${count.toLocaleString('fr-FR')} ${count > 1 ? many : one}`)
  return (
    <section className="rounded-2xl border border-gold/20 bg-white/65 p-6">
      <div className="mb-6">
        <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">COFFRET ORACLE</p>
        <h3 className="mt-1 font-georgia text-xl font-medium text-deep">De la visite à la vente</h3>
        <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">
          Clics vers le coffret : {n('oracle_box_home_click')} depuis l’accueil, {n('oracle_box_shop_click')} depuis la boutique, {n('oracle_box_draw_click')} après un tirage offert.
        </p>
      </div>
      <div className="space-y-5">
        <FunnelRow label="Page Oracle vue" value={views} reference={views} />
        <FunnelRow label="Formulaire commencé" value={started} reference={views} detail={pct(started, views)} />
        <FunnelRow label="Passage chez PayPal" value={opened} reference={views} detail={pct(opened, started)} />
        {totals.oracle_box_sold === null
          ? <p className="font-georgia text-sm text-mist">Ventes : lecture impossible pour le moment.</p>
          : <FunnelRow label="Coffret vendu" value={n('oracle_box_sold')} reference={views} detail={pct(n('oracle_box_sold'), opened)} />}
      </div>
      {stops.length > 0 && <p className="mt-5 border-t border-gold/20 pt-4 font-georgia text-xs text-mist">À surveiller : {stops.join(' · ')}.</p>}
    </section>
  )
}

function MiniBars({ daily }) {
  const max = Math.max(1, ...daily.map(d => d.total || 0))
  // Une date sur `step` : 30 ou 90 dates côte à côte écrasaient la colonne voisine.
  const step = Math.max(1, Math.ceil(daily.length / 8))
  return (
    <div className="flex h-36 items-end gap-1.5 overflow-hidden pt-4">
      {daily.map((day, index) => {
        const height = Math.max(4, Math.round(((day.total || 0) / max) * 112))
        const label = new Date(`${day.date}T12:00:00`).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
        return (
          <div key={day.date} className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
            <div className="relative flex w-full justify-center">
              <div className="w-full max-w-5 rounded-t-md bg-gold/75 transition-opacity group-hover:bg-gold" style={{ height }} />
              <span className="pointer-events-none absolute -top-7 hidden rounded-md bg-deep px-2 py-1 font-georgia text-[10px] text-cream shadow-lg group-hover:block">
                {day.total || 0}
              </span>
            </div>
            <span className="hidden h-3 whitespace-nowrap font-georgia text-[9px] text-mist sm:block">{(daily.length - 1 - index) % step === 0 ? label : ''}</span>
          </div>
        )
      })}
    </div>
  )
}

export default function PilotageDashboard({ session, demoMode = false }) {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(() => demoMode ? makePreviewData(30) : null)
  const [loading, setLoading] = useState(!demoMode)
  const [error, setError] = useState(null)

  const [updatedAt, setUpdatedAt] = useState(() => demoMode ? new Date() : null)

  const load = useCallback((signal) => {
    if (demoMode) {
      setData(makePreviewData(days))
      setLoading(false)
      setError(null)
      setUpdatedAt(new Date())
      return
    }
    if (!session) return
    setLoading(true)

    fetch(`/api/rdv-admin?action=analytics&days=${days}`, { headers: authHeader(session), cache: 'no-store', signal })
      .then(async res => {
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body.error || 'pilotage_indisponible')
        return body
      })
      .then(body => {
        setData(body)
        setError(null)
        setUpdatedAt(new Date())
        setLoading(false)
      })
      .catch(err => {
        if (err?.name === 'AbortError') return
        setError(err.message || 'pilotage_indisponible')
        setLoading(false)
      })
  }, [session, days, demoMode])

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load(controller.signal)
    }, ANALYTICS_REFRESH_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') load(controller.signal) }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const totals = data?.totals || {}
  const homeDoors = data?.home_doors || {}
  const rdvSources = data?.rdv_sources || {}
  const daily = data?.daily || []

  const homeClicks = Object.values(homeDoors).reduce((sum, value) => sum + Number(value || 0), 0)
  const chronoClicks = Number(homeDoors.chronosphere || 0)
  const exampleViews = Number(totals.chronosphere_example_view || 0)
  const exampleCta = Number(totals.chronosphere_example_cta || 0)
  const paymentOpened = Number(totals.chronosphere_payment_opened || 0)
  const questionViews = Number(totals.question_view || 0)
  const questionPaymentStarted = Number(totals.question_payment_started || 0)
  const questionPurchases = Number(totals.question_purchase_completed || 0)
  const homeViews = Number(totals.home_view || 0)
  const rdvViews = Number(totals.rdv_view || 0)
  const rdvStarted = Number(totals.rdv_booking_started || 0)
  const rdvCompleted = Number(totals.rdv_booking_completed || 0)
  const rdvRequests = Number(totals.rdv_request_sent || 0)
  const funnelService = Number(totals.rdv_funnel_service || 0)
  const funnelSlot = Number(totals.rdv_funnel_slot || 0)
  const funnelContact = Number(totals.rdv_funnel_contact || 0)
  const funnelButtons = Number(totals.rdv_funnel_paypal_buttons || 0)
  const funnelArrhesOrders = Number(totals.rdv_funnel_arrhes_order || 0)
  const funnelFullOrders = Number(totals.rdv_funnel_full_order || 0)
  const funnelConfirmed = Number(totals.rdv_funnel_confirmed || 0)
  const hasDetailedRdvFunnel = [
    funnelService, funnelSlot, funnelContact, funnelButtons,
    funnelArrhesOrders, funnelFullOrders, funnelConfirmed,
  ].some(Boolean)

  const keyRows = useMemo(() => (
    Object.entries(totals)
      .filter(([event]) => LABELS[event])
      .sort((a, b) => Number(b[1]) - Number(a[1]))
  ), [totals])

  const conferenceCard = <ConferenceRegistrationsCard session={session} demoMode={demoMode} />

  // Au changement de période, les chiffres restent affichés pendant la relecture.
  if (loading && !data) {
    return (
      <div className="space-y-6">
      {conferenceCard}
      <div className="rounded-2xl border border-gold/20 bg-white/60 px-6 py-16 text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-gold/25 border-t-gold" />
        <p className="mt-4 font-georgia text-sm text-mist">Chargement du pilotage MediumIA…</p>
      </div>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="space-y-6">
      {error !== 'pilotage_forbidden' && conferenceCard}
      <div className="rounded-2xl border border-red-200 bg-red-50 px-6 py-8">
        <p className="font-georgia text-sm font-semibold text-red-800">Pilotage indisponible</p>
        <p className="mt-2 font-georgia text-xs leading-relaxed text-red-700">
          {ERROR_LABELS[error] || 'Le pilotage est momentanément indisponible. Réessayez dans un instant.'}
        </p>
      </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <CommercialPilotage session={session} demoMode={demoMode || Boolean(data?.preview)} />
      <ReviewRequestPilotage session={session} demoMode={demoMode || Boolean(data?.preview)} />
      <section className="rounded-2xl border border-gold/25 bg-deep px-6 py-6 text-cream md:px-8">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-georgia text-[10px] uppercase tracking-[0.2em] text-gold">PILOTAGE MEDIUMIA</p>
            <h2 className="mt-2 font-georgia text-2xl font-medium md:text-3xl">Voir ce que font réellement les visiteurs.</h2>
            <p className="mt-2 max-w-2xl font-georgia text-sm leading-relaxed text-cream/65">
              Des compteurs agrégés pour comprendre les portes qui attirent, les passages vers Chronosphère et les étapes qui méritent d’être améliorées.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            {RANGE_OPTIONS.map(option => (
              <button
                key={option}
                onClick={() => setDays(option)}
                className={`rounded-lg border px-3 py-2 font-georgia text-xs transition-colors ${days === option ? 'border-gold bg-gold text-deep' : 'border-gold/30 text-gold hover:bg-white/[.05]'}`}
              >
                {option} j
              </button>
            ))}
          </div>
        </div>
        <p className="mt-4 font-georgia text-[11px] text-cream/55" aria-live="polite">
          {error
            ? 'Mise à jour impossible : chiffres de la dernière lecture réussie.'
            : loading
              ? 'Mise à jour…'
              : updatedAt
                ? `Compteurs lus à ${updatedAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })} · relus toutes les 5 min · journées comptées en heure UTC`
                : null}
        </p>
        {data?.preview && (
          <div className="mt-5 rounded-xl border border-gold/30 bg-gold/[.08] px-4 py-3">
            <p className="font-georgia text-xs text-gold">Aperçu Preview · données de démonstration uniquement. La production affichera les vrais compteurs MediumIA.</p>
          </div>
        )}
      </section>

      {conferenceCard}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard eyebrow="Accueil" value={homeViews} note={`Sur les ${days} derniers jours`} />
        <MetricCard eyebrow="Chronosphère" value={chronoClicks} note={`${pct(chronoClicks, homeClicks)} des clics guidés de l’accueil`} />
        <MetricCard eyebrow="Exemple Chronosphère" value={exampleViews} note={`${exampleCta.toLocaleString('fr-FR')} clics vers le tirage`} />
        <MetricCard eyebrow="Paiement ouvert" value={paymentOpened} note={`${pct(paymentOpened, exampleCta || chronoClicks)} après l’étape précédente`} />
        <MetricCard eyebrow="Guidances e-mail" value={questionViews} note={`${questionPurchases.toLocaleString('fr-FR')} commande${questionPurchases > 1 ? 's' : ''} · ${pct(questionPurchases, questionViews)} des visites`} />
        <MetricCard eyebrow="Rendez-vous" value={rdvCompleted} note={`${pct(rdvCompleted, rdvViews)} des visites RDV · ${rdvRequests.toLocaleString('fr-FR')} demande${rdvRequests > 1 ? 's' : ''} manuelle${rdvRequests > 1 ? 's' : ''}`} />
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
        <article className="rounded-2xl border border-gold/20 bg-white/65 p-6 lg:col-span-2">
          <div className="mb-6">
            <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">RENDEZ-VOUS</p>
            <h3 className="mt-1 font-georgia text-xl font-medium text-deep">De la visite à la réservation</h3>
            <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">Mesure agrégée et anonyme. L’origine du passage est conservée dans les compteurs pour comparer l’accueil, le bloc consultations, l’interview et les accès directs.</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            <FunnelRow label="Visites de la page RDV" value={rdvViews} reference={rdvViews} />
            <FunnelRow label="Prestation choisie" value={rdvStarted} reference={rdvViews} detail={pct(rdvStarted, rdvViews)} />
            <FunnelRow label="Réservation confirmée" value={rdvCompleted} reference={rdvViews} detail={pct(rdvCompleted, rdvViews)} />
          </div>
          <div className="mt-7 border-t border-gold/15 pt-6" data-rdv-funnel="paid-booking-v1">
            <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">DIAGNOSTIC ARRHES &amp; PAYPAL</p>
            <h4 className="mt-1 font-georgia text-lg font-medium text-deep">Où s’arrêtent les prises de rendez-vous ?</h4>
            <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">
              Nouveau suivi des réservations avec paiement, depuis son activation. Compteurs anonymes, limités à une fois
              par étape et par ouverture de page. Les réservations antérieures ne sont pas reconstituées.
            </p>
            {hasDetailedRdvFunnel ? (
              <>
                <div className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  <FunnelRow label="Prestation payante choisie" value={funnelService} reference={funnelService} />
                  <FunnelRow label="Créneau sélectionné" value={funnelSlot} reference={funnelService} detail={pct(funnelSlot, funnelService)} />
                  <FunnelRow label="Coordonnées validées" value={funnelContact} reference={funnelService} detail={pct(funnelContact, funnelSlot)} />
                  <FunnelRow label="Boutons PayPal affichés" value={funnelButtons} reference={funnelService} detail={pct(funnelButtons, funnelContact)} />
                  <FunnelRow label="Commande PayPal créée" value={funnelArrhesOrders + funnelFullOrders} reference={funnelService} detail={pct(funnelArrhesOrders + funnelFullOrders, funnelButtons)} />
                  <FunnelRow label="Réservation confirmée" value={funnelConfirmed} reference={funnelService} detail={pct(funnelConfirmed, funnelArrhesOrders + funnelFullOrders)} />
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <MetricCard eyebrow="Arrhes · commandes" value={funnelArrhesOrders} note="Commandes PayPal pour les arrhes" />
                  <MetricCard eyebrow="Intégral · commandes" value={funnelFullOrders} note="Commandes pour le prix total" />
                  <MetricCard eyebrow="Annulations PayPal" value={totals.rdv_funnel_paypal_cancel} note="Clic Annuler (les autres départs ne sont pas tous détectés)" />
                  <MetricCard eyebrow="Erreurs PayPal" value={totals.rdv_funnel_paypal_error} note="Erreurs signalées sur le navigateur" />
                </div>
                <p className="mt-4 font-georgia text-[11px] leading-relaxed text-mist">
                  Ce sont des tendances et non un suivi individuel : une personne peut revenir, changer de mode de
                  paiement ou terminer une autre journée. Une commande PayPal créée n’est pas un encaissement.
                  Les cartes cadeaux peuvent aussi confirmer une réservation.
                </p>
              </>
            ) : (
              <p className="mt-4 rounded-xl border border-gold/20 bg-cream/55 px-4 py-3 font-georgia text-sm text-mist">
                Le nouveau suivi commence à collecter les étapes des prochaines réservations. Les données historiques ne sont pas comparables à ce parcours détaillé.
              </p>
            )}
          </div>
          {Object.keys(rdvSources).length > 0 && (
            <div className="mt-7 border-t border-gold/15 pt-6">
              <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">ORIGINE DES RENDEZ-VOUS</p>
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {Object.entries(rdvSources)
                  .sort((a, b) => Number(b[1]?.completed || 0) - Number(a[1]?.completed || 0))
                  .map(([source, stats]) => {
                    const labels = {
                      'home-hero': 'Accueil · bouton principal',
                      'home-consultations': 'Accueil · consultations',
                      'home-interview': 'Accueil · interview',
                      'home-places': 'Accueil · prochaines places',
                      'home-final': 'Accueil · bas de page',
                      'home-mobile': 'Accueil · barre du téléphone',
                      'facebook-organic': 'Facebook',
                      'instagram-organic': 'Instagram',
                      'tiktok-organic': 'TikTok',
                      'google-profile': 'Google',
                      'google-business': 'Google Business',
                      solocal: 'Solocal',
                      pagesjaunes: 'PagesJaunes',
                      'apple-business': 'Apple Business',
                      'bing-business': 'Bing',
                      trustpilot: 'Trustpilot',
                      direct: 'Accès direct / non attribué',
                    }
                    return (
                      <div key={source} className="rounded-xl border border-gold/15 bg-cream/45 px-4 py-3">
                        <p className="font-georgia text-xs font-semibold text-deep">{labels[source] || source}</p>
                        <p className="mt-1 font-georgia text-[11px] leading-relaxed text-mist">
                          {Number(stats?.views || 0).toLocaleString('fr-FR')} visites · {Number(stats?.started || 0).toLocaleString('fr-FR')} choix · <strong className="text-deep">{Number(stats?.completed || 0).toLocaleString('fr-FR')} réservations</strong>
                        </p>
                      </div>
                    )
                  })}
              </div>
            </div>
          )}
        </article>

        <article className="rounded-2xl border border-gold/20 bg-white/65 p-6 lg:col-span-2">
          <div className="mb-6">
            <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">GUIDANCES PAR E-MAIL</p>
            <h3 className="mt-1 font-georgia text-xl font-medium text-deep">Visites et passage à la commande</h3>
            <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">Le compteur de visite se déclenche à l’ouverture de la page /question. Les chiffres restent agrégés et anonymes.</p>
          </div>
          <div className="grid gap-5 md:grid-cols-3">
            <FunnelRow label="Visites de la page" value={questionViews} reference={questionViews} />
            <FunnelRow label="Paiement commencé" value={questionPaymentStarted} reference={questionViews} detail={pct(questionPaymentStarted, questionViews)} />
            <FunnelRow label="Commande finalisée" value={questionPurchases} reference={questionViews} detail={pct(questionPurchases, questionViews)} />
          </div>
        </article>
        <article className="rounded-2xl border border-gold/20 bg-white/65 p-6">
          <div className="mb-6">
            <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">PARCOURS CHRONOSPHÈRE</p>
            <h3 className="mt-1 font-georgia text-xl font-medium text-deep">Entonnoir de découverte</h3>
            <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">Ces repères donnent une direction de conversion ; ils ne suivent pas individuellement les personnes.</p>
          </div>
          <div className="space-y-5">
            <FunnelRow label="Visites de l’accueil" value={homeViews} reference={homeViews} />
            <FunnelRow label="Choix Chronosphère depuis l’accueil" value={chronoClicks} reference={homeViews} detail={pct(chronoClicks, homeViews)} />
            <FunnelRow label="Exemple consulté" value={exampleViews} reference={homeViews} detail={pct(exampleViews, homeViews)} />
            <FunnelRow label="Clic “Faire mon tirage”" value={exampleCta} reference={homeViews} detail={pct(exampleCta, exampleViews)} />
            <FunnelRow label="Étape paiement ouverte" value={paymentOpened} reference={homeViews} detail={pct(paymentOpened, exampleCta || chronoClicks)} />
          </div>
        </article>

        <article className="rounded-2xl border border-gold/20 bg-white/65 p-6">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">PORTES D’ENTRÉE</p>
          <h3 className="mt-1 font-georgia text-xl font-medium text-deep">Ce que les visiteurs recherchent</h3>
          <div className="mt-6 space-y-4">
            {['oracle', 'chronosphere', 'reseau', 'formation'].map(key => {
              const labels = { oracle: 'Oracle', chronosphere: 'Chronosphère', reseau: 'Réseau', formation: 'Formation' }
              const value = Number(homeDoors[key] || 0)
              return (
                <div key={key}>
                  <div className="mb-1.5 flex justify-between gap-4">
                    <span className="font-georgia text-sm text-deep">{labels[key]}</span>
                    <span className="font-georgia text-xs text-mist">{value} · {pct(value, homeClicks)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-deep/[.06]">
                    <div className="h-full rounded-full bg-gold/75" style={{ width: homeClicks ? `${Math.max(3, (value / homeClicks) * 100)}%` : '0%' }} />
                  </div>
                </div>
              )
            })}
          </div>
        </article>
      </section>

      <section className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <article className="rounded-2xl border border-gold/20 bg-white/65 p-6">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">ACTIVITÉ</p>
              <h3 className="mt-1 font-georgia text-xl font-medium text-deep">Évolution quotidienne</h3>
            </div>
            <p className="font-georgia text-[10px] text-mist">Actions mesurées / jour</p>
          </div>
          {daily.length ? <MiniBars daily={daily} /> : <p className="mt-8 font-georgia text-sm text-mist">Pas encore assez de données.</p>}
        </article>

        <article className="rounded-2xl border border-gold/20 bg-white/65 p-6">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">DÉTAIL</p>
          <h3 className="mt-1 font-georgia text-xl font-medium text-deep">Compteurs de la période</h3>
          <div className="mt-5 divide-y divide-gold/15">
            {keyRows.map(([event, value]) => (
              <div key={event} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                <span className="font-georgia text-xs text-mist">{LABELS[event]}</span>
                <strong className="font-georgia text-sm text-deep">{Number(value || 0).toLocaleString('fr-FR')}</strong>
              </div>
            ))}
          </div>
        </article>
      </section>

      <SiteVisitsPilotageCard />

      <ProMembersAdmin session={session} demoMode={demoMode} />

      <p className="font-georgia text-[10px] leading-relaxed text-mist/70">
        MediumIA conserve ici uniquement des compteurs agrégés par jour, type d’action et origine. Ce tableau ne permet pas d’identifier ni de suivre un visiteur individuel.
      </p>
    </div>
  )
}
