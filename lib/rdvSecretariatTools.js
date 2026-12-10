// Outils du secrétariat : note du planning, recherche par téléphone et
// étiquette de suivi des demandes. Aucune de ces fonctions ne crée de
// rendez-vous, n'envoie de message, ne touche Google Agenda ni un paiement.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const FOLLOWUP_STATES = Object.freeze(['waitlist', 'awaiting_reply', 'awaiting_booking'])
const NOTE_MAX = 2000

const result = (status, body) => ({ status, body })

async function ownsPractitioner(db, userId, practitionerId) {
  if (!UUID_RE.test(String(practitionerId || ''))) return { status: 400 }
  const { data, error } = await db.from('booking_practitioners').select('id')
    .eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  if (error) return { status: 503 }
  return data ? { ok: true } : { status: 403 }
}

function validDate(value) {
  if (!DATE_RE.test(String(value || ''))) return false
  const parsed = new Date(`${value}T12:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export async function handleDayNote({ db, userId, method, query = {}, body = {} }) {
  const practitionerId = method === 'GET' ? query.practitioner_id : body.practitioner_id
  const date = method === 'GET' ? query.date : body.date
  const owner = await ownsPractitioner(db, userId, practitionerId)
  if (!owner.ok) return result(owner.status, { error: owner.status === 503 ? 'note_unavailable' : 'forbidden' })
  if (!validDate(date)) return result(400, { error: 'invalid_date' })

  if (method === 'GET') {
    const { data, error } = await db.from('rdv_day_notes').select('body, updated_at')
      .eq('practitioner_id', practitionerId).eq('note_date', date).maybeSingle()
    if (error) return result(503, { error: 'note_unavailable' })
    return result(200, { date, body: data?.body || '', updated_at: data?.updated_at || null })
  }
  if (method !== 'PUT') return result(405, { error: 'Method not allowed' })
  const text = typeof body.body === 'string' ? body.body.replace(/\r\n/g, '\n').trim() : null
  if (text == null || text.length > NOTE_MAX) return result(400, { error: 'invalid_note' })
  if (!text) {
    const { error } = await db.from('rdv_day_notes').delete().eq('practitioner_id', practitionerId).eq('note_date', date)
    if (error) return result(503, { error: 'note_unavailable' })
    return result(200, { date, body: '', updated_at: null })
  }
  const { data, error } = await db.from('rdv_day_notes').upsert({
    practitioner_id: practitionerId, note_date: date, body: text, updated_by: userId, updated_at: new Date().toISOString(),
  }, { onConflict: 'practitioner_id,note_date' }).select('body, updated_at').single()
  if (error) return result(503, { error: 'note_unavailable' })
  return result(200, { date, body: data.body, updated_at: data.updated_at })
}

// Compare les 9 derniers chiffres : « 06 12 34 56 78 », « +33612345678 » et
// « 0033 6 12 34 56 78 » désignent le même numéro.
export function phoneKey(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 6 ? digits.slice(-9) : ''
}

export async function searchByPhone({ db, userId, query = {} }) {
  const practitionerId = query.practitioner_id
  const owner = await ownsPractitioner(db, userId, practitionerId)
  if (!owner.ok) return result(owner.status, { error: owner.status === 503 ? 'search_unavailable' : 'forbidden' })
  const key = phoneKey(query.phone)
  if (!key) return result(400, { error: 'phone_too_short' })
  const [bookings, requests] = await Promise.all([
    db.from('bookings')
      .select('id, starts_at, ends_at, status, customer_first_name, customer_last_name, customer_phone, service:booking_services(title)')
      .eq('practitioner_id', practitionerId).not('customer_phone', 'is', null)
      .order('starts_at', { ascending: false }).limit(3000),
    db.from('booking_requests')
      .select('id, created_at, status, customer_first_name, customer_last_name, customer_phone, proposed_starts_at, scheduled_at')
      .eq('practitioner_id', practitionerId).not('customer_phone', 'is', null)
      .order('created_at', { ascending: false }).limit(1000),
  ])
  if (bookings.error || requests.error) return result(503, { error: 'search_unavailable' })
  const matches = row => phoneKey(row.customer_phone).endsWith(key)
  return result(200, {
    bookings: (bookings.data || []).filter(matches).slice(0, 30).map(row => ({
      id: row.id, starts_at: row.starts_at, ends_at: row.ends_at, status: row.status,
      customer_name: [row.customer_first_name, row.customer_last_name].filter(Boolean).join(' '),
      customer_phone: row.customer_phone, service_title: row.service?.title || null,
    })),
    requests: (requests.data || []).filter(matches).slice(0, 20).map(row => ({
      id: row.id, created_at: row.created_at, status: row.status,
      customer_name: [row.customer_first_name, row.customer_last_name].filter(Boolean).join(' '),
      customer_phone: row.customer_phone, proposed_starts_at: row.proposed_starts_at, scheduled_at: row.scheduled_at,
    })),
  })
}

export async function setRequestFollowup({ db, userId, body = {} }) {
  const { id, practitioner_id: practitionerId } = body
  const state = body.followup_state ?? null
  const owner = await ownsPractitioner(db, userId, practitionerId)
  if (!owner.ok) return result(owner.status, { error: owner.status === 503 ? 'followup_unavailable' : 'forbidden' })
  if (!UUID_RE.test(String(id || ''))) return result(400, { error: 'invalid_request' })
  if (state !== null && !FOLLOWUP_STATES.includes(state)) return result(400, { error: 'invalid_followup_state' })
  const patch = { followup_state: state, followup_at: state ? new Date().toISOString() : null, updated_at: new Date().toISOString() }
  // Une demande classée « Déjà traité » revient en attente si on lui donne un suivi.
  const current = await db.from('booking_requests').select('id, status, confirmed_booking_id')
    .eq('id', id).eq('practitioner_id', practitionerId).maybeSingle()
  if (current.error) return result(503, { error: 'followup_unavailable' })
  if (!current.data) return result(404, { error: 'request_not_found' })
  if (state && current.data.status === 'handled' && !current.data.confirmed_booking_id) patch.status = 'pending'
  if (state && ['scheduled', 'rejected', 'cancelled'].includes(current.data.status)) return result(409, { error: 'request_closed' })
  const { data, error } = await db.from('booking_requests').update(patch)
    .eq('id', id).eq('practitioner_id', practitionerId).select('*').maybeSingle()
  if (error) return result(503, { error: 'followup_unavailable' })
  if (!data) return result(409, { error: 'request_changed' })
  return result(200, { request: data })
}
