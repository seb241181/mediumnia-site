import { useEffect, useMemo, useRef, useState } from 'react'
import { ASTRES, SIGNES, aspects, chargerMoteur, etages, instantNaissance, longitudes, signeSolaire } from '../lib/cielNatal.js'
import './roue-natale.css'

const JOUR = 86400000
const HORIZON = 120
// 0° du Bélier à gauche, puis dans le sens du zodiaque (inverse des aiguilles).
const angle = (longitude) => 180 - longitude
const point = (longitude, rayon) => {
  const a = (angle(longitude) * Math.PI) / 180
  return [Math.cos(a) * rayon, Math.sin(a) * rayon].map((value) => value.toFixed(2))
}
const mouvementReduit = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function arc(debut, fin, rayon, sens) {
  return `M${point(debut, rayon).join(' ')}A${rayon} ${rayon} 0 0 ${sens} ${point(fin, rayon).join(' ')}`
}

function Zodiaque() {
  return (
    <g>
      <circle r="196" className="roue__fond" />
      <circle r="166" className="roue__cercle" />
      {SIGNES.map((nom, index) => {
        const debut = index * 30
        const bas = index < 6 // moitié basse : le texte est retourné pour rester lisible
        return (
          <g key={nom}>
            <path d={`M${point(debut, 166).join(' ')}L${point(debut, 196).join(' ')}`} className="roue__trait" />
            <path id={`roue-signe-${index}`} d={bas ? arc(debut, debut + 30, 186, 0) : arc(debut + 30, debut, 177, 1)} fill="none" />
            <text className="roue__signe"><textPath href={`#roue-signe-${index}`} startOffset="50%" textAnchor="middle">{nom}</textPath></text>
          </g>
        )
      })}
    </g>
  )
}

// Les astres tournent autour du centre puis se posent à leur longitude.
function Anneau({ positions, rayon, taille, pas = 24, direct = false }) {
  const niveaux = useMemo(() => etages(positions, (taille / rayon) * 62), [positions, taille, rayon])
  const angles = useRef({})
  const [poses, setPoses] = useState(null)

  useEffect(() => {
    const suivants = {}
    ASTRES.forEach(({ id }, rang) => {
      if (positions[id] === undefined) return
      const but = angle(positions[id])
      const avant = angles.current[id]
      if (direct && avant !== undefined) {
        suivants[id] = avant + (((but - avant + 540) % 360) + 360) % 360 - 180
      } else {
        const tours = mouvementReduit() ? 0 : Math.max(1, 4 - Math.floor(rang / 3))
        const depart = avant ?? but + 360 * tours + 40 * rang
        suivants[id] = depart - ((((depart - but) % 360) + 360) % 360) - 360 * (avant === undefined ? tours - 1 : tours)
        angles.current[id] = depart
      }
    })
    setPoses({ ...angles.current })
    const frame = window.requestAnimationFrame(() => window.requestAnimationFrame(() => { angles.current = suivants; setPoses(suivants) }))
    return () => window.cancelAnimationFrame(frame)
  }, [positions, direct])

  if (!poses) return null
  return ASTRES.map(({ id, nom }, rang) => {
    if (positions[id] === undefined || poses[id] === undefined) return null
    const cote = id === 'soleil' ? taille * 1.45 : id === 'saturne' ? taille * 1.5 : id === 'lune' || id === 'pluton' ? taille * 0.82 : taille
    const temps = { transitionDuration: direct ? '70ms' : `${3.4 - rang * 0.12}s`, transitionTimingFunction: direct ? 'linear' : undefined }
    return (
      <g key={id} className="roue__bras" style={{ transform: `rotate(${poses[id]}deg)`, ...temps }}>
        <g transform={`translate(${rayon - niveaux[id] * pas} 0)`}>
          <image className="roue__bras" href={`/images/lignes-de-temps/astres/${id}.webp`} x={-cote / 2} y={-cote / 2} width={cote} height={cote} style={{ transform: `rotate(${-poses[id]}deg)`, ...temps }}><title>{nom}</title></image>
        </g>
      </g>
    )
  })
}

// `natal` : positions exactes renvoyées par la lecture. Sans elles, la roue calcule
// le ciel à partir de la date saisie. `ciel` : 'aucun', 'jour' ou 'avance'.
export default function RoueNatale({ birthDate, birthTime, natal, ciel = 'aucun', cielDate, legende = false, note = '', className = '' }) {
  const [astronomie, setAstronomie] = useState(null)
  const [vue, setVue] = useState(false)
  const [jour, setJour] = useState(0)
  const [depart] = useState(() => (cielDate ? new Date(cielDate) : new Date()))
  const figureRef = useRef(null)
  const instant = useMemo(() => instantNaissance(birthDate, birthTime), [birthDate, birthTime])
  const actif = Boolean(instant || natal?.length)

  useEffect(() => {
    if (!actif) return undefined
    let present = true
    chargerMoteur().then((module) => { if (present) setAstronomie(module) }).catch(() => {})
    return () => { present = false }
  }, [actif])

  const pret = Boolean(actif && astronomie)
  useEffect(() => {
    if (!pret || vue) return undefined
    if (typeof IntersectionObserver === 'undefined') { setVue(true); return undefined }
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVue(true); observer.disconnect() } }, { threshold: 0.35 })
    observer.observe(figureRef.current)
    return () => observer.disconnect()
  }, [pret, vue])

  // Les 120 jours sont réellement parcourus : chaque pas recalcule le ciel.
  useEffect(() => {
    if (ciel !== 'avance' || !vue) { setJour(0); return undefined }
    if (mouvementReduit()) { setJour(HORIZON); return undefined }
    const timer = window.setInterval(() => setJour((value) => Math.min(HORIZON, value + 1)), 55)
    return () => window.clearInterval(timer)
  }, [ciel, vue])

  const naissance = useMemo(() => {
    if (!pret) return null
    if (natal?.length) return Object.fromEntries(ASTRES.flatMap(({ id, nom }) => { const astre = natal.find((item) => item.planet === nom); return astre ? [[id, astre.longitude]] : [] }))
    const positions = longitudes(astronomie, instant)
    if (!birthTime) delete positions.lune // jusqu'à 7° d'écart sans l'heure : on ne la montre pas
    return positions
  }, [pret, astronomie, natal, instant, birthTime])
  const transit = useMemo(() => (pret && ciel !== 'aucun' ? longitudes(astronomie, new Date(depart.getTime() + jour * JOUR)) : null), [pret, astronomie, ciel, depart, jour])
  const traits = useMemo(() => (naissance ? aspects(naissance) : []), [naissance])
  const soleil = useMemo(() => (legende && pret && instant ? signeSolaire(astronomie, instant, Boolean(birthTime)) : null), [legende, pret, astronomie, instant, birthTime])

  if (!pret) return null
  const double = Boolean(transit)
  const centre = double ? 40 : 58
  return (
    <figure ref={figureRef} className={`roue ${className}`}>
      <svg viewBox="-200 -200 400 400" role="img" aria-label={double ? 'Votre ciel de naissance au centre, le ciel du moment autour' : 'Les planètes à leur place dans votre ciel de naissance'}>
        <Zodiaque />
        {double && <circle r="112" className="roue__cercle" />}
        <circle r={centre} className="roue__cercle" />
        {vue && (
          <>
            <g key={Object.values(naissance).join()} className="roue__aspects">
              {traits.map(({ a, b, type }) => { const [x1, y1] = point(naissance[a], centre); const [x2, y2] = point(naissance[b], centre); return <line key={a + b} x1={x1} y1={y1} x2={x2} y2={y2} className={`roue__aspect--${type}`} /> })}
            </g>
            <Anneau positions={naissance} rayon={double ? 94 : 144} taille={double ? 17 : 25} pas={double ? 17 : 25} />
            {double && <Anneau positions={transit} rayon={150} taille={17} pas={14} direct={ciel === 'avance'} />}
          </>
        )}
      </svg>
      {legende && soleil && (
        <figcaption>
          <strong>{soleil.signe ? `Votre Soleil est en ${soleil.signe}.` : `Votre Soleil est à la frontière entre ${soleil.entre.join(' et ')}.`}</strong>
          <span>{soleil.signe ? 'Voici la place des planètes à votre naissance. ' : 'Votre lieu de naissance permettra de trancher. '}{birthTime ? 'Le calcul exact se fait avec votre lieu, dans votre lecture.' : 'L’heure, si vous la connaissez, ajoute la Lune.'}</span>
          <ul>{ASTRES.filter(({ id }) => naissance[id] !== undefined).map(({ id, nom }) => <li key={id}><img src={`/images/lignes-de-temps/astres/${id}.webp`} alt="" width="180" height="180" />{nom}</li>)}</ul>
        </figcaption>
      )}
      {double && !legende && <figcaption className="roue__note">{note || 'Au centre, votre naissance.'} Autour, le ciel {ciel === 'avance' ? (cielDate ? `${jour} jour${jour > 1 ? 's' : ''} après la première lecture` : `dans ${jour} jour${jour > 1 ? 's' : ''}`) : cielDate ? 'du jour de votre tirage' : 'd’aujourd’hui'}.</figcaption>}
    </figure>
  )
}
