import { titreSansTiret } from '../lib/titreSansTiret.js'
import './gift-card-visual.css'

// La carte telle qu'elle est offerte : même dessin pour l'aperçu pendant l'achat
// et pour la carte à imprimer.
export default function GiftCardVisual({ label, recipientName, buyerName, message, code, children, as: Title = 'p' }) {
  return (
    <div className="gift-visual">
      <img src="/images/brand/MEDIUMIA_logo_officiel_transparent_2026-09-12.png" alt="MediumIA" width="1015" height="696" className="gift-visual__logo" />
      <p className="gift-visual__kicker">Carte cadeau</p>
      <Title className="gift-visual__label">{titreSansTiret(label).replace(/^Carte cadeau /, '')}</Title>
      <p className="gift-visual__people">Pour {recipientName}{buyerName ? <span> · de la part de {buyerName}</span> : null}</p>
      {message && <p className="gift-visual__message">« {message} »</p>}
      <p className="gift-visual__code">{code}</p>
      {children}
    </div>
  )
}
