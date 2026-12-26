import { useEffect, useMemo, useState } from 'react'
import { carte } from '../data/lignesDeTemps.js'
import { RAYONS, positions } from '../lib/systemeSolaire.js'
import CarteLigne from './CarteLigne'

const ASTRES = {
  soleil: ['Soleil', 37], lune: ['Lune', 36], mercure: ['Mercure', 35], venus: ['Vénus', 34], terre: ['Terre', null], mars: ['Mars', 33],
  jupiter: ['Jupiter', 32], saturne: ['Saturne', 31], uranus: ['Uranus', 38], neptune: ['Neptune', 39], pluton: ['Pluton', 40],
}
const HORIZON = 120
const image = (astre) => `/images/lignes-de-temps/astres/${astre}.webp`

// Quelques planètes autour d'un titre ou d'une sphère : décor seulement.
export function PlanetesDecor({ astres, className = '' }) {
  return (
    <span className={`planetes-decor ${className}`} aria-hidden="true">
      {astres.map((astre) => <img key={astre} src={image(astre)} alt="" width="180" height="180" className={`planetes-decor__${astre}`} />)}
    </span>
  )
}

export default function SystemeSolaire() {
  const [aujourdhui] = useState(() => new Date())
  const [jours, setJours] = useState(0)
  const [lecture, setLecture] = useState(false)
  const [choisi, setChoisi] = useState('jupiter')
  const date = useMemo(() => new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + jours, 12), [aujourdhui, jours])
  const points = useMemo(() => positions(date), [date])
  const [nom, numero] = ASTRES[choisi]
  const infos = carte(numero)

  useEffect(() => {
    if (!lecture) return undefined
    const timer = window.setInterval(() => setJours((value) => Math.min(HORIZON, value + 1)), 90)
    return () => window.clearInterval(timer)
  }, [lecture])
  useEffect(() => { if (jours >= HORIZON) setLecture(false) }, [jours])

  function avancer() {
    if (jours >= HORIZON) setJours(0)
    setLecture((value) => !value)
  }

  return (
    <section className="systeme mx-auto mt-10 max-w-4xl" aria-labelledby="systeme-titre">
      <div className="mx-auto max-w-2xl text-center">
        <p className="font-georgia text-[11px] uppercase tracking-[0.15em] text-gold">Le ciel et les cartes</p>
        <h2 id="systeme-titre" className="mt-2 font-georgia text-2xl font-medium leading-snug text-deep md:text-3xl">Chaque astre a sa carte dans le jeu</h2>
        <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/80 md:text-base">
          Voici les planètes là où elles se trouvent aujourd’hui autour du Soleil. Touchez un astre : sa carte se retourne.
        </p>
      </div>

      <div className="systeme__scene">
        <div className="systeme__ciel">
          {Object.values(RAYONS).map((rayon) => <span key={rayon} className="systeme__orbite" style={{ inset: `${50 - rayon}%` }} aria-hidden="true" />)}
          {points.map(({ astre, x, y }) => {
            const [label, carteAstre] = ASTRES[astre]
            const style = { left: `${x}%`, top: `${y}%` }
            const visuel = <img src={image(astre)} alt="" width="180" height="180" />
            return carteAstre
              ? <button key={astre} type="button" tabIndex={-1} aria-label={`${label}, carte ${carteAstre}`} aria-pressed={astre === choisi} onClick={() => setChoisi(astre)} className={`systeme__astre systeme__astre--${astre}`} style={style}>{visuel}</button>
              : <span key={astre} className={`systeme__astre systeme__astre--${astre}`} style={style} aria-hidden="true">{visuel}</span>
          })}
        </div>
        {/* Collé au ciel : sur téléphone, les planètes et le curseur se voient ensemble. */}
        <div className="systeme__temps">
          <button type="button" onClick={avancer} className="systeme__bouton">{lecture ? 'Pause' : jours >= HORIZON ? 'Revoir' : 'Faire avancer le temps'}</button>
          <label className="systeme__curseur">
            <span className="font-georgia text-sm text-deep">{jours === 0 ? 'Aujourd’hui, ' : ''}{new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)}</span>
            <input type="range" min="0" max={HORIZON} value={jours} onChange={(event) => { setLecture(false); setJours(Number(event.target.value)) }} aria-label="Avancer de 0 à 120 jours" />
          </label>
        </div>
        <div className="systeme__carte" aria-live="polite">
          <CarteRetournee key={numero} numero={numero} />
          <div>
            <p className="font-georgia text-[11px] uppercase tracking-[0.13em] text-gold">{nom} · carte {numero}</p>
            <h3 className="mt-1 font-georgia text-xl font-medium leading-tight text-deep">{infos.nom}</h3>
            <p className="mt-2 font-georgia text-base italic leading-relaxed text-deep">« {infos.phrase} »</p>
          </div>
        </div>
      </div>

      <div className="systeme__liste" role="group" aria-label="Choisir un astre">
        {Object.entries(ASTRES).filter(([, [, carteAstre]]) => carteAstre).map(([astre, [label]]) => (
          <button key={astre} type="button" aria-pressed={astre === choisi} onClick={() => setChoisi(astre)}>
            <img src={image(astre)} alt="" width="180" height="180" loading="lazy" />{label}
          </button>
        ))}
      </div>
      <p className="mx-auto mt-4 max-w-2xl text-center font-georgia text-xs leading-relaxed text-mist">
        Schéma : tailles et distances ne sont pas à l’échelle. ChronoSphère parcourt ces 120 jours un par un et les compare à votre ciel de naissance, vu depuis la Terre.
      </p>
    </section>
  )
}

function CarteRetournee({ numero }) {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 260)
    return () => window.clearTimeout(timer)
  }, [])
  return <CarteLigne numero={numero} visible={visible} className="systeme__carte-image" />
}
