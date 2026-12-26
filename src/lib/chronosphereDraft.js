// Brouillon du formulaire : gardé dans cet onglet seulement (sessionStorage),
// pour ne rien perdre au retour de PayPal, puis effacé dès la lecture affichée.
const DRAFT_KEY = 'chronosphere_brouillon'

export function readChronosphereDraft() {
  try {
    const draft = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null')
    if (!draft || typeof draft !== 'object') return {}
    const text = (key) => (typeof draft[key] === 'string' ? draft[key].slice(0, 254) : '')
    return {
      fullName: text('fullName'),
      birthDate: text('birthDate'),
      birthTime: text('birthTime'),
      birthTimeUnknown: draft.birthTimeUnknown === true,
      birthPlace: text('birthPlace'),
      deliveryEmail: text('deliveryEmail'),
      theme: text('theme'),
      customTheme: text('customTheme').slice(0, 120),
      numbers: Array.isArray(draft.numbers) && draft.numbers.length === 3 ? draft.numbers.map((n) => String(n ?? '')) : null,
      fromHome: draft.fromHome === true,
    }
  } catch { return {} }
}

export function writeChronosphereDraft(draft) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)) } catch { /* stockage indisponible */ }
}

export function clearChronosphereDraft() {
  try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* stockage indisponible */ }
}

// Étoiles choisies sur l'accueil : on ne reprend que des nombres valides et différents.
export function homeNumbers() {
  const kept = (readChronosphereDraft().numbers || ['', '', '']).map((value) => (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 58 ? String(Number(value)) : ''))
  return kept.map((value, index) => (kept.indexOf(value) === index ? value : ''))
}

// Le reste du brouillon est conservé. fromHome sert à annoncer les cartes déjà
// posées, une seule fois, à l'ouverture de la page.
export function keepHomeNumbers(numbers) {
  writeChronosphereDraft({ ...readChronosphereDraft(), numbers, fromHome: numbers.every(Boolean) })
}
