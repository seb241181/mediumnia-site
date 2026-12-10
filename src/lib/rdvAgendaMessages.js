const RESCHEDULE_ERROR_MESSAGES = Object.freeze({
  outside_availability: 'Cette heure est en dehors de vos horaires habituels. Vous pouvez choisir « Déplacer quand même ».',
  exception_closed: 'Cette journée est fermée aux rendez-vous. Vous pouvez choisir « Déplacer quand même ».',
  slot_unavailable: 'Un autre rendez-vous, un paiement en cours ou un créneau déjà proposé occupe cette heure. Choisissez-en une autre.',
  booking_busy: 'Ce rendez-vous est déjà en cours de modification. Actualisez l’agenda puis réessayez.',
  hold_busy: 'Ce créneau est temporairement réservé pendant une autre opération. Réessayez dans un instant.',
  offer_busy: '⚠ Ce créneau a déjà été proposé par lien personnel. Choisissez-en un autre.',
  booking_changed: 'Ce rendez-vous a été modifié depuis son affichage. Actualisez l’agenda avant de réessayer.',
  max_per_day: 'Cette journée a déjà son nombre maximum de rendez-vous. Vous pouvez choisir « Déplacer quand même ».',
  daily_limit_reached: 'Cette journée a déjà son nombre maximum de rendez-vous. Vous pouvez choisir « Déplacer quand même ».',
  min_advance: 'Ce créneau est plus proche que votre délai habituel. Vous pouvez choisir « Déplacer quand même » (au moins 30 minutes à l’avance).',
  google_busy: 'Un événement de votre Google Agenda occupe déjà ce créneau. Vous pouvez choisir « Déplacer quand même ».',
  invalid_target_time: 'Cette heure est déjà passée. Choisissez une heure à venir.',
  invalid_target_duration: 'Le rendez-vous dépasserait minuit. Choisissez une heure plus tôt.',
  already_at_target: 'Le rendez-vous est déjà à cette heure-là.',
  booking_not_movable: 'Seul un rendez-vous MediumIA confirmé peut être décalé ici.',
  outside_horizon: 'Cette date est au-delà de votre période de réservation. Vous pouvez choisir « Déplacer quand même ».',
  outside_booking_horizon: 'Cette date sort de votre période de réservation habituelle. Vous pouvez choisir « Déplacer quand même ».',
  google_calendar_unavailable: 'Google Agenda est indisponible. Le déplacement n’a pas été effectué.',
  payment_busy: 'Un paiement est en cours de traitement pour ce rendez-vous. Aucun déplacement n’a été effectué; réessayez plus tard.',
  google_sync_pending: 'La synchronisation Google du déplacement précédent est encore en cours. Actualisez l’agenda avant de réessayer.',
  availability_unavailable: 'Les disponibilités n’ont pas pu être vérifiées. Le déplacement n’a pas été effectué; réessayez plus tard.',
  reschedule_unavailable: 'Le déplacement n’a pas pu être enregistré. Actualisez l’agenda avant de réessayer.',
})

export function rescheduleErrorMessage(code) {
  return typeof code === 'string' && Object.hasOwn(RESCHEDULE_ERROR_MESSAGES, code)
    ? RESCHEDULE_ERROR_MESSAGES[code]
    : 'Le déplacement n’a pas été effectué. Vérifiez les informations et réessayez.'
}
