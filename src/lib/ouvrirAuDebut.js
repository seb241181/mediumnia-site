const RECALAGES = [80, 250, 600, 1200]
const GESTES = ['touchstart', 'wheel', 'keydown', 'pointerdown']

// Amène un bloc en haut de l'écran sans défilement doux : quand la page raccourcit
// au même moment (l'attente disparaît), Safari interrompt le défilement en route.
// Quelques recalages suivent, abandonnés dès que la personne touche la page.
export function ouvrirAuDebut(trouver) {
  const placer = () => {
    const bloc = trouver()
    if (!bloc) return
    const marge = parseFloat(window.getComputedStyle(bloc).scrollMarginTop) || 0
    if (Math.abs(bloc.getBoundingClientRect().top - marge) > 4) bloc.scrollIntoView({ behavior: 'instant', block: 'start' })
  }
  const minuteurs = RECALAGES.map((delai) => window.setTimeout(placer, delai))
  const arreter = () => {
    minuteurs.forEach((minuteur) => window.clearTimeout(minuteur))
    GESTES.forEach((geste) => window.removeEventListener(geste, arreter))
  }
  GESTES.forEach((geste) => window.addEventListener(geste, arreter, { passive: true }))
  placer()
  return arreter
}
