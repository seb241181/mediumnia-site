// Payments and attendance are independent. Never mark a future or cancelled session.
export function isSessionAwaitingConfirmation(booking) {
  return booking?.status === 'confirmed'
    && ['mediumia', 'manual'].includes(booking.source || booking.booking_source)
    && booking.session_outcome === 'pending'
    && Number.isFinite(Date.parse(booking.starts_at))
    && Number.isFinite(Date.parse(booking.ends_at))
}

export function canConfirmStartedSession(booking, now = Date.now()) {
  return isSessionAwaitingConfirmation(booking) && Date.parse(booking.starts_at) <= now
}

export function isCollectionConfirmationCandidate(booking, now = Date.now()) {
  if (!isSessionAwaitingConfirmation(booking)) return false
  const parisDate = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
  return Date.parse(booking.starts_at) <= now
    || parisDate.format(new Date(booking.starts_at)) === parisDate.format(new Date(now))
}
