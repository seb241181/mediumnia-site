// Règles d'affichage de l'achat d'une carte cadeau. Le prix et la validation qui
// comptent restent faits par le serveur (lib/giftCards.js).
const KINDS = ['amount', 'consultation', 'chronosphere', 'coffret']
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function initialGiftKind(search) {
  const asked = new URLSearchParams(search || '').get('offre')
  return KINDS.includes(asked) ? asked : 'amount'
}

// Mêmes libellés que ceux du serveur : l'aperçu montre la vraie carte.
export function giftLabel(catalog, choice, money) {
  if (choice.kind === 'amount') return `Carte cadeau ${money(choice.amountCents)}`
  if (choice.kind === 'chronosphere') return catalog?.chronosphere?.find((p) => p.id === choice.chronosphereProduct)?.label || ''
  const title = catalog?.services?.find((s) => s.id === choice.serviceId)?.title
  if (!title) return ''
  return choice.kind === 'coffret' ? `Coffret « ${title} » + ChronoSphère` : `Séance « ${title} »`
}

// Seulement ce qui manque vraiment, dans l'ordre du formulaire.
export function missingGiftFields(form, terms) {
  const isEmail = (value) => EMAIL_RE.test(String(value || '').trim())
  return [
    !form.recipientName.trim() && 'le prénom de la personne',
    form.delivery === 'recipient' && !isEmail(form.recipientEmail) && 'son e-mail',
    !form.buyerName.trim() && 'votre prénom',
    !isEmail(form.buyerEmail) && 'votre e-mail',
    !terms && 'votre accord sur les conditions',
  ].filter(Boolean)
}
