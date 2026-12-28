// Changer la séance d'un rendez-vous : mêmes règles et mêmes mots dans le
// Planning et dans l'encaissement. Le serveur reste seul juge.
const EDITABLE = new Set(['mediumia', 'manual'])

export const SERVICE_CHANGE_ERRORS = {
  booking_changed: 'Ce rendez-vous a été modifié entre-temps. Actualisez l’agenda puis réessayez.',
  booking_not_movable: 'Seul un rendez-vous MediumIA confirmé peut changer de prestation.',
  same_service: 'C’est déjà la prestation de ce rendez-vous.',
  service_not_available: 'Cette prestation n’est plus proposée.',
  service_duration_mismatch: 'Cette prestation n’a pas la même durée : le rendez-vous ne peut pas en changer.',
  payment_busy: 'Un paiement PayPal du solde est en cours pour ce rendez-vous. Réessayez une fois le paiement terminé.',
}

// Même durée, prix connu, encore proposée : les seules que le serveur accepte.
export function serviceChoices({ services = [], current, minutes, origin }) {
  if (!EDITABLE.has(origin) || !minutes) return []
  return services.filter(service => service.id !== current && service.is_active !== false
    && Number(service.duration_min) === minutes && Number(service.price_cents) > 0)
}

// Le prix devient celui de la nouvelle séance ; ce qui est déjà réglé reste acquis.
export function afterChange(priceCents, paidCents) {
  const gap = Number(priceCents) - Number(paidCents || 0)
  return { total: Number(priceCents), remaining: Math.max(0, gap), over: Math.max(0, -gap) }
}

export const minutesOf = (start, end) => Math.round((Date.parse(end) - Date.parse(start)) / 60_000) || 0
