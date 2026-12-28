import { useEffect, useState } from 'react'
import { hourLabel, slotLabel } from '../../lib/rdvNextSlots.js'
import { fetchNearbyFree, nearbyDays, nearbyWindow } from '../../lib/rdvNearbyDays.js'

const WHEN = { morning: ' le matin', afternoon: ' l’après-midi', late: ' dès 16 h' }

// Sous les heures du jour touché : les jours libres d'à côté. Une heure touchée
// suffit, sans repasser par le calendrier. Rien n'est réservé ici.
export default function NearbyDays({ practitionerSlug, serviceSlug, horizonDays, date, dateKey, moment = 'any', onReady, onPick }) {
  const [free, setFree] = useState([])
  const range = nearbyWindow(date, new Date(), horizonDays ?? 42)
  const from = range?.from
  const days = range?.days

  useEffect(() => {
    if (!from) return undefined
    const controller = new AbortController()
    setFree([])
    fetchNearbyFree({ practitionerSlug, serviceSlug, from, days, moment, signal: controller.signal })
      .then(found => { if (!controller.signal.aborted) setFree(found) })
    return () => controller.abort()
  }, [practitionerSlug, serviceSlug, from, days, moment])

  // Une fois la liste affichée : la page peut se placer sur le jour ouvert.
  useEffect(() => { if (free.length) onReady?.() }, [free]) // eslint-disable-line react-hooks/exhaustive-deps

  const near = nearbyDays(free, dateKey)
  if (!near.length) return null

  return (
    <section aria-labelledby="rdv-nearby-days" className="mt-6 rounded-2xl border border-gold/40 bg-white/70 p-4">
      <h3 id="rdv-nearby-days" className="font-georgia text-sm font-semibold text-deep">Une autre heure ? Les jours les plus proches{WHEN[moment] || ''}</h3>
      <ul className="mt-1 divide-y divide-gold/20">
        {near.map(({ date: day, times }) => {
          const label = slotLabel({ date: day, time: times[0] }).day
          return (
            <li key={day} className="py-3 last:pb-0">
              <p className="mb-2 font-georgia text-sm text-deep first-letter:uppercase">{label}</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {times.map(time => (
                  <button key={time} type="button" aria-label={`${label} à ${hourLabel(time)}`} onClick={() => onPick({ date: day, time })}
                    className="min-h-11 rounded-xl border border-gold/40 bg-gold/10 px-1 font-georgia text-sm font-semibold text-deep transition-colors hover:border-gold hover:bg-gold/20">
                    {hourLabel(time)}
                  </button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
