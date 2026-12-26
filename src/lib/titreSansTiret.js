// « Libération — Visio » s'affiche « Libération · Visio ».
// Affichage seulement : le titre enregistré, repris dans l'agenda, ne change pas.
export function titreSansTiret(titre) {
  return String(titre || '').replace(/\s+[\u2013\u2014]\s+/g, ' · ')
}
