import { useEffect, useRef, useState } from 'react'
import { STARS } from '../lib/chronosphereStars.js'
import { Constellation } from './ChronosphereSphere'
import { TirageCartes } from './CarteLigne'
import { PlanetesDecor } from './SystemeSolaire'
import RoueNatale from './RoueNatale'
import { instantNaissance } from '../lib/cielNatal.js'
import './chronosphere-sphere.css'

const STEPS = [
  [0, 'Votre ciel de naissance se pose'],
  [6, 'Le ciel d’aujourd’hui vient à sa rencontre'],
  [12, 'Les 120 prochains jours sont parcourus un par un'],
  [19, 'Vos trois cartes entrent en résonance'],
  [27, 'Votre lecture s’écrit'],
]

// Attente d'une lecture : 38 secondes en moyenne, mesurées sur les tirages réels.
// La barre avance selon le temps écoulé et n'atteint jamais 100 % d'elle-même.
export default function ChronosphereRitual({ numbers, birthDate, birthTime }) {
  const [seconds, setSeconds] = useState(0)
  const panelRef = useRef(null)

  useEffect(() => {
    const start = Date.now()
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 500)
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    panelRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
    return () => window.clearInterval(timer)
  }, [])

  const current = STEPS.reduce((found, [from], index) => (seconds >= from ? index : found), 0)
  const montrerCiel = current < 3 && Boolean(instantNaissance(birthDate, birthTime))
  const progress = Math.round(96 * (1 - Math.exp(-seconds / 22)))

  return (
    <section ref={panelRef} className="mt-6 rounded-3xl border-2 border-gold/45 bg-white/85 p-6 text-center shadow-[0_18px_50px_rgba(26,21,53,.10)] md:p-10">
      <p className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold">Votre ChronoSphère s’ouvre</p>
      {montrerCiel ? (
        <div aria-hidden="true" className="min-h-[23.5rem]">
          <RoueNatale birthDate={birthDate} birthTime={birthTime} ciel={['aucun', 'jour', 'avance'][current]} className="roue--rituel" />
        </div>
      ) : (
      <div className="chrono-sphere chrono-sphere--ritual" aria-hidden="true">
        <span className="chrono-sphere__orbit chrono-sphere__orbit--one" />
        <span className="chrono-sphere__orbit chrono-sphere__orbit--two" />
        <PlanetesDecor astres={['saturne', 'venus', 'neptune']} className="planetes-decor--orbite" />
        <Constellation numbers={numbers} />
        {numbers.map((value, index) => {
          const star = STARS[Number(value) - 1]
          return star ? (
            <span key={star.number} className={`chrono-sphere__star is-lit ${index === 0 ? 'is-main' : ''}`} style={{ left: `${star.x}%`, top: `${star.y}%` }}>{star.number}</span>
          ) : null
        })}
      </div>
      )}
      <TirageCartes numbers={numbers} enchaine className="max-w-sm" />
      <p className="mt-6 min-h-[4rem] font-georgia text-xl leading-snug text-deep md:text-2xl" role="status">{STEPS[current][1]}</p>
      <div className="mx-auto mt-3 h-1.5 max-w-sm overflow-hidden rounded-full bg-gold/20" aria-hidden="true">
        <div className="h-full rounded-full bg-gold transition-[width] duration-700 ease-out" style={{ width: `${progress}%` }} />
      </div>
      <p className="mx-auto mt-4 max-w-md font-georgia text-sm leading-relaxed text-mist">
        {seconds < 60
          ? 'Comptez une quarantaine de secondes. Gardez cette page ouverte : votre lecture s’affichera ici.'
          : 'C’est un peu plus long que d’habitude, mais rien n’est perdu : votre tirage reste réservé.'}
      </p>
    </section>
  )
}
