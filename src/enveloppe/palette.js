import { PALETTES } from '../../lib/campaignOptions.js'

// Teinte du ciel et des arbres selon la palette choisie : la même illustration, une autre
// heure de la nuit. Les fleurs et le chemin doré gardent leurs couleurs.
export const DECORS = {
  nuit: '',
  aurore: '#7a3fd0',
  emeraude: '#1f9d78',
}

// Couleurs d'une palette, en variables CSS lues par enveloppe.css.
export function paletteStyle(palette) {
  const p = PALETTES[palette] || PALETTES.nuit
  return { '--env-sky': p.sky, '--env-halo': p.halo, '--env-gold': p.gold, '--env-light': p.light }
}
