import { useEffect, useRef, useState } from 'react'
import { hourLabel, slotLabel } from '../lib/rdvNextSlots.js'
import { fetchHomePlaces, placeHash } from '../lib/homePlaces.js'

const SLUG = 'sebastien-seguin'
const PAGE = `/rdv/${SLUG}?src=home-places`

// Les prochaines places, dès l'accueil. Une heure touchée est gardée sur la
// page de réservation, où il reste à choisir la séance. Rien n'est réservé ici.
// Agenda muet ou complet : le bloc disparaît, l'accueil reste comme avant.
export default function HomePlaces({ onOpenRdv }) {
  const [days, setDays] = useState(null)
  const section = useRef(null)

  // L'agenda n'est interrogé que lorsque le bloc approche de l'écran.
  useEffect(() => {
    const controller = new AbortController()
    const load = () => fetchHomePlaces({ practitionerSlug: SLUG, signal: controller.signal })
      .then(found => { if (!controller.signal.aborted) setDays(found) })
      .catch(() => { if (!controller.signal.aborted) setDays([]) })
    if (typeof IntersectionObserver === 'undefined') { load(); return () => controller.abort() }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      load()
    }, { rootMargin: '600px 0px' })
    observer.observe(section.current)
    return () => { observer.disconnect(); controller.abort() }
  }, [])

  if (days?.length === 0) return null

  const open = (place) => (event) => {
    if (!onOpenRdv || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onOpenRdv(SLUG, 'home-places', place ? placeHash(place) : '')
  }

  return (
    <section ref={section} id="places" className="home-places" aria-labelledby="home-places-title" aria-busy={days === null}>
      <div className="muse-wrap">
        <div className="home-places__head">
          <h2 id="home-places-title">Mes prochaines places</h2>
          <p>Touchez une heure, puis choisissez votre séance, en présence ou en visio.</p>
        </div>
        <ul className="home-places__days">
          {days === null
            ? [0, 1, 2].map(i => <li key={i} className="home-places__wait" aria-hidden="true" />)
            : days.map(({ date, times }) => {
              const { day } = slotLabel({ date, time: times[0] })
              return (
                <li key={date}>
                  <strong>{day}</strong>
                  <span>
                    {times.map(time => (
                      <a key={time} href={`${PAGE}${placeHash({ date, time })}`} aria-label={`Réserver ${day} à ${hourLabel(time)}`} onClick={open({ date, time })}>{hourLabel(time)}</a>
                    ))}
                  </span>
                </li>
              )
            })}
        </ul>
        <a className="home-places__all" href={PAGE} onClick={open(null)}>Voir toutes mes places →</a>
      </div>
    </section>
  )
}
