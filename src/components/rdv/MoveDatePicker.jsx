import { useEffect, useRef, useState } from 'react'
import { MOMENTS, hourLabel, slotLabel } from '../../lib/rdvNextSlots.js'
import { DAYS_SHOWN, dayAfter, loadFreeDays, moveRanges } from '../../lib/rdvMoveDates.js'

// Choisir une autre date : les jours libres avec leurs heures, un seul geste.
// Rien n'est changé ici : la personne confirme ensuite.
export default function MoveDatePicker({ practitionerSlug, serviceSlug, horizonDays, picked, onPick }) {
  const [today] = useState(() => new Date())
  const [moment, setMoment] = useState('any')
  const [from, setFrom] = useState(() => dayAfter(today, 1))
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState({ key: '', days: [], next: 0, shown: DAYS_SHOWN, status: 'loading' })
  const key = `${from}|${moment}|${attempt}`
  const ranges = moveRanges(today, horizonDays, from)
  const running = useRef(null)
  const current = state.key === key ? state : { key, days: [], next: 0, shown: DAYS_SHOWN, status: 'loading' }

  const fill = (start, signal) => loadFreeDays({ practitionerSlug, serviceSlug, ranges, moment, signal, start })
    .then(loaded => { if (!signal.aborted) setState({ ...start, ...loaded }) })

  useEffect(() => {
    const controller = new AbortController()
    running.current = controller
    fill({ key, days: [], next: 0, shown: DAYS_SHOWN }, controller.signal)
    return () => controller.abort()
  }, [key, practitionerSlug, serviceSlug]) // eslint-disable-line react-hooks/exhaustive-deps

  function more() {
    const start = { ...current, shown: current.shown + DAYS_SHOWN, status: 'loading' }
    setState(start)
    fill(start, running.current.signal)
  }

  const days = current.days.slice(0, current.shown)
  const loading = current.status === 'loading'
  const canMore = current.status === 'ready' && (current.days.length > current.shown || current.next < ranges.length)

  return (
    <div aria-busy={loading}>
      <div role="group" aria-label="Moment de la journée" className="flex flex-wrap gap-1.5">
        {MOMENTS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={moment === value} onClick={() => setMoment(value)}
            className={`min-h-11 rounded-full border px-3 font-georgia text-sm text-deep ${moment === value ? 'border-gold bg-gold/25 font-semibold' : 'border-gold/30 bg-white'}`}>
            {label}
          </button>
        ))}
      </div>
      <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-georgia text-sm text-mist">
        À partir du
        <input type="date" value={from} min={dayAfter(today, 1)} max={dayAfter(today, horizonDays)}
          onChange={(e) => { const value = e.target.value; if (value >= dayAfter(today, 1) && value <= dayAfter(today, horizonDays)) setFrom(value) }}
          className="min-h-11 min-w-0 rounded-xl border border-gold/30 bg-white px-3 font-georgia text-base text-deep" />
      </label>
      <div className="mt-4 grid gap-3">
        {days.map(({ date, times }) => (
          <div key={date} className="rounded-xl border border-gold/25 bg-white p-3">
            <p className="font-georgia text-sm font-semibold text-deep first-letter:uppercase">{slotLabel({ date, time: times[0] }).day}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {times.map(time => {
                const on = picked?.date === date && picked?.time === time
                return (
                  <button key={time} type="button" aria-pressed={on} onClick={() => onPick({ date, time })}
                    aria-label={`${slotLabel({ date, time }).day} à ${hourLabel(time)}`}
                    className={`min-h-11 rounded-xl border px-4 font-georgia text-base text-deep transition-colors ${on ? 'border-gold bg-gold font-semibold' : 'border-gold/40 bg-gold/10 hover:border-gold'}`}>
                    {hourLabel(time)}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        {loading && [0, 1].map(i => <div key={i} aria-hidden="true" className="h-24 animate-pulse rounded-xl bg-gold/10" />)}
      </div>
      {current.status === 'error' && (
        <div role="alert" className="mt-3 font-georgia text-sm text-deep">
          <p>Les dates ne s’affichent pas pour le moment. Votre rendez-vous n’a pas changé.</p>
          <button type="button" onClick={() => setAttempt(n => n + 1)} className="mt-2 min-h-11 rounded-xl border border-gold/40 bg-white px-4 font-semibold">Réessayer</button>
        </div>
      )}
      {current.status === 'ready' && days.length === 0 && <p role="status" className="font-georgia text-sm text-deep">Aucune place à ce moment de la journée. Essayez un autre moment ou une autre date.</p>}
      {canMore && <button type="button" onClick={more} className="mt-3 min-h-11 w-full rounded-xl border border-gold/30 bg-white font-georgia text-sm font-semibold text-deep">Voir les dates suivantes</button>}
    </div>
  )
}
