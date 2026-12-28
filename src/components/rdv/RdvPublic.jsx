import { titreSansTiret } from '../../lib/titreSansTiret.js'
import { useState, useEffect, useRef, useCallback } from 'react'
import LegalFooter from '../LegalFooter'
import RdvDepositCheckout from './RdvDepositCheckout'
import NextSlots from './NextSlots.jsx'
import NearbyDays from './NearbyDays.jsx'
import SlotAlertForm from './SlotAlertForm.jsx'
import SlotChoices from './SlotChoices.jsx'
import BankPendingDetails from './BankPendingDetails.jsx'
import KeepBooking from './KeepBooking.jsx'
import { hourLabel, isSlotFree, parseKeep, parseResume, parseSession, slotLabel } from '../../lib/rdvNextSlots.js'
import { parsePlace } from '../../lib/homePlaces.js'
import { clearCheckoutId, rdvCheckoutKey, readCheckoutId, writeCheckoutId } from './rdvCheckoutStorage.js'
import { GoogleReviewCard, Stars, useGoogleReviews } from '../ReviewsPage'
import { commonDepositCents, descriptionParagraphs, groupServices, serviceShortLine, variantPlace } from '../../lib/rdvServiceGroups.js'
import VideoInterview from '../VideoInterview'
import { nextCalendarMonth } from '../../lib/rdvCalendarAutoAdvance.js'
import { trackMediumiaMetric } from '../../lib/mediumiaMetrics.js'
import { getRdvEmailConfirmation } from '../../../lib/rdvEmailConfirmation.js'
import { useAuth } from '../../lib/useAuth.js'
import AccountInvite from '../account/AccountInvite.jsx'
import { AccountChoice, MarketingConsentField, SignedInNotice, VideoChannelField } from './RdvContactChoices.jsx'
import { CabinetAddressIfPresent } from './CabinetAddress.jsx'
import { validPhone } from '../../lib/rdvContact.js'
import { suggestEmail } from '../../lib/emailSuggestion.js'
import { bookingPrefill, fetchAccountProfile } from '../../lib/accountProfile.js'

// ── Helpers ──────────────────────────────────────────────────────────────────

const MODALITY_LABELS = { video: 'Vidéo', phone: 'Téléphone', 'in-person': 'Présentiel' }

const RDV_SOURCES = new Set(['home-hero', 'home-consultations', 'home-interview', 'home-places', 'home-final', 'home-mobile', 'facebook-organic', 'instagram-organic', 'tiktok-organic', 'google-profile', 'google-business', 'solocal', 'pagesjaunes', 'apple-business', 'bing-business', 'trustpilot', 'secretariat', 'suite', 'places', 'direct'])
function readRdvMetricSource() {
  const raw = new URLSearchParams(window.location.search).get('src')
  return `rdv:${RDV_SOURCES.has(raw) ? raw : 'direct'}`
}

function formatService(svc) {
  return {
    ...svc,
    durationLabel:  `${svc.duration_min} min`,
    priceLabel:     svc.price_cents != null ? `${(svc.price_cents / 100).toFixed(0)} €` : 'Tarif à confirmer',
    modalityLabel:  (svc.modality || []).map(m => MODALITY_LABELS[m] || m).join(' · ') || 'À préciser',
    bookingMode:    svc.booking_mode || 'instant',
    reservationPaymentKind: svc.reservation_payment_kind || 'none',
    reservationPaymentCents: Number(svc.reservation_payment_cents || 0),
    reservationPaymentLabel: Number(svc.reservation_payment_cents || 0) > 0
      ? `${(Number(svc.reservation_payment_cents) / 100).toFixed(2).replace('.', ',')} €`
      : null,
  }
}

function toDateStr(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

// Scrolls an element into view only when it is not already visible (mobile:
// the time slots and the continue button sit below the calendar).
function revealSoftly(el, block = 'nearest') {
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.top >= 72 && rect.bottom <= window.innerHeight) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block })
}

const pad2 = (n) => String(n).padStart(2, '0')

// Add-to-calendar links for the confirmed appointment (Paris wall time).
function calendarLinks({ title, date, time, durationMin, details }) {
  const [h, m] = time.split(':').map(Number)
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m)
  const end = new Date(start.getTime() + (durationMin || 60) * 60_000)
  const stamp = (d) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`
  const google = 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: title, dates: `${stamp(start)}/${stamp(end)}`, ctz: 'Europe/Paris', details,
  })
  const esc = (v) => String(v).replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n')
  const now = new Date()
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MediumIA//Rendez-vous//FR', 'BEGIN:VEVENT',
    `UID:${stamp(start)}-${Math.random().toString(36).slice(2)}@mediumia.fr`,
    `DTSTAMP:${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}00Z`,
    `DTSTART;TZID=Europe/Paris:${stamp(start)}`, `DTEND;TZID=Europe/Paris:${stamp(end)}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(details)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
  return { google, ics: `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}` }
}

// ── Step indicator ───────────────────────────────────────────────────────────

const OFFER_ERRORS = {
  offer_invalid: 'Ce lien personnel n’est pas valable.',
  offer_expired: 'Ce lien personnel a expiré : demandez un nouveau lien à votre praticien.',
  offer_used: 'Ce créneau a déjà été réservé avec ce lien.',
  offer_cancelled: 'Ce lien personnel a été annulé.',
  offer_network: 'Le créneau proposé n’a pas pu être chargé. Rechargez la page.',
}

function StepBar({ step }) {
  const labels = ['Prestation', 'Date & Heure', 'Coordonnées', 'Paiement']
  return (
    <>
    <p className="sm:hidden font-georgia text-[11px] uppercase tracking-[0.16em] text-mist mb-2">
      Étape {step + 1} sur {labels.length} · <span className="text-deep">{labels[step]}</span>
    </p>
    <div className="flex items-center gap-0 mb-5 sm:mb-8">
      {labels.map((label, i) => (
        <div key={label} className="flex items-center flex-1 last:flex-none">
          <div className={`flex flex-col items-center gap-1 ${i === step ? 'opacity-100' : i < step ? 'opacity-60' : 'opacity-30'}`}>
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-georgia font-bold transition-colors ${i < step ? 'bg-gold text-deep' : i === step ? 'bg-deep text-gold' : 'bg-deep/10 text-mist'}`}>
              {i < step ? '✓' : i + 1}
            </div>
            <span className="font-georgia text-[10px] text-mist hidden sm:block whitespace-nowrap">{label}</span>
          </div>
          {i < labels.length - 1 && (
            <div className={`flex-1 h-px mx-2 ${i < step ? 'bg-gold' : 'bg-gold/15'}`} />
          )}
        </div>
      ))}
    </div>
    </>
  )
}

// ── Step indicator (mode request) ────────────────────────────────────────────

function RequestStepBar() {
  const labels = ['Prestation', 'Votre demande', 'Envoyée']
  return (
    <div className="flex items-center gap-0 mb-8">
      {labels.map((label, i) => (
        <div key={label} className="flex items-center flex-1 last:flex-none">
          <div className={`flex flex-col items-center gap-1 ${i === 1 ? 'opacity-100' : i < 1 ? 'opacity-60' : 'opacity-30'}`}>
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-georgia font-bold transition-colors ${i < 1 ? 'bg-gold text-deep' : i === 1 ? 'bg-deep text-gold' : 'bg-deep/10 text-mist'}`}>
              {i < 1 ? '✓' : i + 1}
            </div>
            <span className="font-georgia text-[10px] text-mist hidden sm:block whitespace-nowrap">{label}</span>
          </div>
          {i < labels.length - 1 && (
            <div className={`flex-1 h-px mx-2 ${i < 1 ? 'bg-gold' : 'bg-gold/15'}`} />
          )}
        </div>
      ))}
    </div>
  )
}

// ── Service card (une carte par prestation, déclinaisons au choix) ──────────

const euros = (cents) => `${(cents / 100).toFixed(2).replace('.', ',').replace(',00', '')} €`

function ServiceGroupCard({ group, practitionerSlug, depositShownOnce, onSelect }) {
  const [variantId, setVariantId] = useState(group.variants[0].id)
  const [expanded, setExpanded] = useState(false)
  const variant = group.variants.find(v => v.id === variantId) || group.variants[0]
  const paragraphs = descriptionParagraphs(variant.description)
  const shortLine = serviceShortLine(practitionerSlug, group.key)
  const hasMore = shortLine ? paragraphs.length > 0 : paragraphs.length > 1 || (paragraphs[0] || '').length > 220
  const isRequest = variant.bookingMode === 'request'
  const hasDeposit = variant.bookingMode === 'instant' && variant.reservationPaymentCents > 0

  return (
    <article className="rounded-2xl border border-gold/25 bg-white/75 p-4 shadow-[0_8px_24px_rgba(26,21,53,.04)] sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-georgia text-lg font-semibold leading-snug text-deep">{group.title}</h3>
        <p className="shrink-0 font-georgia text-lg font-semibold text-deep">{variant.priceLabel}</p>
      </div>

      <div className="mt-2 space-y-3 font-georgia text-sm leading-relaxed text-mist">
        {shortLine && <p>{shortLine}</p>}
        {expanded
          ? paragraphs.map((p, i) => <p key={i} className="whitespace-pre-line">{p}</p>)
          : !shortLine && <p className="line-clamp-3">{paragraphs[0]}</p>}
      </div>
      {hasMore && (
        <button type="button" onClick={() => setExpanded(e => !e)} aria-expanded={expanded} className="mt-1 min-h-[32px] font-georgia text-xs font-semibold text-deep underline decoration-gold/50 underline-offset-4 hover:decoration-gold">
          {expanded ? 'Réduire' : 'En savoir plus'}
        </button>
      )}

      {group.variants.length > 1 && (
        <div className="mt-2 flex w-fit rounded-full border border-gold/30 bg-cream/70 p-1" role="radiogroup" aria-label={`Format de la séance ${group.title}`}>
          {group.variants.map(v => (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={v.id === variant.id}
              onClick={() => { setVariantId(v.id); setExpanded(false) }}
              className={`min-h-[40px] rounded-full px-4 font-georgia text-sm transition-colors ${v.id === variant.id ? 'bg-deep text-gold' : 'text-mist hover:text-deep'}`}
            >
              {v.variantLabel}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-georgia text-xs text-mist">
          {variant.durationLabel} · {variantPlace(practitionerSlug, variant)}
          {isRequest && ' · date fixée ensemble, devis confirmé avant'}
          {hasDeposit && !depositShownOnce && ` · ${variant.reservationPaymentLabel} d’arrhes en ligne`}
        </p>
        <button
          type="button"
          onClick={() => onSelect(variant)}
          className="min-h-[46px] shrink-0 rounded-xl bg-deep px-5 font-georgia text-sm font-bold text-gold transition-colors hover:bg-deep/90"
        >
          {isRequest ? 'Faire une demande →' : 'Voir les disponibilités →'}
        </button>
      </div>
    </article>
  )
}

// ── Comment ça se passe ──────────────────────────────────────────────────────

function HowItWorks({ depositCents, cabinet }) {
  const steps = [
    ['Choisissez votre séance et l’horaire', 'L’agenda est à jour en temps réel : un créneau affiché est un créneau libre.'],
    [depositCents ? `Réservez avec ${euros(depositCents)} d’arrhes` : 'Confirmez en ligne',
      depositCents
        ? 'Ou réglez la totalité, par carte bancaire ou PayPal. L’e-mail de confirmation arrive aussitôt.'
        : 'L’e-mail de confirmation arrive aussitôt.'],
    ['Le jour venu, en présence ou en visio', `${cabinet ? 'En présence, à mon cabinet de Lederzeele, entre Saint-Omer et Dunkerque. En visio, où que vous soyez' : 'En visio'}, par WhatsApp ou FaceTime selon votre préférence. Besoin d’annuler ? Vous le faites vous-même jusqu’à 48 h avant, grâce au lien de l’e-mail.`],
  ]
  return (
    <section className="rounded-2xl border border-gold/25 bg-white/60 p-5" aria-labelledby="rdv-how-title">
      <p id="rdv-how-title" className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold">Comment ça se passe</p>
      <ol className="mt-4 space-y-4">
        {steps.map(([title, text], i) => (
          <li key={title} className="flex gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-gold/40 font-georgia text-xs font-bold text-deep" aria-hidden="true">{i + 1}</span>
            <div>
              <p className="font-georgia text-sm font-semibold leading-snug text-deep">{title}</p>
              <p className="mt-1 font-georgia text-xs leading-relaxed text-mist">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

// ── Avis Google (mêmes avis que la page /avis, jamais inventés) ──────────────

function RatingChip({ google }) {
  if (!google.available || !google.count) return null
  return (
    <a href="#avis-rdv" className="mt-3 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-white/70 px-3 py-1.5 font-georgia text-xs text-deep hover:bg-white">
      <Stars value={Math.round(google.rating || 0)} size="text-sm" />
      <strong>{String(google.rating?.toFixed?.(1) || '').replace('.', ',')} / 5</strong>
      <span className="text-mist">· {google.count} avis Google</span>
    </a>
  )
}

function RdvReviews({ google, firstPerson = false }) {
  if (!google.available || !google.count || !google.reviews?.length) return null
  return (
    <section id="avis-rdv" className="mt-14 scroll-mt-24" aria-labelledby="avis-rdv-title">
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-georgia text-[11px] uppercase tracking-[0.2em] text-gold">Avis clients</p>
          <h2 id="avis-rdv-title" className="mt-1 font-georgia text-2xl font-medium text-deep">{firstPerson ? 'Ils m’ont consulté' : 'Leurs avis après consultation'}</h2>
        </div>
        <p className="font-georgia text-sm text-mist">
          <Stars value={Math.round(google.rating || 0)} size="text-sm" />{' '}
          <strong className="text-deep">{String(google.rating?.toFixed?.(1) || '').replace('.', ',')} / 5</strong> · {google.count} avis sur Google
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {google.reviews.slice(0, 3).map((review, i) => <GoogleReviewCard key={`${review.author}-${i}`} review={review} />)}
      </div>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
        <a href={google.mapsUrl} target="_blank" rel="noopener noreferrer" className="font-georgia text-sm font-semibold text-deep underline decoration-gold/50 underline-offset-4 hover:decoration-gold">Lire tous les avis sur Google →</a>
        <a href={google.writeUrl} target="_blank" rel="noopener noreferrer" className="font-georgia text-sm font-semibold text-deep underline decoration-gold/50 underline-offset-4 hover:decoration-gold">Laisser un avis sur Google</a>
      </div>
    </section>
  )
}

// ── Calendar grid (monthly view with availability states) ────────────────────

function CalendarGrid({ practitionerSlug, serviceSlug, selected, onSelect, config, dayAvail, onDayAvailUpdate }) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const minDate = new Date(today)
  minDate.setDate(minDate.getDate() + 1)
  const horizonDays = config?.horizonDays ?? 42
  const maxDate = new Date(today)
  maxDate.setDate(maxDate.getDate() + horizonDays)

  const [viewDate, setViewDate] = useState(() => selected
    ? new Date(selected.getFullYear(), selected.getMonth(), 1)
    : new Date(today.getFullYear(), today.getMonth(), 1))
  const [loadingMonths, setLoadingMonths] = useState({})
  const [fetchError, setFetchError] = useState(null)
  const dayAvailRef = useRef(dayAvail)
  dayAvailRef.current = dayAvail
  const autoAdvanceRef = useRef(true)

  useEffect(() => {
    autoAdvanceRef.current = true
    const base = selected || new Date()
    setViewDate(new Date(base.getFullYear(), base.getMonth(), 1))
  }, [serviceSlug]) // eslint-disable-line react-hooks/exhaustive-deps

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`
  const daysInMonth = new Date(year, month + 1, 0).getDate()

  const opensOnWeekday = (date) => {
    const wd = date.getDay()
    return config?.availableWeekdays ? config.availableWeekdays.includes(wd) : (wd !== 0 && wd !== 6)
  }

  // Les jours habituels, plus les ouvertures exceptionnelles de l'agenda (un samedi
  // sur deux, par exemple) dès que le serveur y confirme une place libre.
  function isDayEnabled(date) {
    if (date < minDate || date > maxDate) return false
    return opensOnWeekday(date) || dayAvail[toDateStr(date)] === true
  }

  // Loads the visible month in one range request (?from=&days=, same engine as
  // the day view). If that fails, the per-day loop checks the remaining days in
  // batches of 5.
  useEffect(() => {
    if (!serviceSlug || !config || config.mode === 'configuration_required') return

    const candidates = []
    const dim = new Date(year, month + 1, 0).getDate()
    for (let d = 1; d <= dim; d++) {
      const dt = new Date(year, month, d)
      if (dt >= minDate && dt <= maxDate) candidates.push(dt)
    }

    // Un mois sans aucun jour encore réservable (p. ex. le vendredi 30 octobre
    // après le délai de réservation, puis week-end fermé) doit passer au suivant.
    // Même chose si tous ses jours ont déjà été contrôlés et sont complets.
    function finishMonth(hasAvailability) {
      if (!autoAdvanceRef.current) return
      const next = nextCalendarMonth(viewDate, maxDate, hasAvailability)
      if (next) setViewDate(next)
      else autoAdvanceRef.current = false
    }
    if (candidates.length === 0) {
      finishMonth(false)
      return
    }
    const allKnown = candidates.every(d => dayAvailRef.current[toDateStr(d)] !== undefined)
    if (allKnown) {
      finishMonth(candidates.some(d => dayAvailRef.current[toDateStr(d)] === true))
      return
    }

    let cancelled = false
    setFetchError(null)
    setLoadingMonths(prev => ({ ...prev, [monthKey]: true }))

    async function run() {
      let monthHasAvailability = candidates.some(d => dayAvailRef.current[toDateStr(d)] === true)

      for (let i = 0; i < candidates.length; i += 5) {
        if (cancelled) return
        const batch = candidates.slice(i, i + 5)
        const results = await Promise.all(batch.map(async dt => {
          const dateStr = toDateStr(dt)
          // Secours jour par jour : seulement les jours habituels.
          if (dayAvailRef.current[dateStr] !== undefined || !opensOnWeekday(dt)) return null
          try {
            const params = new URLSearchParams({
              practitioner: practitionerSlug,
              date: dateStr,
              service_slug: serviceSlug,
            })
            const res = await fetch(`/api/rdv-availability?${params}`)
            if (!res.ok) return { dateStr, blocking: 'Impossible de consulter le calendrier pour le moment. Réessayez.' }
            const data = await res.json()
            if (data?.mode !== 'live' || !Array.isArray(data?.slots)) {
              return { dateStr, blocking: data?.notice || 'Impossible de charger les disponibilités.' }
            }
            return { dateStr, has: data.slots.some(s => s.available) }
          } catch {
            return { dateStr, blocking: 'Connexion au calendrier momentanément indisponible. Réessayez.' }
          }
        }))
        if (cancelled) return

        const blocking = results.find(r => r?.blocking)
        if (blocking) {
          setFetchError(blocking.blocking)
          setLoadingMonths(prev => ({ ...prev, [monthKey]: false }))
          return
        }

        const update = {}
        for (const r of results) {
          if (r) {
            update[r.dateStr] = r.has
            if (r.has === true) monthHasAvailability = true
          }
        }
        if (Object.keys(update).length > 0) onDayAvailUpdate(update)
      }

      if (!cancelled) {
        setLoadingMonths(prev => ({ ...prev, [monthKey]: false }))
        finishMonth(monthHasAvailability)
      }
    }

    // One request for the whole month; on any doubt the per-day loop below
    // re-checks only the days still unknown.
    async function loadMonthAtOnce() {
      try {
        const first = candidates[0]
        const last = candidates[candidates.length - 1]
        const params = new URLSearchParams({
          practitioner: practitionerSlug,
          service_slug: serviceSlug,
          from: toDateStr(candidates[0]),
          days: String(Math.round((last - first) / 86_400_000) + 1),
        })
        const res = await fetch(`/api/rdv-availability?${params}`)
        if (!res.ok) return
        const data = await res.json()
        if (cancelled || data?.mode !== 'live' || !data.days) return
        const update = {}
        for (const d of candidates) {
          const key = toDateStr(d)
          if (typeof data.days[key] === 'boolean') update[key] = data.days[key]
        }
        dayAvailRef.current = { ...dayAvailRef.current, ...update }
        onDayAvailUpdate(update)
      } catch {
        // Fall back to per-day checks.
      }
    }

    loadMonthAtOnce().then(() => { if (!cancelled) run() })
    return () => { cancelled = true }
  }, [monthKey, serviceSlug, practitionerSlug, config]) // eslint-disable-line react-hooks/exhaustive-deps

  if (config === null) {
    return (
      <div className="rounded-2xl border border-gold/25 bg-white/60 p-5 text-center">
        <p className="font-georgia text-sm text-mist py-8">Chargement du calendrier…</p>
      </div>
    )
  }

  if (config.mode === 'configuration_required') {
    return (
      <div className="rounded-2xl border border-gold/25 bg-white/60 px-5 py-8 text-center">
        <p className="font-georgia text-sm text-mist mb-2">Configuration requise</p>
        <p className="font-georgia text-xs text-mist/50 italic leading-relaxed">
          {config.notice || 'Les paramètres de disponibilité doivent être configurés.'}
        </p>
      </div>
    )
  }

  const monthLabel = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(viewDate)
  const firstDayOfWeek = (new Date(year, month, 1).getDay() + 6) % 7

  const cells = []
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d)
    const dateStr = toDateStr(date)
    const enabled = isDayEnabled(date)
    const hasAvail = dayAvail[dateStr]
    const isMonthLoading = !!loadingMonths[monthKey]
    cells.push({ date, dateStr, enabled, hasAvail, isLoading: isMonthLoading && hasAvail === undefined && enabled })
  }

  const canPrev = new Date(year, month - 1, 1) >= new Date(today.getFullYear(), today.getMonth(), 1)
  const canNext = new Date(year, month + 1, 1) <= maxDate

  return (
    <div className="rounded-2xl border border-gold/25 bg-white/60 p-4 sm:p-5 select-none">
      <div className="flex items-center justify-between mb-4">
        <button
          onClick={() => { autoAdvanceRef.current = false; setViewDate(new Date(year, month - 1, 1)) }}
          disabled={!canPrev}
          className="w-10 h-10 flex items-center justify-center rounded-xl bg-gold text-mist disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
          aria-label="Mois précédent"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M15 18l-6-6 6-6" /></svg>
        </button>
        <p className="font-georgia text-base font-semibold capitalize text-deep">{monthLabel}</p>
        <button
          onClick={() => { autoAdvanceRef.current = false; setViewDate(new Date(year, month + 1, 1)) }}
          disabled={!canNext}
          className="w-10 h-10 flex items-center justify-center rounded-xl bg-gold text-mist disabled:opacity-25 disabled:cursor-not-allowed transition-colors"
          aria-label="Mois suivant"
        >
          <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M9 18l6-6-6-6" /></svg>
        </button>
      </div>

      <div className="grid grid-cols-7 mb-1">
        {['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'].map(d => (
          <div key={d} className="text-center font-georgia text-[10px] uppercase tracking-wider text-mist/50 py-1.5">{d}</div>
        ))}
      </div>

      <div className="grid grid-cols-7">
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`pad-${idx}`} className="aspect-square" />
          const isSelected = selected && cell.date.toDateString() === selected.toDateString()
          return (
            <button
              key={cell.dateStr}
              onClick={() => cell.enabled && cell.hasAvail !== false && onSelect(cell.date)}
              disabled={!cell.enabled || cell.hasAvail === false}
              className={`relative aspect-square flex items-center justify-center font-georgia text-sm transition-all ${
                !cell.enabled || cell.hasAvail === false
                  ? 'text-mist/20 cursor-not-allowed'
                  : cell.isLoading
                    ? 'text-mist/35 animate-pulse'
                    : 'text-deep'
              }`}
            >
              <span className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full transition-all ${
                isSelected
                  ? 'bg-deep text-gold font-bold shadow-sm'
                  : cell.hasAvail === true
                    ? 'border border-gold/30 bg-white/80 text-deep hover:border-gold/60 hover:bg-gold/5'
                    : ''
              }`}>
                {cell.date.getDate()}
              </span>
            </button>
          )
        })}
      </div>

      {loadingMonths[monthKey] && (
        <div className="mt-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 flex items-center justify-center gap-2.5 shadow-sm">
          <span className="w-4 h-4 border-2 border-gold/30 border-t-gold rounded-full animate-spin shrink-0" />
          <p className="font-georgia text-sm font-semibold text-deep">Recherche des prochaines disponibilités…</p>
        </div>
      )}

      {fetchError && (
        <div className="mt-3 rounded-xl border border-gold/20 bg-gold/5 px-4 py-2.5">
          <p className="font-georgia text-xs text-mist">{fetchError}</p>
        </div>
      )}
    </div>
  )
}

// ── Time slots ────────────────────────────────────────────────────────────────

function TimeSlots({ practitionerSlug, date, service, selected, onSelect }) {
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!date) return
    let cancelled = false
    setLoading(true)
    setResult(null)
    const params = new URLSearchParams({
      practitioner: practitionerSlug,
      date: toDateStr(date),
      service_slug: service.slug,
    })
    fetch(`/api/rdv-availability?${params}`)
      .then(r => r.json())
      .then(data => { if (!cancelled) { setResult(data); setLoading(false) } })
      .catch(() => {
        if (!cancelled) {
          setResult({ mode: 'error', slots: [], notice: 'Impossible de charger les créneaux.' })
          setLoading(false)
        }
      })
    return () => { cancelled = true }
  }, [practitionerSlug, date, service])

  if (loading) {
    return (
      <div className="rounded-xl border border-gold/20 px-5 py-8 text-center">
        <div className="w-5 h-5 border-2 border-gold/30 border-t-gold rounded-full animate-spin mx-auto mb-2" />
        <p className="font-georgia text-sm text-mist">Chargement des créneaux…</p>
      </div>
    )
  }

  // Un créneau tenu par un paiement en cours reste proposé au navigateur qui le tient.
  const ownsCheckout = (slotTime) => Boolean(readCheckoutId(rdvCheckoutKey(practitionerSlug, service.id, toDateStr(date), slotTime)))
  const freeSlots = Array.isArray(result?.slots) ? result.slots.filter(slot => slot.available || (slot.held && ownsCheckout(slot.time))) : []

  if (!freeSlots.length) {
    let msg = 'Aucun créneau disponible ce jour.'
    let sub = null
    if (result?.mode === 'configuration_required') {
      msg = 'Les horaires ne sont pas encore configurés.'
      sub = 'Connectez Google Agenda et configurez vos disponibilités dans le dashboard.'
    } else if (result?.mode === 'error') {
      msg = result.notice || 'Impossible de synchroniser avec Google Agenda.'
    } else if (result?.closed) {
      msg = 'Fermé ce jour (fermeture exceptionnelle).'
    } else if (result?.slots?.length) {
      msg = 'Tous les créneaux de ce jour sont déjà réservés.'
      sub = 'Choisissez une autre date dans le calendrier.'
    }
    return (
      <div className="rounded-xl border border-gold/20 px-5 py-8 text-center">
        <p className="font-georgia text-sm text-mist">{msg}</p>
        {sub && <p className="font-georgia text-xs text-mist/50 mt-1 italic">{sub}</p>}
      </div>
    )
  }

  return (
    <div>
      {result.mode === 'demo' && (
        <p className="font-georgia text-xs text-mist/70 italic mb-3">Créneaux de démonstration : agenda réel non connecté.</p>
      )}
      {[
        ['Matin', freeSlots.filter(slot => slot.time < '12:00')],
        ['Après-midi', freeSlots.filter(slot => slot.time >= '12:00' && slot.time < '18:00')],
        ['Soir', freeSlots.filter(slot => slot.time >= '18:00')],
      ].filter(([, group]) => group.length).map(([label, group]) => (
        <div key={label} className="mb-4 last:mb-0">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-mist mb-2">{label}</p>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {group.map(slot => (
              <button
                key={slot.time}
                type="button"
                onClick={() => onSelect(slot.time)}
                aria-pressed={selected === slot.time}
                className={`rounded-xl border py-3 font-georgia text-sm font-semibold transition-all ${
                  selected === slot.time
                    ? 'border-gold bg-gold text-deep shadow-sm'
                    : 'border-gold/30 text-deep hover:border-gold hover:bg-gold/10'
                }`}
              >
                {hourLabel(slot.time)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="font-georgia text-xs text-mist/60 mt-3">
        {service.durationLabel} · {service.modalityLabel} · heure de Paris
      </p>
    </div>
  )
}

// ── Contact form ──────────────────────────────────────────────────────────────

// Ordre d'affichage : le premier champ à compléter est celui que la page montre.
const FIELD_ORDER = ['firstName', 'lastName', 'email', 'videoChannel', 'phone']
const FIELD_IDS = { firstName: 'rdv-first-name', lastName: 'rdv-last-name', email: 'rdv-email', videoChannel: 'rdv-video-channel', phone: 'rdv-phone' }
const FIELD_NAMES = { firstName: 'votre prénom', lastName: 'votre nom', email: 'une adresse e-mail complète', videoChannel: 'WhatsApp ou FaceTime', phone: 'votre numéro de téléphone' }

function showField(key) {
  const el = document.getElementById(FIELD_IDS[key])
  if (!el) return
  const target = el.matches('input') ? el : el.querySelector('input') || el
  target.focus({ preventScroll: true })
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
}

function ContactForm({ onSubmit, loading, error, submitLabel = 'Confirmer la réservation →', reassurance = null, isVideo = false, accountEmail = null, prefill = null, draft = null, onDraft, onMetric, marketingStatus = null }) {
  const [form, setForm] = useState({ firstName: '', lastName: '', email: accountEmail || '', phone: '', message: '', videoChannel: '', wantsAccount: '', marketingOptIn: false, ...(prefill || {}), ...(draft || {}) })
  const [errors, setErrors] = useState({})
  const [messageOpen] = useState(() => Boolean(form.message))
  const [emailLeft, setEmailLeft] = useState(false)
  const [emailAsked, setEmailAsked] = useState('')
  const set = (k, v) => {
    if (!Object.values(draft || {}).length) onMetric?.('rdv_funnel_contact_started')
    setForm(f => ({ ...f, [k]: v }))
    setErrors(e => ({ ...e, [k]: undefined }))
    onDraft?.(d => ({ ...d, [k]: v }))
  }
  const missing = FIELD_ORDER.filter(key => errors[key])
  const suggestion = emailLeft || emailAsked ? suggestEmail(form.email) : null
  // Un statut d'abonnement n'est utilisé que pour l'e-mail vérifié du compte.
  const sameVerifiedEmail = Boolean(accountEmail && form.email.trim().toLowerCase() === accountEmail.trim().toLowerCase())
  const skipMarketingChoice = sameVerifiedEmail
    && (marketingStatus === null || ['subscribed', 'pending', 'unsubscribed'].includes(marketingStatus))

  function validate() {
    const e = {}
    if (!form.firstName.trim()) e.firstName = 'Prénom requis'
    if (!form.lastName.trim())  e.lastName  = 'Nom requis'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) e.email = 'Adresse e-mail à vérifier (ex. vous@exemple.fr)'
    // À distance : Sébastien appelle le client, il lui faut le moyen et le numéro.
    if (isVideo && !form.videoChannel) e.videoChannel = 'Choisissez WhatsApp ou FaceTime'
    if (isVideo && !validPhone(form.phone)) e.phone = 'Numéro nécessaire pour que Sébastien vous contacte'
    return e
  }

  function handleSubmit(ev) {
    ev.preventDefault()
    const errs = validate()
    setErrors(errs)
    if (Object.keys(errs).length) {
      onMetric?.('rdv_funnel_contact_missing')
      showField(FIELD_ORDER.find((key) => errs[key]))
      return
    }
    // Faute de frappe probable : montrée une fois, le second appui garde l'adresse telle quelle.
    if (suggestEmail(form.email) && emailAsked !== form.email) {
      setEmailAsked(form.email)
      showField('email')
      return
    }
    onSubmit({ ...form, videoChannel: isVideo ? form.videoChannel : '', marketingOptIn: skipMarketingChoice ? undefined : form.marketingOptIn })
  }

  const input = (key) => `w-full font-georgia text-base text-deep bg-white border rounded-xl px-4 py-3 focus:outline-none transition-colors placeholder:text-mist/40 ${errors[key] ? 'border-red-400 focus:border-red-500' : 'border-gold/30 focus:border-gold/70'}`
  const label = "block font-georgia text-xs tracking-[0.12em] uppercase text-mist mb-1.5"
  const hint = 'font-georgia text-xs leading-relaxed text-mist mt-1.5'
  const field = (key) => ({ id: FIELD_IDS[key], value: form[key], onChange: e => set(key, e.target.value), className: input(key), 'aria-invalid': Boolean(errors[key]), 'aria-describedby': errors[key] ? `${FIELD_IDS[key]}-erreur` : undefined })
  const problem = (key) => errors[key] && <p id={`${FIELD_IDS[key]}-erreur`} className="font-georgia text-sm text-red-700 mt-1.5">{errors[key]}</p>

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-sm text-red-800">
          {error}
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="rdv-first-name" className={label}>Prénom <span className="text-gold">*</span></label>
          <input type="text" autoComplete="given-name" autoCapitalize="words" enterKeyHint="next" placeholder="Marie" {...field('firstName')} />
          {problem('firstName')}
        </div>
        <div>
          <label htmlFor="rdv-last-name" className={label}>Nom <span className="text-gold">*</span></label>
          <input type="text" autoComplete="family-name" autoCapitalize="words" enterKeyHint="next" placeholder="Dupont" {...field('lastName')} />
          {problem('lastName')}
        </div>
      </div>
      <div>
        <label htmlFor="rdv-email" className={label}>E-mail <span className="text-gold">*</span></label>
        <input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" placeholder="vous@exemple.fr" onBlur={() => setEmailLeft(true)} {...field('email')} />
        {problem('email')}
        {suggestion ? (
          <div role="status" className="mt-2 rounded-xl border border-gold/50 bg-gold/10 px-4 py-3 font-georgia text-sm text-deep">
            Vouliez-vous écrire <strong className="break-all">{suggestion}</strong> ?
            <button type="button" onClick={() => set('email', suggestion)} className="mt-2 block w-full rounded-lg bg-deep px-4 py-2.5 font-bold text-gold sm:w-auto">Oui, corriger</button>
            <span className="mt-2 block text-xs text-mist">Sinon, gardez votre adresse et continuez.</span>
          </div>
        ) : !errors.email && <p className={hint}>Votre confirmation arrive à cette adresse. Pensez à regarder dans vos spams.</p>}
      </div>
      {isVideo && <VideoChannelField id="rdv-video-channel" value={form.videoChannel} onChange={v => set('videoChannel', v)} error={errors.videoChannel} />}
      <div>
        <label htmlFor="rdv-phone" className={label}>Téléphone {isVideo ? <span className="text-gold">*</span> : <span className="text-mist">(facultatif)</span>}</label>
        <input type="tel" autoComplete="tel" inputMode="tel" placeholder="06 12 34 56 78" {...field('phone')} />
        {problem('phone')}
        {isVideo && !errors.phone && <p className={hint}>Sébastien vous appelle à ce numéro le jour du rendez-vous. Il n’y a aucun lien à ouvrir.</p>}
      </div>
      <details open={messageOpen} className="group rounded-xl border border-gold/25 bg-white">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-georgia text-sm text-deep [&::-webkit-details-marker]:hidden">
          <span>Ajouter un message <span className="text-mist">(facultatif)</span></span>
          <span aria-hidden="true" className="text-lg leading-none text-gold transition-transform group-open:rotate-45">+</span>
        </summary>
        <div className="px-4 pb-4">
          <label htmlFor="rdv-message" className="sr-only">Votre message</label>
          <textarea id="rdv-message" rows={3} value={form.message} onChange={e => set('message', e.target.value)} className={input('message')} placeholder="Un mot sur votre démarche..." />
        </div>
      </details>
      {accountEmail
        ? <SignedInNotice email={accountEmail} />
        : <AccountChoice value={form.wantsAccount} onChange={v => set('wantsAccount', v)} />}
      {!skipMarketingChoice && (
        <MarketingConsentField checked={form.marketingOptIn} onChange={v => set('marketingOptIn', v)} />
      )}
      {sameVerifiedEmail && marketingStatus === 'pending' && (
        <p className="font-georgia text-xs text-mist">
          Vous avez déjà demandé les actualités MediumIA. Consultez votre e-mail pour confirmer l’inscription.
        </p>
      )}
      {sameVerifiedEmail && marketingStatus === 'unsubscribed' && (
        <p className="font-georgia text-xs text-mist">
          Vous avez choisi de ne plus recevoir les actualités.
          {' '}<a className="text-gold underline" href="/preferences-email" target="_blank" rel="noopener noreferrer">Gérer mes préférences</a>.
        </p>
      )}
      {missing.length > 0 && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-sm leading-relaxed text-red-800">
          Il manque {new Intl.ListFormat('fr-FR').format(missing.map(key => FIELD_NAMES[key]))}.
        </p>
      )}
      <button
        type="submit"
        disabled={loading}
        className="w-full font-georgia py-4 rounded-xl bg-deep text-gold font-bold text-base hover:bg-deep/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
      >
        {loading && <div className="w-4 h-4 border border-gold/40 border-t-gold rounded-full animate-spin" />}
        {loading ? 'Confirmation en cours…' : submitLabel}
      </button>
      {reassurance && <p className="text-center font-georgia text-sm leading-relaxed text-deep">{reassurance}</p>}
      <p className="font-georgia text-[11px] text-mist text-center leading-relaxed">
        Vos données sont utilisées pour gérer votre rendez-vous et peuvent être traitées par les prestataires techniques nécessaires au service. Consultez notre <a href="/confidentialite" className="text-gold hover:underline">politique de confidentialité</a>.
      </p>
    </form>
  )
}

// ── Request form (booking_mode='request') ─────────────────────────────────────

function RequestForm({ service, onSubmit, loading, error }) {
  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', phone: '',
    addressLine1: '', addressLine2: '', postalCode: '', city: '',
    message: '', preferredPeriod: '',
  })
  const [errors, setErrors] = useState({})
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  function validate() {
    const e = {}
    if (!form.firstName.trim()) e.firstName = 'Prénom requis'
    if (!form.lastName.trim())  e.lastName  = 'Nom requis'
    if (!form.email.trim() || !form.email.includes('@')) e.email = 'Email invalide'
    if (!form.phone.trim()) e.phone = 'Téléphone requis'
    if (!form.addressLine1.trim()) e.addressLine1 = 'Adresse requise'
    if (!form.postalCode.trim()) e.postalCode = 'Code postal requis'
    if (!form.city.trim()) e.city = 'Ville requise'
    return e
  }

  function handleSubmit(ev) {
    ev.preventDefault()
    const errs = validate()
    if (Object.keys(errs).length) { setErrors(errs); return }
    onSubmit(form)
  }

  const inp = "w-full font-georgia text-sm text-deep bg-white border border-gold/30 rounded-xl px-4 py-3 focus:outline-none focus:border-gold/70 transition-colors placeholder:text-mist/40"
  const lbl = "block font-georgia text-xs tracking-[0.12em] uppercase text-mist mb-1.5"

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-sm text-red-800">{error}</div>
      )}
      {service && (
        <div className="rounded-xl border border-gold/20 bg-gold/5 px-4 py-3">
          <p className="font-georgia text-xs text-mist leading-relaxed">
            <strong className="text-deep">Tarif de base : {service.priceLabel}</strong> · Déplacement inclus jusqu'à 30 km autour de Lederzeele. Au-delà, des frais de déplacement seront définis et confirmés avant l'intervention.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={lbl}>Prénom <span className="text-gold">*</span></label>
          <input type="text" value={form.firstName} onChange={e => set('firstName', e.target.value)} className={inp} placeholder="Marie" />
          {errors.firstName && <p className="font-georgia text-xs text-red-500 mt-1">{errors.firstName}</p>}
        </div>
        <div>
          <label className={lbl}>Nom <span className="text-gold">*</span></label>
          <input type="text" value={form.lastName} onChange={e => set('lastName', e.target.value)} className={inp} placeholder="Dupont" />
          {errors.lastName && <p className="font-georgia text-xs text-red-500 mt-1">{errors.lastName}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={lbl}>Email <span className="text-gold">*</span></label>
          <input type="email" value={form.email} onChange={e => set('email', e.target.value)} className={inp} placeholder="vous@exemple.fr" />
          {errors.email && <p className="font-georgia text-xs text-red-500 mt-1">{errors.email}</p>}
        </div>
        <div>
          <label className={lbl}>Téléphone <span className="text-gold">*</span></label>
          <input type="tel" value={form.phone} onChange={e => set('phone', e.target.value)} className={inp} placeholder="06 12 34 56 78" />
          {errors.phone && <p className="font-georgia text-xs text-red-500 mt-1">{errors.phone}</p>}
        </div>
      </div>
      <div>
        <label className={lbl}>Adresse du lieu d'intervention <span className="text-gold">*</span></label>
        <input type="text" value={form.addressLine1} onChange={e => set('addressLine1', e.target.value)} className={inp} placeholder="12 rue des Lilas" />
        {errors.addressLine1 && <p className="font-georgia text-xs text-red-500 mt-1">{errors.addressLine1}</p>}
      </div>
      <div>
        <label className={lbl}>Complément d'adresse <span className="text-mist font-georgia text-[10px] normal-case tracking-normal">(facultatif)</span></label>
        <input type="text" value={form.addressLine2} onChange={e => set('addressLine2', e.target.value)} className={inp} placeholder="Appartement, bâtiment…" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={lbl}>Code postal <span className="text-gold">*</span></label>
          <input type="text" value={form.postalCode} onChange={e => set('postalCode', e.target.value)} className={inp} placeholder="59000" />
          {errors.postalCode && <p className="font-georgia text-xs text-red-500 mt-1">{errors.postalCode}</p>}
        </div>
        <div>
          <label className={lbl}>Ville <span className="text-gold">*</span></label>
          <input type="text" value={form.city} onChange={e => set('city', e.target.value)} className={inp} placeholder="Lille" />
          {errors.city && <p className="font-georgia text-xs text-red-500 mt-1">{errors.city}</p>}
        </div>
      </div>
      <div>
        <label className={lbl}>Préférence de période <span className="text-mist font-georgia text-[10px] normal-case tracking-normal">(facultatif)</span></label>
        <input type="text" value={form.preferredPeriod} onChange={e => set('preferredPeriod', e.target.value)} className={inp} placeholder="En fin de journée de préférence, plutôt en semaine…" />
      </div>
      <div>
        <label className={lbl}>Description de la situation <span className="text-mist font-georgia text-[10px] normal-case tracking-normal">(facultatif)</span></label>
        <textarea rows={3} value={form.message} onChange={e => set('message', e.target.value)} className={inp} placeholder="Décrivez brièvement le contexte ou vos ressentis concernant le lieu…" />
      </div>
      <button
        type="submit"
        disabled={loading}
        className="w-full font-georgia py-4 rounded-xl bg-deep text-gold font-bold text-base hover:bg-deep/90 transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
      >
        {loading && <div className="w-4 h-4 border border-gold/40 border-t-gold rounded-full animate-spin" />}
        {loading ? 'Envoi en cours…' : 'Envoyer ma demande →'}
      </button>
      <p className="font-georgia text-[10px] text-mist/60 text-center leading-relaxed">
        Vos données sont utilisées pour gérer votre rendez-vous et peuvent être traitées par les prestataires techniques nécessaires au service. Consultez notre <a href="/confidentialite" className="text-gold hover:underline">politique de confidentialité</a>.
      </p>
    </form>
  )
}

// ── Summary sidebar ───────────────────────────────────────────────────────────

function Summary({ practitioner, service, date, time }) {
  const fmt = (d) => d ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d) : null
  return (
    <div className="rounded-2xl border border-gold/25 bg-white/60 p-5">
      <p className="font-georgia text-[11px] tracking-[0.18em] uppercase text-gold mb-4">Récapitulatif</p>
      {practitioner && (
        <div className="flex items-center gap-3 pb-4 border-b border-gold/10">
          {practitioner.photo_url && (
            <img src={practitioner.photo_url} alt="" className="w-10 h-10 rounded-xl object-cover shrink-0" />
          )}
          <div>
            <p className="font-georgia text-sm font-semibold leading-snug">{practitioner.name}</p>
            <p className="font-georgia text-xs text-mist">{practitioner.role}</p>
          </div>
        </div>
      )}
      {service && (
        <div className="py-3 border-b border-gold/10">
          <p className="font-georgia text-[10px] uppercase tracking-wide text-mist mb-1">Prestation</p>
          <p className="font-georgia text-sm font-semibold">{service.displayTitle || titreSansTiret(service.title)}</p>
          <p className="font-georgia text-xs text-mist mt-0.5">{service.durationLabel} · {service.priceLabel}</p>
          <p className="font-georgia text-xs text-mist">{service.modalityLabel}</p>
          {service.bookingMode === 'instant' && service.reservationPaymentCents > 0 && (
            <p className="font-georgia text-xs text-gold mt-1">
              {service.price_cents > service.reservationPaymentCents
                ? `Paiement en ligne : ${service.reservationPaymentLabel} d’arrhes ou totalité (carte bancaire ou PayPal)`
                : `${service.reservationPaymentLabel} d’arrhes à la réservation`}
            </p>
          )}
        </div>
      )}
      {date && (
        <div className="py-3">
          <p className="font-georgia text-[10px] uppercase tracking-wide text-mist mb-1 capitalize">{fmt(date)}</p>
          {time && <p className="font-georgia text-2xl font-bold text-deep">{time}</p>}
        </div>
      )}
      {!service && <p className="font-georgia text-xs text-mist/50 italic py-3">Choisissez une prestation pour commencer.</p>}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

// Lien « Enregistrer mon rendez-vous » d'un e-mail : une page à part, sans rien ressaisir.
export default function RdvPublic(props) {
  const [kept, setKept] = useState(() => parseKeep(window.location.hash))
  if (!kept) return <RdvPublicPage {...props} />
  return <KeepBooking reference={kept} onBack={props.onBack} onChooseOther={() => { window.history.replaceState(null, '', window.location.pathname + window.location.search); setKept(null); window.scrollTo(0, 0) }} />
}

function RdvPublicPage({ onBack, onNavigate }) {
  const slug = window.location.pathname.replace(/^\/rdv\//, '').replace(/\/$/, '')

  const [configData, setConfigData]     = useState(null)
  const [configLoading, setConfigLoading] = useState(true)

  const [step, setStep]           = useState(0)
  const [service, setService]     = useState(null)
  const [date, setDate]           = useState(null)
  const [time, setTime]           = useState(null)
  const [bookingResult, setBookingResult] = useState(null)
  const [paymentCustomer, setPaymentCustomer] = useState(null)
  // Espace personnel : compte connecté, et choix fait dans le formulaire.
  const { user: accountUser, session: accountSession } = useAuth()
  const accountToken = accountSession?.access_token || null
  const [accountProfile, setAccountProfile] = useState(null)
  const [marketingStatus, setMarketingStatus] = useState(null)
  useEffect(() => {
    if (!accountToken) { setMarketingStatus(null); return undefined }
    let active = true
    fetch('/api/rdv-config?marketingAction=preferences', {
      headers: { Authorization: `Bearer ${accountToken}` },
    })
      .then(async response => response.ok ? response.json() : { status: 'none' })
      .then(result => { if (active) setMarketingStatus(result?.status || 'none') })
      .catch(() => { if (active) setMarketingStatus('none') })
    return () => { active = false }
  }, [accountToken])
  useEffect(() => {
    if (!accountToken) return undefined
    let active = true
    fetchAccountProfile(accountToken).then((data) => { if (active) setAccountProfile(data?.profile || null) })
    return () => { active = false }
  }, [accountToken])
  // Coordonnées en cours de saisie : gardées si la personne revient à l'agenda.
  const [contactDraft, setContactDraft] = useState(null)
  const [accountIntent, setAccountIntent] = useState({ wanted: false, email: '', news: false })
  const [checkoutId, setCheckoutId] = useState(null)
  const [bookingLoading, setBookingLoading] = useState(false)
  const [bookingError, setBookingError]     = useState(null)
  const metricSource = readRdvMetricSource()
  const startedMetricSent = useRef(false)
  const completedMetricSent = useRef(false)
  // At most one anonymous stage count per page opening; no cookies or identity.
  const funnelSent = useRef(new Set())
  const trackFunnel = useCallback((event) => {
    if (funnelSent.current.has(event)) return
    funnelSent.current.add(event)
    trackMediumiaMetric(event, metricSource)
  }, [metricSource])

  const [dayAvail, setDayAvail] = useState({})
  // Lien personnel (créneau d'urgence) : mediumia.fr/rdv/<slug>#offre=<jeton>
  const [offer, setOffer] = useState(null)
  const [offerError, setOfferError] = useState(null)
  // Dates gardées par le secrétariat : mediumia.fr/rdv/<slug>#choix=<jeton>
  const [choices, setChoices] = useState(null)
  const [choicesFreed, setChoicesFreed] = useState(false)
  const google = useGoogleReviews()

  const flowRef = useRef(null)
  const slotsRef = useRef(null)
  const dayTouchedAt = useRef(0)
  const alertRef = useRef(null)
  const [moment, setMoment] = useState('any')
  const [alertOpen, setAlertOpen] = useState(false)
  useEffect(() => { if (flowRef.current && flowRef.current.getBoundingClientRect().top < 0) revealSoftly(flowRef.current, 'start') }, [step])
  useEffect(() => {
    dayTouchedAt.current = Date.now()
    if (date) revealSoftly(slotsRef.current, 'start')
  }, [date])
  // Les heures arrivent après le toucher : la page se place sur le jour choisi,
  // sauf si la personne a déjà continué plus bas ou est passée à autre chose.
  function showDayTimes() {
    const el = slotsRef.current
    if (el && Date.now() - dayTouchedAt.current < 4000 && el.getBoundingClientRect().top >= 72) revealSoftly(el, 'start')
  }
  useEffect(() => { trackMediumiaMetric('rdv_view', metricSource) }, [metricSource])

  useEffect(() => {
    fetch(`/api/rdv-config?practitioner=${encodeURIComponent(slug)}`)
      .then(r => r.json())
      .then(data => { setConfigData(data); setConfigLoading(false) })
      .catch(() => {
        setConfigData({ mode: 'demo', availableWeekdays: null, horizonDays: 42, notice: null, practitioner: null, services: [] })
        setConfigLoading(false)
      })
  }, [slug])

  // Le jeton est lu dans le fragment de l'adresse puis envoyé seulement à notre API.
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('offre')
    if (!token) return
    fetch('/api/rdv-book?action=offer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, practitioner_slug: slug }),
    })
      .then(async r => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => (ok ? setOffer({ ...body, token }) : setOfferError(body.error || 'offer_invalid')))
      .catch(() => setOfferError('offer_network'))
  }, [slug])

  const askChoices = useCallback((extra = {}) => fetch('/api/rdv-book?action=offer-choices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: new URLSearchParams(window.location.hash.slice(1)).get('choix'), practitioner_slug: slug, ...extra }),
  }).then(async r => ({ ok: r.ok, body: await r.json().catch(() => ({})) })), [slug])

  useEffect(() => {
    if (!new URLSearchParams(window.location.hash.slice(1)).get('choix')) return
    askChoices()
      .then(({ ok, body }) => {
        if (!ok) { setOfferError(body.error || 'offer_invalid'); return }
        setChoices(body)
        setStep('choices')
        trackFunnel('rdv_funnel_dates')
      })
      .catch(() => setOfferError('offer_network'))
  }, [askChoices, trackFunnel])

  async function declineChoices() {
    const { ok, body } = await askChoices({ decline: true }).catch(() => ({ ok: false, body: {} }))
    if (!ok) return body.error === 'offer_payment_in_progress'
      ? 'Un paiement est en cours pour une de ces dates. Contactez le secrétariat.'
      : 'Votre réponse n’a pas été enregistrée. Réessayez.'
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    setChoices(null); setChoicesFreed(true); setStep(0)
    return null
  }

  // Créneau proposé : prestation, jour et heure déjà choisis, on passe aux coordonnées.
  useEffect(() => {
    if (!offer || !configData?.services) return
    const raw = configData.services.find(s => s.slug === offer.service_slug)
    if (!raw) { setOfferError('offer_invalid'); return }
    setService(formatService(raw))
    setDate(new Date(`${offer.date}T12:00:00`))
    setTime(offer.time)
    // A personal offer skips the service and slot selection screens.
    if (raw.booking_mode === 'instant' && Number(raw.reservation_payment_cents) > 0) {
      trackFunnel('rdv_funnel_service')
      trackFunnel('rdv_funnel_slot')
    }
    setStep(2)
  }, [offer, configData, trackFunnel])

  // Rappel « Reprendre ma réservation » : la séance est choisie, l'horaire aussi s'il est encore libre.
  const [resumed, setResumed] = useState(null)
  const resumeDone = useRef(false)
  // Heure touchée sur l'accueil : gardée jusqu'au choix de la séance, puis revérifiée.
  const [keptPlace, setKeptPlace] = useState(() => parsePlace(window.location.hash))
  const placeCheck = useRef(0)
  function dropPlace() { placeCheck.current += 1; setKeptPlace(null) }
  useEffect(() => {
    if (resumeDone.current || configData?.mode !== 'live') return
    // Réponse du secrétariat : la séance est choisie, les prochaines places s'affichent.
    const session = parseSession(window.location.hash)
    const chosen = session && configData.services?.find(s => s.slug === session && s.booking_mode === 'instant')
    if (chosen) {
      resumeDone.current = true
      setService(formatService(chosen))
      setStep(1)
      if (Number(chosen.reservation_payment_cents) > 0) trackFunnel('rdv_funnel_service')
      return
    }
    const wanted = parseResume(window.location.hash)
    const raw = wanted && configData.services?.find(s => s.slug === wanted.service && s.booking_mode === 'instant')
    if (!raw) return
    resumeDone.current = true
    trackMediumiaMetric('rdv_resume_opened', metricSource)
    setService(formatService(raw))
    setStep(1)
    const paid = Number(raw.reservation_payment_cents) > 0
    if (paid) trackFunnel('rdv_funnel_service')
    isSlotFree({ practitionerSlug: slug, serviceSlug: raw.slug, date: wanted.date, time: wanted.time }).then(free => {
      if (free !== null) setResumed(free ? 'free' : 'taken')
      if (!free) return
      if (paid) trackFunnel('rdv_funnel_slot')
      setDate(new Date(`${wanted.date}T12:00:00`))
      setTime(wanted.time)
      setStep(current => (current === 1 ? 2 : current))
    })
  }, [configData, slug, trackFunnel, metricSource])

  // ── Chargement ──────────────────────────────────────────────────────────────

  if (configLoading) {
    return (
      <div className="cosmic-page cosmic-page--rdv min-h-screen bg-cream flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
      </div>
    )
  }

  // ── Praticien introuvable ───────────────────────────────────────────────────

  if (!configData?.practitioner && configData?.mode !== 'demo') {
    return (
      <div className="cosmic-page cosmic-page--rdv min-h-screen bg-cream flex flex-col items-center justify-center px-6 text-center">
        <p className="text-gold text-4xl mb-4">◌</p>
        <p className="font-georgia text-mist mb-2">Praticien introuvable.</p>
        <button onClick={onBack} className="font-georgia text-sm text-deep underline">← Retour</button>
      </div>
    )
  }

  const practitioner = configData.practitioner
  const services     = (configData.services || []).map(formatService)
  const serviceGroups = groupServices(services)
  const depositCents  = commonDepositCents(configData.services || [])

  const fmt = (d) => d ? new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d) : null
  const requiresDeposit = service?.bookingMode === 'instant'
    && service?.reservationPaymentKind === 'arrhes'
    && service?.reservationPaymentCents > 0
  const selectedModality = service?.modality?.includes('video') ? 'video' : 'in-person'
  const offersFullPayment = requiresDeposit && service?.price_cents > service?.reservationPaymentCents
  const checkoutStorageKey = service && date && time
    ? rdvCheckoutKey(slug, service.id, toDateStr(date), time)
    : null

  function selectService(svc) {
    setService(svc); setDate(null); setTime(null); setBookingError(null)
    setDayAvail({})
    if (!startedMetricSent.current) {
      startedMetricSent.current = true
      trackMediumiaMetric('rdv_booking_started', metricSource)
    }
    if (svc.bookingMode === 'instant' && svc.reservationPaymentKind === 'arrhes' && svc.reservationPaymentCents > 0) {
      trackFunnel('rdv_funnel_service')
    }
    if (svc.bookingMode === 'request') {
      setStep('request-form')
    } else {
      setStep(1)
      if (keptPlace) checkPlace(svc)
    }
  }
  function checkPlace(svc) {
    const check = ++placeCheck.current
    setResumed('checking')
    isSlotFree({ practitionerSlug: slug, serviceSlug: svc.slug, date: keptPlace.date, time: keptPlace.time }).then(free => {
      if (check !== placeCheck.current) return
      setResumed(free === null ? 'unknown' : free ? 'free' : 'taken')
      if (!free) { setKeptPlace(null); return }
      if (svc.reservationPaymentCents > 0) trackFunnel('rdv_funnel_slot')
      setDate(new Date(`${keptPlace.date}T12:00:00`))
      setTime(keptPlace.time)
      setStep(current => (current === 1 ? 2 : current))
    })
  }

  function selectDate(d)  {
    if (requiresDeposit) trackFunnel('rdv_funnel_day')
    dropPlace()
    setResumed(null)
    setDate(d); setTime(null); setBookingError(null)
  }
  function selectTime(t) {
    if (requiresDeposit && t) trackFunnel('rdv_funnel_slot')
    dropPlace()
    setResumed(null)
    setTime(t); setBookingError(null)
  }
  // Un des prochains créneaux libres : jour et heure choisis d'un seul geste.
  function pickNextSlot(slot, metric = 'rdv_next_slot_chosen') {
    trackMediumiaMetric(metric, metricSource)
    setDate(new Date(`${slot.date}T12:00:00`))
    selectTime(slot.time)
    setStep(2)
  }
  const nextAvailableKey = Object.keys(dayAvail).filter(key => dayAvail[key] === true).sort()[0]
  const nextAvailableDate = nextAvailableKey ? new Date(`${nextAvailableKey}T12:00:00`) : null
  // Une heure touchée suffit : on passe aux coordonnées, le retour reste possible.
  function pickDayTime(t) {
    selectTime(t)
    setStep(2)
  }
  function chooseMoment(value) {
    setMoment(value)
    if (!funnelSent.current.has('moment')) {
      funnelSent.current.add('moment')
      trackMediumiaMetric('rdv_moment_chosen', metricSource)
    }
  }
  function openAlert() {
    setAlertOpen(true)
    requestAnimationFrame(() => revealSoftly(alertRef.current, 'start'))
  }
  function noteDatesShown() { if (requiresDeposit) trackFunnel('rdv_funnel_dates') }

  async function handleSubmitRequest(requestForm) {
    setBookingLoading(true)
    setBookingError(null)
    try {
      const res = await fetch('/api/rdv-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          practitioner_slug: slug,
          service_slug:      service.slug,
          customer: {
            firstName:       requestForm.firstName,
            lastName:        requestForm.lastName,
            email:           requestForm.email,
            phone:           requestForm.phone,
            address_line1:   requestForm.addressLine1,
            address_line2:   requestForm.addressLine2 || null,
            postal_code:     requestForm.postalCode,
            city:            requestForm.city,
            message:         requestForm.message || null,
            preferred_period: requestForm.preferredPeriod || null,
          },
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setBookingError(data.error || "Erreur lors de l'envoi. Réessayez.")
        return
      }
      trackMediumiaMetric('rdv_request_sent', metricSource)
      setStep('request-sent')
    } catch {
      setBookingError('Erreur réseau. Vérifiez votre connexion et réessayez.')
    } finally {
      setBookingLoading(false)
    }
  }

  async function handleConfirm(contactForm) {
    setAccountIntent({ wanted: contactForm.wantsAccount === 'yes', email: contactForm.email, news: contactForm.marketingOptIn === true })
    if (requiresDeposit) {
      // This callback is reached after ContactForm validates the required fields.
      trackFunnel('rdv_funnel_contact')
      const persisted = readCheckoutId(checkoutStorageKey)
      const id = persisted || crypto.randomUUID()
      if (!persisted) writeCheckoutId(checkoutStorageKey, id)
      setCheckoutId(id)
      setPaymentCustomer(contactForm)
      setBookingError(null)
      setStep(3)
      return
    }

    setBookingLoading(true)
    setBookingError(null)

    try {
      const res = await fetch('/api/rdv-book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          practitioner_slug: slug,
          service_slug:      service.slug,
          date:              toDateStr(date),
          time,
          customer: {
            firstName: contactForm.firstName,
            lastName:  contactForm.lastName,
            email:     contactForm.email,
            phone:     contactForm.phone || null,
            message:   contactForm.message || null,
            videoChannel: contactForm.videoChannel || null,
            marketingOptIn: contactForm.marketingOptIn === true,
          },
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        setBookingError(data.error || 'Erreur lors de la réservation. Réessayez.')
        setBookingLoading(false)
        return
      }

      if (!completedMetricSent.current) {
        completedMetricSent.current = true
        trackMediumiaMetric('rdv_booking_completed', metricSource)
      }
      setBookingResult(data)
      setStep(4)
    } catch {
      setBookingError('Erreur réseau. Vérifiez votre connexion et réessayez.')
    } finally {
      setBookingLoading(false)
    }
  }

  function handleBankPending(result) {
    // Le virement n’est pas encore encaissé : aucun indicateur « payé ».
    clearCheckoutId(checkoutStorageKey)
    setBookingResult(result)
    setStep('bank-pending')
  }

  function handlePaidComplete(result) {
    // Includes gift-card confirmations; PayPal orders are separately counted.
    trackFunnel('rdv_funnel_confirmed')
    clearCheckoutId(checkoutStorageKey)
    if (!completedMetricSent.current) {
      completedMetricSent.current = true
      trackMediumiaMetric('rdv_booking_completed', metricSource)
    }
    setBookingResult({
      ...result,
      email_confirmation: result.email_confirmation ?? result.emailConfirmation ?? result.emailStatus,
      amountCents: result.amountCents ?? service.reservationPaymentCents,
      servicePriceCents: result.servicePriceCents ?? service.price_cents,
      balanceCents: result.balanceCents ?? Math.max(0, service.price_cents - service.reservationPaymentCents),
    })
    setStep(4)
  }

  if (step === 'bank-pending' && bookingResult?.pending) {
    return (
      <main className="cosmic-page cosmic-page--rdv min-h-screen bg-cream px-5 py-16 text-deep">
        <div className="mx-auto max-w-xl rounded-3xl border border-gold/30 bg-white/80 p-6 sm:p-10">
          <BankPendingDetails result={bookingResult} title={service?.displayTitle || titreSansTiret(service?.title)} when={<>{fmt(date)} à {time}</>} />
          <button type="button" className="mt-7 rounded-lg border border-gold/35 px-5 py-3 text-sm"
            onClick={onBack}>Retour à MediumIA</button>
        </div>
      </main>
    )
  }

  // ── Demande envoyée (step request-sent) ────────────────────────────────────

  if (step === 'request-sent') {
    return (
      <div className="cosmic-page cosmic-page--rdv min-h-screen bg-cream flex flex-col">
        <header className="cosmic-page__header sticky top-0 z-50 bg-cream/95 backdrop-blur-sm border-b border-gold/20">
          <div className="max-w-5xl mx-auto px-6 py-4">
            <button onClick={onBack} className="font-georgia text-deep tracking-[0.18em] text-sm font-semibold">✦ MEDIUMIA</button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center px-6 py-16">
          <div className="max-w-lg w-full text-center">
            <p className="text-gold text-5xl mb-6">✦</p>
            <p className="font-georgia text-gold tracking-[0.24em] text-[11px] uppercase mb-4">Demande envoyée</p>
            <h1 className="font-georgia font-medium text-3xl text-deep leading-tight mb-4">Votre demande a bien été transmise.</h1>
            <p className="font-georgia text-mist text-base mb-8 leading-relaxed">
              {slug === 'sebastien-seguin' ? "Je vous recontacterai afin de convenir de la date de l'intervention et de vous confirmer le montant total, frais de déplacement éventuels compris." : `${practitioner?.name || 'Le praticien'} vous recontactera afin de convenir de la date de l'intervention et de vous confirmer le montant total, frais de déplacement éventuels compris.`}
            </p>
            {service && (
              <div className="rounded-2xl border border-gold/25 bg-white/60 px-6 py-5 mb-8 text-left space-y-2.5">
                <p className="font-georgia text-sm"><span className="text-mist">Prestation :</span> <strong>{service.displayTitle || titreSansTiret(service.title)}</strong></p>
                <p className="font-georgia text-sm"><span className="text-mist">Tarif de base :</span> <strong>{service.priceLabel}</strong></p>
              </div>
            )}
            <button onClick={onBack} className="font-georgia text-sm text-mist hover:text-deep transition-colors">← Retour à MediumIA</button>
          </div>
        </div>
      </div>
    )
  }

  // ── Confirmation (step 4) — UNIQUEMENT après paiement/INSERT réussi ─────────

  if (step === 4 && bookingResult) {
    const hasOnlinePayment = bookingResult.amountCents != null
    const servicePriceCents = Number(bookingResult.servicePriceCents ?? service?.price_cents ?? 0)
    const paidInFull = hasOnlinePayment
      && Number(bookingResult.balanceCents) === 0
      && Number(bookingResult.amountCents) >= servicePriceCents
    const emailConfirmation = getRdvEmailConfirmation(bookingResult.email_confirmation)

    return (
      <div className="cosmic-page cosmic-page--rdv min-h-screen bg-cream flex flex-col">
        <header className="cosmic-page__header sticky top-0 z-50 bg-cream/95 backdrop-blur-sm border-b border-gold/20">
          <div className="max-w-5xl mx-auto px-6 py-4">
            <button onClick={onBack} className="font-georgia text-deep tracking-[0.18em] text-sm font-semibold">✦ MEDIUMIA</button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center px-6 py-16">
          <div className="max-w-lg w-full text-center">
            <p className="text-gold text-5xl mb-6">✦</p>
            <p className="font-georgia text-gold tracking-[0.24em] text-[11px] uppercase mb-4">Réservation confirmée</p>
            <h1 className="font-georgia font-medium text-3xl text-deep leading-tight mb-2">Votre rendez-vous est confirmé.</h1>
            <p className="font-georgia text-mist text-base mb-2">
              {bookingResult.paidWithGift
                ? `Votre carte cadeau a réglé ${(bookingResult.amountCents / 100).toFixed(2).replace('.', ',')} €.`
                : hasOnlinePayment
                ? (paidInFull ? 'Votre prestation a été réglée intégralement.' : 'Vos arrhes ont été réglées.')
                : 'Votre réservation est confirmée.'}
            </p>
            <p className="font-georgia text-mist text-sm mb-8" role="status" aria-live="polite">{emailConfirmation.message}</p>
            <p className="font-georgia text-mist text-xs mb-6">
              Vous ne voyez pas notre e-mail ? Consultez aussi vos spams ou courriers indésirables.
            </p>
            <div className="rounded-2xl border border-gold/25 bg-white/60 px-6 py-5 mb-8 text-left space-y-2.5">
              {practitioner && <p className="font-georgia text-sm"><span className="text-mist">Praticien :</span> <strong>{practitioner.name}</strong></p>}
              <p className="font-georgia text-sm"><span className="text-mist">Prestation :</span> <strong>{service.displayTitle || titreSansTiret(service.title)}</strong></p>
              <p className="font-georgia text-sm capitalize"><span className="text-mist">Date :</span> <strong>{fmt(date)}</strong></p>
              <p className="font-georgia text-sm"><span className="text-mist">Heure :</span> <strong>{time}</strong></p>
              <p className="font-georgia text-sm"><span className="text-mist">Modalité :</span> <strong>{service.modalityLabel}</strong></p>
              {bookingResult.amountCents != null && (
                <p className="font-georgia text-sm">
                  <span className="text-mist">{bookingResult.paidWithGift ? 'Réglé par carte cadeau :' : paidInFull ? 'Montant réglé :' : 'Arrhes réglées :'}</span>{' '}
                  <strong>{(bookingResult.amountCents / 100).toFixed(2).replace('.', ',')} €</strong>
                </p>
              )}
              {bookingResult.balanceCents != null && <p className="font-georgia text-sm"><span className="text-mist">Solde restant :</span> <strong>{(bookingResult.balanceCents / 100).toFixed(2).replace('.', ',')} €</strong></p>}
            </div>
            <CabinetAddressIfPresent practitionerSlug={slug} modality={selectedModality} className="mb-8" />
            {(() => {
              const links = calendarLinks({
                title: `Rendez-vous MediumIA · ${service.displayTitle || titreSansTiret(service.title)}`,
                date,
                time,
                durationMin: service.duration_min,
                details: `${service.displayTitle || titreSansTiret(service.title)}${practitioner ? ` avec ${practitioner.name}` : ''} (${service.modalityLabel}). ${emailConfirmation.sent === true ? 'Toutes les informations figurent dans votre e-mail de confirmation.' : 'Les détails de votre rendez-vous sont affichés sur cette page.'}`,
              })
              return (
                <div className="mb-8">
                  <p className="font-georgia text-[11px] uppercase tracking-[0.16em] text-mist mb-3">Ajouter à mon agenda</p>
                  <div className="flex flex-col sm:flex-row gap-3 justify-center">
                    <a href={links.google} target="_blank" rel="noopener noreferrer" className="font-georgia rounded-xl border border-gold/40 px-5 py-3 text-sm font-semibold text-deep hover:bg-gold/10 transition-colors">
                      Google Agenda
                    </a>
                    <a href={links.ics} download="rendez-vous-mediumia.ics" className="font-georgia rounded-xl border border-gold/40 px-5 py-3 text-sm font-semibold text-deep hover:bg-gold/10 transition-colors">
                      Apple / Outlook (.ics)
                    </a>
                  </div>
                </div>
              )
            })()}
            {accountIntent.news && (
              <p className="mb-8 rounded-2xl border border-gold/30 bg-white/70 px-5 py-4 text-left font-georgia text-sm leading-relaxed text-deep">
                <strong>Vos actualités MediumIA :</strong> ouvrez l’e-mail « Confirmez votre inscription » et cliquez sur le bouton. Sans ce clic, votre inscription n’est pas prise en compte. Déjà confirmée ? Rien à faire.
              </p>
            )}
            <AccountInvite email={accountIntent.email} wanted={accountIntent.wanted} />
            <button onClick={onBack} className="font-georgia text-sm text-mist hover:text-deep transition-colors">
              ← Retour à MediumIA
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div data-gardien={step === 0 ? undefined : 'haut'} className="cosmic-page cosmic-page--rdv min-h-screen bg-cream text-deep">
      <header className="cosmic-page__header sticky top-0 z-50 bg-cream/95 backdrop-blur-sm border-b border-gold/20">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <button onClick={onBack} className="font-georgia text-deep tracking-[0.18em] text-sm font-semibold">✦ MEDIUMIA</button>
          <button onClick={onBack} className="font-georgia text-xs text-mist hover:text-deep transition-colors">← Retour</button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 pt-10 pb-24">

        {/* Practitioner hero */}
        <div className="flex items-center gap-5 mb-6 sm:mb-10">
          {practitioner?.photo_url && (
            <img src={practitioner.photo_url} alt={practitioner?.name || slug} className="w-16 h-16 md:w-20 md:h-20 rounded-2xl object-cover shadow-sm" />
          )}
          <div>
            <p className="font-georgia text-gold tracking-[0.2em] text-[11px] uppercase mb-1">Prendre rendez-vous</p>
            <h1 className="font-georgia font-medium text-2xl md:text-3xl text-deep leading-tight">{practitioner?.name || slug}</h1>
            <p className="font-georgia text-mist text-sm">{practitioner?.tagline || ''}</p>
            <RatingChip google={google} />
          </div>
        </div>

        {/* Mode demo notice */}
        {configData.mode === 'demo' && (
          <div className="rounded-xl border border-gold/20 bg-gold/5 px-5 py-3.5 mb-6">
            <p className="font-georgia text-xs text-mist/80 italic">
              Mode démonstration : la connexion Google Agenda et la configuration des disponibilités sont requises pour activer les réservations réelles.
            </p>
          </div>
        )}

        <div className="grid md:grid-cols-3 gap-8">

          {/* Main booking flow */}
          <div ref={flowRef} className="md:col-span-2 scroll-mt-24">
            {typeof step === 'number' ? <StepBar step={step} /> : step === 'choices' ? <StepBar step={1} /> : <RequestStepBar />}

            {step === 'choices' && choices && (
              <SlotChoices
                data={choices}
                services={services}
                onPick={(choice, serviceSlug) => setOffer({ ...choice, service_slug: serviceSlug, first_name: choices.first_name })}
                onDecline={declineChoices}
              />
            )}
            {choicesFreed && (step === 0 || step === 1) && (
              <p role="status" className="mb-5 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 font-georgia text-sm text-deep">
                C’est noté, ces dates sont libérées. Vous pouvez choisir une autre place ici, ou écrire au secrétariat.
              </p>
            )}

            {/* Step 0 — Service */}
            {step === 0 && (
              <div>
                {keptPlace && (
                  <div role="status" className="mb-5 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 font-georgia text-sm text-deep">
                    <p><strong className="inline-block first-letter:uppercase">{slotLabel(keptPlace).day} à {slotLabel(keptPlace).hour}</strong></p>
                    <p className="text-mist">Il vous reste à choisir votre séance. La place sera réservée au paiement.</p>
                    <button type="button" onClick={dropPlace} className="min-h-11 font-semibold underline decoration-gold/60 underline-offset-4">Choisir un autre horaire</button>
                  </div>
                )}
                <h2 className="font-georgia font-medium text-xl">Choisissez une prestation</h2>
                {depositCents && (
                  <p className="mt-2 mb-4 font-georgia text-sm text-mist sm:mb-5">
                    Réservez avec {euros(depositCents)} d’arrhes, ou réglez la totalité par carte ou PayPal.
                  </p>
                )}
                {!depositCents && <div className="mb-5" />}
                {services.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-gold/25 px-6 py-10 text-center">
                    <p className="font-georgia text-sm text-mist">Aucune prestation disponible pour le moment.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {serviceGroups.map(group => (
                      <ServiceGroupCard key={group.key} group={group} practitionerSlug={slug} depositShownOnce={Boolean(depositCents)} onSelect={selectService} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Step 1 — Date & Time (combined calendar + slots) */}
            {step === 1 && (
              <div>
                <div className="flex items-center gap-3 mb-5">
                  <button onClick={() => setStep(0)} className="font-georgia text-xs text-mist hover:text-deep">← Prestation</button>
                  <h2 className="font-georgia font-medium text-xl">Choisissez une date</h2>
                </div>
                {(resumed === 'checking' || resumed === 'unknown') && !date && (
                  <p role="status" className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 mb-4 font-georgia text-sm text-deep">
                    {resumed === 'checking' ? 'Un instant, nous vérifions votre horaire…' : 'Votre horaire n’a pas pu être vérifié. Choisissez-le de nouveau ici.'}
                  </p>
                )}
                {resumed === 'taken' && !date && (
                  <p role="status" className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 mb-4 font-georgia text-sm text-deep">
                    L’horaire que vous aviez choisi n’est plus libre. Voici les prochaines places.
                  </p>
                )}
                {bookingError && (
                  <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 mb-4 font-georgia text-sm text-red-800">
                    {bookingError} Choisissez un autre horaire.
                  </div>
                )}
                <NextSlots
                  key={service.slug}
                  practitionerSlug={slug}
                  serviceSlug={service.slug}
                  horizonDays={configData.horizonDays}
                  moment={moment}
                  onMoment={chooseMoment}
                  onEarlier={openAlert}
                  onPick={slot => pickNextSlot(slot)}
                  onShown={noteDatesShown}
                  fallback={!date && nextAvailableDate && (
                    <button
                      type="button"
                      onClick={() => selectDate(nextAvailableDate)}
                      className="mb-4 w-full rounded-xl border border-gold/40 bg-gold px-4 py-3 text-left font-georgia text-sm text-deep transition-colors"
                    >
                      <span className="block text-[10px] uppercase tracking-[0.16em] text-mist">Prochaine disponibilité</span>
                      <span className="font-semibold capitalize">{fmt(nextAvailableDate)}</span> : voir les horaires →
                    </button>
                  )}
                />
                <CalendarGrid
                  practitionerSlug={slug}
                  serviceSlug={service.slug}
                  selected={date}
                  onSelect={selectDate}
                  config={configData}
                  dayAvail={dayAvail}
                  onDayAvailUpdate={(update) => {
                    if (Object.values(update).includes(true)) noteDatesShown()
                    setDayAvail(prev => ({ ...prev, ...update }))
                  }}
                />
                {date && (
                  <div ref={slotsRef} className="mt-6 scroll-mt-24">
                    <p className="font-georgia text-sm font-semibold text-deep first-letter:uppercase mb-3">{fmt(date)}</p>
                    <TimeSlots
                      practitionerSlug={slug}
                      date={date}
                      service={service}
                      selected={time}
                      onSelect={pickDayTime}
                    />
                    <NearbyDays
                      practitionerSlug={slug}
                      serviceSlug={service.slug}
                      horizonDays={configData.horizonDays}
                      date={date}
                      dateKey={toDateStr(date)}
                      moment={moment}
                      onReady={showDayTimes}
                      onPick={slot => pickNextSlot(slot, 'rdv_nearby_chosen')}
                    />
                    {time && (
                      <button
                        onClick={() => setStep(2)}
                        className="mt-6 w-full font-georgia py-4 rounded-xl bg-gold text-deep font-bold hover:bg-gold/90 transition-colors"
                      >
                        Continuer : {hourLabel(time)} →
                      </button>
                    )}
                  </div>
                )}
                <div ref={alertRef} className="scroll-mt-24">
                <SlotAlertForm
                  key={`${service.slug}:${accountUser && accountProfile ? 'profil' : ''}`}
                  practitionerSlug={slug}
                  practitionerFirstName={practitioner?.name?.split(' ')[0]}
                  serviceSlug={service.slug}
                  prefill={accountUser ? { ...bookingPrefill(accountProfile), email: accountUser.email } : null}
                  moment={moment}
                  open={alertOpen}
                  onToggle={() => setAlertOpen(value => !value)}
                  onJoined={() => trackMediumiaMetric('rdv_waitlist_joined', metricSource)}
                />
                </div>
              </div>
            )}

            {offerError && (
              <div className="mb-6 rounded-2xl border border-gold/30 bg-gold/10 px-5 py-4 font-georgia text-sm text-deep">
                {(offerError === 'offer_expired' && slug === 'sebastien-seguin')
                  ? 'Ce lien personnel a expiré : demandez-moi un nouveau lien.'
                  : (OFFER_ERRORS[offerError] || OFFER_ERRORS.offer_invalid)} Votre rendez-vous n’est pas confirmé par ce lien. Si vous avez déjà réglé, contactez le secrétariat avant tout nouveau paiement.
              </div>
            )}
            {offer && typeof step === 'number' && step >= 2 && step < 4 && service && (
              <div className="mb-6 rounded-2xl border border-gold/35 bg-white/80 px-5 py-4">
                <p className="font-georgia text-[10px] uppercase tracking-[0.18em] text-gold">Créneau réservé pour vous{offer.first_name ? ` · ${offer.first_name}` : ''}</p>
                <p className="mt-1 font-georgia text-base font-medium text-deep">
                  {service.displayTitle || titreSansTiret(service.title)} · {fmt(date)} à {time.replace(':', ' h ')}
                </p>
                <p className="mt-1 font-georgia text-xs text-mist">
                  {slug === 'sebastien-seguin' ? 'Je vous ai proposé ce créneau' : `Proposé par ${practitioner?.name || 'votre praticien'}`} · lien valable jusqu’au {new Date(offer.expires_at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })}
                </p>
              </div>
            )}

            {/* Step 2 — Contact form */}
            {step === 2 && (
              <div>
                <div className="flex items-center gap-3 mb-5">
                  {offer && choices && <button onClick={() => { setOffer(null); setStep('choices') }} className="font-georgia text-xs text-mist hover:text-deep">← Vos dates</button>}
                  {!offer && <button onClick={() => setStep(1)} className="font-georgia text-xs text-mist hover:text-deep">← Date & Heure</button>}
                  <h2 className="font-georgia font-medium text-xl">Vos coordonnées</h2>
                </div>
                {!offer && date && time && (
                  <p className="mb-5 rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 font-georgia text-sm text-deep">
                    <span className="inline-block font-semibold first-letter:uppercase">{fmt(date)} à {hourLabel(time)}</span>
                    <span className="block text-mist">{service.displayTitle || titreSansTiret(service.title)}</span>
                    {resumed === 'free' && <span className="mt-1 block text-mist">Votre horaire est encore libre.</span>}
                  </p>
                )}
                <ContactForm
                  key={`${accountUser?.id || 'sans-compte'}:${accountUser && accountProfile ? 'profil' : ''}`}
                  prefill={accountUser ? bookingPrefill(accountProfile, selectedModality === 'video') : null}
                  isVideo={selectedModality === 'video'}
                  accountEmail={accountUser?.email || null}
                  marketingStatus={marketingStatus}
                  draft={contactDraft}
                  onDraft={setContactDraft}
                  onMetric={requiresDeposit ? trackFunnel : undefined}
                  reassurance={requiresDeposit ? 'Rien n’est débité sur cette page.' : null}
                  onSubmit={handleConfirm}
                  loading={bookingLoading}
                  error={bookingError}
                  submitLabel={requiresDeposit
                    ? (offersFullPayment
                      ? 'Continuer vers le paiement →'
                      : `Continuer vers le paiement des ${service.reservationPaymentLabel} d’arrhes →`)
                    : 'Confirmer la réservation →'}
                />
              </div>
            )}

            {/* Step 3 — Paiement */}
            {step === 3 && requiresDeposit && paymentCustomer && checkoutId && (
              <div>
                <div className="flex items-center gap-3 mb-5">
                  <button onClick={() => setStep(2)} className="font-georgia text-xs text-mist hover:text-deep">← Coordonnées</button>
                  <h2 className="font-georgia font-medium text-xl">Paiement</h2>
                </div>
                <RdvDepositCheckout
                  practitionerSlug={slug}
                  service={service}
                  dateStr={toDateStr(date)}
                  time={time}
                  selectedModality={selectedModality}
                  customer={paymentCustomer}
                  checkoutId={checkoutId}
                  offerToken={offer?.token || null}
                  onMetric={trackFunnel}
                  onComplete={handlePaidComplete}
                  onBankPending={handleBankPending}
                  onCheckoutIdChange={(id) => { writeCheckoutId(checkoutStorageKey, id); setCheckoutId(id) }}
                  onUnavailable={(info) => {
                    setBookingError(info?.code === 'slot_held'
                      ? 'Ce créneau est temporairement bloqué par une réservation en cours (éventuellement votre propre tentative). Votre rendez-vous n’est pas confirmé. Si vous avez été débité(e), contactez le secrétariat avant tout nouveau paiement.'
                      : 'Ce créneau n’est plus disponible.')
                    if (offer) return
                    setTime(null)
                    setStep(1)
                  }}
                />
              </div>
            )}

            {/* Step request-form — Demande de déplacement */}
            {step === 'request-form' && (
              <div>
                <div className="flex items-center gap-3 mb-5">
                  <button onClick={() => { setStep(0); setBookingError(null) }} className="font-georgia text-xs text-mist hover:text-deep">← Prestation</button>
                  <h2 className="font-georgia font-medium text-xl">Votre demande</h2>
                </div>
                <RequestForm
                  service={service}
                  onSubmit={handleSubmitRequest}
                  loading={bookingLoading}
                  error={bookingError}
                />
              </div>
            )}
          </div>

          {/* Sidebar summary */}
          <div className="space-y-5 md:sticky md:top-24 md:self-start">
            {/* Sur mobile, un récapitulatif vide n'apporte rien avant le choix. */}
            <div className={service ? '' : 'hidden md:block'}>
              <Summary practitioner={practitioner} service={service} date={date} time={time} />
            </div>
            {(step === 0 || step === 1) && <HowItWorks depositCents={depositCents} cabinet={slug === 'sebastien-seguin'} />}
          </div>
        </div>

        {step === 0 && <RdvReviews google={google} firstPerson={slug === 'sebastien-seguin'} />}
        {step === 0 && slug === 'sebastien-seguin' && <div className="-mx-6"><VideoInterview id="interview-rdv" compact /></div>}
      </main>
      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
