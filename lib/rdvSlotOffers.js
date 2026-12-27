// Rendez-vous d'urgence : le praticien propose un créneau précis à une
// personne par un lien personnel. La personne réserve ce créneau et règle
// l'acompte (ou la séance) comme sur la page publique.
//
// - Le lien porte un jeton aléatoire ; seule son empreinte SHA-256 est en base.
// - Le créneau proposé peut être hors des disponibilités, un jour de fermeture
//   ou plus tôt que le délai minimum : c'est le praticien qui l'a choisi.
// - Google Agenda est vérifié à la création du lien puis au paiement : seuls
//   les événements dont le titre COMMENCE par « Urgence » (créneaux que le
//   praticien réserve aux urgences) sont ignorés ; tout autre événement bloque.
// - Le chevauchement avec un autre rendez-vous reste refusé (création du lien,
//   puis par la base au paiement).
// - Un créneau proposé ne peut pas l'être à quelqu'un d'autre tant que la
//   personne n'a pas dit non (offre annulée par le praticien), même si son lien
//   a expiré. Il est aussi fermé à la réservation publique.
// - Annuler un lien bloque aussi un paiement déjà commencé : l'offre est
//   rattachée à la réservation temporaire et revérifiée avant la capture PayPal.

import { createHash, randomBytes } from 'node:crypto'
import process from 'node:process'
import { decrypt, encrypt, parisUTCOffsetMs, refreshGoogleToken } from './googleOAuth.js'
import { activeHolds } from './rdvAvailability.js'

export const OFFER_VALIDITY_HOURS = [2, 6, 24, 48, 72]
const TOKEN_RE = /^[A-Za-z0-9_-]{32,80}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^\d{2}:\d{2}$/
const URGENCE_RE = /^\s*urgence\b/i

export function slotOfferContact(input = {}) {
  const rawPhone = input.customer_phone == null ? '' : String(input.customer_phone).trim()
  const phone = rawPhone.replace(/^\+33\s*\(0\)/, '+33').replace(/[\s().-]/g, '')
  const email = input.customer_email == null ? '' : String(input.customer_email).trim().toLowerCase()
  if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) return { error: 'invalid_contact_phone' }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { error: 'invalid_contact_email' }
  return { customer_phone: phone || null, customer_email: email || null }
}

export function hashOfferToken(token) {
  return createHash('sha256').update(String(token)).digest('hex')
}

export function newOfferToken() {
  return randomBytes(24).toString('base64url')
}

// Même conversion que le paiement des arrhes (offsetMs = UTC − heure de Paris).
function parisTimeToUTC(dateStr, timeStr, offsetMs) {
  const [hours, minutes] = timeStr.split(':').map(Number)
  const midnight = new Date(`${dateStr}T00:00:00Z`).getTime() + offsetMs
  return new Date(midnight + hours * 3_600_000 + minutes * 60_000)
}

function parisParts(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)
  const get = (type) => parts.find((p) => p.type === type)?.value
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

export function slotOfferUrl(practitionerSlug, token, env = process.env) {
  let base = env.BOOKING_PUBLIC_URL?.trim().replace(/\/$/, '')
  if (env.VERCEL_ENV === 'preview') {
    const previewHost = env.VERCEL_BRANCH_URL || env.VERCEL_URL
    if (previewHost) base = `https://${previewHost}`
  }
  if (!base) base = 'https://mediumia.fr'
  // Le fragment n'est envoyé ni au serveur ni dans le Referer.
  return `${base}/rdv/${encodeURIComponent(practitionerSlug)}#offre=${encodeURIComponent(token)}`
}

// ── Un créneau proposé est gardé jusqu'au refus ───────────────────────────

// Propositions sans réponse qui touchent [fromMs, toMs[. L'expiration du lien ne
// compte pas : elle empêche de payer, elle ne vaut pas un refus.
export async function pendingOffers({ supabase, practitionerId, fromMs, toMs, now = new Date() }) {
  const { data, error } = await supabase
    .from('booking_slot_offers')
    .select('id, starts_at, ends_at, status, customer_first_name, customer_phone, customer_email')
    .eq('practitioner_id', practitionerId)
    .eq('status', 'open')
    .gt('starts_at', now.toISOString())
    .lt('starts_at', new Date(toMs).toISOString())
    .gt('ends_at', new Date(fromMs).toISOString())
  if (error) throw new Error('slot_check_failed')
  return data || []
}

const phoneTail = (value) => String(value || '').replace(/\D/g, '').slice(-9)

// Même personne = même téléphone ou même e-mail. Un prénom seul ne suffit pas.
export function sameOfferPerson(offer, contact) {
  const phone = phoneTail(contact?.customer_phone)
  const email = String(contact?.customer_email || '').trim().toLowerCase()
  return (phone.length === 9 && phoneTail(offer?.customer_phone) === phone)
    || (!!email && String(offer?.customer_email || '').trim().toLowerCase() === email)
}

// Réservation publique : refuse un créneau proposé à quelqu'un (marges comprises,
// comme entre deux rendez-vous). Le lien personnel ne passe pas par ici.
export async function assertSlotNotOffered({ supabase, practitioner, startsAt, endsAt, now = new Date() }) {
  const margin = ((practitioner.buffer_before_min ?? 0) + (practitioner.buffer_after_min ?? 0)) * 60_000
  const offers = await pendingOffers({ supabase, practitionerId: practitioner.id, fromMs: startsAt.getTime() - margin, toMs: endsAt.getTime() + margin, now })
  if (offers.length) throw new Error('slot_unavailable')
}

// ── Espace praticien ──────────────────────────────────────────────────────

async function ownsPractitioner(db, userId, practitionerId) {
  const { data } = await db
    .from('booking_practitioners')
    .select('id, slug, buffer_before_min, buffer_after_min, max_per_day')
    .eq('id', practitionerId)
    .eq('owner_id', userId)
    .maybeSingle()
  return data || null
}

// link : proposition de plusieurs dates (lib/rdvSlotChoices.js), qui fournit le
// jeton et le rattachement à la demande.
export async function createSlotOffer({ db, userId, input, link = null, now = new Date(), env = process.env, fetchImpl = fetch }) {
  const practitionerId = String(input?.practitioner_id || '')
  const serviceId = String(input?.service_id || '')
  const date = String(input?.date || '')
  const time = String(input?.time || '')
  const validityHours = Number(input?.validity_hours || 24)
  const firstName = typeof input?.customer_first_name === 'string' ? input.customer_first_name.trim().slice(0, 80) : ''
  const contact = slotOfferContact(input)
  if (contact.error) return { status: 400, body: { error: contact.error } }
  if (!practitionerId || !serviceId || !DATE_RE.test(date) || !TIME_RE.test(time)) return { status: 400, body: { error: 'invalid_offer' } }
  if (!OFFER_VALIDITY_HOURS.includes(validityHours)) return { status: 400, body: { error: 'invalid_validity' } }

  const practitioner = await ownsPractitioner(db, userId, practitionerId)
  if (!practitioner) return { status: 403, body: { error: 'forbidden' } }

  const { data: service } = await db
    .from('booking_services')
    .select('id, title, duration_min, booking_mode, reservation_payment_kind, reservation_payment_cents, is_active')
    .eq('id', serviceId)
    .eq('practitioner_id', practitionerId)
    .maybeSingle()
  if (!service?.is_active || service.booking_mode !== 'instant') return { status: 400, body: { error: 'service_not_bookable' } }
  if (service.reservation_payment_kind !== 'arrhes' || !(Number(service.reservation_payment_cents) > 0)) {
    return { status: 400, body: { error: 'service_without_deposit' } }
  }

  const startsAt = parisTimeToUTC(date, time, parisUTCOffsetMs(date))
  if (startsAt.getTime() <= now.getTime() + 30 * 60_000) return { status: 400, body: { error: 'slot_in_past' } }
  const endsAt = new Date(startsAt.getTime() + service.duration_min * 60_000)
  // Le créneau doit être libre dès maintenant : on n'envoie pas un lien voué à échouer.
  try {
    await checkOfferCalendar({ supabase: db, practitioner, startsAt, endsAt, fetchImpl })
    await checkNoBookingOverlap({ supabase: db, practitionerId, startsAt, endsAt })
  } catch (error) {
    const code = error?.message || 'slot_unavailable'
    return { status: code === 'google_calendar_unavailable' ? 503 : 409, body: { error: code === 'slot_unavailable' ? 'slot_busy' : code } }
  }

  // Maximum de rendez-vous par jour : la base l'applique au paiement, y compris
  // pour un lien personnel. Un lien sur une journée complète serait refusé au
  // client (cas du 29/11/2026) : on prévient le praticien dès la création.
  if (practitioner.max_per_day != null) {
    let used
    try { used = await dayCapacityUsed({ supabase: db, practitionerId, startsAt, now }) } catch { return { status: 503, body: { error: 'slot_check_failed' } } }
    if (used >= practitioner.max_per_day) {
      return { status: 409, body: { error: 'daily_limit_reached', max_per_day: practitioner.max_per_day, used } }
    }
  }

  // Déjà proposé à quelqu'un d'autre qui n'a pas dit non : pas de deuxième lien.
  // Pour la même personne, le nouveau lien remplacera l'ancien.
  const range = { supabase: db, practitionerId, fromMs: startsAt.getTime(), toMs: endsAt.getTime(), now }
  const alreadyOffered = (other) => ({ status: 409, body: { error: 'slot_already_offered', offered_to: other.customer_first_name || null, starts_at: other.starts_at } })
  let replaced
  try { replaced = await pendingOffers(range) } catch { return { status: 503, body: { error: 'slot_check_failed' } } }
  const other = replaced.find((o) => !sameOfferPerson(o, contact))
  if (other) return alreadyOffered(other)

  // Le lien expire à la fin de sa validité, et au plus tard 15 minutes avant le
  // rendez-vous (le temps de payer).
  const expiresAt = new Date(Math.min(now.getTime() + validityHours * 3_600_000, startsAt.getTime() - 15 * 60_000))

  const token = link?.token || newOfferToken()
  const { data: offer, error } = await db
    .from('booking_slot_offers')
    .insert({
      practitioner_id: practitionerId,
      service_id: serviceId,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      token_hash: hashOfferToken(token),
      customer_first_name: firstName || null,
      ...contact,
      expires_at: expiresAt.toISOString(),
      created_by: userId,
      ...(link ? { group_id: link.group_id, request_id: link.request_id, service_flexible: link.service_flexible } : {}),
    })
    .select('id, starts_at, ends_at, expires_at, customer_first_name, customer_phone, customer_email, status')
    .single()
  if (error || !offer) return { status: 500, body: { error: 'offer_create_failed' } }

  // Deux propositions créées au même instant : on revérifie après écriture, et
  // on retire la nôtre au moindre doute (jamais deux liens pour un créneau).
  const known = new Set([offer.id, ...replaced.map((o) => o.id)])
  const cancelOffer = (id) => db.rpc('cancel_slot_offer', { p_offer_id: id, p_practitioner_id: practitionerId })
  try {
    const rival = (await pendingOffers(range)).find((o) => !known.has(o.id))
    if (rival) {
      await cancelOffer(offer.id)
      return alreadyOffered(rival)
    }
    for (const old of replaced) {
      const { data, error: cancelError } = await cancelOffer(old.id)
      if (cancelError) throw new Error('slot_check_failed')
      if (!data?.ok && data?.error !== 'offer_not_open') {
        await cancelOffer(offer.id)
        return { status: 409, body: { error: data?.error || 'offer_cancel_failed' } }
      }
    }
  } catch {
    await cancelOffer(offer.id)
    return { status: 503, body: { error: 'slot_check_failed' } }
  }

  return { status: 201, body: { offer: { ...offer, service_title: service.title }, url: slotOfferUrl(practitioner.slug, token, env) } }
}

export async function listSlotOffers({ db, userId, practitionerId, now = new Date() }) {
  if (!(await ownsPractitioner(db, userId, practitionerId))) return { status: 403, body: { error: 'forbidden' } }
  const { data, error } = await db
    .from('booking_slot_offers')
    .select('id, service_id, starts_at, ends_at, expires_at, status, customer_first_name, customer_phone, customer_email, used_booking_id, created_at, request_id')
    .eq('practitioner_id', practitionerId)
    .gte('starts_at', new Date(now.getTime() - 7 * 86_400_000).toISOString())
    .order('starts_at', { ascending: true })
    .limit(200)
  if (error) return { status: 500, body: { error: 'offers_unavailable' } }
  // « blocking » : la place est gardée pour cette personne jusqu'à son refus.
  const offers = (data || []).map((o) => ({ ...o, blocking: o.status === 'open' && new Date(o.starts_at) > now, status: o.status === 'open' && new Date(o.expires_at) <= now ? 'expired' : o.status }))
  return { status: 200, body: { offers } }
}

// Update contact information without touching the personal booking link,
// the expiry date, the calendar slot or a payment in progress.
// Only the authenticated owner can make this change.
export async function updateSlotOfferContact({ db, userId, input }) {
  const offerId = String(input?.id || '')
  const practitionerId = String(input?.practitioner_id || '')
  if (!offerId || !(await ownsPractitioner(db, userId, practitionerId))) return { status: 403, body: { error: 'forbidden' } }
  const contact = slotOfferContact(input)
  if (contact.error) return { status: 400, body: { error: contact.error } }
  const { data: offer, error } = await db.from('booking_slot_offers')
    .update(contact)
    .eq('id', offerId)
    .eq('practitioner_id', practitionerId)
    .select('id, customer_phone, customer_email')
    .maybeSingle()
  if (error) return { status: 500, body: { error: 'offer_contact_update_failed' } }
  if (!offer) return { status: 404, body: { error: 'offer_not_found' } }
  return { status: 200, body: { ok: true, offer } }
}

export async function cancelSlotOffer({ db, userId, input }) {
  const offerId = String(input?.id || '')
  const practitionerId = String(input?.practitioner_id || '')
  if (!offerId || !(await ownsPractitioner(db, userId, practitionerId))) return { status: 403, body: { error: 'forbidden' } }
  // Une seule transaction en base (cancel_slot_offer) : si la capture PayPal a
  // déjà réclamé le paiement, l'annulation répond « trop tard » ; sinon plus
  // aucune capture n'est possible.
  const { data, error } = await db.rpc('cancel_slot_offer', { p_offer_id: offerId, p_practitioner_id: practitionerId })
  if (error) return { status: 500, body: { error: 'offer_cancel_failed' } }
  if (!data?.ok) return { status: data?.error === 'offer_not_found' ? 404 : 409, body: { error: data?.error || 'offer_cancel_failed' } }
  return { status: 200, body: { ok: true } }
}

// ── Page publique ─────────────────────────────────────────────────────────

export async function loadOpenOffer(db, token, now = new Date()) {
  if (!TOKEN_RE.test(String(token || ''))) return { error: 'offer_invalid' }
  const { data: offer } = await db
    .from('booking_slot_offers')
    .select('id, practitioner_id, service_id, starts_at, ends_at, expires_at, status, customer_first_name, service_flexible')
    .eq('token_hash', hashOfferToken(token))
    .maybeSingle()
  if (!offer) return { error: 'offer_invalid' }
  if (offer.status === 'used') return { error: 'offer_used' }
  if (offer.status !== 'open') return { error: 'offer_cancelled' }
  if (new Date(offer.expires_at) <= now || new Date(offer.starts_at) <= now) return { error: 'offer_expired' }
  return { offer }
}

export async function getPublicSlotOffer({ db, token, practitionerSlug, now = new Date() }) {
  const found = await loadOpenOffer(db, token, now)
  if (found.error) return { status: found.error === 'offer_invalid' ? 404 : 410, body: { error: found.error } }
  const { offer } = found
  const [{ data: practitioner }, { data: service }] = await Promise.all([
    db.from('booking_practitioners').select('id, slug').eq('id', offer.practitioner_id).maybeSingle(),
    db.from('booking_services').select('slug').eq('id', offer.service_id).maybeSingle(),
  ])
  if (!practitioner || practitioner.slug !== practitionerSlug || !service) return { status: 404, body: { error: 'offer_invalid' } }
  const local = parisParts(new Date(offer.starts_at))
  return {
    status: 200,
    body: {
      service_slug: service.slug,
      date: local.date,
      time: local.time,
      starts_at: offer.starts_at,
      expires_at: offer.expires_at,
      first_name: offer.customer_first_name || null,
    },
  }
}

// ── Validation au moment du paiement ─────────────────────────────────────

// Jeton d'accès Google du praticien (renouvelé si besoin : actualisation
// technique uniquement, jamais d'écriture dans l'agenda). Partagé avec
// lib/rdvAvailability.js.
export async function googleAccessToken(supabase, practitionerId) {
  const { data: connection } = await supabase
    .from('booking_calendar_connections')
    .select('access_token_enc, refresh_token_enc, token_expiry, google_calendar_id')
    .eq('practitioner_id', practitionerId)
    .eq('is_active', true)
    .single()
  if (!connection?.google_calendar_id || connection.google_calendar_id === 'primary') throw new Error('google_calendar_unavailable')
  try {
    if (Date.now() > new Date(connection.token_expiry).getTime() - 60_000) {
      const refreshed = await refreshGoogleToken(connection.refresh_token_enc)
      await supabase.from('booking_calendar_connections').update({
        access_token_enc: encrypt(refreshed.access_token),
        token_expiry: refreshed.expires_at,
        updated_at: new Date().toISOString(),
      }).eq('practitioner_id', practitionerId)
      return { accessToken: refreshed.access_token, calendarId: connection.google_calendar_id }
    }
    return { accessToken: decrypt(connection.access_token_enc), calendarId: connection.google_calendar_id }
  } catch {
    throw new Error('google_calendar_unavailable')
  }
}

// Un événement bloque le créneau sauf s'il est marqué « Urgence » (ou libre /
// annulé dans Google).
export function blockingEvents(events) {
  return (events || []).filter((event) => event?.status !== 'cancelled'
    && event?.transparency !== 'transparent'
    && !URGENCE_RE.test(String(event?.summary || '')))
}

export async function checkOfferCalendar({ supabase, practitioner, startsAt, endsAt, fetchImpl = fetch }) {
  const { accessToken, calendarId } = await googleAccessToken(supabase, practitioner.id)
  const beforeMs = (practitioner.buffer_before_min ?? 0) * 60_000
  const afterMs = (practitioner.buffer_after_min ?? 0) * 60_000
  let body
  try {
    const params = new URLSearchParams({
      timeMin: new Date(startsAt.getTime() - beforeMs).toISOString(),
      timeMax: new Date(endsAt.getTime() + afterMs).toISOString(),
      singleEvents: 'true',
      maxResults: '50',
      fields: 'items(status,transparency,summary)',
    })
    const response = await fetchImpl(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!response.ok) throw new Error('events_failed')
    body = await response.json()
  } catch {
    throw new Error('google_calendar_unavailable')
  }
  if (blockingEvents(body?.items).length > 0) throw new Error('slot_unavailable')
}

// Jour de Paris (AAAA-MM-JJ) d'un instant.
export function parisDateOf(instant) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant))
}

// Places prises dans la journée de Paris du créneau : rendez-vous confirmés +
// réservations en cours de paiement. Même décompte que la base au paiement.
export async function dayCapacityUsed({ supabase, practitionerId, startsAt, now = new Date() }) {
  const date = parisDateOf(startsAt)
  const dayStart = new Date(new Date(date + 'T00:00:00Z').getTime() + parisUTCOffsetMs(date))
  const dayEnd = new Date(dayStart.getTime() + 86_400_000)
  const [bookings, holds] = await Promise.all([
    supabase.from('bookings').select('id').eq('practitioner_id', practitionerId).eq('status', 'confirmed')
      .gte('starts_at', dayStart.toISOString()).lt('starts_at', dayEnd.toISOString()),
    supabase.from('rdv_booking_holds').select('status, expires_at').eq('practitioner_id', practitionerId)
      .in('status', ['payment_pending', 'payment_capturing', 'payment_captured'])
      .gte('starts_at', dayStart.toISOString()).lt('starts_at', dayEnd.toISOString()),
  ])
  if (bookings.error || holds.error) throw new Error('slot_check_failed')
  return (bookings.data?.length || 0) + activeHolds(holds.data, now).length
}

export async function checkNoBookingOverlap({ supabase, practitionerId, startsAt, endsAt }) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id')
    .eq('practitioner_id', practitionerId)
    .eq('status', 'confirmed')
    .lt('starts_at', endsAt.toISOString())
    .gt('ends_at', startsAt.toISOString())
    .limit(1)
  if (error) throw new Error('slot_check_failed')
  if (data?.length) throw new Error('slot_booked')
}

export async function validateOfferSlot({ supabase, practitioner, service, date, time, token, fetchImpl = fetch }) {
  if (!practitioner.is_active) throw new Error('booking_unavailable')
  const found = await loadOpenOffer(supabase, token)
  if (found.error) throw new Error(found.error)
  const { offer } = found
  const offsetMs = parisUTCOffsetMs(date)
  const startsAt = parisTimeToUTC(date, time, offsetMs)
  const endsAt = new Date(startsAt.getTime() + service.duration_min * 60_000)
  // Séance laissée au choix de la personne : toute séance payable en ligne de
  // même durée, sur le créneau retenu et lui seul.
  const sameService = offer.service_id === service.id
    || (offer.service_flexible === true && service.booking_mode === 'instant' && endsAt.getTime() === new Date(offer.ends_at).getTime())
  if (offer.practitioner_id !== practitioner.id || !sameService
    || new Date(offer.starts_at).getTime() !== startsAt.getTime()) throw new Error('offer_invalid')
  await checkOfferCalendar({ supabase, practitioner, startsAt, endsAt, fetchImpl })
  return { startsAt, endsAt, offerId: offer.id }
}

// La réservation temporaire garde la trace du lien : annuler le lien bloque
// alors aussi un paiement déjà commencé.
export async function attachOfferToHold(supabase, holdId, offerId) {
  const { error } = await supabase
    .from('rdv_booking_holds')
    .update({ slot_offer_id: offerId })
    .eq('id', holdId)
  if (error) throw new Error('offer_attach_failed')
}

// Avant la capture PayPal : si le lien n'est plus valable (annulé, utilisé,
// expiré ou rendez-vous commencé), la base expire la réservation temporaire
// et le paiement (release_slot_offer_hold) et on renvoie le motif. La même
// règle est garantie dans la transaction de claim_rdv_deposit_capture par le
// déclencheur guard_slot_offer_capture.
export async function offerBlocksCapture(supabase, orderId) {
  const { data, error } = await supabase.rpc('release_slot_offer_hold', { p_paypal_order_id: orderId })
  if (error) return null
  return data?.released ? (data.error || 'offer_cancelled') : null
}

const CLAIM_OFFER_ERRORS = {
  slot_offer_cancelled: 'offer_cancelled',
  slot_offer_used: 'offer_used',
  slot_offer_expired: 'offer_expired',
}

// Erreur levée par le déclencheur pendant claim_rdv_deposit_capture.
export function offerErrorFromClaim(claimError) {
  const match = String(claimError?.message || '').match(/slot_offer_(cancelled|used|expired)/)
  return match ? CLAIM_OFFER_ERRORS[match[0]] : null
}

// Après la conversion en rendez-vous : le lien ne sert plus.
export async function markOfferUsed(supabase, booking) {
  if (!booking?.id) return
  const { data: hold } = await supabase
    .from('rdv_booking_holds')
    .select('slot_offer_id')
    .eq('converted_booking_id', booking.id)
    .maybeSingle()
  if (!hold?.slot_offer_id) return
  await supabase
    .from('booking_slot_offers')
    .update({ status: 'used', used_booking_id: booking.id })
    .eq('id', hold.slot_offer_id)
    .in('status', ['open', 'cancelled'])
  // Dates proposées ensemble : une est réservée, les autres redeviennent libres.
  // Un échec ici ne touche pas au rendez-vous ; la place reste visible du secrétariat.
  try {
    const { data: used } = await supabase.from('booking_slot_offers').select('group_id, practitioner_id').eq('id', hold.slot_offer_id).maybeSingle()
    if (!used?.group_id) return
    const { data: others } = await supabase.from('booking_slot_offers').select('id').eq('group_id', used.group_id).eq('status', 'open')
    for (const other of others || []) await supabase.rpc('cancel_slot_offer', { p_offer_id: other.id, p_practitioner_id: used.practitioner_id })
  } catch { /* libération possible à la main */ }
}
