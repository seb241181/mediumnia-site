// Aucun tiret long dans une lecture, même déjà enregistrée : « du 11–17 février »
// devient « du 11 au 17 février », les autres deviennent une virgule.
export function sansTiretsLongs(value) {
  return String(value || '')
    .replace(/(\bdu \d+)[ \t]*–[ \t]*(?=\d)/gi, '$1 au ')
    .replace(/(\d)(?:[–—]|[ \t]+–[ \t]+)(?=\d)/g, '$1 à ')
    .replace(/^[ \t]*[–—]+[ \t]*/gm, '')
    .replace(/[ \t]*[–—]+[ \t]*(?=[,;:.!?…)»]|$)/gm, '')
    .replace(/([,;:.!?…])[ \t]*[–—]+[ \t]*/g, '$1 ')
    .replace(/([(«][ \t]*)[–—]+[ \t]*/g, '$1')
    .replace(/[ \t]*[–—]+[ \t]*/g, ', ')
}

// « Libération — Visio » se lit « Libération · Visio ». Affichage et e-mails
// seulement : le titre enregistré, repris dans l'agenda, ne change pas.
export function titreSansTiret(titre) {
  return String(titre || '').replace(/\s+[\u2013\u2014]\s+/g, ' · ')
}
