import { paletteStyle } from './palette.js'
import './enveloppe.css'

// L'enveloppe et son ciel. Purement visuel : sert à la page publique et à l'aperçu
// de l'administration. Aucune image lourde : du dessin vectoriel et du CSS.

const COUNT = { aucune: 0, douces: 20, intenses: 40 }
// Positions calculées, toujours les mêmes : pas de hasard au rendu.
const spread = (i, step) => ((i * step) % 100)

export function Particules({ level = 'douces' }) {
  const count = COUNT[level] ?? COUNT.douces
  if (!count) return null
  return (
    <div className="env-particules" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ left: `${spread(i, 61.8)}%`, top: `${20 + spread(i, 37.7) * 0.85}%`, '--taille': `${2 + (i % 4)}px`, '--duree': `${9 + (i % 7) * 1.6}s`, '--retard': `${-(i * 1.37) % 14}s`, '--derive': `${(i % 2 ? 1 : -1) * (8 + (i % 5) * 7)}px` }} />
      ))}
    </div>
  )
}

function Motif({ seal }) {
  if (seal === 'etoile') return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4l4.6 15.4L44 24l-15.4 4.6L24 44l-4.6-15.4L4 24l15.4-4.6z" fill="currentColor" /></svg>
  if (seal === 'lune') return <svg viewBox="0 0 48 48" aria-hidden="true"><path d="M31 6a19 19 0 1 0 11 27A16 16 0 0 1 31 6z" fill="currentColor" /></svg>
  return <span className="env-symbole" aria-hidden="true" />
}

export default function Enveloppe({ stage = 'sealed', seal = 'mediumia', onOpen, label = 'Ouvrir l’enveloppe', disabled = false, small = false, palette = 'nuit' }) {
  const content = (
    <span className="env-scene">
      <span className="env-ombre" />
      <span className="env-dos" />
      <span className="env-carte"><span className="env-carte-filet"><Motif seal={seal} /></span></span>
      <svg className="env-poche" viewBox="0 0 420 280" preserveAspectRatio="none" aria-hidden="true">
        <path className="env-cote" d="M0 0 L198 150 L0 280 Z" />
        <path className="env-cote" d="M420 0 L222 150 L420 280 Z" />
        <path className="env-bas" d="M0 280 L184 146 Q210 128 236 146 L420 280 Z" />
        <path className="env-lisere" d="M1 279 L184 146 Q210 128 236 146 L419 279" />
        <path className="env-lisere" d="M1 5 V270 Q1 279 10 279 H410 Q419 279 419 270 V5" />
      </svg>
      <span className="env-rabat">
        <svg viewBox="0 0 420 190" preserveAspectRatio="none" aria-hidden="true">
          <path className="env-rabat-fond" d="M2 2 H418 L232 172 Q210 190 188 172 Z" />
          <path className="env-lisere" d="M2 2 L188 172 Q210 190 232 172 L418 2" />
          <path className="env-lisere env-lisere-fin" d="M26 10 L193 161 Q210 174 227 161 L394 10" />
        </svg>
      </span>
      <span className="env-eclat" />
      <span className="env-sceau">
        <span className="env-sceau-moitie env-sceau-gauche"><span className="env-cire"><Motif seal={seal} /></span></span>
        <span className="env-sceau-moitie env-sceau-droite"><span className="env-cire"><Motif seal={seal} /></span></span>
        <span className="env-fissure" />
      </span>
    </span>
  )
  const className = `env env-${stage}${small ? ' env-petite' : ''}`
  if (!onOpen) return <span className={className} aria-hidden="true" style={paletteStyle(palette)}>{content}</span>
  return <button type="button" className={className} onClick={onOpen} disabled={disabled} aria-label={label}>{content}</button>
}
