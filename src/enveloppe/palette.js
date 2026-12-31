import { PALETTES } from '../../lib/campaignOptions.js'

// Couleurs d'une palette, en variables CSS lues par enveloppe.css.
export function paletteStyle(palette) {
  const p = PALETTES[palette] || PALETTES.nuit
  return { '--env-sky': p.sky, '--env-halo': p.halo, '--env-paper': p.paper, '--env-fold': p.fold, '--env-flap': p.flap, '--env-gold': p.gold, '--env-light': p.light }
}
