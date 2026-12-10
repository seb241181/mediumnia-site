import { readIdPages } from './rdvDayPayments.js'

// This is a follow-up list, not a financial ledger or a cancellation action.
const START = '2026-11-01T00:00:00+01:00'
const keyOf = h => String(h.customer_email || '').trim().toLowerCase()
const latest = rows => [...(Array.isArray(rows) ? rows : rows ? [rows] : [])].sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
export function summarizeIncompleteReservations(holds, bookings, now = Date.now()) {
  const confirmedByEmail = new Map()
  for (const b of bookings || []) {
    const key = keyOf(b)
    if (b.status === 'confirmed' && key) confirmedByEmail.set(key, Math.max(confirmedByEmail.get(key) || 0, Date.parse(b.created_at) || 0))
  }
  const groups = new Map()
  let expiredAttempts = 0
  for (const h of holds || []) {
    if (h.converted_booking_id || h.status === 'converted') continue
    const bank = latest(h.bank)
    const paypal = latest(h.paypal)
    const isExpired = Number.isFinite(Date.parse(h.expires_at)) && Date.parse(h.expires_at) <= now
    const bankPending = bank?.status === 'pending'
    const uncertain = ['payment_capturing','payment_captured'].includes(h.status) || Boolean(paypal?.captured_at) || Boolean(paypal?.paypal_capture_id) || paypal?.status === 'captured' || ['payment_capturing','capture_in_progress','capture_uncertain','captured_pending_reconciliation'].includes(paypal?.status)
    const incomplete = isExpired && ['payment_pending','expired'].includes(h.status) && (['expired','order_pending','payment_pending'].includes(paypal?.status) || bankPending)
    if (!incomplete && !uncertain) continue
    if (incomplete) expiredAttempts++
    const key = keyOf(h) || h.id
    const recovered = Boolean(confirmedByEmail.get(key) >= Date.parse(h.created_at))
    const priority = uncertain ? 3 : bankPending ? 2 : 1
    // A later booking does not settle a separate transfer or uncertain capture.
    if (recovered && priority === 1) continue
    const row = {
      id: h.id, name: [h.customer_first_name,h.customer_last_name].filter(Boolean).join(' '),
      email: h.customer_email || null, phone: h.customer_phone || null, starts_at: h.starts_at,
      created_at: h.created_at, expires_at: h.expires_at, amount_cents: bankPending ? bank.amount_cents : paypal?.amount_cents ?? h.reservation_payment_cents,
      reason: uncertain ? 'payment_review' : bankPending ? 'bank_review' : 'expired_paypal',
      reference: bankPending ? bank.transfer_reference : null, recovered, attempts: 1, priority,
    }
    const groupKey = priority > 1 ? h.id : key
    const old = groups.get(groupKey)
    if (!old) groups.set(groupKey,row)
    else if (Date.parse(row.created_at) > Date.parse(old.created_at)) groups.set(groupKey,{...row,attempts:old.attempts+1})
    else old.attempts++
  }
  const rows = [...groups.values()].sort((a,b) => b.priority-a.priority || Date.parse(b.created_at)-Date.parse(a.created_at))
  return { rows, expired_attempts: expiredAttempts }
}

export async function getIncompleteReservations({supabase,userId,practitionerId}) {
  if (!practitionerId) return {status:400,body:{error:'practitioner_required'}}
  const {data:owner,error:ownerError} = await supabase.from('booking_practitioners').select('id').eq('id',practitionerId).eq('owner_id',userId).maybeSingle()
  if (ownerError) return {status:503,body:{error:'owner_lookup_failed'}}
  if (!owner) return {status:403,body:{error:'forbidden'}}
  const [holds,bookings] = await Promise.all([
    readIdPages(() => supabase.from('rdv_booking_holds').select('id,customer_first_name,customer_last_name,customer_email,customer_phone,starts_at,created_at,expires_at,status,converted_booking_id,reservation_payment_cents,paypal:rdv_paypal_payments(status,created_at,amount_cents,captured_at,paypal_capture_id),bank:rdv_bank_booking_requests(status,created_at,amount_cents,transfer_reference)').eq('practitioner_id',practitionerId).is('converted_booking_id',null).gte('created_at',START),100),
    readIdPages(() => supabase.from('bookings').select('id,customer_email,status,created_at').eq('practitioner_id',practitionerId).eq('status','confirmed').gte('created_at',START),100),
  ])
  if (holds.error || bookings.error) return {status:503,body:{error:'incomplete_reservations_unavailable'}}
  return {status:200,body:summarizeIncompleteReservations(holds.data,bookings.data)}
}
