import { STARS, toggleStar } from '../lib/chronosphereStars.js'
import { PlanetesDecor } from './SystemeSolaire'
import './chronosphere-sphere.css'

const ROLES = ['Carte principale', 'Première résonance', 'Seconde résonance']

function guidance(numbers) {
  const free = numbers.findIndex((value) => !value)
  if (free === 0) return 'Touchez l’étoile qui vous appelle : elle désigne votre carte principale.'
  if (free === 1) return 'Une deuxième étoile : votre première résonance.'
  if (free === 2) return 'Une dernière étoile : votre seconde résonance.'
  return 'Votre constellation est tracée. Touchez une étoile dorée pour en changer.'
}

export function Constellation({ numbers }) {
  const points = numbers.map((value) => STARS[Number(value) - 1]).filter(Boolean)
  if (points.length < 2) return null
  const path = points.map((star) => `${star.x},${star.y}`).join(' ')
  return (
    <svg className="chrono-sphere__lines" viewBox="0 0 100 100" aria-hidden="true">
      {points.length === 3 ? <polygon points={path} /> : <polyline points={path} />}
    </svg>
  )
}

// Choix des trois nombres. Les champs numériques restent sous la sphère : ils
// servent au clavier, aux lecteurs d'écran et à ceux qui ont déjà leurs nombres.
export default function ChronosphereSphere({ numbers, onChange, disabled = false }) {
  const complete = numbers.every(Boolean)
  return (
    <div className="mb-6">
      <p className="mx-auto min-h-[3rem] max-w-md text-center font-georgia text-sm leading-relaxed text-deep" aria-live="polite">
        {guidance(numbers)}
      </p>
      <div className={`chrono-sphere ${complete ? 'is-complete' : ''}`} role="group" aria-label="Les 58 étoiles de la ChronoSphère">
        <span className="chrono-sphere__orbit chrono-sphere__orbit--one" aria-hidden="true" />
        <span className="chrono-sphere__orbit chrono-sphere__orbit--two" aria-hidden="true" />
        <PlanetesDecor astres={['saturne', 'venus', 'neptune']} className="planetes-decor--orbite" />
        <Constellation numbers={numbers} />
        {STARS.map((star) => {
          const rank = numbers.indexOf(String(star.number))
          return (
            <button
              key={star.number}
              type="button"
              tabIndex={-1}
              disabled={disabled || (complete && rank < 0)}
              aria-pressed={rank >= 0}
              aria-label={rank >= 0 ? `Nombre ${star.number}, ${ROLES[rank].toLowerCase()}` : `Nombre ${star.number}`}
              onClick={() => onChange(toggleStar(numbers, star.number))}
              className={`chrono-sphere__star ${rank === 0 ? 'is-main' : ''}`}
              style={{ left: `${star.x}%`, top: `${star.y}%` }}
            >
              {star.number}
            </button>
          )
        })}
      </div>
    </div>
  )
}
