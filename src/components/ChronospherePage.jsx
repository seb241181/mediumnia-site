import { useState, useRef, useEffect } from 'react'
import LegalFooter from './LegalFooter'
import EcosystemNextSteps from './EcosystemNextSteps'
import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'
import {
  chronosphereUrlWithoutFragment,
  parseChronosphereResumeHash,
  parseChronosphereSingleHash,
  resolveChronosphereResumeStatus,
} from '../../lib/chronosphereResume.js'
import { getChronosphereReading } from '../../lib/chronosphereReading.js'
import { leverCards as extractLeverCards, twoPathCards as extractPathCards } from '../../lib/chronosphereBlocks.js'
import { requestChronosphereReading } from '../lib/chronosphereRequest.js'
import { clearChronosphereDraft, readChronosphereDraft, writeChronosphereDraft } from '../lib/chronosphereDraft.js'
import { downloadChronosphereCalendar } from '../lib/chronosphereCalendar.js'
import ChronosphereSphere from './ChronosphereSphere'
import ChronosphereRitual from './ChronosphereRitual'
import { ouvrirAuDebut } from '../lib/ouvrirAuDebut.js'
import ChronosphereJeu from './ChronosphereJeu'
import RoueNatale from './RoueNatale'
import CarteLigne, { CartesPosees, TirageCartes } from './CarteLigne'
import SystemeSolaire, { PlanetesDecor } from './SystemeSolaire'
import GiftChronosphereRedeem from './GiftChronosphereRedeem'
import PublicPageNav from './PublicPageNav'
import PayPalGuestNotice from './PayPalGuestNotice.jsx'
import { ReviewCard, useApprovedReviews } from './ReviewsPage'
import { userErrorMessage } from '../lib/userErrorMessage.js'
import { DECLINED_NOTICE, isDeclined, reopenPayPal } from '../lib/paypalDeclined.js'

const THEMES = [
  { value: 'amour', label: 'Amour' },
  { value: 'travail', label: 'Travail' },
  { value: 'finances', label: 'Finances' },
  { value: 'energie', label: 'Énergie' },
  { value: 'direction de vie', label: 'Direction de vie' },
  { value: 'projet', label: 'Projet' },
  { value: 'autre', label: 'Autre (question personnelle)' },
]

function esc(s) {
  return String(s ?? '')
}

function parseYmd(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return null
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

function shortDate(value) {
  const d = parseYmd(value)
  if (!d) return ''
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(d)
}

function fullDate(value) {
  const d = parseYmd(value)
  return d ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d) : esc(value)
}

function dateRange(window) {
  if (!window) return ''
  const start = shortDate(window.start)
  const end = shortDate(window.end)
  return start && end && start !== end ? `${start} → ${end}` : start || end
}

function peakLabel(window) {
  const peak = shortDate(window?.peak)
  return peak ? `pic ${peak}` : ''
}

function loadPayPalSdk(clientId) {
  if (window.paypal?.Buttons) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const existing = document.getElementById('mediumia-paypal-sdk')
    if (existing) {
      existing.addEventListener('load', resolve, { once: true })
      existing.addEventListener('error', () => reject(new Error('paypal_sdk_load_failed')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.id = 'mediumia-paypal-sdk'
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=EUR&intent=capture&components=buttons&enable-funding=paylater`
    script.onload = resolve
    script.onerror = () => reject(new Error('paypal_sdk_load_failed'))
    document.head.appendChild(script)
  })
}

function formatChronospherePrice(amount) {
  const value = Number(amount)
  if (!Number.isFinite(value)) return null
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} € TTC`
}

function paragraphs(value) {
  return String(value || '')
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function aspectLine(aspect) {
  if (!aspect) return ''
  const orb = Number.isFinite(Number(aspect.orb)) ? ` · orbe ${aspect.orb}°` : ''
  return `${esc(aspect.transitPlanet)} ${esc(aspect.aspect)} ${esc(aspect.natalPlanet)} natal${orb}`
}

function fallbackWhyNow(timing) {
  const items = []
  const primaryAspect = timing?.primary?.aspects?.[0]
  if (primaryAspect) {
    items.push({
      calculated: `${aspectLine(primaryAspect)} au pic du ${shortDate(timing.primary.peak) || timing.primary.peak}`,
      interpretation: 'Cette fenêtre ressort comme un moment plus propice pour clarifier, structurer ou poser un acte concret lié au thème.',
    })
  }
  const altAspect = timing?.alternatives?.[0]?.aspects?.[0]
  if (altAspect) {
    items.push({
      calculated: `${aspectLine(altAspect)} autour du ${shortDate(timing.alternatives[0].peak) || timing.alternatives[0].peak}`,
      interpretation: 'Cette seconde fenêtre peut servir d’appui préparatoire ou de test avant la fenêtre prioritaire.',
    })
  }
  const cautionAspect = timing?.caution?.aspects?.[0]
  if (cautionAspect) {
    items.push({
      calculated: `${aspectLine(cautionAspect)} dans la zone de prudence`,
      interpretation: 'Cette tension invite à ralentir les décisions prises sous pression et à privilégier le discernement.',
    })
  }
  return items.slice(0, 3)
}

function TimelineFrise({ timing }) {
  if (!timing?.primary) return null

  const primaryPeak = parseYmd(timing.primary.peak)?.getTime() || 0
  const stages = [
    { kind: 'now', label: 'Maintenant', range: '', note: 'Observer, ajuster, préparer le terrain', order: Date.now() },
  ]

  if (timing.caution) {
    stages.push({
      kind: 'caution',
      label: 'Prudence',
      range: dateRange(timing.caution),
      note: peakLabel(timing.caution) || 'Plus de discernement',
      order: parseYmd(timing.caution.peak)?.getTime() || 0,
    })
  }

  ;(timing.alternatives || []).slice(0, 2).forEach((w) => {
    const peak = parseYmd(w.peak)?.getTime() || 0
    stages.push({
      kind: 'alternative',
      label: peak && primaryPeak && peak < primaryPeak ? 'Préparer / avancer' : 'Fenêtre secondaire',
      range: dateRange(w),
      note: peakLabel(w),
      order: peak || 0,
    })
  })

  stages.push({
    kind: 'primary',
    label: 'Fenêtre prioritaire',
    range: dateRange(timing.primary),
    note: peakLabel(timing.primary) || 'Période la plus porteuse',
    order: primaryPeak,
  })

  const future = stages.slice(1).sort((a, b) => a.order - b.order)
  const ordered = [stages[0], ...future]

  return (
    <div className="mb-5 rounded-[22px] border border-gold/[.38] bg-white/70 p-6 md:p-7">
      <div className="mb-5 flex flex-col gap-1 md:flex-row md:items-end md:justify-between md:gap-5">
        <span className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold">Ta ligne de temps</span>
        <span className="font-georgia text-[11px] text-mist">
          Fenêtres calculées sur {Number(timing.horizonDays) || 120} jours
        </span>
      </div>

      {/* Desktop: horizontal track */}
      <div className="hidden md:block">
        <div className="relative grid gap-3" style={{ gridTemplateColumns: `repeat(${ordered.length}, minmax(0, 1fr))` }}>
          <div
            className="pointer-events-none absolute left-[7%] right-[7%] top-4 h-px bg-gold/45"
            aria-hidden="true"
          />
          {ordered.map((s, i) => (
            <div key={i} className="relative pt-9 text-center">
              <span
                className={`absolute left-1/2 -translate-x-1/2 rounded-full shadow-[0_0_0_4px_rgba(248,245,238,.95)] ${
                  s.kind === 'primary'
                    ? 'top-[6px] h-[21px] w-[21px] bg-gold'
                    : 'top-[9px] h-[15px] w-[15px] bg-cream border-[3px] border-gold'
                } ${s.kind === 'caution' ? 'border-double' : ''}`}
              />
              <span className="block font-georgia text-sm">{s.label}</span>
              {s.range && <time className="block font-georgia text-xs text-gold leading-snug">{s.range}</time>}
              {s.note && <span className="mt-1 block font-georgia text-[11px] text-mist leading-snug">{s.note}</span>}
            </div>
          ))}
        </div>
      </div>

      {/* Mobile: vertical track */}
      <div className="md:hidden">
        <div className="relative pl-11">
          <div className="absolute left-4 top-2 bottom-2 w-px bg-gold/45" aria-hidden="true" />
          {ordered.map((s, i) => (
            <div key={i} className="relative pb-5 last:pb-0">
              <span
                className={`absolute -left-7 rounded-full shadow-[0_0_0_4px_rgba(248,245,238,.95)] ${
                  s.kind === 'primary'
                    ? 'top-[2px] h-[21px] w-[21px] bg-gold'
                    : 'top-[5px] h-[15px] w-[15px] bg-cream border-[3px] border-gold'
                } ${s.kind === 'caution' ? 'border-double' : ''}`}
              />
              <span className="block font-georgia text-sm font-medium">{s.label}</span>
              {s.range && <time className="block font-georgia text-xs text-gold">{s.range}</time>}
              {s.note && <span className="block font-georgia text-[11px] text-mist">{s.note}</span>}
            </div>
          ))}
        </div>
      </div>

      <p className="mt-5 text-center font-georgia text-[11px] leading-relaxed text-mist">
        Ces fenêtres indiquent le climat astrologique calculé du tirage : elles servent à choisir quand préparer, ajuster ou agir, sans figer le résultat.
      </p>
    </div>
  )
}

function ResultSection({ eyebrow, title, children, highlight = false }) {
  return (
    <article className={`${highlight ? 'border-2 border-gold bg-gold/[.08]' : 'border border-gold/25 bg-white/80'} rounded-3xl p-5 shadow-sm md:p-8`}>
      {eyebrow && <p className="mb-2 font-georgia text-[11px] font-semibold uppercase tracking-[0.16em] text-gold">{eyebrow}</p>}
      <h2 className="font-georgia text-2xl font-medium leading-tight text-deep md:text-3xl">{title}</h2>
      <div className="mt-4">{children}</div>
    </article>
  )
}

function TextBlock({ content }) {
  return (
    <div className="space-y-4 whitespace-pre-line font-georgia text-[15px] leading-[1.85] text-deep/80 md:text-base">
      {paragraphs(content).length ? paragraphs(content).map((part, index) => <p key={index}>{part}</p>) : <p>{esc(content)}</p>}
    </div>
  )
}

const PENDING_PAYMENT_KEY = 'chronosphere_packPendingPayment'
const PACK_TOKEN_KEY = 'chronosphere_packToken'
// Un tirage offert passe devant un pack payé déjà présent dans ce navigateur, sans le
// faire oublier : le pack est mis de côté, puis revient une fois le tirage offert utilisé.
const PACK_ASIDE_KEY = 'chronosphere_packToken_en_attente'
function readStoredPack() { try { return localStorage.getItem(PACK_TOKEN_KEY) } catch { return null } }
function setPackAside(token) { try { localStorage.setItem(PACK_ASIDE_KEY, token) } catch {} }
function forgetPack() {
  try {
    const aside = localStorage.getItem(PACK_ASIDE_KEY)
    localStorage.removeItem(PACK_ASIDE_KEY)
    if (aside) localStorage.setItem(PACK_TOKEN_KEY, aside)
    else localStorage.removeItem(PACK_TOKEN_KEY)
  } catch {}
}
const LEGACY_PENDING_PAYMENT_KEY = 'chronosphere_drawToken'

// ── Avis ChronoSphère (uniquement ceux déposés pour ChronoSphère) ──────────

function ChronosphereReviews() {
  const site = useApprovedReviews()
  if (site.loading) return null
  const reviews = site.reviews.filter((review) => review.offering === 'chronosphere').slice(0, 3)
  if (!reviews.length) return null
  return (
    <section className="mt-14" aria-labelledby="avis-chronosphere-title">
      <p className="text-center font-georgia text-[11px] uppercase tracking-[0.2em] text-gold">Avis clients</p>
      <h2 id="avis-chronosphere-title" className="mt-1 text-center font-georgia text-2xl font-medium text-deep">Ils ont fait leur tirage ChronoSphère</h2>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {reviews.map((review) => <ReviewCard key={review.id} review={review} />)}
      </div>
    </section>
  )
}

// ── Oracle offert : l'autre tirage de la rubrique « Tirages & ChronoSphère » ─

function OracleInvite({ onOpenOracle }) {
  return (
    <section className="mt-14 overflow-hidden rounded-3xl border border-gold/35 bg-white/75 shadow-[0_14px_36px_rgba(26,21,53,.06)]" aria-labelledby="oracle-invite-title">
      <div className="p-6 md:p-8">
        <div className="mx-auto max-w-xl text-center">
          <p className="font-georgia text-[11px] uppercase tracking-[0.2em] text-gold">Oracle Au-de-l’Âme · offert</p>
          <h2 id="oracle-invite-title" className="mt-2 font-georgia text-2xl font-medium leading-tight text-deep">Envie d’un premier tirage, sans rien payer ?</h2>
          <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">
            Tirez une carte de l’Oracle et recevez une première lecture guidée par Lumïa, gratuitement.
          </p>
          <a
            href="/oracle"
            onClick={(event) => {
              if (!onOpenOracle || event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              onOpenOracle()
            }}
            className="mt-4 inline-flex min-h-[46px] items-center rounded-full bg-deep px-6 font-georgia text-sm font-bold text-gold transition-colors hover:bg-deep/90"
          >
            Faire un tirage offert →
          </a>
        </div>
      </div>
    </section>
  )
}

export default function ChronospherePage({ onBack, onNavigate, onOpenOracle, onOpenFormation, onOpenReseau }) {
  const [draft] = useState(readChronosphereDraft)
  const [fullName, setFullName] = useState(draft.fullName || '')
  const [birthDate, setBirthDate] = useState(draft.birthDate || '')
  const [birthTime, setBirthTime] = useState(draft.birthTime || '')
  const [birthTimeUnknown, setBirthTimeUnknown] = useState(draft.birthTimeUnknown || false)
  const [birthPlace, setBirthPlace] = useState(draft.birthPlace || '')
  const [deliveryEmail, setDeliveryEmail] = useState(draft.deliveryEmail || '')
  const [theme, setTheme] = useState(THEMES.some((item) => item.value === draft.theme) ? draft.theme : 'amour')
  const [customTheme, setCustomTheme] = useState(draft.customTheme || '')
  const [numbers, setNumbers] = useState(draft.numbers || ['', '', ''])
  const [loading, setLoading] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const resultsRef = useRef(null)
  const summaryRef = useRef(null)

  const [paypalConfig, setPaypalConfig] = useState(null)
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [paymentStatus, setPaymentStatus] = useState('loading')
  const [paymentMessage, setPaymentMessage] = useState('')
  const [pendingPayment, setPendingPayment] = useState(() => {
    try {
      const raw = sessionStorage.getItem(PENDING_PAYMENT_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      if (!parsed || typeof parsed.orderId !== 'string') return null
      if (parsed.product === 'single' && typeof parsed.drawToken === 'string') return parsed
      if ((parsed.product === 'pack3' || !parsed.product) && typeof parsed.packToken === 'string') {
        return { ...parsed, product: 'pack3' }
      }
      return null
    } catch { return null }
  })
  const [legacyPendingPayment, setLegacyPendingPayment] = useState(() => {
    try {
      const raw = sessionStorage.getItem(LEGACY_PENDING_PAYMENT_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw)
      return parsed && typeof parsed.orderId === 'string' && typeof parsed.drawToken === 'string' ? parsed : null
    } catch { return null }
  })
  const [drawToken, setDrawToken] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.location.hash.startsWith('#resume=')) return null
      return localStorage.getItem(PACK_TOKEN_KEY) || null
    } catch { return null }
  })
  const [legacyDrawToken, setLegacyDrawToken] = useState(null)
  const [resultToken, setResultToken] = useState(null)
  const [creditState, setCreditState] = useState(null)
  const [consentAccepted, setConsentAccepted] = useState(false)
  const [showPayment, setShowPayment] = useState(false)
  const [offerMissing, setOfferMissing] = useState(false)
  const [resumeMessage, setResumeMessage] = useState('')
  const paypalContainerRef = useRef(null)
  const drawTokenRef = useRef(pendingPayment?.drawToken || pendingPayment?.packToken || drawToken)
  const paymentProductRef = useRef(pendingPayment?.product || null)
  const resumeValidatedTokenRef = useRef(null)
  const offersRef = useRef(null)
  const launchRef = useRef(null)

  useEffect(() => {
    if (showPayment) trackMediumiaMetric('chronosphere_payment_opened', 'chronosphere')
  }, [showPayment])

  useEffect(() => { trackMediumiaMetric('chronosphere_view', 'chronosphere') }, [])

  useEffect(() => {
    if (result) { clearChronosphereDraft(); return }
    writeChronosphereDraft({ fullName, birthDate, birthTime, birthTimeUnknown, birthPlace, deliveryEmail, theme, customTheme, numbers })
  }, [result, fullName, birthDate, birthTime, birthTimeUnknown, birthPlace, deliveryEmail, theme, customTheme, numbers])

  useEffect(() => { drawTokenRef.current = drawToken }, [drawToken])

  // Un lien personnel collé dans une page déjà ouverte est repris sans recharger,
  // et sans perdre ce qui vient d'être rempli.
  const [resumeRequest, setResumeRequest] = useState(0)
  useEffect(() => {
    const onHashChange = () => {
      if (/^#(resume|tirage)=/.test(window.location.hash)) setResumeRequest((count) => count + 1)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Tirage unique réglé par virement : le lien reçu par e-mail remplace le paiement.
  useEffect(() => {
    if (!window.location.hash.startsWith('#tirage=')) return
    const token = parseChronosphereSingleHash(window.location.hash)
    window.history.replaceState(window.history.state, '', chronosphereUrlWithoutFragment(window.location))
    if (!token) { setResumeMessage('Ce lien n\'est plus valide.'); return }
    drawTokenRef.current = token
    paymentProductRef.current = 'single'
    setLegacyDrawToken(token)
    setResumeMessage('Votre tirage est déjà réglé. Remplissez le formulaire puis lancez votre lecture.')
  }, [resumeRequest])

  useEffect(() => {
    const hash = window.location.hash
    if (!hash.startsWith('#resume=')) return

    const packToken = parseChronosphereResumeHash(hash)
    const cleanUrl = chronosphereUrlWithoutFragment(window.location)
    window.history.replaceState(window.history.state, '', cleanUrl)
    const previousPack = readStoredPack()
    try { localStorage.removeItem(PACK_TOKEN_KEY) } catch {}

    setDrawToken(null)
    drawTokenRef.current = null
    setCreditState(null)
    setSelectedProduct(null)
    setShowPayment(false)
    setConsentAccepted(false)

    if (!packToken) {
      setResumeMessage('Ce lien de reprise n\'est plus valide.')
      return
    }

    let cancelled = false
    let messageTimer
    fetch('/api/rdv-config?chronospherePayPalAction=status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packToken }),
    })
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }))
      .then(({ ok, data }) => {
        if (cancelled) return
        const resume = resolveChronosphereResumeStatus(ok, data)
        if (resume.kind === 'active') {
          const offered = resume.creditsTotal === 1
          if (offered && previousPack && previousPack !== packToken) setPackAside(previousPack)
          try { localStorage.setItem(PACK_TOKEN_KEY, packToken) } catch {}
          resumeValidatedTokenRef.current = packToken
          drawTokenRef.current = packToken
          setDrawToken(packToken)
          setCreditState(resume)
          setResumeMessage(offered ? 'Votre tirage offert est prêt. Remplissez le formulaire, puis lancez votre lecture.' : 'Votre pack Chronosphère a été retrouvé.')
          messageTimer = window.setTimeout(() => setResumeMessage(''), 6000)
          return
        }
        if (resume.kind === 'exhausted') {
          const { savedReading, ...credits } = resume
          setCreditState(credits)
          if (resume.creditsTotal === 1 && previousPack && previousPack !== packToken) { try { localStorage.setItem(PACK_TOKEN_KEY, previousPack) } catch {} }
          // Tirage offert par une campagne : la lecture enregistrée se rouvre ici.
          if (savedReading) {
            setResult({ ...savedReading, creditsRemaining: 0, delivery: { email: 'none' } })
            setResumeMessage('Voici la lecture de votre tirage offert.')
            return
          }
          if (resume.campaignGift) { setResumeMessage('Votre tirage offert a déjà été utilisé. Retrouvez votre lecture dans votre espace MediumIA.'); return }
          setResumeMessage(resume.creditsTotal === 1 ? 'Votre tirage offert a déjà été utilisé. Votre lecture vous a été envoyée par e-mail.' : 'Ce pack a déjà été entièrement utilisé.')
          return
        }
        setResumeMessage('Ce lien de reprise n\'est plus valide.')
      })
      .catch(() => {
        if (!cancelled) setResumeMessage('Ce lien de reprise n\'est plus valide.')
      })

    return () => {
      cancelled = true
      if (messageTimer) window.clearTimeout(messageTimer)
    }
  }, [resumeRequest])

  useEffect(() => {
    if (!drawToken) return
    if (resumeValidatedTokenRef.current === drawToken) {
      resumeValidatedTokenRef.current = null
      return
    }
    let cancelled = false
    fetch('/api/rdv-config?chronospherePayPalAction=status', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packToken: drawToken }),
    })
      .then(async (res) => ({ ok: res.ok, data: await res.json().catch(() => ({})) }))
      .then(({ ok, data }) => {
        if (cancelled) return
        if (!ok || !data.valid || data.creditsRemaining < 1) {
          setDrawToken(null)
          drawTokenRef.current = null
          setCreditState(data?.valid ? data : { creditsRemaining: 0, creditsTotal: 3, status: 'exhausted' })
          forgetPack()
          return
        }
        setCreditState(data)
      })
      .catch(() => { if (!cancelled) setError('Impossible de retrouver le solde de vos tirages.') })
    return () => { cancelled = true }
  }, [drawToken])

  useEffect(() => {
    let cancelled = false
    fetch('/api/rdv-config?chronospherePayPalAction=config', { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 404) return null
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'paypal_unavailable')
        return data
      })
      .then((data) => {
        if (cancelled) return
        if (!data) { setPaymentStatus('disabled'); return }
        setPaypalConfig(data)
        setPaymentStatus('ready')
      })
      .catch(() => { if (!cancelled) setPaymentStatus('error') })
    return () => { cancelled = true }
  }, [])

  // Tirage offert par une campagne : ni adresse à saisir, ni e-mail de lecture.
  const campaignGift = creditState?.campaignGift === true

  function validateForm() {
    if (!fullName.trim() || fullName.trim().length < 2) return 'Indiquez votre prénom et votre nom.'
    if (!birthDate) return 'Indiquez votre date de naissance.'
    if (!birthTime && !birthTimeUnknown) return 'Indiquez votre heure exacte de naissance, ou cochez « Je ne connais pas mon heure ».'
    if (!birthPlace.trim() || birthPlace.trim().length < 2) return 'Indiquez votre lieu de naissance (ville et pays).'
    const normalizedEmail = deliveryEmail.trim().toLowerCase()
    if (!campaignGift && (!normalizedEmail || normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))) {
      return 'Indiquez une adresse e-mail valide.'
    }
    const ids = numbers.map((v) => Number.parseInt(v, 10))
    if (ids.some(Number.isNaN) || ids.some((n) => n < 1 || n > 58) || new Set(ids).size !== 3) {
      return 'Choisissez trois nombres différents entre 1 et 58.'
    }
    if (theme === 'autre' && customTheme.trim().length < 3) {
      return 'Écrivez votre sujet personnel en une phrase courte.'
    }
    return null
  }

  function storePendingPayment(orderId, product, token) {
    const entry = product === 'single'
      ? { orderId, product, drawToken: token }
      : { orderId, product, packToken: token }
    setPendingPayment(entry)
    drawTokenRef.current = token
    paymentProductRef.current = product
    try { sessionStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(entry)) } catch {}
  }

  function clearPendingPayment() {
    setPendingPayment(null)
    try { sessionStorage.removeItem(PENDING_PAYMENT_KEY) } catch {}
  }

  function buildPayload(token, legacy = false) {
    const ids = numbers.map((v) => Number.parseInt(v, 10))
    return {
      ...(legacy ? { drawToken: token } : { packToken: token }),
      ...(campaignGift ? {} : { deliveryEmail: deliveryEmail.trim().toLowerCase() }),
      theme: theme === 'autre' ? customTheme.trim() : theme,
      numbers: ids,
      profile: {
        fullName: fullName.trim(),
        birthDate,
        ...(birthTimeUnknown ? { birthTimeUnknown: true } : { birthTime }),
        birthPlace: birthPlace.trim(),
      },
    }
  }

  async function launchInterpretation(token, legacy = false) {
    setError('')
    const err = validateForm()
    if (err) { setError(err); return }

    setLoading(true)
    setReading(true)
    try {
      const { ok, data } = await requestChronosphereReading(buildPayload(token, legacy))
      if (!ok) {
        if (data.error === 'draw_token_payment_pending') {
          setDrawToken(null)
          drawTokenRef.current = null
          throw new Error('Le paiement n\'a pas encore été finalisé. Cliquez sur « Vérifier mon paiement » pour reprendre.')
        }
        throw new Error(data.message || data.error || 'Le moteur est momentanément indisponible.')
      }
      if (!result) trackMediumiaMetric('chronosphere_reading_shown', 'chronosphere')
      setResult(data)
      setResultToken({ token, legacy })
      if (Number.isInteger(data.creditsRemaining)) {
        setCreditState({ creditsRemaining: data.creditsRemaining, creditsTotal: data.creditsTotal || 3, status: data.creditsRemaining ? 'active' : 'exhausted', ...(campaignGift ? { campaignGift } : {}) })
      }
      // « none » : tirage offert par une campagne, la lecture reste à l'écran sans e-mail.
      if (data.delivery?.email === 'sent' || data.delivery?.email === 'none') {
        clearPendingPayment()
        if (legacy) {
          setLegacyDrawToken(null)
          if (legacyPendingPayment?.drawToken === token) {
            setLegacyPendingPayment(null)
            try { sessionStorage.removeItem(LEGACY_PENDING_PAYMENT_KEY) } catch {}
          }
        }
        if (data.creditsRemaining === 0) {
          setDrawToken(null)
          drawTokenRef.current = null
          forgetPack()
        }
      }
    } catch (err) {
      setError(userErrorMessage(err, 'La lecture n’a pas pu être générée. Réessayez dans quelques instants.'))
    } finally {
      setReading(false)
      setLoading(false)
    }
  }

  launchRef.current = launchInterpretation

  // La lecture s'ouvre sur son début. Si l'e-mail n'est pas parti, on montre d'abord ce message.
  useEffect(() => {
    if (!result) return undefined
    return ouvrirAuDebut(() => (result.delivery?.email === 'error' ? null : summaryRef.current) || resultsRef.current)
  }, [result])

  useEffect(() => {
    if (!paypalConfig || !selectedProduct || !consentAccepted || drawToken || legacyDrawToken || !showPayment) return
    let cancelled = false
    const node = paypalContainerRef.current
    if (!node) return
    node.innerHTML = ''

    loadPayPalSdk(paypalConfig.clientId)
      .then(() => {
        if (cancelled || !window.paypal?.Buttons) return
        return window.paypal.Buttons({
          createOrder: async () => {
            setPaymentMessage('Création de la commande...')
            const product = selectedProduct
            const res = await fetch('/api/rdv-config?chronospherePayPalAction=create', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ consentAccepted: true, product }),
            })
            const data = await res.json().catch(() => ({}))
            const token = product === 'single' ? data.drawToken : data.packToken
            if (!res.ok || !data.id || data.product !== product || !token) throw new Error(data.error || 'paypal_create_order_failed')
            storePendingPayment(data.id, product, token)
            trackMediumiaMetric('chronosphere_order_created', 'chronosphere')
            return data.id
          },
          onApprove: async (data, actions) => {
            setPaymentMessage('Paiement en cours de validation...')
            try {
              const res = await fetch('/api/rdv-config?chronospherePayPalAction=capture', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ orderId: data.orderID }),
              })
              const captureResult = await res.json().catch(() => ({}))
              if (isDeclined(captureResult.error)) {
                trackMediumiaMetric('chronosphere_payment_declined', 'chronosphere')
                setPaymentMessage(DECLINED_NOTICE)
                if (!reopenPayPal(captureResult, actions)) clearPendingPayment()
                return
              }
              if (!res.ok) throw new Error(captureResult.error || 'capture_failed')
              const token = drawTokenRef.current
              const product = paymentProductRef.current
              if (captureResult.product !== product) throw new Error('payment_product_mismatch')
              trackMediumiaMetric('chronosphere_purchase_completed', 'chronosphere')
              if (product === 'single') {
                setLegacyDrawToken(token)
                setCreditState(null)
              } else {
                setDrawToken(token)
                setCreditState({ creditsRemaining: captureResult.creditsRemaining, creditsTotal: captureResult.creditsTotal || 3, status: captureResult.packStatus || 'active' })
                try { localStorage.setItem(PACK_TOKEN_KEY, token) } catch {}
              }
              setPaymentMessage('')
              if (node) node.innerHTML = ''
              if (token && launchRef.current) launchRef.current(token, product === 'single')
            } catch {
              setPaymentMessage('')
              setShowPayment(false)
              setError('La validation du paiement a échoué. Cliquez sur « Vérifier mon paiement » pour réessayer.')
            }
          },
          onCancel: () => {
            clearPendingPayment()
            drawTokenRef.current = null
            paymentProductRef.current = null
            setPaymentMessage('Paiement annulé.')
          },
          onError: () => setPaymentMessage('Le paiement n\'a pas abouti. Vous pouvez réessayer.'),
        }).render(node)
      })
      .catch(() => setPaymentMessage('PayPal est momentanément indisponible.'))

    return () => {
      cancelled = true
      if (node) node.innerHTML = ''
    }
  }, [paypalConfig, selectedProduct, consentAccepted, drawToken, legacyDrawToken, showPayment])

  function updateNumber(index, raw) {
    const next = [...numbers]
    if (raw === '') {
      next[index] = ''
    } else {
      const parsed = Number.parseInt(raw, 10)
      next[index] = Number.isNaN(parsed) ? '' : String(Math.min(58, Math.max(1, parsed)))
    }
    setNumbers(next)
  }

  function handleValidateAndPay(event) {
    event.preventDefault()
    setError('')
    const err = validateForm()
    if (err) { setError(err); return }
    if (!selectedProduct) {
      setOfferMissing(true)
      offersRef.current?.scrollIntoView({ block: 'center' })
      return
    }
    trackMediumiaMetric('chronosphere_form_ready', 'chronosphere')
    setShowPayment(true)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const token = legacyDrawToken || drawToken
    if (!token) {
      setError('Le paiement est requis avant de lancer le tirage.')
      return
    }
    await launchInterpretation(token, Boolean(legacyDrawToken))
  }

  // Retour sur la page après PayPal (onglet rechargé sur téléphone) : une commande
  // approuvée est vérifiée une seule fois, sans clic, comme sur ChronoSphère MAX.
  // Une commande jamais approuvée est refusée par PayPal : rien n'est débité et
  // le bouton « Vérifier mon paiement » reste affiché.
  const resumePendingRef = useRef(Boolean(pendingPayment || legacyPendingPayment) && !drawToken)
  const verifyRef = useRef(null)
  useEffect(() => {
    if (!resumePendingRef.current) return
    resumePendingRef.current = false
    verifyRef.current?.({ silent: true })
  }, [])

  async function handleVerifyPayment({ silent = false } = {}) {
    const currentPending = pendingPayment || legacyPendingPayment
    if (!currentPending) return
    setError('')
    setLoading(true)
    setPaymentMessage('Vérification du paiement...')
    try {
      const res = await fetch('/api/rdv-config?chronospherePayPalAction=capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: currentPending.orderId }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        if (silent) { setPaymentMessage(''); return }
        const code = data.error || 'capture_failed'
        const neverPaid = ['paypal_instrument_declined', 'paypal_capture_failed', 'paypal_payment_invalid', 'paypal_consent_mismatch', 'paypal_amount_mismatch', 'draw_not_found', 'pack_not_found']
        if (neverPaid.includes(code)) {
          clearPendingPayment()
          drawTokenRef.current = null
          setShowPayment(false)
          throw new Error('Le paiement n\'a pas été finalisé sur PayPal. Vous pouvez relancer un nouveau paiement.')
        }
        throw new Error('La vérification a échoué. Vous pouvez réessayer dans quelques instants.')
      }
      const usesDrawToken = Boolean(legacyPendingPayment) || currentPending.product === 'single'
      if (currentPending.product && data.product !== currentPending.product) throw new Error('Le produit PayPal ne correspond pas au paiement enregistré.')
      const token = usesDrawToken ? currentPending.drawToken : currentPending.packToken
      if (usesDrawToken) {
        setLegacyDrawToken(token)
        setCreditState(null)
      } else {
        setDrawToken(token)
        setCreditState({ creditsRemaining: data.creditsRemaining, creditsTotal: data.creditsTotal || 3, status: data.packStatus || 'active' })
        try { localStorage.setItem(PACK_TOKEN_KEY, token) } catch {}
      }
      drawTokenRef.current = token
      paymentProductRef.current = data.product || (usesDrawToken ? 'single' : 'pack3')
      setPaymentMessage('')
      if (token && launchRef.current) launchRef.current(token, usesDrawToken)
    } catch (err) {
      if (silent) { setPaymentMessage(''); return }
      setError(userErrorMessage(err, 'La vérification du paiement n’a pas abouti. Réessayez dans quelques instants.'))
      setPaymentMessage('')
    } finally {
      setLoading(false)
    }
  }

  verifyRef.current = handleVerifyPayment

  // Carte cadeau : le pack offert remplace le paiement, puis le premier tirage part.
  function handleGiftRedeemed(data) {
    const token = data.packToken
    try { localStorage.setItem(PACK_TOKEN_KEY, token) } catch {}
    resumeValidatedTokenRef.current = token
    drawTokenRef.current = token
    paymentProductRef.current = 'pack3'
    setSelectedProduct('pack3')
    setDrawToken(token)
    setCreditState({ creditsRemaining: data.creditsRemaining, creditsTotal: data.creditsTotal || 3, status: 'active' })
    if (launchRef.current) launchRef.current(token, false)
  }

  async function handleEmailRetry() {
    if (!resultToken) return
    await launchInterpretation(resultToken.token, resultToken.legacy)
  }

  function handleNewDraw() {
    setResult(null)
    setNumbers(['', '', ''])
    setTheme('amour')
    setCustomTheme('')
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function handleChooseNewOffer() {
    setResult(null)
    setSelectedProduct(null)
    setShowPayment(false)
    setConsentAccepted(false)
    setError('')
    setPaymentMessage('')
    setResultToken(null)
    setLegacyDrawToken(null)
    setLegacyPendingPayment(null)
    clearPendingPayment()
    drawTokenRef.current = null
    paymentProductRef.current = null
    try { sessionStorage.removeItem(LEGACY_PENDING_PAYMENT_KEY) } catch {}
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const parts = result ? getChronosphereReading(result) : null
  const readingSections = parts?.sections || []
  const sectionsById = Object.fromEntries(readingSections.map((item) => [item.id, item]))
  const frequencySections = [
    sectionsById.main_frequency,
    sectionsById.two_resonances,
    sectionsById.three_frequencies_synthesis,
  ].filter(Boolean)
  const pathCards = extractPathCards(sectionsById.two_possible_paths?.content)
  const leverCards = extractLeverCards(sectionsById.concrete_levers?.content)
  const whyNowItems = parts?.whyNow?.length ? parts.whyNow : fallbackWhyNow(result?.sky?.timing)
  const fallbackReading = !readingSections.length ? esc(result?.interpretation) : ''
  const hasToken = !!(drawToken || legacyDrawToken)
  const selectedOffer = selectedProduct ? paypalConfig?.products?.[selectedProduct] : null
  const formattedPrice = formatChronospherePrice(selectedOffer?.displayAmount || selectedOffer?.amount)
  const chargedPrice = formatChronospherePrice(selectedOffer?.amount)
  const singlePrice = formatChronospherePrice(paypalConfig?.products?.single?.displayAmount || paypalConfig?.products?.single?.amount)
  const packPrice = formatChronospherePrice(paypalConfig?.products?.pack3?.displayAmount || paypalConfig?.products?.pack3?.amount)
  const maxPrice = formatChronospherePrice(paypalConfig?.products?.max3?.displayAmount || paypalConfig?.products?.max3?.amount)
  const offersVisible = !result && !showPayment && !pendingPayment && !legacyPendingPayment && !hasToken
  // Les choix proposés dès le premier écran pré-sélectionnent l'offre, puis ouvrent le formulaire.
  // Aucun changement au parcours de paiement, aux jetons ni à la reprise des tirages.
  function chooseOffer(product) {
    if (!offersVisible || !paypalConfig?.products?.[product]) return
    setSelectedProduct(product)
    trackMediumiaMetric('chronosphere_offer_chosen', 'chronosphere')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById('chronosphere-start')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }
  function choosePack() {
    chooseOffer('pack3')
  }
  const usedLabel = creditState?.creditsTotal === 1 ? 'Votre tirage offert a été utilisé.' : 'Vos 3 tirages ont été utilisés.'
  function handleAddCalendar() {
    if (downloadChronosphereCalendar(result?.sky?.timing)) trackMediumiaMetric('chronosphere_calendar_added', 'chronosphere')
  }
  const creditsLabel = creditState?.creditsRemaining === 1 ? '1 tirage disponible' : `${creditState?.creditsRemaining || 0} tirages disponibles`

  return (
    <div className="cosmic-page cosmic-page--chronosphere min-h-screen bg-cream text-deep">
      {/* Header */}
      <PublicPageNav current="decouvrir" onHome={onBack} />

      <main>
        {/* Une première lecture simple de l'offre, avant les champs obligatoires. */}
        <section data-chronosphere-ux="clair-v1" className="mx-auto max-w-4xl px-5 pb-8 pt-9 md:px-6 md:pt-16">
          <div className="relative mx-auto max-w-3xl text-center">
            <PlanetesDecor astres={['saturne', 'jupiter', 'mars', 'neptune', 'lune']} className="planetes-decor--titre" />
            <img
              src="/images/brand/MEDIUMIA_symbol_header.png"
              alt=""
              aria-hidden="true"
              className="mx-auto mb-4 h-9 w-auto opacity-50"
            />
            <p className="font-georgia text-[11px] uppercase tracking-[0.19em] text-gold">
              Mon Oracle des Lignes de Temps · votre ciel de naissance
            </p>
            <h1 className="mt-3 font-georgia text-4xl font-medium leading-tight md:text-6xl">ChronoSphère 999</h1>
            <p className="mx-auto mt-3 max-w-2xl font-georgia text-lg leading-relaxed text-deep md:text-xl">
              Un éclairage sur vos choix, pas une promesse sur l'avenir.
            </p>
            <p className="mx-auto mt-3 max-w-2xl font-georgia text-sm leading-relaxed text-deep/75 md:text-base">
              Vous choisissez trois nombres, qui correspondent à trois cartes de mon Oracle. ChronoSphère les relie à votre thème natal et au ciel du moment pour explorer plusieurs lignes de temps possibles.
            </p>
            <p className="mt-4 font-georgia text-sm font-semibold text-deep">
              1 tirage à {singlePrice || '5,00 € TTC'} · 3 tirages à {packPrice || '9,90 € TTC'}
            </p>
            {draft.fromHome && !reading && !result && !showPayment && !pendingPayment && !legacyPendingPayment && numbers.every(Boolean) && (
              <div className="mx-auto mt-5 max-w-xl rounded-2xl border border-gold/50 bg-white px-5 py-4">
                <p className="font-georgia text-base leading-relaxed text-deep">Vos trois cartes sont posées : <strong>{numbers.join(' · ')}</strong></p>
                <a href="#chronosphere-start" className="mt-3 inline-flex min-h-[48px] items-center rounded-full bg-gold px-6 font-georgia text-sm font-bold text-deep transition-colors hover:bg-gold/90">Préparer ma lecture ↓</a>
              </div>
            )}
          </div>

          {/* L'exemple d'abord : voir une lecture avant toute explication. */}
          <div className="mx-auto mt-6 max-w-3xl rounded-2xl border border-gold/50 p-5 text-center shadow-[0_14px_40px_rgba(140,108,32,.12)] md:p-8" style={{ background: 'linear-gradient(135deg, #FFFFFF 0%, #FBF1D6 100%)' }}>
            <p className="font-georgia text-[11px] uppercase tracking-[0.15em] text-gold">Avant d'acheter · exemple fictif</p>
            <TirageCartes numbers={['17', '31', '44']} />
            <p className="mt-5 font-georgia text-lg italic leading-relaxed text-deep md:text-xl">
              « Une ouverture se présente, mais elle demande un choix clair plutôt qu'un simple espoir. »
            </p>
            <a href="/chronosphere/exemple" className="mt-5 inline-flex min-h-[48px] items-center rounded-full bg-gold px-6 font-georgia text-sm font-bold text-deep transition-colors hover:bg-gold/90">
              Voir un exemple complet avant de remplir →
            </a>
            <p className="mt-3 font-georgia text-xs text-mist">Les trois cartes font partie du jeu. Extrait adapté de notre démonstration, et non d'un tirage client.</p>
          </div>

          <ChronosphereJeu />

          <div className="mx-auto mt-8 max-w-3xl rounded-2xl border border-gold/35 bg-white/85 p-5 shadow-[0_10px_30px_rgba(26,21,53,.05)] md:p-7">
            <p className="font-georgia text-[11px] uppercase tracking-[0.15em] text-gold">Ce que vous recevez</p>
            <h2 className="mt-2 font-georgia text-xl font-medium leading-snug text-deep md:text-2xl">
              Une lecture complète, avec des pistes concrètes
            </h2>
            <ul className="mt-4 grid gap-2 font-georgia text-sm leading-relaxed text-deep/85 sm:grid-cols-2">
              <li>✦ Une synthèse de votre situation et de vos trois cartes</li>
              <li>✦ Deux chemins possibles à explorer</li>
              <li>✦ Des périodes à observer dans les mois à venir</li>
              <li>✦ Trois leviers pour éclairer vos prochains choix</li>
            </ul>
            <p className="mt-4 border-t border-gold/20 pt-3 font-georgia text-xs leading-relaxed text-mist">
              {campaignGift ? 'Lecture affichée à l’écran. Cette interprétation symbolique reste ouverte à vos décisions.' : 'Lecture affichée à l’écran après paiement, avec une copie envoyée par e-mail. Cette interprétation symbolique reste ouverte à vos décisions.'}
            </p>
          </div>

          {offersVisible && (
            <div className="mx-auto mt-5 grid max-w-3xl gap-3 sm:grid-cols-2" aria-label="Choisir un tirage ChronoSphère">
              <button
                type="button"
                disabled={!paypalConfig}
                aria-pressed={selectedProduct === 'single'}
                onClick={() => chooseOffer('single')}
                className="rounded-2xl border-2 border-gold/30 bg-white/80 p-5 text-left transition-colors hover:border-gold disabled:opacity-60 aria-pressed:border-deep"
              >
                <span className="block font-georgia text-[11px] uppercase tracking-[0.13em] text-gold">Pour découvrir</span>
                <span className="mt-2 block font-georgia text-lg font-semibold text-deep">Un tirage complet</span>
                <span className="mt-1 block font-georgia text-2xl text-deep">{singlePrice || '5,00 € TTC'}</span>
                <span className="mt-3 block font-georgia text-xs leading-relaxed text-mist">Une question, trois cartes et votre lecture personnelle.</span>
                <span className="mt-3 block font-georgia text-sm font-bold text-deep underline decoration-gold/60 underline-offset-4">Préparer mon tirage →</span>
              </button>
              <button
                type="button"
                disabled={!paypalConfig}
                aria-pressed={selectedProduct === 'pack3'}
                onClick={choosePack}
                className="rounded-2xl border-2 border-gold/60 bg-gold/[.08] p-5 text-left transition-colors hover:border-gold disabled:opacity-60 aria-pressed:border-deep"
              >
                <span className="block font-georgia text-[11px] uppercase tracking-[0.13em] text-gold">Pour prendre son temps</span>
                <span className="mt-2 block font-georgia text-lg font-semibold text-deep">Pack conseillé : {packPrice || '9,90 € TTC'}</span>
                <span className="mt-1 block font-georgia text-sm text-deep">3 tirages complets</span>
                <span className="mt-3 block font-georgia text-xs leading-relaxed text-mist">Un maintenant, les autres quand vous le souhaitez, dans les 6 mois. Reprise grâce à votre lien personnel.</span>
                <span className="mt-3 block font-georgia text-sm font-bold text-deep underline decoration-gold/60 underline-offset-4">Choisir le pack →</span>
              </button>
            </div>
          )}

          <details className="mx-auto mt-4 max-w-3xl rounded-2xl border border-gold/25 bg-white/55">
            <summary className="cursor-pointer px-5 py-4 font-georgia text-sm font-semibold text-deep">
              Comment mon Oracle et le ciel de naissance sont-ils reliés ?
            </summary>
            <div className="space-y-3 border-t border-gold/20 px-5 py-5 font-georgia text-sm leading-relaxed text-deep/80">
              <p><strong className="text-deep">Les cartes :</strong> Mon Oracle des Lignes de Temps contient 58 cartes déjà créées. Vos trois nombres entre 1 et 58 désignent directement ces cartes ; l'IA ne les choisit pas.</p>
              <p><strong className="text-deep">Les calculs :</strong> votre date, votre heure et votre lieu de naissance servent au thème natal ; le ciel du moment permet d'examiner des fenêtres temporelles.</p>
              <p><strong className="text-deep">La lecture :</strong> L’IA intervient ensuite pour relier vos cartes, les calculs astrologiques et votre question. Elle ne choisit ni n’invente les cartes et ne prédit pas un avenir certain.</p>
            </div>
          </details>

          <SystemeSolaire />
        </section>

        {/* Form + Payment + Results */}
        <section className="mx-auto max-w-3xl px-6 pb-20">

          {(resumeMessage || (!result && drawToken && creditState?.creditsRemaining >= 1)) && (
            <div className="mb-6 rounded-2xl border border-gold/40 bg-white/75 px-5 py-4 text-center shadow-sm">
              {resumeMessage && <p className="font-georgia text-sm font-medium text-deep">{resumeMessage}</p>}
              {!result && drawToken && creditState?.creditsRemaining >= 1 && (
                <p className={`${resumeMessage ? 'mt-1' : ''} font-georgia text-sm text-gold`}>{creditsLabel}</p>
              )}
            </div>
          )}

          {/* Form — always visible */}
          <form
            id="chronosphere-start"
            onSubmit={hasToken ? handleSubmit : handleValidateAndPay}
            className="scroll-mt-24 rounded-3xl border-2 border-gold/25 bg-white/60 p-6 shadow-sm md:p-9"
          >
            <h2 className="mb-2 font-georgia text-2xl font-medium text-deep">Préparez votre lecture</h2>
            <p className="mb-6 font-georgia text-sm leading-relaxed text-mist">
              Vos informations de naissance, votre thème et trois nombres suffisent. Vous vérifierez l'offre choisie avant de payer.
            </p>

            {/* Birth profile */}
            <p className="mb-1 font-georgia text-[13px] uppercase tracking-[0.14em] text-gold">
              Empreinte de naissance
            </p>
            <p className="mb-5 font-georgia text-xs leading-relaxed text-mist">
              Date, heure et lieu exacts permettent de calculer votre ciel de naissance : Ascendant, Milieu du Ciel, maisons et fenêtres temporelles. Sans heure, ces points sont laissés de côté : aucune heure approximative n’est inventée.
            </p>

            <div className="mb-6 grid gap-x-4 gap-y-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label htmlFor="chrono-name" className="mb-2 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
                  Prénom et nom
                </label>
                <input
                  id="chrono-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Prénom Nom"
                  disabled={loading}
                  className="w-full rounded-xl border-2 border-gold/25 bg-white px-4 py-3.5 font-georgia text-base text-deep outline-none focus:border-gold/60 disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="chrono-bdate" className="mb-2 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
                  Date de naissance
                </label>
                <input
                  id="chrono-bdate"
                  type="date"
                  required
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  disabled={loading}
                  className="w-full rounded-xl border-2 border-gold/25 bg-white px-4 py-3.5 font-georgia text-base text-deep outline-none focus:border-gold/60 disabled:opacity-60"
                />
              </div>
              <div>
                <label htmlFor="chrono-btime" className="mb-2 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
                  Heure exacte de naissance
                </label>
                <input
                  id="chrono-btime"
                  type="time"
                  required={!birthTimeUnknown}
                  value={birthTimeUnknown ? '' : birthTime}
                  onChange={(e) => setBirthTime(e.target.value)}
                  disabled={loading || birthTimeUnknown}
                  className="w-full rounded-xl border-2 border-gold/25 bg-white px-4 py-3.5 font-georgia text-base text-deep outline-none focus:border-gold/60 disabled:opacity-60"
                />
                <p className="mt-1.5 font-georgia text-xs leading-relaxed text-mist">
                  {birthTimeUnknown
                    ? 'Votre lecture s’appuiera sur les planètes de votre jour de naissance, sans Ascendant, Milieu du Ciel ni maisons.'
                    : 'Elle permet de calculer l’Ascendant, le Milieu du Ciel et les maisons. En cas de doute, vérifiez votre acte de naissance.'}
                </p>
                <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-3 font-georgia text-sm text-deep">
                  <input
                    type="checkbox"
                    checked={birthTimeUnknown}
                    onChange={(e) => setBirthTimeUnknown(e.target.checked)}
                    disabled={loading}
                    className="h-5 w-5 shrink-0 accent-gold"
                  />
                  Je ne connais pas mon heure
                </label>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="chrono-bplace" className="mb-2 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
                  Lieu de naissance
                </label>
                <input
                  id="chrono-bplace"
                  type="text"
                  required
                  value={birthPlace}
                  onChange={(e) => setBirthPlace(e.target.value)}
                  placeholder="Ex. Dunkerque, France"
                  disabled={loading}
                  className="w-full rounded-xl border-2 border-gold/25 bg-white px-4 py-3.5 font-georgia text-base text-deep outline-none focus:border-gold/60 disabled:opacity-60"
                />
                <p className="mt-1.5 font-georgia text-xs leading-relaxed text-mist">
                  Indiquez la ville et le pays. Le lieu permet de déterminer les coordonnées et le fuseau horaire historique.
                </p>
              </div>
            </div>
            {/* Masquée dès que la lecture commence : elle décalerait l'écran d'attente. */}
            {!reading && !result && <RoueNatale birthDate={birthDate} birthTime={birthTimeUnknown ? '' : birthTime} legende className="mt-6" />}

            <div className="my-6 h-px bg-gold/20" />

            {/* Theme */}
            <p className="mb-4 font-georgia text-[13px] uppercase tracking-[0.14em] text-gold">Tirage</p>

            <div className="mb-5">
              <label htmlFor="chrono-theme" className="mb-2 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
                Thème du tirage
              </label>
              <select
                id="chrono-theme"
                value={theme}
                onChange={(e) => setTheme(e.target.value)}
                disabled={loading}
                className="w-full rounded-xl border-2 border-gold/25 bg-white px-4 py-3.5 font-georgia text-base text-deep outline-none focus:border-gold/60 disabled:opacity-60"
              >
                {THEMES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>

            {theme === 'autre' && (
              <div className="mb-5">
                <label htmlFor="chrono-custom" className="mb-2 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
                  Votre sujet personnel
                </label>
                <textarea
                  id="chrono-custom"
                  value={customTheme}
                  onChange={(e) => setCustomTheme(e.target.value.slice(0, 120))}
                  maxLength={120}
                  rows={3}
                  placeholder="Ex. Dois-je accepter cette proposition malgré mon hésitation actuelle ?"
                  disabled={loading}
                  className="w-full resize-vertical rounded-xl border-2 border-gold/25 bg-white px-4 py-3.5 font-georgia text-base leading-relaxed text-deep outline-none focus:border-gold/60 disabled:opacity-60"
                />
                <p className="mt-1 font-georgia text-xs text-mist">
                  Une phrase courte et précise suffit. {customTheme.length} / 120
                </p>
              </div>
            )}

            {/* Numbers */}
            <div className="mb-4 rounded-xl border border-gold/25 bg-gold/[.06] px-4 py-3.5">
              <p className="font-georgia text-sm leading-relaxed text-deep/80">
                Choisissez spontanément <strong className="text-deep">trois nombres différents entre 1 et 58</strong>. Le site ne tire rien au hasard à votre place : chaque nombre correspond à une carte existante de mon Oracle des Lignes de Temps. Le premier désigne la carte principale ; les deux suivants ses résonances. Suivez votre intuition : les cartes restent de dos jusqu’au lancement de votre lecture.
              </p>
            </div>
            <ChronosphereSphere numbers={numbers} onChange={setNumbers} disabled={loading} />
            <CartesPosees numbers={numbers} />
            {numbers.every(Boolean) && new Set(numbers).size === 3 && (
              <p className="mb-5 text-center font-georgia text-sm leading-relaxed text-deep">Vos trois cartes sont posées. Elles se retourneront une par une quand votre lecture commencera.</p>
            )}
            <p className="mb-2 text-center font-georgia text-xs text-mist">Vous avez déjà vos nombres ? Écrivez-les ici.</p>
            <div className="mb-7 grid grid-cols-3 gap-3 md:gap-5">
              {['Carte principale', 'Résonance I', 'Résonance II'].map((label, index) => (
                <label key={label} className="flex flex-col justify-end">
                  <span className="mb-2 block text-center font-georgia text-[10px] uppercase tracking-[0.12em] text-mist">
                    {label}
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="58"
                    value={numbers[index]}
                    onChange={(e) => updateNumber(index, e.target.value)}
                    placeholder="1 à 58"
                    required
                    disabled={loading}
                    className="w-full rounded-xl border-2 border-gold/25 bg-white px-3 py-4 text-center font-georgia text-xl text-deep outline-none focus:border-gold/70 disabled:opacity-60"
                  />
                </label>
              ))}
            </div>

            {campaignGift ? (
              <p className="mb-7 rounded-xl border border-gold/35 bg-gold/[.08] px-4 py-3 font-georgia text-sm text-deep">Votre lecture s’affiche ici même. Vous pourrez la relire avec le lien de votre enveloppe, ou dans votre espace MediumIA.</p>
            ) : (
            <label className="mb-7 block">
              <span className="mb-2 block font-georgia text-[13px] uppercase tracking-[0.14em] text-gold">Où recevoir votre lecture</span>
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={deliveryEmail}
                onChange={(event) => setDeliveryEmail(event.target.value)}
                required
                maxLength={254}
                placeholder="vous@exemple.fr"
                aria-label="Adresse e-mail"
                disabled={loading}
                className="w-full rounded-xl border-2 border-gold/25 bg-white px-4 py-3 font-georgia text-base text-deep outline-none focus:border-gold/70 disabled:opacity-60"
              />
              <span className="mt-2 block font-georgia text-xs text-mist">Votre lecture s’affiche à l’écran et une copie complète vous est envoyée à cette adresse.</span>
            </label>
            )}

            {!result && !showPayment && !pendingPayment && !legacyPendingPayment && !hasToken && (
              <fieldset ref={offersRef} className="mb-6 scroll-mt-28">
                <legend className="mb-3 font-georgia text-[13px] uppercase tracking-[0.14em] text-gold">
                  Choisissez votre offre
                </legend>
                {offerMissing && !selectedProduct && (
                  <p role="alert" className="mb-3 rounded-xl border-2 border-gold bg-gold/[.12] px-4 py-3 font-georgia text-sm font-bold text-deep">
                    Tout est rempli. Il vous reste à choisir le tirage unique ou le pack de 3 tirages.
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={selectedProduct === 'single'}
                    onClick={() => setSelectedProduct('single')}
                    disabled={!paypalConfig || loading}
                    className={`rounded-2xl border-2 p-5 text-left transition-colors disabled:opacity-50 ${
                      selectedProduct === 'single' ? 'border-deep ring-2 ring-deep/15 bloc-clair' : 'border-gold/30 bg-white/75 text-deep hover:border-gold/70'
                    }`}
                  >
                    <span className="block font-georgia text-lg font-medium">Tirage unique</span>
                    <span className={`mt-2 block font-georgia text-2xl ${selectedProduct === 'single' ? 'text-gold' : 'text-deep'}`}>
                      {singlePrice || '5,00 € TTC'}
                    </span>
                    <span className={`mt-1 block font-georgia text-xs ${selectedProduct === 'single' ? 'text-cream/70' : 'text-mist'}`}>1 tirage</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={selectedProduct === 'pack3'}
                    onClick={() => setSelectedProduct('pack3')}
                    disabled={!paypalConfig || loading}
                    className={`relative rounded-2xl border-2 p-5 text-left transition-colors disabled:opacity-50 ${
                      selectedProduct === 'pack3' ? 'border-deep ring-2 ring-deep/15 bloc-clair' : 'border-gold/30 bg-white/75 text-deep hover:border-gold/70'
                    }`}
                  >
                    <span className="absolute right-3 top-3 rounded-full bg-gold px-2.5 py-1 font-georgia text-[9px] uppercase tracking-[0.1em] text-deep">Le plus avantageux</span>
                    <span className="block pr-28 font-georgia text-lg font-medium">Pack 3 tirages</span>
                    <span className={`mt-2 block font-georgia text-2xl ${selectedProduct === 'pack3' ? 'text-gold' : 'text-deep'}`}>
                      {packPrice || '9,90 € TTC'}
                    </span>
                    <span className={`mt-1 block font-georgia text-xs ${selectedProduct === 'pack3' ? 'text-cream/70' : 'text-mist'}`}>3 tirages · les suivants quand vous voulez</span>
                  </button>
                </div>
                <a
                  href="/chronosphere-max"
                  className="mt-3 flex flex-col gap-3 rounded-2xl border-2 border-gold/30 bg-white/75 p-5 text-left text-deep transition-colors hover:border-gold/70 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                >
                  <span className="min-w-0">
                    <span className="block font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">ChronoSphère MAX</span>
                    <span className="mt-1 block font-georgia text-lg font-medium">Suivre une situation dans le temps</span>
                    <span className="mt-1 block font-georgia text-xs leading-relaxed text-mist">3 lectures reliées : chacune est comparée aux précédentes pour voir ce qui persiste, ce qui se déplace et ce qui s’ouvre. Avec votre compte MediumIA.</span>
                  </span>
                  <span className="shrink-0 sm:text-right">
                    <span className="block font-georgia text-2xl text-deep">{maxPrice || '19,90 € TTC'}</span>
                    <span className="mt-1 block font-georgia text-xs font-bold text-deep underline decoration-gold/60 underline-offset-4">Découvrir MAX →</span>
                  </span>
                </a>
              </fieldset>
            )}

            {/* Gift-card activation and regular purchase are mutually exclusive in the UI. */}
            {!result && !showPayment && !pendingPayment && !legacyPendingPayment && !hasToken && (
              <>
                <GiftChronosphereRedeem
                  product="pack3"
                  consentText="Je demande l'exécution immédiate du tirage numérique CHRONOSPHERE 999 et reconnais que ce contenu numérique personnalisé ne peut faire l'objet d'un droit de rétractation une fois le tirage généré (art. L221-28 du Code de la consommation)."
                  email={deliveryEmail.trim().toLowerCase()}
                  beforeRedeem={() => {
                    const err = validateForm()
                    if (err) { setError(`Avant d’activer la carte : ${err.charAt(0).toLowerCase()}${err.slice(1)}`); return false }
                    setError('')
                    return true
                  }}
                  onRedeemed={handleGiftRedeemed}
                />
                <div className="chronosphere-standard-payment">
                  <div className="mb-3 mt-4 rounded-xl border border-gold/30 bg-gold/[.08] px-4 py-3 text-center">
                    <p className="font-georgia text-base font-medium text-deep">
                      {selectedProduct
                        ? `${selectedProduct === 'single' ? 'Tirage unique' : 'Pack de 3 tirages'} : ${formattedPrice}`
                        : 'Choisissez une offre ci-dessus pour continuer'}
                    </p>
                    {selectedProduct && (
                      <p className="mt-1 font-georgia text-xs text-mist">
                        {selectedProduct === 'pack3'
                          ? 'Votre achat comprend 3 tirages ChronoSphère. Après chaque lecture, l’e-mail contient votre lien personnel pour reprendre les tirages restants quand vous le souhaitez.'
                          : 'Le tirage unique donne accès à une lecture ChronoSphère complète.'}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={loading || !paypalConfig}
                    className="w-full rounded-xl bg-gold px-6 py-4 font-georgia text-base font-bold text-deep transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    Procéder au paiement →
                  </button>
                </div>
              </>
            )}

            {/* Verify pending payment — capture recovery */}
            {!result && (pendingPayment || legacyPendingPayment) && !hasToken && (
              <button
                type="button"
                onClick={() => handleVerifyPayment()}
                disabled={loading}
                className="w-full rounded-xl bg-gold px-6 py-4 font-georgia text-base font-bold text-deep transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {loading ? 'Vérification du paiement...' : 'Vérifier mon paiement →'}
              </button>
            )}

            {/* Direct submit — token confirmed (post-capture) */}
            {!result && hasToken && (
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gold px-6 py-4 font-georgia text-base font-bold text-deep transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {loading ? 'Calcul du ciel, des fenêtres et lecture...' : 'Ouvrir ma ligne de temps →'}
              </button>
            )}

            {error && (
              <p className="mt-4 text-center font-georgia text-sm text-red-600">{error}</p>
            )}
          </form>

          {reading && !result && <ChronosphereRitual numbers={numbers} birthDate={birthDate} birthTime={birthTimeUnknown ? '' : birthTime} />}

          {/* Payment section — appears below form after local validation */}
          {showPayment && !hasToken && !result && (
            <div className="mt-6 rounded-3xl border-2 border-gold/25 bg-white/60 p-6 shadow-sm md:p-9">
              <p className="mb-2 font-georgia text-[13px] uppercase tracking-[0.14em] text-gold">
                Tirage payant
              </p>
              <p className="mb-5 font-georgia text-sm leading-relaxed text-deep/80">
                Chaque tirage ChronoSphère 999 part de trois cartes réelles de mon Oracle des Lignes de Temps, puis les croise avec votre ciel natal et vos fenêtres temporelles personnalisées. L’intelligence artificielle intervient ensuite comme outil d’interprétation de cet ensemble : elle ne choisit pas les cartes et ne crée pas l’oracle.
              </p>
              <p className="mb-6 text-center font-georgia text-2xl font-medium text-deep">
                {formattedPrice ? formattedPrice.replace(' TTC', '') : '...'}
                <span className="ml-2 text-base font-normal text-mist">
                  TTC · {selectedProduct === 'single' ? '1 tirage' : 'pack de 3 tirages'}
                </span>
              </p>

              {paypalConfig?.env === 'sandbox' && (
                <div className="mb-5 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-center">
                  <p className="font-georgia text-xs font-medium text-deep/70">
                    Sandbox : montant de test {chargedPrice?.replace(' TTC', '') || '1,00 €'}
                  </p>
                </div>
              )}

              {paymentStatus === 'loading' && (
                <p className="text-center font-georgia text-sm text-mist">Chargement du paiement...</p>
              )}

              {paymentStatus === 'disabled' && (
                <div className="text-center">
                  <button disabled className="w-full cursor-not-allowed rounded-xl bg-deep/20 px-6 py-4 font-georgia text-base font-bold text-deep/40">
                    Paiement bientôt disponible
                  </button>
                </div>
              )}

              {paymentStatus === 'error' && (
                <p className="text-center font-georgia text-sm text-mist">Le paiement est temporairement indisponible.</p>
              )}

              {paymentStatus === 'ready' && (
                <>
                  <div className="mb-5 rounded-xl border border-gold/30 bg-gold/[.08] px-4 py-3 text-center">
                    <p className="font-georgia text-base font-medium text-deep">
                      {selectedProduct === 'single' ? 'Tirage unique' : 'Pack de 3 tirages'} : {formattedPrice}
                    </p>
                    <p className="mt-1 font-georgia text-xs leading-relaxed text-mist">
                      {selectedProduct === 'single'
                        ? 'Un paiement unique pour un tirage complet avec envoi du compte rendu par e-mail.'
                        : 'Un paiement unique pour 3 tirages complets. Après chaque lecture, l’e-mail contient votre lien personnel pour reprendre les tirages restants.'}
                    </p>
                  </div>
                  <label className="mb-5 flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-gold/40 accent-gold"
                    />
                    <span className="font-georgia text-xs leading-relaxed text-deep/80">
                      Je demande l'exécution immédiate du tirage numérique CHRONOSPHERE 999 et reconnais que ce contenu numérique personnalisé ne peut faire l'objet d'un droit de rétractation une fois le tirage généré (art. L221-28 du Code de la consommation).
                    </span>
                  </label>
                  <p className="-mt-3 mb-5 pl-7 font-georgia text-[11px] leading-relaxed text-mist">
                    Pack : tirages à utiliser dans les 6 mois. <a href="/cgv-chronosphere" target="_blank" rel="noopener noreferrer" className="text-gold underline">Conditions générales de vente</a>
                  </p>

                  <PayPalGuestNotice className="mb-4" />
                  {consentAccepted && (
                    <div ref={paypalContainerRef} className="min-h-[50px]" />
                  )}

                  {!consentAccepted && (
                    <p className="text-center font-georgia text-xs text-mist">
                      Cochez la case ci-dessus pour accéder au paiement.
                    </p>
                  )}
                </>
              )}

              {paymentMessage && (
                <p className="mt-4 text-center font-georgia text-sm text-deep/70">{paymentMessage}</p>
              )}
            </div>
          )}

          <p className="mt-6 text-center font-georgia text-xs leading-relaxed text-mist/70">
            ChronoSphère propose une lecture symbolique et introspective.
            Elle n’établit pas de certitude sur l’avenir et ne remplace aucun conseil médical, juridique ou financier.
          </p>

          {!result && <ChronosphereReviews />}
          {!result && <OracleInvite onOpenOracle={onOpenOracle} />}

          {/* Results */}
          {result && parts && (
            <div ref={resultsRef} className="chrono-print mt-10 scroll-mt-24 space-y-5">
              <div className="chrono-print-only">
                <p className="font-georgia text-2xl text-deep">ChronoSphère 999</p>
                <p className="mt-1 font-georgia text-sm text-mist">Lecture de {esc(result.profile?.fullName)} · {fullDate(result.createdAt)}</p>
              </div>

              {creditState && (
                <div className="chrono-no-print rounded-xl border border-gold/35 bg-gold/[.08] px-4 py-3 text-center font-georgia text-sm text-deep">
                  {creditState.creditsRemaining > 0 ? creditsLabel : usedLabel}
                </div>
              )}

              {result.delivery?.email === 'sent' && (
                <p className="chrono-no-print rounded-xl border border-gold/35 bg-gold/[.08] px-4 py-3 text-center font-georgia text-sm text-deep">
                  Une copie de votre ligne de temps vient de vous être envoyée par e-mail.
                </p>
              )}

              {result.delivery?.email === 'none' && (
                <p className="chrono-no-print rounded-xl border border-gold/35 bg-gold/[.08] px-4 py-3 text-center font-georgia text-sm text-deep">
                  Cette lecture reste à vous : relisez-la avec le lien de votre enveloppe ou dans votre espace MediumIA, ou enregistrez-la en PDF ci-dessous.
                </p>
              )}

              {result.delivery?.email === 'error' && (
                <div className="rounded-xl border border-gold/35 bg-gold/[.08] px-4 py-4 text-center">
                  <p className="font-georgia text-sm text-deep">Votre ligne de temps est bien créée. L’envoi par e-mail n’a pas pu être confirmé. Vous pouvez réessayer l’envoi sans repayer.</p>
                  <button
                    type="button"
                    onClick={handleEmailRetry}
                    disabled={loading || !resultToken}
                    className="mt-3 rounded-xl bg-gold px-5 py-2.5 font-georgia text-sm font-bold text-deep transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    Renvoyer mon tirage par e-mail
                  </button>
                </div>
              )}

              {creditState?.creditsRemaining > 0 && (
                <button type="button" onClick={handleNewDraw} className="chrono-no-print w-full rounded-xl bg-gold px-6 py-4 font-georgia text-base font-bold text-deep transition-opacity hover:opacity-90">
                  Faire un nouveau tirage →
                </button>
              )}

              {creditState === null && resultToken?.legacy && (
                <button type="button" onClick={handleChooseNewOffer} className="chrono-no-print w-full rounded-xl bg-gold px-6 py-4 font-georgia text-base font-bold text-deep transition-opacity hover:opacity-90">
                  Choisir un nouveau tirage →
                </button>
              )}

              {creditState?.creditsRemaining === 0 && (
                <button type="button" onClick={() => { setResult(null); setShowPayment(false); setError('') }} className="chrono-no-print w-full rounded-xl bg-gold px-6 py-4 font-georgia text-base font-bold text-deep transition-opacity hover:opacity-90">
                  Obtenir 3 nouveaux tirages · {formattedPrice || '9,90 € TTC'}
                </button>
              )}

              {/* Garder sa lecture : agenda et PDF, préparés dans le navigateur */}
              <div className="chrono-no-print grid gap-3 sm:grid-cols-2">
                {result.sky?.timing?.primary && (
                  <button type="button" onClick={handleAddCalendar} className="min-h-[52px] rounded-xl border-2 border-gold/45 bg-white/80 px-4 py-3 font-georgia text-sm font-bold text-deep transition-colors hover:border-gold">
                    Mettre mes périodes dans mon agenda
                  </button>
                )}
                <button type="button" onClick={() => window.print()} className="min-h-[52px] rounded-xl border-2 border-gold/45 bg-white/80 px-4 py-3 font-georgia text-sm font-bold text-deep transition-colors hover:border-gold">
                  Enregistrer ma lecture en PDF
                </button>
              </div>

              {/* Summary */}
              {(parts.summary30s || parts.direction) && (
                <div ref={summaryRef} className="scroll-mt-24 rounded-[22px] border-2 border-gold bg-gradient-to-br from-gold/[.14] to-white/90 p-6 shadow-md md:p-7">
                  <span className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold">
                    Votre tirage en 30 secondes
                  </span>
                  {parts.direction?.label && (
                    <strong className="mt-2 block font-georgia text-2xl font-normal leading-snug md:text-[26px]">
                      {parts.direction.label}
                    </strong>
                  )}
                  {parts.summary30s && (
                    <p className="mt-2.5 font-georgia text-base leading-relaxed text-deep/75">{parts.summary30s}</p>
                  )}
                  {parts.direction?.content && (
                    <p className="mt-2.5 font-georgia text-sm leading-relaxed text-deep/65">{parts.direction.content}</p>
                  )}
                </div>
              )}

              {readingSections.length > 0 ? (
                <div className="space-y-5">
                  {sectionsById.current_picture && (
                    <ResultSection title={sectionsById.current_picture.title}>
                      <TextBlock content={sectionsById.current_picture.content} />
                    </ResultSection>
                  )}

                  <ResultSection eyebrow="Oracle des Lignes de Temps" title="Vos trois cartes et leur synthèse" highlight>
                    <div className="grid grid-cols-3 gap-2 md:gap-3">
                      {result.cards.map((card, i) => (
                        <article key={card.number} className={`rounded-2xl border p-2 md:p-4 ${i === 0 ? 'border-gold bg-white' : 'border-gold/30 bg-white/70'}`}>
                          <CarteLigne numero={card.number} grande legende={false} className="mx-auto mb-3 max-w-[11rem] md:mb-4" />
                          <p className="font-georgia text-[10px] uppercase tracking-[0.06em] text-gold md:tracking-[0.12em]">
                            {i === 0 ? 'Principale' : `Résonance ${i}`} · N°{String(card.number).padStart(2, '0')}
                          </p>
                          <h3 className="mt-1 break-words font-georgia text-sm font-medium leading-tight text-deep md:mt-2 md:text-lg">{esc(card.name)}</h3>
                          <p className="mt-1 hidden md:block font-georgia text-xs leading-relaxed text-mist">
                            {esc(card.block)}{card.density ? ` · densité ${esc(card.density).toLowerCase()}` : ''}
                            {card.astre ? ` · ${esc(card.astre)}` : ''}
                          </p>
                        </article>
                      ))}
                    </div>
                    <div className="mt-5 grid gap-4">
                      {frequencySections.map((section) => (
                        <div key={section.id} className="rounded-2xl bg-white/70 p-4">
                          <p className="font-georgia text-[11px] uppercase tracking-[0.14em] text-gold">{section.title}</p>
                          <div className="mt-2">
                            <TextBlock content={section.content} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </ResultSection>

                  {sectionsById.birth_sky_context && (
                    <ResultSection title={sectionsById.birth_sky_context.title}>
                      {result.profile?.birthDate && (
                        <RoueNatale birthDate={result.profile.birthDate} birthTime={result.profile.birthTimeUnknown ? '' : result.profile.birthTime} natal={result.sky?.natal} ciel="jour" cielDate={result.createdAt} className="mb-6" />
                      )}
                      <div className="mt-6"><TextBlock content={sectionsById.birth_sky_context.content} /></div>
                    </ResultSection>
                  )}

                  {sectionsById.timeline && (
                    <ResultSection title={sectionsById.timeline.title}>
                      <TextBlock content={sectionsById.timeline.content} />
                      <div className="mt-5">
                        <TimelineFrise timing={result.sky?.timing} />
                      </div>
                    </ResultSection>
                  )}

                  {sectionsById.two_possible_paths && (
                    <ResultSection title={sectionsById.two_possible_paths.title}>
                      <div className="grid gap-3 md:grid-cols-2">
                        {pathCards.map((path) => (
                          <div key={path.label} className="rounded-2xl border border-gold/25 bg-white/70 p-5">
                            <p className="font-georgia text-[11px] uppercase tracking-[0.14em] text-gold">{path.label}</p>
                            <h3 className="mt-2 font-georgia text-lg font-medium leading-snug text-deep">{path.title}</h3>
                            <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/75">{path.text}</p>
                          </div>
                        ))}
                      </div>
                      {!pathCards.length && <TextBlock content={sectionsById.two_possible_paths.content} />}
                    </ResultSection>
                  )}

                  {sectionsById.concrete_levers && (
                    <ResultSection title={sectionsById.concrete_levers.title} highlight>
                      <div className="grid gap-3 md:grid-cols-3">
                        {leverCards.map((lever) => (
                          <div key={lever.label} className="rounded-2xl bg-white p-4 shadow-sm">
                            <p className="font-georgia text-[11px] uppercase tracking-[0.14em] text-gold">{lever.label}</p>
                            <p className="mt-2 font-georgia text-sm leading-relaxed text-deep/80">{lever.text}</p>
                          </div>
                        ))}
                      </div>
                      {!leverCards.length && <TextBlock content={sectionsById.concrete_levers.content} />}
                    </ResultSection>
                  )}

                  {sectionsById.mirror_question && (
                    <ResultSection title={sectionsById.mirror_question.title}>
                      <p className="font-bodoni text-2xl italic leading-relaxed text-deep md:text-3xl">
                        {sectionsById.mirror_question.content}
                      </p>
                    </ResultSection>
                  )}
                </div>
              ) : (
                <article className="rounded-3xl border-2 border-gold/25 bg-white p-7 md:p-9">
                  <div className="whitespace-pre-line font-georgia text-[15px] leading-[1.85] text-deep/90 md:text-base">
                    {fallbackReading}
                  </div>
                </article>
              )}

              {/* L'essentiel reste visible ; le reste s'ouvre à la demande. */}
              <details className="chrono-details rounded-3xl border border-gold/25 bg-white/80 p-5 md:p-6">
                <summary className="cursor-pointer font-georgia text-base font-medium text-deep">Voir le détail de mon tirage</summary>
                <div className="mt-5 space-y-5">
                  {parts.closure && (
                    <ResultSection eyebrow="Passage" title="Ce qui doit se terminer avant la suite">
                      <div className="grid gap-3 md:grid-cols-3">
                        {parts.closure.stillOpen && (
                          <div className="rounded-2xl border border-gold/25 bg-white/70 p-4">
                            <p className="font-georgia text-[11px] uppercase tracking-[0.14em] text-gold">Reste ouvert</p>
                            <p className="mt-2 font-georgia text-sm leading-relaxed text-deep/80">{parts.closure.stillOpen}</p>
                          </div>
                        )}
                        {parts.closure.mainLock && (
                          <div className="rounded-2xl border border-gold/25 bg-white/70 p-4">
                            <p className="font-georgia text-[11px] uppercase tracking-[0.14em] text-gold">Verrou principal</p>
                            <p className="mt-2 font-georgia text-sm leading-relaxed text-deep/80">{parts.closure.mainLock}</p>
                          </div>
                        )}
                        {parts.closure.opensAfterClosure && (
                          <div className="rounded-2xl border border-gold/25 bg-white/70 p-4">
                            <p className="font-georgia text-[11px] uppercase tracking-[0.14em] text-gold">Peut ouvrir</p>
                            <p className="mt-2 font-georgia text-sm leading-relaxed text-deep/80">{parts.closure.opensAfterClosure}</p>
                          </div>
                        )}
                      </div>
                    </ResultSection>
                  )}
                  {whyNowItems.length > 0 && (
                    <ResultSection eyebrow="Pourquoi maintenant ?" title="Les appuis calculés de cette période">
                      <div className="space-y-3">
                        {whyNowItems.map((item, index) => (
                          <div key={index} className="rounded-2xl border border-gold/25 bg-white/70 p-4">
                            <p className="font-georgia text-[10px] uppercase tracking-[0.14em] text-gold">Donnée calculée</p>
                            <p className="mt-1 font-georgia text-sm leading-relaxed text-deep">{item.calculated}</p>
                            <p className="mt-3 font-georgia text-[10px] uppercase tracking-[0.14em] text-gold">Interprétation symbolique</p>
                            <p className="mt-1 font-georgia text-sm leading-relaxed text-deep/75">{item.interpretation}</p>
                          </div>
                        ))}
                      </div>
                    </ResultSection>
                  )}
                  <ResultSection eyebrow="Identité du calcul" title="Le socle utilisé pour cette lecture">
                    <div className="grid gap-3 font-georgia text-sm leading-relaxed text-deep/75 sm:grid-cols-2">
                      <div className="rounded-2xl border border-gold/20 bg-white/70 p-4">
                        <span className="block text-[10px] uppercase tracking-[0.14em] text-gold">Profil</span>
                        <strong className="mt-1 block text-deep">{esc(result.profile.fullName)}</strong>
                        {/* Relecture par le lien d'une enveloppe : la naissance n'est pas renvoyée. */}
                        {result.profile.birthDate && (
                          <>
                            <span>Naissance le {fullDate(result.profile.birthDate)}{result.profile.birthTime ? ` à ${result.profile.birthTime}` : ', heure inconnue'}</span>
                            <span className="block">{esc(result.sky.resolvedBirthPlace)}</span>
                          </>
                        )}
                      </div>
                      <div className="rounded-2xl border border-gold/20 bg-white/70 p-4">
                        <span className="block text-[10px] uppercase tracking-[0.14em] text-gold">Calcul</span>
                        {result.sky.ascendant ? (
                          <>
                            <strong className="mt-1 block text-deep">Ascendant {esc(result.sky.ascendant)}</strong>
                            <span>Milieu du Ciel {esc(result.sky.mc)}</span>
                          </>
                        ) : (
                          <strong className="mt-1 block text-deep">Planètes du jour de naissance, sans Ascendant ni maisons</strong>
                        )}
                        <span className="mt-2 block text-xs text-mist">Données calculées, interprétation symbolique.</span>
                      </div>
                    </div>
                  </ResultSection>
                </div>
              </details>

              {/* Act */}
              <article className="rounded-2xl bloc-clair p-6">
                <p className="mb-2 font-georgia text-xs uppercase tracking-[0.16em] text-gold">
                  Acte de réalignement
                </p>
                <p className="font-georgia text-sm leading-relaxed text-cream/80">
                  <strong className="text-cream">Geste :</strong> {esc(parts.realignmentAct?.gesture || result.cards[0].gesture)}
                </p>
                <p className="mt-3 font-bodoni text-lg italic leading-relaxed text-gold">
                  {esc(parts.realignmentAct?.decree || result.cards[0].decree)}
                </p>
              </article>

              <div className="chrono-no-print">
                <EcosystemNextSteps
                  context="chronosphere"
                  onOpenOracle={onOpenOracle}
                  onOpenReseau={onOpenReseau}
                  onOpenFormation={onOpenFormation}
                  className="mt-8"
                />
              </div>

            </div>
          )}
        </section>
      </main>

      <p className="mx-auto mt-4 max-w-2xl text-center font-georgia text-[11px] text-mist/50">
        Données de localisation ©{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline hover:text-mist/70">
          OpenStreetMap contributors
        </a>
      </p>

      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
