// Fenêtres de la rubrique « Rendez-vous » du secrétariat et leur adresse.

export const SECRETARIAT_WINDOWS = [
  { id: 'demandes', title: 'Rendez-vous', detail: 'Demandes à traiter, réponses, liste d’attente' },
  { id: 'planning', title: 'Planning', detail: 'Agenda, note du jour, décaler un rendez-vous' },
  { id: 'reglements', title: 'Règlements', detail: 'Ce qui reste à encaisser' },
  { id: 'livre', title: 'Livre des comptes', detail: 'Encaissements du mois, export Excel' },
]

const HASH_TO_WINDOW = { '#demandes': 'demandes', '#planning': 'planning', '#reglements': 'reglements', '#encaisser': 'reglements', '#livre': 'livre' }

export function initialSecretariatWindow() {
  if (typeof window === 'undefined') return 'demandes'
  if (new URLSearchParams(window.location.search).get('vue') === 'agenda') return 'planning'
  return HASH_TO_WINDOW[window.location.hash] || 'demandes'
}
