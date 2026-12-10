/**
 * Événement Google Agenda d'une demande confirmée (flux action=requests).
 *
 * Règle métier : la visio de Sébastien se fait par WhatsApp ou FaceTime,
 * JAMAIS par Google Meet. Ce module ne demande donc jamais de visioconférence :
 * les options de synchronisation ne contiennent pas createConference, et la
 * description indique seulement le canal (« Visio — WhatsApp », « Visio —
 * FaceTime » ou « Visio — canal à confirmer »).
 */

import { VIDEO_CHANNELS, VIDEO_CHANNEL_LABELS, visioLabel } from './visioChannel.js'

export { VIDEO_CHANNELS, VIDEO_CHANNEL_LABELS }

export function videoChannelLabel(request) {
  if (request?.requested_modality !== 'video') return null
  return visioLabel(request.video_channel)
}

export function requestLocation(request) {
  if (!request?.address_line1) return null
  return [request.address_line1, request.address_line2, [request.postal_code, request.city].filter(Boolean).join(' ')].map(part => String(part || '').trim()).filter(Boolean).join(', ')
}

// Options complètes pour syncBookingToGoogleCalendar : jamais de Meet.
export function requestCalendarSync({ supabase, practitionerId, booking, request, serviceTitle, finalPrice = null }) {
  const name = `${booking?.customer_first_name} ${booking?.customer_last_name}`
  const visio = videoChannelLabel(request)
  const location = requestLocation(request)
  const description = [
    'MediumIA Rendez-vous', '',
    `Client : ${name}`,
    `Téléphone : ${booking?.customer_phone || 'Non renseigné'}`,
    `Email : ${booking?.customer_email || 'Non renseigné'}`,
    `Prestation : ${serviceTitle || ''}`,
    ...(visio ? [visio] : []),
    ...(location ? [`Adresse : ${location.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}`] : []),
    ...(finalPrice != null ? [`Montant : ${(finalPrice / 100).toFixed(2)} € TTC`] : []),
    `Identifiant MediumIA : ${booking?.id}`,
  ].join('\n')
  return {
    supabase,
    practitionerId,
    bookingId: booking?.id,
    currentGoogleEventId: booking?.google_event_id || null,
    event: {
      title: `${serviceTitle || 'Rendez-vous'} — ${name}`,
      startsAt: booking?.starts_at,
      endsAt: booking?.ends_at,
      timezone: booking?.timezone || 'Europe/Paris',
      location,
      description,
      ...(booking?.customer_message ? { customerMessage: booking.customer_message } : {}),
    },
  }
}

// Bank confirmations concern instant bookings. Reuse the same contact fields
// and video labels as confirmed requests, rather than a second description.
export function bankBookingCalendarSync({ supabase, booking, practitioner, service }) {
  const options = requestCalendarSync({
    supabase,
    practitionerId: booking.practitioner_id,
    booking: { ...booking, timezone: practitioner?.timezone || 'Europe/Paris' },
    request: { requested_modality: booking.modality, video_channel: booking.video_channel },
    serviceTitle: service.title,
  })
  options.event.description = options.event.description.replace('MediumIA Rendez-vous\n\n', 'MediumIA Rendez-vous\n\nVirement validé par le praticien\n')
  return options
}
