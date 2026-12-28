// Tri des messages reçus : vraie demande de rendez-vous, simple remerciement,
// message d'une personne déjà réservée, personne mise de côté (proches, équipe).
// Rien n'est supprimé et rien n'est envoyé : les messages restent dans l'historique.
import { isThanks } from './lumiaMessageInbox.js'
import { normalizeText } from './lumiaRdvIntake.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DAY = 86_400_000

// Même personne : 9 derniers chiffres du téléphone, ou adresse e-mail exacte.
export const phoneTail = (value) => { const digits = String(value || '').replace(/\D/g, ''); return digits.length >= 9 ? digits.slice(-9) : null }
const emailOf = (value) => { const email = String(value || '').trim().toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null }
export function contactKeys({ phone, email } = {}) {
  return [phoneTail(phone), emailOf(email)].filter(Boolean)
}
export const requestKeys = (row = {}) => contactKeys({ phone: row.customer_phone, email: row.customer_email })

// Un message attend-il quelque chose ? Dans le doute, oui : il reste à traiter.
const EXPECTS_RE = new RegExp([
  '\\b(urgent|urgence|annul\\w*|report\\w*|decal\\w*|deplac\\w*|empech\\w*|malade|retard|probleme|erreur|impossible|souci|bug)\\b',
  '\\b(besoin|cherch\\w*|souhait\\w*|voudr\\w*|aimer\\w*|veux|voulais|pouv\\w*|pourr\\w*|peux|peut|merci de|dites|dis moi|savoir)\\b',
  '\\b(prendre|reserver|fixer|bloquer|avancer|changer|modifier|creneau\\w*|places?|dispos?|disponib\\w*|desistement|prix|tarif|payer|paiement|virement|rib|cheque)\\b',
  '\\b(whatsapp|facetime|visio|distance|telephone|presentiel|adresse|appel\\w*|rappel\\w*|quand|comment|quel\\w*|combien|pas|plus|jamais|rien)\\b',
].join('|'))
export function expectsAnswer(text) {
  const raw = String(text || '')
  if (raw.includes('?') || raw.length > 200) return true
  return EXPECTS_RE.test(normalizeText(raw))
}

// La personne parle d'un rendez-vous qu'elle pense déjà avoir.
const BELIEVES_RE = new RegExp([
  '\\b(j|on|nous) ?(ai|a|avons)( bien| deja)? (pris|reserve|un|1)?( un| 1| mon)? ?(rdv|rendez vous)\\b',
  '\\b(mon|notre|le|ce)( prochain)? (rdv|rendez vous)[^.]{0,60}\\b(confirm\\w*|enregistr\\w*|not[ei]|reserv\\w*|conserver|maintenu|valid\\w*|heure)\\b',
  '\\b(confirm\\w*|conserver|rappeler) (mon|notre|le) (rdv|rendez vous)\\b',
  '\\b(pas|jamais) (encore )?(eu|recu)( de| la)?( mail| message| sms)?( de)? confirmation\\b',
  '\\bconfirmation de (ma|mon|la) (prise|reservation|rdv|rendez vous)\\b',
].join('|'))
const WISH_RE = /\b(j ai (besoin|envie)|(voulu|souhaite|voudrais|aimerais|essaye|essaie|tente) (de )?(prendre|reserver|avoir))\b|\bil y a \d+ ?(a|an|ans|mois|annees?)\b/
export function believesBooked(text) {
  const t = normalizeText(text)
  return BELIEVES_RE.test(t) && !WISH_RE.test(t)
}

// Fil de messages d'une demande : qui a parlé en dernier ? Un simple merci ne rouvre rien.
export function threadSummary(request, rows = []) {
  if (!request.source_conversation_id) return null
  const thread = rows.filter((r) => r.source_conversation_id === request.source_conversation_id)
  if (!thread.length) return null
  const sorted = [...thread].sort((a, b) => Date.parse(a.message_sent_at) - Date.parse(b.message_sent_at))
  const received = sorted.filter((r) => !r.is_from_me && !isThanks(r.message_text)).at(-1) || null
  const sent = sorted.filter((r) => r.is_from_me).at(-1) || null
  const receivedAt = received?.message_sent_at || null
  const sentAt = sent?.message_sent_at || null
  const asked = Date.parse(request.source_message_at || request.created_at)
  return {
    received_at: receivedAt,
    sent_at: sentAt,
    received_text: received?.message_text ? String(received.message_text).slice(0, 600) : null,
    answered_at: sentAt && Date.parse(sentAt) > asked && (!receivedAt || Date.parse(sentAt) >= Date.parse(receivedAt)) ? sentAt : null,
  }
}

// Elle a écrit depuis votre dernier geste (suivi noté ou réponse) : à relire.
export function wroteBack(request, thread) {
  if (!thread?.received_at || thread.answered_at) return false
  const asked = Date.parse(request.source_message_at || request.created_at)
  const moves = [request.followup_at, thread.sent_at].map((v) => Date.parse(v || '')).filter((t) => t > asked)
  return moves.length > 0 && Date.parse(thread.received_at) > Math.max(...moves)
}

export const lastWordAt = (request, thread) => Math.max(...[request.created_at, request.source_message_at, thread?.received_at]
  .map((v) => Date.parse(v || '')).filter(Number.isFinite), 0)

// Réservations de la même personne : prise depuis son dernier message, ou à venir.
export function bookingFacts(request, bookings = [], { thread = null, now = Date.now() } = {}) {
  const keys = requestKeys(request)
  const mine = keys.length ? bookings.filter((b) => (!b.practitioner_id || b.practitioner_id === request.practitioner_id)
    && requestKeys(b).some((k) => keys.includes(k))) : []
  const after = lastWordAt(request, thread)
  const upcoming = mine.filter((b) => Date.parse(b.starts_at) > now).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] || null
  const recent = mine.some((b) => Date.parse(b.starts_at) > now - 2 * DAY)
  const text = thread?.received_text || request.customer_message
  return {
    booked_since: mine.some((b) => Date.parse(b.created_at) > after),
    upcoming_booking_at: upcoming?.starts_at || null,
    // Vrai seulement si rien n'est enregistré : à vérifier dans l'agenda avant de répondre.
    believes_booked: !recent && believesBooked(text),
  }
}

// ── Personnes mises de côté ─────────────────────────────────────────────────

export async function loadIgnoredKeys(db, practitionerId) {
  try {
    const { data, error } = await db.from('rdv_ignored_contacts').select('contact_key').eq('practitioner_id', practitionerId)
    // Liste illisible : on ne cache rien, la demande suit son chemin normal.
    return new Set(error ? [] : (data || []).map((r) => r.contact_key))
  } catch { return new Set() }
}

export async function handleIgnoredContacts({ db, userId, method, query = {}, body = {} }) {
  const pid = String((method === 'GET' ? query.practitioner_id : body.practitioner_id) || '')
  const reply = (status, payload) => ({ status, body: payload })
  if (!UUID_RE.test(pid)) return reply(400, { error: 'practitioner_required' })
  const owner = await db.from('booking_practitioners').select('id').eq('id', pid).eq('owner_id', userId).maybeSingle()
  if (owner.error) return reply(503, { error: 'ignored_unavailable' })
  if (!owner.data) return reply(403, { error: 'forbidden' })

  if (method === 'GET') {
    const { data, error } = await db.from('rdv_ignored_contacts').select('contact_key, contact, label, created_at')
      .eq('practitioner_id', pid).order('created_at', { ascending: false })
    if (error) return reply(503, { error: 'ignored_unavailable' })
    return reply(200, { contacts: data || [] })
  }

  if (method === 'POST') {
    let person = { customer_phone: body.phone, customer_email: body.email }
    let label = String(body.label || '').trim().slice(0, 120)
    if (body.request_id) {
      if (!UUID_RE.test(String(body.request_id))) return reply(400, { error: 'invalid_request' })
      const found = await db.from('booking_requests').select('customer_first_name, customer_last_name, customer_phone, customer_email')
        .eq('id', body.request_id).eq('practitioner_id', pid).maybeSingle()
      if (found.error) return reply(503, { error: 'ignored_unavailable' })
      if (!found.data) return reply(404, { error: 'request_not_found' })
      person = found.data
      label = label || [person.customer_first_name, person.customer_last_name].filter(Boolean).join(' ')
    }
    const phone = phoneTail(person.customer_phone)
    const contacts = [[phone, person.customer_phone], [emailOf(person.customer_email), person.customer_email]].filter(([key]) => key)
    if (!contacts.length) return reply(400, { error: 'contact_required' })
    const saved = await db.from('rdv_ignored_contacts').upsert(contacts.map(([key, contact]) => ({
      practitioner_id: pid, contact_key: key, contact: String(contact).trim(), label: label || null, created_by: userId,
    })), { onConflict: 'practitioner_id,contact_key' })
    if (saved.error) return reply(503, { error: 'ignored_unavailable' })

    // Ses demandes venues des messages, encore ouvertes, sont rangées dans les archives (réversible).
    const keys = contacts.map(([key]) => key)
    const open = await db.from('booking_requests').select('id, customer_phone, customer_email')
      .eq('practitioner_id', pid).in('status', ['pending', 'contacted']).is('confirmed_booking_id', null)
      .not('source_conversation_id', 'is', null).limit(500)
    const ids = open.error ? [] : (open.data || []).filter((r) => requestKeys(r).some((k) => keys.includes(k))).map((r) => r.id)
    let archived = 0
    if (ids.length) {
      const done = await db.from('booking_requests').update({ status: 'handled', updated_at: new Date().toISOString() })
        .in('id', ids).in('status', ['pending', 'contacted']).is('confirmed_booking_id', null).select('id')
      archived = done.error ? 0 : (done.data || []).length
    }
    return reply(200, { ok: true, archived, incomplete: Boolean(open.error) || archived < ids.length })
  }

  if (method === 'DELETE') {
    const key = String(body.contact_key || '')
    if (!key || key.length > 254) return reply(400, { error: 'invalid_request' })
    const { error } = await db.from('rdv_ignored_contacts').delete().eq('practitioner_id', pid).eq('contact_key', key)
    return error ? reply(503, { error: 'ignored_unavailable' }) : reply(200, { ok: true })
  }
  return reply(405, { error: 'Method not allowed' })
}

// ── Réception d'un message ──────────────────────────────────────────────────

// Une demande vient d'être créée : un simple merci, ou un mot qui n'attend rien
// d'une personne déjà traitée, part directement aux archives. Jamais supprimé.
export async function archiveIfNothingExpected(db, { practitionerId, requestId, payload }) {
  const text = payload.message_text
  if (!text || expectsAnswer(text)) return false
  try {
    if (!isThanks(text)) {
      const { data, error } = await db.from('booking_requests').select('id, source_conversation_id, customer_phone, customer_email')
        .eq('practitioner_id', practitionerId).eq('status', 'handled').order('updated_at', { ascending: false }).limit(500)
      const keys = contactKeys(payload)
      const known = !error && (data || []).some((r) => r.id !== requestId
        && ((payload.conversation_id && r.source_conversation_id === payload.conversation_id) || requestKeys(r).some((k) => keys.includes(k))))
      if (!known) return false
      // « Rdv pris vendredi » sans rendez-vous enregistré : surtout ne pas le ranger.
      const booked = await db.from('bookings').select('starts_at, customer_phone, customer_email, status')
        .eq('practitioner_id', practitionerId).eq('status', 'confirmed').gt('starts_at', new Date().toISOString()).limit(1000)
      if (booked.error || !(booked.data || []).some((b) => requestKeys(b).some((k) => keys.includes(k)))) return false
    }
    const now = new Date().toISOString()
    const { data, error } = await db.from('booking_requests').update({ status: 'handled', auto_archived_at: now, updated_at: now })
      .eq('id', requestId).eq('practitioner_id', practitionerId).eq('status', 'pending').is('confirmed_booking_id', null).select('id')
    return !error && Boolean(data?.length)
  } catch { return false }
}
