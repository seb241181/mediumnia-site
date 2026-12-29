/**
 * GET / POST /api/rdv-admin?action=session-reminders
 *
 * « Rappels de demain » : les séances du prochain jour travaillé, pour envoyer un
 * petit SMS à la main. Les rendez-vous notés seulement dans Google Agenda ou
 * saisis par le secrétariat ne reçoivent aucun rappel automatique : ils sont
 * mis en premier. Rien n'est envoyé d'ici, Google Agenda n'est que lu.
 * Seule écriture : « ce rappel est fait », sans aucune donnée personnelle.
 */
import { listAgendaGoogleEvents } from './googleCalendarEvents.js'
import { eventBookingId, fold, namesOverlap, plain, readCollectionEvent } from './rdvCollectionEvents.js'
import { parisDayBounds } from './rdvDayPayments.js'
import { addDays, parisDay } from './rdvSecretariatToday.js'
import { loadBookingVideoChannels } from './rdvContactMode.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REF_RE = /^(?:booking:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|google:[A-Za-z0-9_-]{5,1024})$/
const LOOKAHEAD = 4
const FRESH_MS = 3 * 86_400_000
const result = (status, body) => ({ status, body })

// Numéro du client dans un événement Google. Deux numéros différents sans
// étiquette claire : on n'en choisit aucun.
const NUMBER = String.raw`(?:(?:\+|\b00)\d(?:[ .-]?\d){7,13}|\b0[1-9](?:[ .-]?\d{2}){4})(?!\d)`
const compact = (value) => value.replace(/[ .-]/g, '')
const lastNine = (value) => compact(value).slice(-9)
function single(numbers) {
  return numbers.length && new Set(numbers.map(lastNine)).size === 1 ? { phone: compact(numbers[0]), several: false } : { phone: null, several: numbers.length > 1 }
}
export function eventPhone(event) {
  const text = [plain(event?.summary), plain(event?.description), plain(event?.location)].join('\n').replace(/https?:\/\/\S+/g, ' ')
  const labelled = [...text.matchAll(new RegExp(String.raw`t[ée]l(?:[ée]phone)?\.?\s*:?\s*(${NUMBER})`, 'gi'))].map((m) => m[1])
  if (labelled.length) return single(labelled)
  return single([...text.matchAll(new RegExp(NUMBER, 'g'))].map((m) => m[0]))
}

// Lieu de la séance d'après le texte de l'événement. Dans le doute : rien.
export function eventPlace(event) {
  const text = fold(`${plain(event?.summary)}\n${plain(event?.description)}`)
  if (/a domicile|deplacement/.test(text)) return { modality: 'home', video_channel: null }
  const video = /visio|a distance/.test(text)
  const onSite = /en presence|presentiel|au cabinet/.test(text)
  if (video === onSite) return { modality: null, video_channel: null }
  return { modality: video ? 'video' : 'in-person', video_channel: !video ? null : /whats ?app/.test(text) ? 'whatsapp' : /face ?time/.test(text) ? 'facetime' : null }
}

// Mots écrits à la place d'un nom dans l'agenda : jamais repris après « Bonjour ».
const NOT_A_NAME = /^(?:provisoire|report\w*|doublon|a|au|en|fille|fils|maman|papa|mere|pere|soeur|frere|couple|famille|amie?s?|copine|voisine?|madame|monsieur|mme|mr?|dr|rdv|rendez|seance|visio|presentiel|domicile|cabinet|consultation|contact|client\w*|guidance|liberation|degagement|mediumnite|urgence|nouve\w*|suivi|confirm\w*|virement|paiement|cheque|a?ppel\w*|test|google|evenement)$/
const firstWord = (value) => fold(value).split(/[^a-z'-]+/).filter(Boolean)[0] || ''
const CIVILITY = /^(?:m|mr|mme|mlle|madame|monsieur|dr)$/
// { name, first_name } : « M. Martin » donne un nom, mais pas de prénom.
export function eventPerson(read) {
  const parts = [read.customer_name, ...String(read.title || '').split(/\s+[—–·-]\s+/)].map((part) => String(part || '').trim())
  for (const name of parts) {
    const first = firstWord(name)
    if (first.length < 1 || name.length < 2 || name.length > 60 || /\d/.test(name)) continue
    if (CIVILITY.test(first)) return { name, first_name: null }
    if (first.length > 1 && !NOT_A_NAME.test(first)) return { name, first_name: tidy(name.split(/\s+/)[0]) }
  }
  return { name: null, first_name: null }
}
const tidy = (word) => (word && word === word.toUpperCase() && word.length > 1 ? word[0] + word.slice(1).toLowerCase() : word)

function bookingRow(booking, services, channels, refused, now) {
  const service = services.get(booking.service_id) || {}
  const modalities = [].concat(booking.modality || service.modality || [])
  const reminded = booking.appointment_sms_reminder_sent_at || booking.appointment_reminder_sent_at || booking.balance_reminder_sent_at
  // Réservé sur le site ces trois derniers jours : l'e-mail de confirmation vient de partir.
  const fresh = (booking.booking_source || 'mediumia') === 'mediumia' && now.getTime() - Date.parse(booking.created_at) < FRESH_MS
  const bounced = refused.has(String(booking.customer_email || '').trim().toLowerCase())
  return {
    ref: `booking:${booking.id}`, starts_at: booking.starts_at, origin: booking.booking_source || 'mediumia',
    name: [booking.customer_first_name, booking.customer_last_name].filter(Boolean).join(' ').trim() || 'Client',
    first_name: tidy(String(booking.customer_first_name || '').trim()) || null, phone: booking.customer_phone || null, several_phones: false,
    title: service.title || null,
    modality: modalities.length === 1 ? modalities[0] : null,
    video_channel: booking.video_channel || channels.get(booking.id) || null,
    emailed: Boolean(reminded || fresh) && !bounced, bounced,
  }
}

function eventRow(event, read, item) {
  const { phone, several } = eventPhone(event)
  const { name, first_name: firstName } = eventPerson(item?.customer_name ? { customer_name: item.customer_name } : read)
  return {
    ref: `google:${event.id}`, starts_at: read.starts_at, origin: 'google', name: name || read.title,
    first_name: firstName, phone, several_phones: several,
    title: read.title, ...eventPlace(event), emailed: false, bounced: false,
  }
}

/** Assemble la liste. Fonction pure : aucune lecture, aucun appel réseau. */
export function buildSessionReminders({ now = new Date(), bookings = [], linkedIds = new Set(), knownBookingIds = new Set(), services = [], channels = new Map(), refused = new Set(), events = [], items = [], holdEventIds = [], done = [], google = 'ready', practitionerSlug = null }) {
  const serviceMap = new Map(services.map((service) => [service.id, service]))
  const itemByEvent = new Map(items.filter((row) => row.event_ref).map((row) => [row.event_ref.replace(/^google-calendar:/, ''), row]))
  const holds = new Set(holdEventIds)
  const rows = bookings.filter((b) => b.status === 'confirmed').map((b) => bookingRow(b, serviceMap, channels, refused, now))
  const seen = new Set()
  for (const event of events) {
    if (!event?.id || seen.has(event.id) || linkedIds.has(event.id) || holds.has(event.id) || knownBookingIds.has(eventBookingId(event))) continue
    seen.add(event.id)
    const read = readCollectionEvent(event, services)
    const item = itemByEvent.get(event.id)
    if (['not_appointment', 'not_done'].includes(item?.decision)) continue
    if (read.kind === 'ignored' && item?.decision !== 'appointment') continue
    // Cercles et visios de groupe de la formation : pas une séance individuelle.
    if (!read.starts_at || /^mediumia\b|visio de suivi|cercle \d/.test(fold(read.title))) continue
    // Même heure et même nom qu'une réservation du site : c'est la même séance.
    if (rows.some((row) => row.origin !== 'google' && Date.parse(row.starts_at) === Date.parse(read.starts_at) && namesOverlap(row.name, read.title))) continue
    rows.push(eventRow(event, read, item))
  }
  const doneKeys = new Set(done.map((row) => `${row.ref} ${Date.parse(row.starts_at)}`))
  const today = parisDay(now)
  const days = []
  for (let i = 1; i <= LOOKAHEAD; i += 1) {
    const day = addDays(today, i)
    const list = rows.filter((row) => parisDay(row.starts_at) === day)
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at) || a.ref.localeCompare(b.ref))
      .map((row) => ({ ...row, done: doneKeys.has(`${row.ref} ${Date.parse(row.starts_at)}`) }))
    if (list.length) days.push({ day, tomorrow: i === 1, rows: list })
    // Le vendredi, on prépare aussi le lundi : on s'arrête au premier jour de semaine occupé.
    if (list.length && ![0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) break
  }
  return { today, days, google, practitioner_slug: practitionerSlug }
}

async function owned(supabase, userId, practitionerId) {
  if (!UUID_RE.test(String(practitionerId || ''))) return { error: result(400, { error: 'practitioner_required' }) }
  const { data, error } = await supabase.from('booking_practitioners').select('id, slug').eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (error) return { error: result(503, { error: 'owner_lookup_failed' }) }
  return data ? { practitioner: data } : { error: result(403, { error: 'forbidden' }) }
}

export async function getSessionReminders({ supabase, userId, practitionerId, now = new Date(), loadGoogle = listAgendaGoogleEvents }) {
  const owner = await owned(supabase, userId, practitionerId)
  if (owner.error) return owner.error
  const today = parisDay(now)
  const from = parisDayBounds(addDays(today, 1)).start
  const to = parisDayBounds(addDays(today, LOOKAHEAD)).end
  const [bookingsRes, servicesRes, doneRes, google] = await Promise.all([
    supabase.from('bookings')
      .select('id, service_id, status, booking_source, created_at, customer_first_name, customer_last_name, customer_phone, customer_email, starts_at, modality, video_channel, google_event_id, appointment_reminder_sent_at, balance_reminder_sent_at, appointment_sms_reminder_sent_at')
      .eq('practitioner_id', practitionerId).gte('starts_at', from).lt('starts_at', to).order('starts_at', { ascending: true }).limit(200),
    supabase.from('booking_services').select('id, title, price_cents, modality').eq('practitioner_id', practitionerId),
    supabase.from('rdv_session_reminders').select('ref, starts_at').eq('practitioner_id', practitionerId).gte('starts_at', from).lt('starts_at', to).limit(500),
    loadGoogle({ supabase, practitionerId, start: from, end: to }).catch(() => ({ status: 'unavailable', events: [] })),
  ])
  if (bookingsRes.error || servicesRes.error || doneRes.error) return result(503, { error: 'reminders_unavailable' })
  const bookings = bookingsRes.data || []
  const events = google.status === 'ready' ? google.events : []

  // Un événement lié à une réservation, même déplacée ou annulée, n'est pas une autre séance.
  const linkedIds = new Set(bookings.map((b) => b.google_event_id).filter(Boolean))
  const knownBookingIds = new Set(bookings.map((b) => b.id))
  const eventIds = [...new Set(events.map((e) => e?.id).filter(Boolean))].slice(0, 200)
  const mentioned = [...new Set(events.map(eventBookingId).filter(Boolean))].slice(0, 200)
  const nothing = Promise.resolve({ data: [], error: null })
  const emails = [...new Set(bookings.map((b) => String(b.customer_email || '').trim().toLowerCase()).filter(Boolean))]
  const [links, ids, items, holds, refusedRes, channels] = await Promise.all([
    eventIds.length ? supabase.from('bookings').select('google_event_id').eq('practitioner_id', practitionerId).in('google_event_id', eventIds) : nothing,
    mentioned.length ? supabase.from('bookings').select('id').eq('practitioner_id', practitionerId).in('id', mentioned) : nothing,
    eventIds.length ? supabase.from('rdv_collection_items').select('event_ref, decision, customer_name').eq('practitioner_id', practitionerId).in('event_ref', eventIds.map((id) => `google-calendar:${id}`)) : nothing,
    eventIds.length ? supabase.from('rdv_booking_holds').select('google_event_id').eq('practitioner_id', practitionerId).in('google_event_id', eventIds) : nothing,
    emails.length ? supabase.from('email_delivery_issues').select('recipient').in('recipient', emails).is('resolved_at', null) : nothing,
    loadBookingVideoChannels(supabase, bookings.map((b) => b.id)).catch(() => new Map()),
  ])
  if (links.error || ids.error || items.error || holds.error) return result(503, { error: 'reminders_unavailable' })
  for (const row of links.data || []) linkedIds.add(row.google_event_id)
  for (const row of ids.data || []) knownBookingIds.add(row.id)
  return result(200, buildSessionReminders({
    now, bookings, linkedIds, knownBookingIds, services: servicesRes.data || [], channels,
    refused: new Set((refusedRes.error ? [] : refusedRes.data || []).map((row) => String(row.recipient).toLowerCase())),
    events, items: items.data || [], holdEventIds: (holds.data || []).map((row) => row.google_event_id), done: doneRes.data || [],
    google: google.status, practitionerSlug: owner.practitioner.slug,
  }))
}

// « Fait » ou « Annuler ». L'heure fait partie de la clé : une séance déplacée
// redemande un rappel.
export async function setSessionReminder({ supabase, userId, input = {}, now = new Date() }) {
  const owner = await owned(supabase, userId, input.practitioner_id)
  if (owner.error) return owner.error
  const starts = Date.parse(input.starts_at)
  if (!REF_RE.test(String(input.ref || '')) || !Number.isFinite(starts) || typeof input.done !== 'boolean') return result(400, { error: 'invalid_request' })
  if (starts < now.getTime() - 86_400_000 || starts > now.getTime() + 8 * 86_400_000) return result(422, { error: 'reminder_out_of_range' })
  const key = { practitioner_id: owner.practitioner.id, ref: input.ref, starts_at: new Date(starts).toISOString() }
  const saved = input.done
    ? await supabase.from('rdv_session_reminders').upsert({ ...key, done_by: userId, done_at: now.toISOString() }, { onConflict: 'practitioner_id,ref,starts_at' })
    : await supabase.from('rdv_session_reminders').delete().eq('practitioner_id', key.practitioner_id).eq('ref', key.ref).eq('starts_at', key.starts_at)
  return saved.error ? result(503, { error: 'reminder_not_saved' }) : result(200, { ok: true, done: input.done })
}
