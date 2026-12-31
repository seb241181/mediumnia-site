// Écrans de gestion : un seul menu, et l'adresse des quatre fenêtres de travail.

export const GESTION_SCREENS = [
  { id: 'aujourdhui', label: 'Aujourd’hui', title: 'Secrétariat', detail: 'Votre journée, ce qui attend une réponse, la caisse.' },
  { id: 'demandes', label: 'Demandes', title: 'Demandes', detail: 'Répondre, proposer une date, suivre chaque personne.' },
  { id: 'planning', label: 'Planning', title: 'Planning', detail: 'Agenda, note du jour, décaler un rendez-vous.' },
  { id: 'reglements', label: 'Règlements', title: 'Règlements', detail: 'Ce qui reste à encaisser, virements, remboursements.' },
  { id: 'livre', label: 'Comptes', title: 'Livre des comptes', detail: 'Encaissements du mois, export Excel.' },
  { id: 'email', label: 'E-mails', title: 'Guidances par e-mail', detail: 'Demandes payées et réponses écrites.' },
  { id: 'campagnes', label: 'Campagnes', title: 'Campagnes', detail: 'Cadeaux d’événement : enveloppe, dates, quota, résultats.' },
  { id: 'config', label: 'Réglages', title: 'Réglages', detail: 'Google Agenda, prestations, horaires et congés.' },
]

// Celles qui ont une adresse (/rdv#planning…) et peuvent s'ouvrir seules ailleurs.
export const SECRETARIAT_WINDOWS = ['demandes', 'planning', 'reglements', 'livre']

const HASH_TO_WINDOW = { '#demandes': 'demandes', '#planning': 'planning', '#reglements': 'reglements', '#encaisser': 'reglements', '#livre': 'livre' }

export function initialSecretariatWindow() {
  if (typeof window === 'undefined') return 'demandes'
  if (new URLSearchParams(window.location.search).get('vue') === 'agenda') return 'planning'
  return HASH_TO_WINDOW[window.location.hash] || 'demandes'
}

// Une seule pastille partout : les demandes à traiter, sans celles déjà en suivi.
// `serverPending` compte aussi les suivis : seul ce qui est arrivé depuis s'ajoute.
export function requestsToHandle(requests, serverPending) {
  const pending = (requests || []).filter(r => r.status === 'pending')
  const arrived = Math.max(0, (Number(serverPending) || 0) - pending.length)
  return pending.filter(r => (r.secretariat_category
    ? !['awaiting_reply', 'awaiting_booking', 'waitlist', 'replied', 'booked', 'archive'].includes(r.secretariat_category)
    : !r.followup_state)).length + (pending.length < 100 ? arrived : 0)
}
