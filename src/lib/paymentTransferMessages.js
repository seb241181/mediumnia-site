// Messages du bouton « Virement reçu » : ce qui est fait, ou quoi faire ensuite.
const DONE = {
  rdv: 'Rendez-vous créé et confirmé.',
  question: 'Guidance ouverte : elle est dans vos guidances à rédiger.',
  gift: 'Carte cadeau activée et envoyée.',
  chronosphere: 'ChronoSphère ouverte, le lien est envoyé.',
  formation: 'Accès à la formation ouvert.',
  parcours: 'Parcours débloqué en entier.',
  oracle: 'Commande Oracle enregistrée : le coffret est à expédier.',
}

export function transferNotice(source, data = {}) {
  if (data.already) return 'Ce virement est déjà enregistré.'
  const parts = [DONE[source] || 'Commande ouverte.']
  if (['error', 'uncertain', 'not_configured', 'pending'].includes(data.email)) parts.push('L’e-mail de confirmation n’est pas parti : prévenez la personne vous-même.')
  if (data.google === 'failed') parts.push('Vérifiez sa présence dans Google Agenda.')
  if (data.review) parts.push('L’accès Lumïa est à vérifier avant l’expédition.')
  return parts.join(' ')
}

const REFUSED = {
  already_paid: 'Cette personne a déjà réglé autrement. Rien n’a été ouvert en double : remboursez-lui ce virement.',
  paypal_unavailable: 'PayPal ne répond pas, la vérification est impossible. Rien n’a changé, réessayez dans quelques minutes.',
  busy: 'L’ouverture est déjà en cours. Attendez deux minutes puis actualisez.',
  slot_unavailable: 'Ce créneau n’est plus libre. Proposez une autre date, puis créez le rendez-vous depuis l’agenda.',
  daily_limit_reached: 'Cette journée est complète. Proposez une autre date, puis créez le rendez-vous depuis l’agenda.',
  outside_horizon: 'Cette date n’est plus réservable en ligne. Créez le rendez-vous depuis l’agenda.',
  bank_too_close: 'Le rendez-vous est dans moins de 24 h. Créez-le depuis l’agenda après avoir confirmé l’heure avec la personne.',
  payment_in_progress: 'Un paiement PayPal de cette personne est en cours de vérification sur cet horaire. Attendez quelques minutes, puis actualisez.',
  amount_changed: 'Le montant attendu a changé depuis l’envoi du RIB. Rien n’a été ouvert : cette commande est à vérifier.',
  address_required: 'Complétez l’adresse de livraison en France métropolitaine.',
  oracle_closed: 'Les ventes de l’Oracle sont fermées ou le stock est épuisé. Rien n’a été enregistré.',
  oracle_duplicate: 'Une autre commande de la même personne existe déjà depuis moins de 24 heures. Vérifiez avant d’en ouvrir une deuxième.',
  open_interrupted: 'L’ouverture a été interrompue. Cliquez sur « Reprendre l’ouverture » : rien ne sera fait en double.',
  order_unavailable: 'Cette commande ne peut pas être ouverte ici. Actualisez la page.',
}

export const transferError = (code) => REFUSED[code] || 'Opération impossible pour le moment. Rien n’a été ouvert, réessayez.'
