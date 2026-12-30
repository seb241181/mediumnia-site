/**
 * Ticket 347 : liste unifiée des rendez-vous à encaisser.
 *
 *   GET  /api/rdv-admin?action=collection-list&practitioner_id=X
 *   GET  …&older_than=<ISO>   trois mois plus anciens de Google Agenda
 *   POST /api/rdv-admin?action=collection-list   { op: 'pay' | 'decide', … }
 *
 * Sources : réservations MediumIA (toutes, sans limite d'ancienneté), agenda
 * Google connecté (événements non rattachés à une réservation, dont ceux que
 * Reservio y dépose) et registre rdv_financial_entries, seule source des
 * montants encaissés. Lecture seule de Google : aucun événement n'est modifié.
 *
 * Une source en panne n'est jamais lue comme « rien à encaisser » :
 *  - registre ou réservations illisibles → erreur, aucune liste ;
 *  - Google illisible → liste MediumIA seule, `complete: false`.
 */
import process from 'node:process'
import { listAgendaGoogleEvents } from './googleCalendarEvents.js'
import { syncBookingPaymentDescription } from './rdvPaymentCalendarProjection.js'
import { readIdPages } from './rdvDayPayments.js'
import { canConfirmStartedSession, isCollectionConfirmationCandidate } from './rdvSessionConfirmation.js'
import { recordChequeForEntry } from './rdvChequeDeposits.js'
import { eventBookingId, namesOverlap, readCollectionEvent } from './rdvCollectionEvents.js'

export const EVENT_PREFIX = 'google-calendar:'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EVENT_KEY_RE = /^[A-Za-z0-9_-]{5,1024}$/
const CLOSED = new Set(['offered', 'not_done', 'not_appointment', 'settled_elsewhere'])
const DECISIONS = new Set(['open', 'appointment', 'offered', 'not_done', 'not_appointment', 'settled_elsewhere', 'link', 'unlink'])
const METHODS = new Set(['cash', 'check', 'card', 'transfer', 'other'])
const DAY = 86_400_000
const WINDOW_DAYS = 92
const FUTURE_DAYS = 60
const HISTORY_LIMIT = 100
const fail = (status, error, extra = {}) => ({ status, body: { error, ...extra } })

const signed = entry => (entry.direction === 'refund' ? -1 : 1) * Number(entry.gross_cents || 0)
const paidOf = entries => entries.reduce((sum, entry) => sum + signed(entry), 0)

async function ownsPractitioner(supabase, userId, practitionerId) {
  if (!UUID_RE.test(String(practitionerId || ''))) return { ok: false }
  const { data, error } = await supabase.from('booking_practitioners').select('id')
    .eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  return error ? { error: true } : { ok: Boolean(data) }
}

// Début du mois de la toute première trace dans MediumIA. Avant cette date, le
// registre n'existait pas : l'absence de règlement n'y prouve rien.
export function ledgerStart(bookings, entries, now) {
  const times = [...bookings.map(b => Date.parse(b.starts_at)), ...entries.map(e => Date.parse(e.occurred_at))].filter(Number.isFinite)
  const first = new Date(Math.min(now.getTime(), ...times))
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1)).toISOString()
}

// L'agenda est lu par tranches ; une seule tranche manquante rend tout Google
// « indisponible » plutôt que de présenter une liste incomplète comme complète.
export async function readGoogleRange({ supabase, practitionerId, start, end, loadGoogle = listAgendaGoogleEvents }) {
  const windows = []
  for (let from = Date.parse(start); from < Date.parse(end); from += WINDOW_DAYS * DAY) {
    windows.push([new Date(from).toISOString(), new Date(Math.min(from + WINDOW_DAYS * DAY, Date.parse(end))).toISOString()])
  }
  const events = new Map()
  try {
    // Première tranche seule : le jeton Google est renouvelé une seule fois.
    for (let i = 0; i < windows.length; i += i === 0 ? 1 : 4) {
      const batch = windows.slice(i, i === 0 ? 1 : i + 4)
      const pages = await Promise.all(batch.map(([from, to]) => loadGoogle({ supabase, practitionerId, start: from, end: to })))
      const bad = pages.find(page => page?.status !== 'ready')
      if (bad) return { status: bad?.status === 'not_connected' ? 'not_connected' : 'unavailable', events: [] }
      for (const page of pages) for (const event of page.events) if (event?.id) events.set(event.id, event)
    }
  } catch { return { status: 'unavailable', events: [] } }
  return { status: 'ready', events: [...events.values()] }
}

function publicPayments(entries, cheques) {
  return entries.map(entry => ({
    id: entry.id, occurred_at: entry.occurred_at, payment_method: entry.payment_method,
    gross_cents: signed(entry), cheque: entry.payment_method === 'check' ? cheques.get(entry.id) || null : null,
  })).sort((a, b) => String(a.occurred_at).localeCompare(String(b.occurred_at)))
}
const bounced = payments => payments.some(payment => payment.cheque?.status === 'bounced')

function bookingItem({ booking, service, entries, item, cheques, balancePayment, now }) {
  const payments = publicPayments(entries, cheques)
  const paid = paidOf(entries)
  const total = Number(booking.booked_price_cents || service?.price_cents || 0) || null
  const remaining = total === null ? null : Math.max(0, total - paid)
  const notes = []
  let status = remaining === 0 ? 'settled' : paid > 0 ? 'partial' : 'due'
  if (total === null) { status = 'verify'; notes.push('price_unknown') }
  if (bounced(payments)) { status = 'verify'; notes.push('cheque_bounced') }
  if (balancePayment === 'capture_in_progress') { status = 'verify'; notes.push('online_payment_running') }
  if (item && CLOSED.has(item.decision) && !bounced(payments)) status = 'closed'
  return {
    key: `booking:${booking.id}`, booking_id: booking.id, event_id: null,
    origin: booking.booking_source || 'mediumia',
    customer_name: [booking.customer_first_name, booking.customer_last_name].filter(Boolean).join(' ') || null,
    title: null, service_id: booking.service_id, service_title: service?.title || null,
    starts_at: booking.starts_at, ends_at: booking.ends_at, updated_at: booking.updated_at || null, status, notes,
    total_cents: total, paid_cents: paid, remaining_cents: remaining, travel_cents: item?.travel_cents || 0,
    usual_cents: null, noted_payment: null, possible_entries: [], payments,
    decision: item?.decision || null, linked_entry_id: null,
    can_confirm_session: canConfirmStartedSession(booking, now.getTime()),
    confirmation_only: status === 'settled' && isCollectionConfirmationCandidate(booking, now.getTime()),
  }
}

function eventItem({ event, entries, item, cheques, possible, beforeLedger, sameSlotBooking }) {
  const payments = publicPayments(entries, cheques)
  const paid = paidOf(entries)
  const agreed = item?.agreed_total_cents || null
  // « Paiement intégral » : le praticien a déclaré la séance soldée à ce prix.
  const declaredFull = entries.some(entry => entry.entry_kind === 'full_payment') && !entries.some(entry => entry.direction === 'refund')
  const total = agreed ?? (declaredFull ? paid : event.stated_cents)
  const notes = []
  let status
  if (paid > 0) {
    if (total !== null && paid >= total) status = 'settled'
    else status = 'partial'
    if (total === null) notes.push('price_unknown')
    if (!agreed && declaredFull && event.stated_cents && event.stated_cents > paid) { status = 'verify'; notes.push('stated_price_higher') }
  } else if (entries.length) { status = 'verify'; notes.push('refunded') }
  else if (event.noted_payment) { status = 'verify'; notes.push('payment_noted') }
  else if (possible.length) { status = 'verify'; notes.push('possible_entry') }
  else if (event.kind === 'identified' || item?.decision === 'appointment') {
    status = 'due'
    if (total === null) notes.push('price_unknown')
  } else { status = 'verify'; notes.push('unclear_event') }
  if (sameSlotBooking && status !== 'settled') { status = 'verify'; notes.push('same_slot_booking') }
  if (beforeLedger && ['due', 'verify'].includes(status)) { status = 'verify'; notes.push('before_ledger') }
  if (bounced(payments)) { status = 'verify'; notes.push('cheque_bounced') }
  if (item && CLOSED.has(item.decision) && !bounced(payments)) status = 'closed'
  const service = entries.find(entry => entry.service_id)?.service_id || item?.service_id || event.service_id
  return {
    key: `google:${event.event_id}`, booking_id: null, event_id: event.event_id, origin: event.origin,
    customer_name: item?.customer_name || entries.find(entry => entry.customer_name)?.customer_name || event.customer_name,
    customer_email: event.customer_email, title: event.title,
    service_id: service || null, service_title: event.service_title,
    starts_at: event.starts_at, status, notes,
    total_cents: total, paid_cents: paid, remaining_cents: total === null ? null : Math.max(0, total - paid),
    travel_cents: item?.travel_cents || 0, usual_cents: total === null ? event.usual_cents : null,
    noted_payment: event.noted_payment, possible_entries: possible, payments,
    decision: item?.decision || null, linked_entry_id: item?.linked_entry_id || null, confirmation_only: false,
  }
}

const sameInstant = (a, b) => Number.isFinite(Date.parse(a)) && Date.parse(a) === Date.parse(b)
const nearDays = (a, b, days) => Math.abs(Date.parse(a) - Date.parse(b)) <= days * DAY

/** Assemble la liste. Fonction pure : aucune lecture, aucun appel réseau. */
export function buildCollection({ bookings, services, entries, items, cheques = [], balancePayments = [], holdEventIds = [], google, now = new Date(), ledgerSince, only = null }) {
  const serviceById = new Map(services.map(service => [service.id, service]))
  const chequeByEntry = new Map(cheques.map(row => [row.financial_entry_id, { status: row.status, deposit_planned_on: row.deposit_planned_on || null, deposited_on: row.deposited_on || null }]))
  const itemByBooking = new Map(items.filter(row => row.booking_id).map(row => [row.booking_id, row]))
  const itemByEvent = new Map(items.filter(row => row.event_ref).map(row => [row.event_ref.slice(EVENT_PREFIX.length), row]))
  const linkedEntryIds = new Set(items.map(row => row.linked_entry_id).filter(Boolean))
  const entryById = new Map(entries.map(entry => [entry.id, entry]))
  const byBooking = new Map()
  const byEvent = new Map()
  const loose = []
  const push = (map, key, entry) => { if (!map.has(key)) map.set(key, []); map.get(key).push(entry) }
  for (const entry of entries) {
    if (entry.booking_id) push(byBooking, entry.booking_id, entry)
    else if (String(entry.external_booking_ref || '').startsWith(EVENT_PREFIX)) push(byEvent, entry.external_booking_ref.slice(EVENT_PREFIX.length), entry)
    else if (!linkedEntryIds.has(entry.id) && ['manual', 'reservio'].includes(entry.source)) loose.push(entry)
  }
  for (const [eventId, item] of itemByEvent) {
    const entry = entryById.get(item.linked_entry_id)
    if (entry) push(byEvent, eventId, entry)
  }

  const balance = new Map(balancePayments.map(row => [row.booking_id, row.status]))
  const rows = []
  const bookingEventIds = new Set(bookings.map(booking => booking.google_event_id).filter(Boolean))
  const bookingIds = new Set(bookings.map(booking => booking.id))
  for (const booking of bookings) {
    if (booking.status !== 'confirmed') continue
    rows.push(bookingItem({
      booking, service: serviceById.get(booking.service_id),
      entries: [...(byBooking.get(booking.id) || []), ...(byEvent.get(booking.google_event_id) || [])],
      item: itemByBooking.get(booking.id), cheques: chequeByEntry, balancePayment: balance.get(booking.id), now,
    }))
  }

  const holds = new Set(holdEventIds)
  const ignored = []
  const readable = []
  for (const raw of google.events) {
    // Déjà une réservation MediumIA (même annulée ou déplacée) : une seule ligne.
    if (bookingEventIds.has(raw.id) || bookingIds.has(eventBookingId(raw))) continue
    const event = readCollectionEvent(raw, services)
    const item = itemByEvent.get(event.event_id)
    const own = byEvent.get(event.event_id) || []
    if (event.kind === 'ignored' && !own.length && item?.decision !== 'appointment') {
      if (holds.has(event.event_id)) continue
      ignored.push({ key: `google:${event.event_id}`, event_id: event.event_id, title: event.title, customer_name: event.customer_name, starts_at: event.starts_at, reason: event.reason })
      continue
    }
    if (holds.has(event.event_id) || !event.starts_at) continue
    readable.push({ event, item, own })
  }

  // Règlements saisis librement (« Reservio », « Autre ») sans référence.
  // Même heure et même nom, sans concurrence : c'est ce rendez-vous. Sinon on propose.
  const slot = value => Date.parse(value)
  const claims = new Map()
  for (const row of readable) {
    if (row.own.length) continue
    const exact = loose.filter(entry => entry.appointment_starts_at && slot(entry.appointment_starts_at) === slot(row.event.starts_at) && namesOverlap(entry.customer_name, `${row.event.customer_name || ''} ${row.event.title}`))
    row.exact = exact
    for (const entry of exact) claims.set(entry.id, (claims.get(entry.id) || 0) + 1)
  }
  const used = new Set()
  for (const row of readable) {
    if (row.exact?.length && row.exact.every(entry => claims.get(entry.id) === 1)) {
      row.own = row.exact
      row.exact.forEach(entry => used.add(entry.id))
    }
  }

  const confirmed = bookings.filter(booking => booking.status === 'confirmed')
  for (const { event, item, own } of readable) {
    const names = `${event.customer_name || ''} ${event.title}`
    const slotBooking = confirmed.find(booking => sameInstant(booking.starts_at, event.starts_at))
    // Copie manuelle d'une réservation MediumIA : même heure, même nom.
    if (!own.length && !item && slotBooking && namesOverlap(`${slotBooking.customer_first_name || ''} ${slotBooking.customer_last_name || ''}`, names)) continue
    const possible = own.length || (item && CLOSED.has(item.decision)) ? [] : loose.filter(entry => !used.has(entry.id) && (
      (entry.appointment_starts_at && sameInstant(entry.appointment_starts_at, event.starts_at))
      || (namesOverlap(entry.customer_name, names) && nearDays(entry.appointment_starts_at || entry.occurred_at, event.starts_at, entry.appointment_starts_at ? 1 : 7))
      || (!entry.appointment_starts_at && nearDays(entry.occurred_at, event.starts_at, 0.15))
    )).slice(0, 4).map(entry => ({ id: entry.id, gross_cents: signed(entry), payment_method: entry.payment_method, occurred_at: entry.occurred_at, customer_name: entry.customer_name || null }))
    rows.push(eventItem({
      event, entries: own, item, cheques: chequeByEntry, possible,
      beforeLedger: Date.parse(event.starts_at) < Date.parse(ledgerSince), sameSlotBooking: slotBooking && !own.length,
    }))
  }

  // Règlement partiel dont l'événement a disparu de Google : jamais oublié.
  if (google.status === 'ready' && !only) {
    const seen = new Set(google.events.map(event => event.id))
    for (const [eventId, item] of itemByEvent) {
      if (seen.has(eventId) || bookingEventIds.has(eventId) || CLOSED.has(item.decision) || !item.agreed_total_cents) continue
      if (item.starts_at && Date.parse(item.starts_at) < Date.parse(ledgerSince)) continue
      const own = byEvent.get(eventId) || []
      const paid = paidOf(own)
      if (paid >= item.agreed_total_cents) continue
      const row = eventItem({ event: { kind: 'identified', event_id: eventId, origin: 'google', title: 'Événement retiré de Google Agenda', customer_name: item.customer_name, customer_email: null, service_id: item.service_id, service_title: serviceById.get(item.service_id)?.title || null, starts_at: item.starts_at, stated_cents: null, usual_cents: null, noted_payment: null }, entries: own, item, cheques: chequeByEntry, possible: [], beforeLedger: false })
      rows.push({ ...row, status: 'verify', notes: [...row.notes, 'event_missing'] })
    }
  }
  return { rows, ignored }
}

/** Répartit les lignes dans les rubriques de l'écran, les plus récentes d'abord. */
export function groupCollection(rows, now = new Date()) {
  const recentFirst = (a, b) => String(b.starts_at || '').localeCompare(String(a.starts_at || ''))
  const iso = row => ({ ...row, starts_at: row.starts_at ? new Date(row.starts_at).toISOString() : null })
  const all = rows.map(iso)
  const past = all.filter(row => !row.starts_at || Date.parse(row.starts_at) <= now.getTime())
  const pick = status => past.filter(row => row.status === status).sort(recentFirst)
  const due = pick('due'); const partial = pick('partial'); const verify = pick('verify')
  const history = past.filter(row => ['settled', 'closed'].includes(row.status)).sort(recentFirst)
  const upcoming = all.filter(row => row.starts_at && Date.parse(row.starts_at) > now.getTime()
    && !['settled', 'closed'].includes(row.status) && !row.notes.includes('unclear_event'))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  const open = [...due, ...partial]
  return {
    due, partial, verify, upcoming,
    to_confirm: all.filter(row => row.confirmation_only).sort(recentFirst),
    history: history.slice(0, HISTORY_LIMIT),
    counts: { due: due.length, partial: partial.length, verify: verify.length, upcoming: upcoming.length, history: history.length },
    // Seuls les montants connus sont additionnés ; les autres sont comptés à part.
    known_remaining_cents: open.reduce((sum, row) => sum + (row.remaining_cents || 0), 0),
    unknown_count: open.filter(row => row.remaining_cents === null).length,
  }
}

async function readSources(supabase, practitionerId) {
  const own = (table, fields) => readIdPages(() => supabase.from(table).select(fields).eq('practitioner_id', practitionerId), 500)
  const [bookings, services, entries, items, cheques] = await Promise.all([
    own('bookings', 'id, service_id, status, booked_price_cents, starts_at, ends_at, updated_at, booking_source, session_outcome, customer_first_name, customer_last_name, google_event_id'),
    own('booking_services', 'id, title, price_cents, duration_min, is_active'),
    own('rdv_financial_entries', 'id, booking_id, service_id, source, entry_kind, direction, payment_method, occurred_at, gross_cents, appointment_starts_at, customer_name, external_booking_ref'),
    own('rdv_collection_items', 'id, event_ref, booking_id, decision, linked_entry_id, agreed_total_cents, travel_cents, service_id, customer_name, starts_at'),
    own('rdv_cheque_deposits', 'id, financial_entry_id, status, deposit_planned_on, deposited_on'),
  ])
  if (bookings.error) return { error: 'bookings_lookup_error' }
  if (services.error || entries.error || items.error) return { error: 'finance_lookup_error' }
  const [balance, holds] = await Promise.all([
    supabase.from('rdv_balance_payments').select('booking_id, status').in('status', ['capture_in_progress']).limit(500),
    supabase.from('rdv_booking_holds').select('google_event_id').eq('practitioner_id', practitionerId).not('google_event_id', 'is', null).limit(2000),
  ])
  if (balance.error || holds.error) return { error: 'payment_lookup_error' }
  return {
    bookings: bookings.data, services: services.data, entries: entries.data, items: items.data,
    cheques: cheques.error ? [] : cheques.data, chequesReady: !cheques.error,
    balancePayments: balance.data || [], holdEventIds: (holds.data || []).map(row => row.google_event_id),
  }
}

export async function getCollectionList({ supabase, userId, query = {}, now = new Date(), loadGoogle = listAgendaGoogleEvents }) {
  const practitionerId = String(query.practitioner_id || '')
  const owner = await ownsPractitioner(supabase, userId, practitionerId)
  if (owner.error) return fail(503, 'owner_lookup_unavailable')
  if (!owner.ok) return fail(403, 'forbidden')
  const olderThan = query.older_than ? Date.parse(query.older_than) : null
  if (query.older_than && (!Number.isFinite(olderThan) || olderThan > now.getTime() || olderThan < Date.UTC(2010, 0, 1))) return fail(400, 'invalid_request')

  const sources = await readSources(supabase, practitionerId)
  if (sources.error) return fail(503, sources.error)
  const ledgerSince = ledgerStart(sources.bookings, sources.entries, now)
  const from = olderThan ? new Date(olderThan - WINDOW_DAYS * DAY).toISOString() : ledgerSince
  const to = olderThan ? new Date(olderThan).toISOString() : new Date(now.getTime() + FUTURE_DAYS * DAY).toISOString()
  const google = await readGoogleRange({ supabase, practitionerId, start: from, end: to, loadGoogle })
  if (olderThan && google.status !== 'ready') return fail(503, 'google_calendar_unavailable', { google: google.status })
  const built = buildCollection({ ...sources, google, now, ledgerSince, only: olderThan ? 'events' : null })
  const inRange = row => !olderThan || (row.event_id && Date.parse(row.starts_at) < olderThan)
  return { status: 200, body: {
    ...groupCollection(built.rows.filter(inRange), now),
    ignored: built.ignored.filter(row => !row.starts_at || Date.parse(row.starts_at) <= now.getTime())
      .sort((a, b) => String(b.starts_at || '').localeCompare(String(a.starts_at || ''))),
    services: sources.services.filter(service => service.is_active !== false).map(({ id, title, price_cents, duration_min }) => ({ id, title, price_cents, duration_min })),
    sources: { bookings: 'ready', ledger: 'ready', google: google.status, cheques: sources.chequesReady ? 'ready' : 'unavailable' },
    complete: google.status === 'ready' && sources.chequesReady,
    google_since: from, ledger_since: ledgerSince, generated_at: now.toISOString(),
  } }
}

// Preview : jamais d'écriture dans la vraie comptabilité.
export function collectionWriteAllowed(env = process.env) {
  if (env.VERCEL_ENV === 'production') return true
  return String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').includes('wnbwhnqiulsdjcvkuwos')
}

const RPC_STATUS = { invalid_request: 400, forbidden: 403, booking_not_found: 404, service_not_found: 404, ecriture_introuvable: 404 }
function rpcFailure(error) {
  return fail(503, ['PGRST202', '42883'].includes(error?.code) ? 'migration_pending' : 'collection_unavailable')
}
const text = (value, max) => String(value || '').trim().slice(0, max) || null
const isoOrNull = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null

function subject(input) {
  const bookingId = input.booking_id ? String(input.booking_id) : null
  const eventId = input.event_id ? String(input.event_id) : null
  if (Boolean(bookingId) === Boolean(eventId)) return null
  if (bookingId) return UUID_RE.test(bookingId) ? { bookingId, eventRef: null } : null
  return EVENT_KEY_RE.test(eventId) ? { bookingId: null, eventRef: EVENT_PREFIX + eventId } : null
}

export async function payCollectionItem({ supabase, userId, input = {}, now = new Date(), env = process.env }) {
  if (!collectionWriteAllowed(env)) return fail(403, 'preview_manual_write_disabled')
  const practitionerId = String(input.practitioner_id || '')
  const owner = await ownsPractitioner(supabase, userId, practitionerId)
  if (owner.error) return fail(503, 'owner_lookup_unavailable')
  if (!owner.ok) return fail(403, 'forbidden')
  const target = subject(input)
  const requestId = String(input.client_request_id || '')
  const optionalCents = value => value === undefined || value === null ? null : Number(value)
  const total = optionalCents(input.total_cents)
  const travel = optionalCents(input.travel_cents) ?? 0
  const expectedPaid = optionalCents(input.expected_paid_cents)
  const gross = Number(input.gross_cents)
  const occurredAt = Date.parse(input.occurred_at)
  if (!target || requestId.length < 16 || requestId.length > 120) return fail(400, 'invalid_request')
  if (!METHODS.has(input.payment_method)) return fail(400, 'payment_method_invalide')
  if (!Number.isInteger(gross) || gross <= 0 || gross > 10_000_000) return fail(400, 'montant_invalide')
  if ((total !== null && (!Number.isInteger(total) || total <= 0 || total > 10_000_000)) || !Number.isInteger(travel) || travel < 0) return fail(400, 'montant_total_invalide')
  if (expectedPaid !== null && !Number.isInteger(expectedPaid)) return fail(400, 'invalid_request')
  if (!Number.isFinite(occurredAt) || occurredAt > now.getTime() + DAY) return fail(400, 'date_encaissement_invalide')
  if (target.eventRef && !UUID_RE.test(String(input.service_id || ''))) return fail(400, 'service_id_requis')
  const userNote = text(input.note, 500)
  const label = target.bookingId ? 'Encaissement manuel lié au rendez-vous' : 'Encaissement rattaché à l’agenda Google'
  const { data, error } = await supabase.rpc('rdv_collection_pay', {
    p_owner_id: userId, p_practitioner_id: practitionerId, p_event_ref: target.eventRef, p_booking_id: target.bookingId,
    p_payment_ref: `manual:${requestId}`, p_total_cents: total, p_travel_cents: travel, p_expected_paid_cents: expectedPaid,
    p_gross_cents: gross, p_payment_method: input.payment_method, p_occurred_at: new Date(occurredAt).toISOString(),
    p_service_id: target.eventRef ? String(input.service_id) : null, p_source: input.origin === 'reservio' ? 'reservio' : 'manual',
    p_customer_name: text(input.customer_name, 180), p_customer_email: text(input.customer_email, 240),
    p_starts_at: isoOrNull(input.starts_at), p_note: userNote ? `${label} — ${userNote}` : label,
  })
  if (error) return rpcFailure(error)
  if (!data?.ok) return fail(RPC_STATUS[data?.error] || 409, data?.error || 'collection_unavailable', { paid_cents: data?.paid_cents, remaining_cents: data?.remaining_cents })
  const row = data.entry
  const entry = { id: row.id, booking_id: row.booking_id, source: row.source, entry_kind: row.entry_kind, payment_method: row.payment_method, occurred_at: row.occurred_at, gross_cents: row.gross_cents, net_cents: row.net_cents, vat_cents: row.vat_cents }
  // Chèque reçu : recette enregistrée ci-dessus, remise en banque suivie à part.
  const cheque = await recordChequeForEntry({ supabase, practitionerId, entry, cheque: input.cheque || {} })
  if (entry.booking_id) await syncBookingPaymentDescription({ supabase, bookingId: entry.booking_id })
  return { status: data.already_recorded ? 200 : 201, body: { ok: true, already_recorded: Boolean(data.already_recorded), entry, remaining_cents: data.remaining_cents ?? null, cheque_tracking: cheque.status } }
}

export async function decideCollectionItems({ supabase, userId, input = {}, env = process.env }) {
  if (!collectionWriteAllowed(env)) return fail(403, 'preview_manual_write_disabled')
  const practitionerId = String(input.practitioner_id || '')
  const owner = await ownsPractitioner(supabase, userId, practitionerId)
  if (owner.error) return fail(503, 'owner_lookup_unavailable')
  if (!owner.ok) return fail(403, 'forbidden')
  const items = Array.isArray(input.items) ? input.items : []
  const decision = String(input.decision || '')
  if (!DECISIONS.has(decision) || !items.length || items.length > 60 || (decision === 'link' && (items.length !== 1 || !UUID_RE.test(String(input.entry_id || ''))))) return fail(400, 'invalid_request')
  const targets = items.map(item => ({ item, target: subject(item || {}) }))
  if (targets.some(({ target }) => !target)) return fail(400, 'invalid_request')
  const failed = []
  let saved = 0
  for (const { item, target } of targets) {
    const { data, error } = await supabase.rpc('rdv_collection_decide', {
      p_owner_id: userId, p_practitioner_id: practitionerId, p_event_ref: target.eventRef, p_booking_id: target.bookingId,
      p_decision: decision, p_linked_entry_id: decision === 'link' ? String(input.entry_id) : null,
      p_customer_name: text(item.customer_name, 180), p_starts_at: isoOrNull(item.starts_at),
    })
    if (error) return items.length === 1 || !saved ? rpcFailure(error) : fail(503, 'collection_partially_saved', { saved, failed })
    if (data?.ok) saved += 1
    else failed.push({ key: item.booking_id ? `booking:${item.booking_id}` : `google:${item.event_id}`, error: data?.error || 'collection_unavailable' })
  }
  if (!saved) return fail(RPC_STATUS[failed[0].error] || 409, failed[0].error, { saved, failed })
  return { status: 200, body: { ok: true, saved, failed } }
}

export async function handleCollectionList({ supabase, userId, method, query, body = {} }) {
  if (method === 'GET') return getCollectionList({ supabase, userId, query })
  if (method === 'POST' && body.op === 'pay') return payCollectionItem({ supabase, userId, input: body })
  if (method === 'POST' && body.op === 'decide') return decideCollectionItems({ supabase, userId, input: body })
  return fail(405, 'Method not allowed')
}
