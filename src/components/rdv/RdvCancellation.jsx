import { titreSansTiret } from '../../lib/titreSansTiret.js'
import { useEffect, useState } from 'react'
import MoveDatePicker from './MoveDatePicker.jsx'
import { hourLabel as plainHour, slotLabel } from '../../lib/rdvNextSlots.js'

// L'heure ne se coupe jamais en fin de ligne.
const hourLabel = (time) => plainHour(time).replaceAll(' ', '\u00a0')
const CONTACT = 'contact@mediumia.fr'

function formatWhen(startsAt, timezone = 'Europe/Paris') {
  if (!startsAt) return { date: '', time: '' }
  const value = new Date(startsAt)
  const date = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: timezone,
  }).format(value)
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit', minute: '2-digit', timeZone: timezone,
  }).format(value)
  return { date: date.charAt(0).toUpperCase() + date.slice(1), time }
}

export default function RdvCancellation({ onBack }) {
  const [token] = useState(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    // Do not clear the URL hash during React rendering. React can invoke
    // state initializers more than once before committing a render; removing
    // #token here makes a subsequent initialization see an empty token.
    // Keeping it also allows the cancellation page to be reloaded safely.
    return params.get('token') || ''
  })
  const [booking, setBooking] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(token))
  const [error, setError] = useState(() => token ? null : 'Ce lien est incomplet ou invalide.')
  const [view, setView] = useState('home') // home, move, confirm, cancel, moved
  const [picked, setPicked] = useState(null)
  const [moving, setMoving] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  useEffect(() => {
    let active = true
    if (!token) return () => { active = false }

    fetch('/api/rdv-book?action=cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intent: 'inspect', token }),
    })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Impossible de vérifier ce lien.')
        if (active) setBooking(data)
      })
      .catch(err => { if (active) setError(err.message) })
      .finally(() => { if (active) setLoading(false) })

    return () => { active = false }
  }, [token])

  async function cancelBooking() {
    setCancelling(true)
    setError(null)
    try {
      const response = await fetch('/api/rdv-book?action=cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: 'cancel', token }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Impossible d’annuler le rendez-vous.')
      setBooking(data)
      setView('home')
    } catch (err) {
      setError(err.message)
    } finally {
      setCancelling(false)
    }
  }

  // Toujours le début de l'étape à l'écran, sans avoir à remonter.
  function show(next) {
    setView(next)
    setError(null)
    setPicked(null)
    window.scrollTo({ top: 0 })
  }

  async function moveBooking() {
    setMoving(true)
    setError(null)
    try {
      const response = await fetch('/api/rdv-book?action=cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intent: 'move', token, ...picked }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.moved) {
        if (data?.code === 'slot_taken') show('move')
        throw new Error(data?.error || 'Nous n’avons pas pu vérifier le changement. Rechargez cette page : la date affichée sera la bonne.')
      }
      setBooking(current => ({ ...current, starts_at: data.starts_at, moved_email: data.email_status }))
      show('moved')
    } catch (err) {
      setError(err instanceof TypeError ? 'La connexion a coupé. Rechargez cette page : la date affichée sera la bonne.' : err.message)
    } finally {
      setMoving(false)
    }
  }

  const when = formatWhen(booking?.starts_at, booking?.timezone)
  const isCancelled = booking?.status === 'cancelled'
  const move = booking?.move
  const bookedDay = booking ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(booking.starts_at)) : ''
  const summary = (
    <div className="rounded-2xl bg-cream border border-gold/20 p-5 text-left mb-6 space-y-2">
      <p className="font-georgia text-sm"><span className="text-mist">Prestation :</span> <strong>{titreSansTiret(booking?.service)}</strong></p>
      <p className="font-georgia text-sm"><span className="text-mist">Date :</span> <strong>{when.date}</strong></p>
      <p className="font-georgia text-sm"><span className="text-mist">Heure :</span> <strong>{hourLabel(when.time)}</strong></p>
    </div>
  )

  return (
    <div className="cosmic-page cosmic-page--rdv min-h-screen bg-cream text-deep flex flex-col">
      <header className="cosmic-page__header border-b border-gold/20 bg-cream/95">
        <div className="max-w-3xl mx-auto px-6 py-4 flex items-center justify-between">
          <button onClick={onBack} className="font-georgia text-deep tracking-[0.18em] text-sm font-semibold">✦ MEDIUMIA</button>
          <button onClick={onBack} className="font-georgia text-xs text-mist hover:text-deep">← Retour</button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-14">
        <div className="max-w-lg w-full rounded-3xl border border-gold/25 bg-white/60 p-7 md:p-10 text-center shadow-sm">
          {loading ? (
            <>
              <div className="w-7 h-7 border-2 border-gold/30 border-t-gold rounded-full animate-spin mx-auto mb-5" />
              <p className="font-georgia text-sm text-mist">Vérification du rendez-vous…</p>
            </>
          ) : error && !booking ? (
            <>
              <p className="text-gold text-4xl mb-5">◌</p>
              <h1 className="font-georgia text-2xl font-medium mb-3">Lien non disponible</h1>
              <p className="font-georgia text-sm text-mist leading-relaxed">{error}</p>
            </>
          ) : isCancelled ? (
            <>
              <p className="text-gold text-5xl mb-5">✓</p>
              <p className="font-georgia text-gold tracking-[0.2em] text-[11px] uppercase mb-3">Annulation confirmée</p>
              <h1 className="font-georgia text-3xl font-medium mb-4">Votre rendez-vous est annulé.</h1>
              <p className="mb-4 font-georgia text-sm text-mist leading-relaxed">
                Si vous aviez réglé la consultation, le remboursement sera traité séparément :
                l’annulation ne déclenche pas de paiement automatique.
                <a className="ml-1 text-gold underline" href="/conditions-rdv" target="_blank" rel="noopener noreferrer">
                  Voir les conditions.
                </a>
              </p>
              <p className="font-georgia text-sm text-mist leading-relaxed">
                Le créneau a été libéré.
                {booking?.email_status === 'sent' ? ' Un e-mail de confirmation vous a été envoyé.' : ''}
              </p>
            </>
          ) : view === 'moved' ? (
            <>
              <p className="text-gold text-5xl mb-5" aria-hidden="true">✓</p>
              <h1 className="font-georgia text-3xl font-medium mb-4">C’est fait, votre date est changée.</h1>
              {summary}
              <p className="font-georgia text-sm text-mist leading-relaxed">
                {['sent', 'already_sent'].includes(booking.moved_email) ? 'Un e-mail avec la nouvelle date vous a été envoyé. ' : 'Notez bien cette nouvelle date. '}
                Ce que vous avez déjà réglé est conservé.
              </p>
            </>
          ) : view === 'move' ? (
            <div className="text-left">
              <button type="button" onClick={() => show('home')} className="min-h-11 font-georgia text-sm text-mist hover:text-deep">← Garder ma date</button>
              <h1 className="font-georgia text-2xl font-medium mt-2 mb-2">Choisissez votre nouvelle date</h1>
              <p className="font-georgia text-sm text-mist leading-relaxed mb-5">Date actuelle : {when.date} à {hourLabel(when.time)}. Elle reste à vous tant que vous n’avez pas confirmé.</p>
              {error && <p role="alert" className="font-georgia text-sm text-red-800 mb-4">{error}</p>}
              <MoveDatePicker practitionerSlug={move.practitioner} serviceSlug={move.service} horizonDays={move.horizon_days} onPick={(slot) => { show('confirm'); setPicked(slot) }} />
            </div>
          ) : view === 'confirm' && picked ? (
            <div>
              <h1 className="font-georgia text-2xl font-medium mb-5">Confirmer cette date ?</h1>
              <div className="rounded-2xl border border-gold/20 bg-cream p-5 mb-6">
                <p className="font-georgia text-sm text-mist">Nouvelle date</p>
                <p className="mt-1 font-georgia text-xl font-semibold first-letter:uppercase">{slotLabel(picked).day} à {hourLabel(picked.time)}</p>
                <p className="mt-3 font-georgia text-sm text-mist">À la place du {slotLabel({ date: bookedDay, time: when.time }).day} à {hourLabel(when.time)}</p>
              </div>
              {error && <p role="alert" className="font-georgia text-sm text-red-800 mb-4">{error}</p>}
              <button type="button" onClick={moveBooking} disabled={moving} className="w-full font-georgia py-4 rounded-xl bg-gold text-deep font-bold disabled:opacity-60">
                {moving ? 'Changement en cours…' : 'Confirmer cette date'}
              </button>
              <button type="button" onClick={() => show('move')} disabled={moving} className="mt-3 min-h-11 w-full font-georgia text-sm text-mist underline underline-offset-4 hover:text-deep">Voir les autres dates</button>
            </div>
          ) : view === 'cancel' ? (
            <>
              <h1 className="font-georgia text-3xl font-medium mb-6">Annuler ce rendez-vous ?</h1>
              {summary}
              <p className="font-georgia text-sm text-mist mb-5">Le créneau sera immédiatement libéré.</p>
              {error && <p role="alert" className="font-georgia text-sm text-red-800 mb-4">{error}</p>}
              <div className="flex flex-col sm:flex-row gap-3">
                <button type="button" onClick={() => show('home')} disabled={cancelling} className="flex-1 font-georgia py-3 rounded-xl border border-gold/30 text-mist hover:text-deep disabled:opacity-50">Garder le rendez-vous</button>
                <button type="button" onClick={cancelBooking} disabled={cancelling} className="flex-1 font-georgia py-3 rounded-xl bg-deep text-gold font-bold disabled:opacity-60">
                  {cancelling ? 'Annulation…' : 'Oui, annuler définitivement'}
                </button>
              </div>
            </>
          ) : (
            <>
              <h1 className="font-georgia text-3xl font-medium mb-6">Votre rendez-vous</h1>
              {summary}
              {!booking?.can_cancel ? (
                <div className="rounded-xl border border-gold/25 bg-gold/5 px-5 py-4">
                  <p className="font-georgia text-sm text-mist leading-relaxed">
                    À moins de 48 heures, la date ne peut plus être changée ni annulée en ligne. Écrivez à Sébastien : <a href={`mailto:${CONTACT}`} className="text-deep underline underline-offset-4">{CONTACT}</a>
                  </p>
                </div>
              ) : (
                <div className="grid gap-3">
                  {move?.allowed && (
                    <>
                      <button type="button" onClick={() => show('move')} className="w-full font-georgia py-4 rounded-xl bg-gold text-deep font-bold">Changer la date</button>
                      <p className="font-georgia text-sm text-mist leading-relaxed">Gratuit. Ce que vous avez déjà réglé est conservé.</p>
                    </>
                  )}
                  {move?.code === 'move_limit' && (
                    <p className="font-georgia text-sm text-mist leading-relaxed">Vous avez déjà changé la date deux fois. Pour un nouveau changement, écrivez à <a href={`mailto:${CONTACT}`} className="text-deep underline underline-offset-4">{CONTACT}</a></p>
                  )}
                  <button type="button" onClick={() => show('cancel')} className={move?.allowed ? 'min-h-11 w-full font-georgia text-sm text-mist underline underline-offset-4 hover:text-deep' : 'w-full font-georgia py-4 rounded-xl bg-deep text-gold font-bold'}>Annuler mon rendez-vous</button>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
