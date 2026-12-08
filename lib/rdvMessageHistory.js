import { normalizePhone } from './lumiaRdvIntake.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TABLES = { request: 'booking_requests', offer: 'booking_slot_offers' }
const LIMIT = 50

// Read-only: never accept a phone number or owner id from the client.
// Both the dossier and the inbox must belong to the authenticated owner.
export async function getRdvMessageHistory({ db, userId, query, now = new Date() }) {
  const pid = String(query.practitioner_id || '')
  const id = String(query.id || '')
  const kind = String(query.kind || '')
  const result = (status, body) => ({ status, body })
  if (!userId) return result(401, { error: 'unauthorized' })
  if (!UUID.test(pid) || !UUID.test(id) || !Object.hasOwn(TABLES, kind)) return result(400, { error: 'invalid_dossier' })
  const owner = await db.from('booking_practitioners').select('id').eq('id', pid).eq('owner_id', userId).maybeSingle()
  if (owner.error) return result(503, { error: 'history_unavailable' })
  if (!owner.data) return result(403, { error: 'forbidden' })
  const dossier = await db.from(TABLES[kind]).select('id, customer_phone').eq('id', id).eq('practitioner_id', pid).maybeSingle()
  if (dossier.error) return result(503, { error: 'history_unavailable' })
  if (!dossier.data) return result(404, { error: 'dossier_not_found' })
  const phone = normalizePhone(dossier.data.customer_phone)
  if (!phone) return result(200, { messages: [], reason: 'no_phone', truncated: false })
  const floor = new Date(now.getTime() - 90 * 86400000).toISOString()
  const { data, error } = await db.from('lumia_message_inbox')
    .select('id, source_channel, message_text, message_sent_at, is_from_me')
    .eq('owner_id', userId)
    .eq('counterpart', phone)
    .in('source_channel', ['sms', 'imessage', 'rcs'])
    .gte('message_sent_at', floor)
    .order('message_sent_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(LIMIT + 1)
  if (error) return result(503, { error: 'history_unavailable' })
  const rows = data || []
  return result(200, { messages: rows.slice(0, LIMIT).reverse(), truncated: rows.length > LIMIT })
}
