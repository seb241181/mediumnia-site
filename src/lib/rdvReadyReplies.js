// Réponses prêtes du secrétariat : le texte est proposé, relu et envoyé à la
// main. Les dates citées sont retenues pour la personne avant l'écriture.
import { slotLabel } from './rdvNextSlots.js'
import { smsRecipient } from './rdvFollowupMessage.js'

export const READY_REPLIES = [
  { id: 'places', label: 'Proposer des dates', next: 'awaiting_booking', slots: true },
  { id: 'aide', label: 'Aider à réserver ou à payer', next: 'awaiting_reply', slots: false },
  { id: 'appel', label: 'J’ai appelé, pas de réponse', next: 'awaiting_reply', slots: true },
  { id: 'relance', label: 'Relancer sans nouvelle', next: 'awaiting_booking', slots: true },
]

// « Proposer la suite » : écrit par Sébastien à quelqu'un qui sort de séance.
// Aucune question sur ce qui a été dit ou annoncé pendant la séance.
export const NEXT_SESSION = { id: 'suite', next: null, slots: true }
export const NEXT_SESSION_DELAYS = [
  { id: 14, label: 'Dans deux semaines' },
  { id: 30, label: 'Dans un mois' },
  { id: 60, label: 'Dans deux mois' },
  { id: 1, label: 'Dès que possible' },
]

export const SIGNATURE = 'Aurélie\nSecrétariat de Sébastien 😇'

// Lien vers la page publique du praticien (/rdv seul est la connexion pro),
// séance déjà choisie si on la connaît.
export function replyLink(serviceSlug, practitionerSlug = 'sebastien-seguin', source = 'secretariat') {
  const page = `https://mediumia.fr/rdv/${practitionerSlug}?src=${source}`
  return /^[a-z0-9-]{1,120}$/.test(serviceSlug || '') ? `${page}#seance=${serviceSlug}` : page
}

// Le prénom vient parfois du nom enregistré dans le téléphone : on ne le
// reprend que s'il ressemble à un prénom.
export function safeFirstName(value) {
  const name = String(value || '').trim()
  return /^\p{Lu}[\p{L}'’ -]{1,24}$/u.test(name) && !/^(client|inconnu|contact|madame|monsieur|mme|mr)\b/i.test(name) ? name : ''
}

export function dateLabel(slot) {
  const { day, hour } = slotLabel(slot)
  return `${day} à ${hour.replace(/ h 00$/, ' h')}`
}

export function untilLabel(instant) {
  const [day, hour] = [{ weekday: 'long', day: 'numeric', month: 'long' }, { hour: '2-digit', minute: '2-digit' }]
    .map((options) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...options }).format(new Date(instant)))
  return `${day} à ${hour.replace(/^0/, '').replace(':', ' h ').replace(/ h 00$/, ' h')}`
}

// Limite annoncée à l'heure pile, un peu avant la vraie : jamais après.
export const deadlineLabel = (instant) => untilLabel(Math.floor(Date.parse(instant) / 3_600_000) * 3_600_000)

// held : dates réellement retenues { slots, url, expires_at }. Sans elles, le
// message n'annonce aucune date et mène au calendrier du site.
export function readyReply({ kind, firstName, held = null, serviceSlug, practitionerSlug, depositLabel }) {
  const name = safeFirstName(firstName)
  const deposit = depositLabel ? ` (${depositLabel} d’arrhes, le reste pour la séance)` : ''
  const many = held?.slots.length > 1
  const places = held?.slots.length
    ? `Je vous garde ${many ? 'ces dates' : 'cette date'} avec Sébastien :\n${held.slots.map((s) => `• ${dateLabel(s)}`).join('\n')}\n\nPour ${many ? 'choisir la vôtre' : 'la confirmer'}${deposit}\u00a0:\n${held.url}\n\n${many ? 'Elles vous sont réservées' : 'Elle vous est réservée'} jusqu’au ${deadlineLabel(held.expires_at)}. Si ${many ? 'aucune' : 'elle'} ne vous convient${many ? '' : ' pas'}, dites-le-moi et je vous en propose d’autres.`
    : `Vous pouvez voir les places libres et choisir la vôtre ici${deposit} :\n${replyLink(serviceSlug, practitionerSlug)}\n\nSi rien ne vous convient, dites-moi les jours qui vous arrangent.`
  if (kind === 'suite') {
    const next = held?.slots.length
      ? `Je vous garde ${many ? 'ces dates' : 'cette date'} pour la suite :\n${held.slots.map((s) => `• ${dateLabel(s)}`).join('\n')}\n\nPour ${many ? 'choisir la vôtre' : 'la confirmer'}${deposit}\u00a0:\n${held.url}\n\n${many ? 'Elles vous sont réservées' : 'Elle vous est réservée'} jusqu’au ${deadlineLabel(held.expires_at)}. Si ${many ? 'aucune' : 'elle'} ne vous convient${many ? '' : ' pas'}, dites-le-moi et nous en trouverons une autre.`
      : `Quand vous souhaiterez poursuivre, vous pouvez choisir votre date ici${deposit}\u00a0:\n${replyLink(serviceSlug, practitionerSlug, 'suite')}`
    return `${name ? `Bonjour ${name},` : 'Bonjour,'} merci pour notre séance. ${next}\n\nBelle journée à vous,\nSébastien 😇`
  }
  const body = {
    places: `merci pour votre message. ${places}`,
    aide: 'merci pour votre message. Si la réservation en ligne vous pose problème, je m’en occupe avec vous.\n\nDites-moi simplement :\n• la séance souhaitée, au cabinet ou en visio\n• les jours qui vous conviennent\n• votre nom et votre adresse e-mail\n\nPour le règlement, la carte bancaire est souvent possible sans compte PayPal. Le virement est possible aussi si le rendez-vous est dans plus de quatre jours.',
    appel: `je viens d’essayer de vous joindre au sujet de votre demande de rendez-vous. Vous pouvez me répondre ici, ou me dire à quel moment vous rappeler.\n\n${places}`,
    relance: `je reviens vers vous au sujet de votre demande de rendez-vous. ${places}\n\nSi ce n’est plus d’actualité, un petit mot suffit.`,
  }[kind]
  return body ? `${name ? `Bonjour ${name},` : 'Bonjour,'} ${body}\n\n${SIGNATURE}` : ''
}

export function smsWithText(phone, text) {
  const to = smsRecipient(phone)
  return to ? `sms:${to}?&body=${encodeURIComponent(text)}` : null
}

export function whatsappWithText(phone, text) {
  const to = smsRecipient(phone)?.replace(/^\+/, '').replace(/^0(?=[1-9]\d{8}$)/, '33')
  return to && !to.startsWith('0') ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : null
}
