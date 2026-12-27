// Réponses prêtes du secrétariat : le texte est proposé, relu et envoyé à la
// main. Rien ne part tout seul et aucune place n'est réservée par ce message.
import { slotLabel } from './rdvNextSlots.js'
import { smsRecipient } from './rdvFollowupMessage.js'

export const READY_REPLIES = [
  { id: 'places', label: 'Proposer les prochaines places', next: 'awaiting_booking', slots: true },
  { id: 'aide', label: 'Aider à réserver ou à payer', next: 'awaiting_reply', slots: false },
  { id: 'appel', label: 'J’ai appelé, pas de réponse', next: 'awaiting_reply', slots: true },
  { id: 'relance', label: 'Relancer sans nouvelle', next: 'awaiting_booking', slots: true },
]

const SIGNATURE = 'Aurélie\nSecrétariat de Sébastien 😇'

// Lien vers la page publique du praticien (/rdv seul est la connexion pro),
// séance déjà choisie si on la connaît.
export function replyLink(serviceSlug, practitionerSlug = 'sebastien-seguin') {
  const page = `https://mediumia.fr/rdv/${practitionerSlug}?src=secretariat`
  return /^[a-z0-9-]{1,120}$/.test(serviceSlug || '') ? `${page}#seance=${serviceSlug}` : page
}

// Le prénom vient parfois du nom enregistré dans le téléphone : on ne le
// reprend que s'il ressemble à un prénom.
export function safeFirstName(value) {
  const name = String(value || '').trim()
  return /^\p{Lu}[\p{L}'’ -]{1,24}$/u.test(name) && !/^(client|inconnu|contact|madame|monsieur|mme|mr)\b/i.test(name) ? name : ''
}

export function readyReply({ kind, firstName, slots = [], serviceSlug, practitionerSlug, depositLabel }) {
  const name = safeFirstName(firstName)
  const hello = name ? `Bonjour ${name},` : 'Bonjour,'
  const link = replyLink(serviceSlug, practitionerSlug)
  const list = slots.map((slot) => { const { day, hour } = slotLabel(slot); return `• ${day} à ${hour.replace(/ h 00$/, ' h')}` }).join('\n')
  const deposit = depositLabel ? ` (${depositLabel} d’arrhes, le reste pour la séance)` : ''
  const places = list
    ? `${slots.length > 1 ? 'Voici les prochaines places libres' : 'Voici la prochaine place libre'} avec Sébastien :\n${list}\n\nPour réserver${deposit} :\n${link}\n\n${slots.length > 1 ? 'Elles restent visibles sur le site tant qu’elles ne sont pas prises.' : 'Elle reste visible sur le site tant qu’elle n’est pas prise.'} Une autre date vous arrange ? Dites-le-moi ici.`
    : `Vous pouvez voir les places libres et choisir la vôtre ici${deposit} :\n${link}\n\nSi rien ne vous convient, dites-moi les jours qui vous arrangent.`
  const body = {
    places: `merci pour votre message. ${places}`,
    aide: 'merci pour votre message. Si la réservation en ligne vous pose problème, je m’en occupe avec vous.\n\nDites-moi simplement :\n• la séance souhaitée, au cabinet ou en visio\n• les jours qui vous conviennent\n• votre nom et votre adresse e-mail\n\nPour le règlement, la carte bancaire est souvent possible sans compte PayPal. Le virement est possible aussi si le rendez-vous est dans plus de quatre jours.',
    appel: `je viens d’essayer de vous joindre au sujet de votre demande de rendez-vous. Vous pouvez me répondre ici, ou me dire à quel moment vous rappeler.\n\n${places}`,
    relance: `je reviens vers vous au sujet de votre demande de rendez-vous. ${places}\n\nSi ce n’est plus d’actualité, un petit mot suffit.`,
  }[kind]
  return body ? `${hello} ${body}\n\n${SIGNATURE}` : ''
}

export function smsWithText(phone, text) {
  const to = smsRecipient(phone)
  return to ? `sms:${to}?&body=${encodeURIComponent(text)}` : null
}

export function whatsappWithText(phone, text) {
  const to = smsRecipient(phone)?.replace(/^\+/, '').replace(/^0(?=[1-9]\d{8}$)/, '33')
  return to && !to.startsWith('0') ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : null
}
