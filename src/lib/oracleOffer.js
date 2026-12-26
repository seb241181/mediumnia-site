// Le total payé pour un coffret, livraison comprise (France métropolitaine).
export const ORACLE_TOTAL_LABEL = '34,69 €'

const ANCHORS = ['#oracle-commande', '#tirage-gratuit']
const KEEP_MS = 4000

/** Garde l'ancre demandée en haut de l'écran pendant que la page finit de se
 * construire (le formulaire d'achat grandit au-dessus du tirage), jusqu'au
 * premier geste du visiteur. Renvoie la fonction d'arrêt. */
export function keepAnchorInView(win = window) {
  const { document: doc, location } = win
  if (!ANCHORS.includes(location.hash) || typeof win.ResizeObserver === 'undefined') return () => {}
  const align = () => doc.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' })
  const observer = new win.ResizeObserver(align)
  const gestures = ['wheel', 'touchstart', 'keydown', 'pointerdown']
  const stop = () => {
    observer.disconnect()
    win.clearTimeout(timer)
    for (const name of gestures) win.removeEventListener(name, stop)
  }
  const timer = win.setTimeout(stop, KEEP_MS)
  for (const name of gestures) win.addEventListener(name, stop, { passive: true })
  observer.observe(doc.body)
  return stop
}

/** Un retour de PayPal n'est pas une nouvelle visite de la page. */
export function isPaypalReturn(search) {
  const params = new URLSearchParams(search)
  return params.has('oracleReturn') || params.has('oracleCancel')
}
