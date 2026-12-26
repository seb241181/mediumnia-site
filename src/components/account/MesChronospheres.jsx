import { useEffect, useState } from 'react'
import { formatEuros, formatShortDate } from '../../lib/accountView.js'
import FullReading from '../chronosphere/FullReading.jsx'

// Mon espace › Mes ChronoSphères : relire ses tirages, retrouver son suivi MAX.
// Lecture seule : les données viennent du serveur, pour le compte connecté.

const card = 'rounded-2xl border border-gold/25 bg-white/70 p-5 shadow-sm sm:p-6'
const action = 'mt-4 inline-block rounded-xl bg-deep px-5 py-3 text-center font-georgia text-sm font-bold text-gold'

export function useAccountChronosphere(token, enabled) {
  const [result, setResult] = useState({ token: null, attempt: -1, data: null, failed: false })
  const [attempt, setAttempt] = useState(0)
  const current = result.token === token && result.attempt === attempt

  useEffect(() => {
    if (!token || !enabled || current) return undefined
    let active = true
    fetch('/api/rdv-config?accountAction=chronosphere', { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((data) => { if (active) setResult({ token, attempt, data, failed: !data }) })
    return () => { active = false }
  }, [token, enabled, attempt, current])

  return { data: current ? result.data : null, failed: current && result.failed, retry: () => setAttempt((n) => n + 1) }
}

function Unavailable({ retry }) {
  return (
    <div className="rounded-2xl border border-red-200 bg-red-50 p-5">
      <p className="font-georgia text-sm text-red-800">Vos ChronoSphères n’ont pas pu être chargées. Vos lectures ne sont pas perdues.</p>
      <button type="button" onClick={retry} className="mt-3 rounded-lg border border-red-300 px-4 py-2 font-georgia text-sm font-bold text-red-800">Réessayer</button>
    </div>
  )
}

function remainingText({ remaining, expiresAt }, noun) {
  const count = remaining > 1 ? `Il vous reste ${remaining} ${noun}s` : `Il vous reste 1 ${noun}`
  return `${count}${expiresAt ? `, à utiliser avant le ${formatShortDate(expiresAt)}` : ''}.`
}

function FollowUp({ item }) {
  let detail = 'Votre suivi est terminé. Vous pouvez relire ses lectures et sa synthèse.'
  if (item.expired) detail = 'La durée de validité de ce suivi est dépassée. Ses lectures déjà faites restent consultables.'
  else if (item.remaining > 0) detail = remainingText(item, 'lecture')
  return (
    <article className="rounded-2xl border border-gold/45 bg-white/80 p-5 shadow-sm sm:p-6">
      <p className="font-georgia text-[11px] uppercase tracking-[0.16em] text-gold">Mon suivi ChronoSphère MAX</p>
      <p className="mt-1 font-georgia text-lg font-semibold text-deep">{item.used} lecture{item.used > 1 ? 's' : ''} sur {item.total}</p>
      <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">{detail}</p>
      <a href="/chronosphere-max" className={action}>Ouvrir mon suivi</a>
    </article>
  )
}

function ReadingCard({ item }) {
  const [open, setOpen] = useState(false)
  const names = item.cards.filter((entry) => entry.name).map((entry) => (entry.number == null ? entry.name : `N°${entry.number} ${entry.name}`))
  const panelId = `chronosphere-${item.id}`
  return (
    <article className={card}>
      <p className="font-georgia text-sm text-mist">{item.readAt ? `${formatShortDate(item.readAt)} · ` : ''}{item.productLabel}</p>
      <h3 className="mt-1 break-words font-georgia text-lg font-semibold leading-snug text-deep">{item.theme || 'Ma lecture ChronoSphère'}</h3>
      {names.length > 0 && <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">{names.join(' · ')}</p>}
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={panelId} className={action}>
        {open ? 'Refermer la lecture' : 'Relire ma lecture'}
      </button>
      <div id={panelId} hidden={!open}>
        {open && (
          <>
            {item.reading?.summary30s && <p className="mt-5 whitespace-pre-line font-georgia text-base leading-relaxed text-deep">{item.reading.summary30s}</p>}
            {item.reading && <FullReading reading={item.reading} />}
            {item.plainText && <p className="mt-5 whitespace-pre-line break-words font-georgia text-base leading-relaxed text-deep">{item.plainText}</p>}
            <button type="button" onClick={() => setOpen(false)} className="mt-5 w-full py-2 font-georgia text-sm text-mist underline hover:text-deep">Refermer la lecture</button>
          </>
        )}
      </div>
    </article>
  )
}

export function ChronosphereReadings({ state, email }) {
  const { data, failed, retry } = state
  if (failed) return <Unavailable retry={retry} />
  if (!data) return <p className="font-georgia text-sm text-mist" role="status">Chargement de vos ChronoSphères…</p>
  const { readings, followUps, openPacks } = data
  const empty = readings.length === 0 && followUps.length === 0
  return (
    <section aria-labelledby="mes-chronospheres">
      <h2 id="mes-chronospheres" className="font-georgia text-xl font-medium">Mes ChronoSphères</h2>
      {empty ? (
        <div className="mt-4 rounded-2xl border border-gold/25 bg-white/60 p-6 text-center">
          <p className="font-georgia text-sm text-mist">Vous n’avez pas encore de lecture ChronoSphère dans cet espace.</p>
          <a href="/chronosphere" className={action}>Découvrir la ChronoSphère</a>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {followUps.map((item) => <FollowUp key={item.id} item={item} />)}
          {openPacks.map((item) => (
            <p key={item.id} className="rounded-2xl border border-gold/35 bg-gold/[.08] p-5 font-georgia text-sm leading-relaxed text-deep">
              <strong>Mon pack de 3 tirages.</strong> {remainingText(item, 'tirage')} Votre lien personnel se trouve dans l’e-mail de votre dernière lecture.
            </p>
          ))}
          {readings.map((item) => <ReadingCard key={item.id} item={item} />)}
        </div>
      )}
      <p className="mt-10 rounded-2xl border border-gold/20 bg-white/50 p-5 font-georgia text-sm leading-relaxed text-mist">
        Une lecture manque ? Elle a peut-être été envoyée à une autre adresse e-mail. Seules les lectures envoyées à <strong className="break-all text-deep">{email}</strong> apparaissent ici.
      </p>
    </section>
  )
}

export function ChronospherePayments({ state }) {
  const { data, failed, retry } = state
  if (failed) return <div className="mt-8"><Unavailable retry={retry} /></div>
  if (!data?.payments?.length) return null
  return (
    <section aria-labelledby="reglements-chronosphere" className="mt-8">
      <h2 id="reglements-chronosphere" className="font-georgia text-xl font-medium">Mes règlements ChronoSphère</h2>
      <ul className="mt-4 divide-y divide-gold/15 rounded-2xl border border-gold/25 bg-white/70">
        {data.payments.map((payment) => (
          <li key={payment.id} className="flex items-baseline justify-between gap-4 p-4 font-georgia text-sm">
            <span><strong>{payment.label}</strong> · {payment.method}<br /><span className="text-mist">{formatShortDate(payment.paidAt)}</span></span>
            <strong className="shrink-0 text-deep">{payment.amountCents == null ? 'Offert' : formatEuros(payment.amountCents)}</strong>
          </li>
        ))}
      </ul>
    </section>
  )
}
