// Dates proposées par le secrétariat dans une réponse : chaque date est une
// proposition ordinaire (lib/rdvSlotOffers.js), donc retirée du site et
// impossible à proposer à quelqu'un d'autre. Un seul lien les réunit.
// La personne en choisit une : les autres sont libérées. Elle dit non : toutes.

import { createHash, randomUUID } from 'node:crypto'
import process from 'node:process'
import { activeHolds } from './rdvAvailability.js'
import { createSlotOffer, loadOpenOffer, newOfferToken, sameOfferPerson, slotOfferContact, slotOfferUrl } from './rdvSlotOffers.js'

export const MAX_CHOICES = 3
const VALIDITY_HOURS = 72
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN_RE = /^[A-Za-z0-9_-]{32,80}$/
const answer = (status, body) => ({ status, body })
const slotKey = (slot) => `${slot?.date} ${slot?.time}`

const parisSlot = (instant) => {
  const [date, time] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(instant)).split(' ')
  return { date, time }
}

// Le lien porte un seul jeton ; celui de chaque date s'en déduit.
export function choiceToken(groupToken, index) {
  return createHash('sha256').update(`${groupToken}:${index}`).digest('base64url')
}

export function slotChoicesUrl(practitionerSlug, token, env = process.env, source = 'secretariat') {
  return slotOfferUrl(practitionerSlug, token, env).replace('#offre=', `?src=${source}#choix=`)
}

const cancel = (db, practitionerId, id) => db.rpc('cancel_slot_offer', { p_offer_id: id, p_practitioner_id: practitionerId })

// Libère des places. « Paiement en cours » : la place n'est pas touchée.
async function releaseAll(db, practitionerId, ids) {
  let released = 0
  let paying = false
  for (const id of ids) {
    const { data, error } = await cancel(db, practitionerId, id)
    if (error) throw new Error('release_failed')
    if (data?.ok) released += 1
    else if (data?.error === 'offer_payment_in_progress') paying = true
  }
  return { released, paying }
}

async function openOffersOf(db, practitionerId, column, value) {
  const { data, error } = await db.from('booking_slot_offers').select('id, starts_at')
    .eq('practitioner_id', practitionerId).eq(column, value).eq('status', 'open')
  if (error) throw new Error('offers_unavailable')
  return data || []
}

async function slotBeingPaid(db, practitionerId, offer, now) {
  const { data, error } = await db.from('rdv_booking_holds').select('status, expires_at')
    .eq('practitioner_id', practitionerId)
    .in('status', ['payment_pending', 'payment_capturing', 'payment_captured'])
    .lt('starts_at', offer.ends_at).gt('ends_at', offer.starts_at)
  if (error) throw new Error('slot_check_failed')
  return activeHolds(data, now).length > 0
}

// La personne à qui l'on propose : une demande du secrétariat (request_id), ou
// quelqu'un qui sort de séance (booking_id).
async function findPerson(db, practitionerId, { requestId, bookingId }) {
  const { data } = await db.from(bookingId ? 'bookings' : 'booking_requests')
    .select(bookingId ? 'id, service_id, status, customer_first_name, customer_phone, customer_email' : 'id, customer_first_name, customer_phone, customer_email')
    .eq('id', bookingId || requestId).eq('practitioner_id', practitionerId).maybeSingle()
  return data && data.status !== 'cancelled' ? data : null
}

// Dates déjà gardées « pour la suite » : même téléphone ou même e-mail, hors
// demandes du secrétariat.
async function nextSessionOffers(db, practitionerId, person) {
  const { data, error } = await db.from('booking_slot_offers')
    .select('id, starts_at, group_id, request_id, customer_phone, customer_email')
    .eq('practitioner_id', practitionerId).eq('status', 'open')
  if (error) throw new Error('offers_unavailable')
  return (data || []).filter((o) => o.group_id && !o.request_id && sameOfferPerson(o, person))
}

// « Proposer la suite » : à qui, quelle séance, et ce qui est déjà prévu.
export async function getNextSessionContext({ db, userId, practitionerId, bookingId, now = new Date() }) {
  if (!UUID_RE.test(String(bookingId || ''))) return answer(400, { error: 'invalid_offer' })
  const { data: owner } = await db.from('booking_practitioners').select('id').eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (!owner) return answer(403, { error: 'forbidden' })
  const person = await findPerson(db, practitionerId, { bookingId })
  if (!person) return answer(404, { error: 'booking_not_found' })
  try {
    const [offers, service, next] = await Promise.all([
      nextSessionOffers(db, practitionerId, person),
      db.from('booking_services').select('slug').eq('id', person.service_id).maybeSingle(),
      db.from('bookings').select('starts_at, customer_phone, customer_email').eq('practitioner_id', practitionerId).eq('status', 'confirmed').gt('starts_at', now.toISOString()),
    ])
    if (next.error) throw new Error('offers_unavailable')
    return answer(200, {
      first_name: person.customer_first_name || null,
      phone: person.customer_phone || null,
      email: person.customer_email || null,
      service_slug: service.data?.slug || null,
      next_booking_at: next.data.filter((b) => sameOfferPerson(b, person)).map((b) => b.starts_at).sort()[0] || null,
      held: offers.filter((o) => new Date(o.starts_at) > now).map((o) => parisSlot(o.starts_at)),
    })
  } catch { return answer(503, { error: 'offers_unavailable' }) }
}

export async function createSlotChoices({ db, userId, input, now = new Date(), env = process.env, fetchImpl = fetch }) {
  const practitionerId = String(input?.practitioner_id || '')
  const bookingId = String(input?.booking_id || '')
  const requestId = bookingId ? '' : String(input?.request_id || '')
  const slots = Array.isArray(input?.slots) ? input.slots : []
  const keys = new Set(slots.map(slotKey))
  if (!UUID_RE.test(bookingId || requestId) || !slots.length || slots.length > MAX_CHOICES || keys.size !== slots.length) return answer(400, { error: 'invalid_offer' })

  const { data: owner } = await db.from('booking_practitioners').select('id, slug').eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (!owner) return answer(403, { error: 'forbidden' })
  const request = await findPerson(db, practitionerId, { requestId, bookingId })
  if (!request) return answer(404, { error: bookingId ? 'booking_not_found' : 'request_not_found' })
  // Un numéro ou un e-mail mal enregistré ne doit pas bloquer la réponse, mais
  // il en faut un : c'est ce qui dit « c'est la même personne ».
  const phone = slotOfferContact({ customer_phone: request.customer_phone })
  const email = slotOfferContact({ customer_email: request.customer_email })
  const contact = { customer_phone: phone.customer_phone || '', customer_email: email.customer_email || '' }
  if (!contact.customer_phone && !contact.customer_email) return answer(400, { error: 'contact_required' })

  let previous
  try { previous = bookingId ? await nextSessionOffers(db, practitionerId, contact) : await openOffersOf(db, practitionerId, 'request_id', requestId) } catch { return answer(503, { error: 'offers_unavailable' }) }

  const groupToken = newOfferToken()
  const group = { group_id: randomUUID(), request_id: requestId || null, service_flexible: input?.service_flexible === true }
  const made = []
  const undo = async (status, body) => {
    try { await releaseAll(db, practitionerId, made.map((o) => o.id)) } catch { /* la liste « Place gardée » permet de libérer */ }
    return answer(status, body)
  }
  // Dates déjà gardées pour cette personne en dernier : si une nouvelle date
  // échoue, son lien précédent n'a pas été touché.
  const already = new Set(previous.map((o) => slotKey(parisSlot(o.starts_at))))
  const order = [...slots.entries()].sort(([, a], [, b]) => already.has(slotKey(a)) - already.has(slotKey(b)))
  for (const [index, slot] of order) {
    const result = await createSlotOffer({
      db, userId, now, env, fetchImpl, link: { ...group, token: choiceToken(groupToken, index) },
      input: { practitioner_id: practitionerId, service_id: input?.service_id, date: slot.date, time: slot.time, validity_hours: VALIDITY_HOURS, customer_first_name: request.customer_first_name || '', ...contact },
    })
    if (result.status !== 201) return undo(result.status, { ...result.body, date: slot.date, time: slot.time })
    made.push(result.body.offer)
    try {
      if (await slotBeingPaid(db, practitionerId, result.body.offer, now)) return undo(409, { error: 'slot_being_paid', date: slot.date, time: slot.time })
    } catch { return undo(503, { error: 'slot_check_failed' }) }
  }

  // Une nouvelle proposition remplace la précédente faite à la même personne.
  try {
    const { paying } = await releaseAll(db, practitionerId, previous.map((o) => o.id))
    if (paying) return undo(409, { error: 'offer_payment_in_progress' })
  } catch { return undo(503, { error: 'offers_unavailable' }) }

  return answer(201, {
    group_id: group.group_id,
    url: slotChoicesUrl(owner.slug, groupToken, env, bookingId ? 'suite' : 'secretariat'),
    expires_at: made.map((o) => o.expires_at).sort()[0],
    slots: slots.map(({ date, time }) => ({ date, time })),
  })
}

// « A dit non » : toutes les places retenues pour cette demande ou ce lien.
export async function releaseSlotChoices({ db, userId, input }) {
  const practitionerId = String(input?.practitioner_id || '')
  const column = UUID_RE.test(String(input?.request_id || '')) ? 'request_id' : 'group_id'
  const value = String(input?.[column] || '')
  if (!UUID_RE.test(value)) return answer(400, { error: 'invalid_offer' })
  const { data: owner } = await db.from('booking_practitioners').select('id').eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (!owner) return answer(403, { error: 'forbidden' })
  try {
    const { released, paying } = await releaseAll(db, practitionerId, (await openOffersOf(db, practitionerId, column, value)).map((o) => o.id))
    return paying ? answer(409, { error: 'offer_payment_in_progress', released }) : answer(200, { ok: true, released })
  } catch { return answer(503, { error: 'offers_unavailable' }) }
}

// ── Page publique ─────────────────────────────────────────────────────────

async function loadChoices(db, groupToken, now) {
  if (!TOKEN_RE.test(String(groupToken || ''))) return { open: [], errors: ['offer_invalid'] }
  const tokens = Array.from({ length: MAX_CHOICES }, (_, i) => choiceToken(groupToken, i))
  const found = await Promise.all(tokens.map((token) => loadOpenOffer(db, token, now)))
  return {
    open: found.flatMap((f, i) => (f.offer ? [{ ...f.offer, token: tokens[i] }] : [])),
    errors: found.map((f) => f.error).filter(Boolean),
  }
}

export async function getPublicSlotChoices({ db, token, practitionerSlug, now = new Date() }) {
  const { open, errors } = await loadChoices(db, token, now)
  const error = ['offer_used', !open.length && 'offer_expired', !open.length && 'offer_cancelled'].find((code) => code && errors.includes(code))
  if (error) return answer(410, { error })
  if (!open.length) return answer(404, { error: 'offer_invalid' })
  const [{ data: practitioner }, { data: service }] = await Promise.all([
    db.from('booking_practitioners').select('id, slug').eq('id', open[0].practitioner_id).maybeSingle(),
    db.from('booking_services').select('slug, duration_min').eq('id', open[0].service_id).maybeSingle(),
  ])
  if (!practitioner || practitioner.slug !== practitionerSlug || !service) return answer(404, { error: 'offer_invalid' })
  return answer(200, {
    service_slug: open[0].service_flexible ? null : service.slug,
    duration_min: service.duration_min,
    first_name: open[0].customer_first_name || null,
    choices: open.map((o) => ({ ...parisSlot(o.starts_at), starts_at: o.starts_at, expires_at: o.expires_at, token: o.token }))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
  })
}

// La personne dit elle-même qu'aucune date ne lui convient.
export async function declineSlotChoices({ db, token, practitionerSlug, now = new Date() }) {
  const { open, errors } = await loadChoices(db, token, now)
  if (!open.length) return answer(errors.includes('offer_cancelled') ? 200 : 410, errors.includes('offer_cancelled') ? { ok: true } : { error: errors[0] })
  const { data: practitioner } = await db.from('booking_practitioners').select('id, slug').eq('id', open[0].practitioner_id).maybeSingle()
  if (practitioner?.slug !== practitionerSlug) return answer(404, { error: 'offer_invalid' })
  try {
    const { paying } = await releaseAll(db, practitioner.id, open.map((o) => o.id))
    return paying ? answer(409, { error: 'offer_payment_in_progress' }) : answer(200, { ok: true })
  } catch { return answer(503, { error: 'offers_unavailable' }) }
}
