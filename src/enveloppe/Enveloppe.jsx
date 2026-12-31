import { useEffect } from 'react'
import poche from './images/poche.webp'
import rabat from './images/rabat.webp'
import doublure from './images/rabat-int.webp'
import fond from './images/fond.webp'
import halo from './images/halo.webp'
import carte from './images/carte.webp'
import fermee from './images/enveloppe-fermee.webp'
import chronosphere from './images/sceau-chronosphere.webp'
import mediumia from './images/sceau-mediumia.webp'
import etoile from './images/sceau-etoile.webp'
import lune from './images/sceau-lune.webp'
import './enveloppe.css'

// L'enveloppe : des illustrations découpées en calques, que le CSS met en mouvement.
// Purement visuel : sert à la page publique, à l'accueil et à l'aperçu de l'administration.
const SCEAUX = { chronosphere, mediumia, etoile, lune }

// Fêlures de la cire, du centre vers le bord, en pourcentage du sceau. Chaque éclat
// occupe l'espace entre deux fêlures : ensemble, ils recomposent le sceau entier.
const COEUR = [52, 48]
const FELURES = [[[57, 27], [47, -4]], [[71, 38], [104, 21]], [[68, 61], [104, 80]], [[54, 74], [63, 104]], [[33, 67], [13, 104]], [[29, 41], [-4, 30]]]
const COINS = [[[104, -4]], [], [[104, 104]], [], [[-4, 104]], [[-4, -4]]]
const ENVOLS = [['62%', '-92%', '74deg'], ['128%', '-14%', '-58deg'], ['96%', '64%', '96deg'], ['4%', '104%', '-42deg'], ['-104%', '58%', '-88deg'], ['-86%', '-70%', '66deg']]
const ECLATS = FELURES.map((crack, i) => {
  const next = FELURES[(i + 1) % FELURES.length]
  const points = [COEUR, crack[0], crack[1], ...COINS[i], next[1], next[0]]
  return { clipPath: `polygon(${points.map(([x, y]) => `${x}% ${y}%`).join(', ')})`, '--x': ENVOLS[i][0], '--y': ENVOLS[i][1], '--r': ENVOLS[i][2] }
})

export function Sceau({ seal, entier = false }) {
  const image = SCEAUX[seal] || chronosphere
  return (
    <span className="env-sceau">
      <img className="env-cire" src={image} alt="" width="440" height="440" decoding="async" />
      {!entier && (
        <>
          <span className="env-eclats">{ECLATS.map((style, i) => <img key={i} src={image} alt="" style={style} />)}</span>
          <svg className="env-felures" viewBox="0 0 100 100" aria-hidden="true">
            {FELURES.map((crack, i) => <polyline key={i} pathLength="1" points={[COEUR, ...crack].map((p) => p.join(',')).join(' ')} />)}
          </svg>
        </>
      )}
    </span>
  )
}

export default function Enveloppe({ stage = 'sealed', seal = 'chronosphere', onOpen, label = 'Ouvrir l’enveloppe', simple = false }) {
  // Les calques de l'ouverture se préparent dès que la page est calme : aucun blanc au clic.
  useEffect(() => {
    if (simple) return undefined
    const timer = setTimeout(() => { for (const src of [fond, doublure, carte]) { const image = new Image(); image.src = src; image.decode?.().catch(() => {}) } }, 900)
    return () => clearTimeout(timer)
  }, [simple])

  const content = (
    <span className="env-vol">
      <span className="env-pose">
        <img className="env-halo" src={halo} alt="" decoding="async" />
        <span className="env-rayons" />
        <span className="env-corps">
          {simple ? <img className="env-plein" src={fermee} alt="" loading="lazy" decoding="async" /> : (
            <>
              <img className="env-plein env-fond" src={fond} alt="" decoding="async" />
              <span className="env-rabat">
                <img className="env-rabat-dehors" src={rabat} alt="" decoding="async" />
                <img className="env-rabat-dedans" src={doublure} alt="" decoding="async" />
              </span>
              <span className="env-fente"><img className="env-carte" src={carte} alt="" decoding="async" /></span>
              <img className="env-plein env-poche" src={poche} alt="" decoding="async" />
            </>
          )}
          <Sceau seal={seal} entier={simple} />
          <span className="env-eclair" />
        </span>
      </span>
    </span>
  )
  const className = `env env-${stage}${simple ? ' env-simple' : ''}`
  if (!onOpen) return <span className={className} aria-hidden="true">{content}</span>
  return <button type="button" className={className} onClick={onOpen} aria-label={label}>{content}</button>
}
