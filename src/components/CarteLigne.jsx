import { useEffect, useRef, useState } from 'react'
import { carte, imageCarte } from '../data/lignesDeTemps.js'
import './lignes-de-temps.css'

// Une carte du jeu. Elle arrive de dos puis se retourne quand `visible` devient vrai.
// Le numéro n'est montré que pour les cartes d'une lecture déjà faite (`avecNumero`) :
// le relier à une image avant le tirage enlèverait la part d'intuition du choix.
export default function CarteLigne({ numero, visible = true, grande = false, legende = true, avecNumero = false, className = '' }) {
  const infos = carte(numero)
  if (!infos) return null
  return (
    <span className={`carte-ligne ${visible ? 'is-visible' : ''} ${className}`}>
      <span className="carte-ligne__pivot">
        <span className="carte-ligne__recto">
          <img
            src={imageCarte(numero, grande ? 'grande' : 'mini')}
            alt={legende ? '' : `Carte ${infos.nom}`}
            width={grande ? 640 : 240}
            height={grande ? 960 : 360}
            loading="lazy"
            decoding="async"
          />
          {legende && (
            <span className="carte-ligne__legende">
              {avecNumero && <span className="carte-ligne__numero">{numero}</span>}
              <span className="carte-ligne__nom">{infos.nom}</span>
            </span>
          )}
        </span>
        <span className="carte-ligne__verso" aria-hidden="true" />
      </span>
    </span>
  )
}

// Le dos seul : ni image, ni nom, même dans le code de la page.
export function DosCarte({ className = '' }) {
  return <span className={`carte-ligne carte-ligne--dos ${className}`} aria-hidden="true" />
}

// Même carte, qui se retourne quand elle arrive à l'écran.
export function CarteDecouverte({ delai = 0, className = '', ...carteProps }) {
  const [visible, setVisible] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined }
    let timer
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      timer = window.setTimeout(() => setVisible(true), 350 + delai)
    }, { threshold: 0.3 })
    observer.observe(ref.current)
    return () => { observer.disconnect(); window.clearTimeout(timer) }
  }, [delai])
  return <span ref={ref} className={`block ${className}`}><CarteLigne {...carteProps} visible={visible} /></span>
}

const ROLES = ['Carte principale', 'Résonance I', 'Résonance II']

const POSE = 380
const PREMIERE = 1500
const ENTRE_DEUX = 1700

function Emplacement({ role, valeur, delai }) {
  const numero = carte(valeur) ? Number(valeur) : null
  const [posee, setPosee] = useState(null)
  const [retournee, setRetournee] = useState(false)

  useEffect(() => {
    setRetournee(false)
    if (!numero) { setPosee(null); return undefined }
    const poser = window.setTimeout(() => setPosee(numero), POSE)
    const retourner = window.setTimeout(() => setRetournee(true), PREMIERE + delai)
    return () => { window.clearTimeout(poser); window.clearTimeout(retourner) }
  }, [numero, delai])

  return (
    <li className="tirage-lignes__place">
      <span className="tirage-lignes__role">{role}</span>
      {posee
        ? <CarteLigne key={posee} numero={posee} visible={retournee} className="tirage-lignes__carte" />
        : <span className="tirage-lignes__vide" aria-hidden="true">✦</span>}
    </li>
  )
}

// Pendant le choix : les cartes se posent de dos, seul le nombre choisi est visible.
export function CartesPosees({ numbers, className = '' }) {
  return (
    <div className={`tirage-lignes ${className}`}>
      <ul className="tirage-lignes__liste">
        {ROLES.map((role, index) => {
          const posee = carte(numbers[index])
          return (
            <li key={role} className="tirage-lignes__place">
              <span className="tirage-lignes__role">{role}</span>
              {posee
                ? <DosCarte key={posee.numero} className="tirage-lignes__carte" />
                : <span className="tirage-lignes__vide" aria-hidden="true">✦</span>}
              <span className="tirage-lignes__nombre">{posee ? <><span className="sr-only">Nombre choisi : </span>{posee.numero}</> : '\u00a0'}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Une fois la lecture lancée : les trois cartes se retournent une par une.
export function TirageCartes({ numbers, className = '' }) {
  const noms = numbers.map((value, index) => (carte(value) ? `${ROLES[index]} : ${carte(value).nom}` : '')).filter(Boolean)
  return (
    <div className={`tirage-lignes ${className}`}>
      <ul className="tirage-lignes__liste">
        {ROLES.map((role, index) => <Emplacement key={role} role={role} valeur={numbers[index]} delai={index * ENTRE_DEUX} />)}
      </ul>
      <p className="sr-only" aria-live="polite">{noms.join('. ')}</p>
    </div>
  )
}
