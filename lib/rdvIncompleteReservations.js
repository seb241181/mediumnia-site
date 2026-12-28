import { readIdPages } from './rdvDayPayments.js'

// This is a follow-up list, not a financial ledger or a cancellation action.
const START = '2026-09-01T00:00:00+02:00'
// Essai PayPal jamais validé, remplacé par un autre essai ou par un virement : rien n'a pu être encaissé.
const ABANDONED = ['switched_to_bank', 'superseded_by_retry']
const keyOf = h => String(h.customer_email || '').trim().toLowerCase()
const latest = rows => [...(Array.isArray(rows) ? rows : rows ? [rows] : [])].sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
export function summarizeIncompleteReservations(holds, bookings, now = Date.now()) {
  const confirmedByContact = new Map()
  const confirmedSlots = new Set()
  const blocked = new Set()
  const phones = h => String(h.customer_phone || '').replace(/\D/g,'').slice(-9)
  const related = h => [keyOf(h),phones(h)].filter(Boolean)
  const block = h => related(h).forEach(k => blocked.add(k))
  for (const b of bookings || []) if (b.status === 'confirmed') {
    for (const k of related(b)) {
      confirmedByContact.set(k,Math.max(confirmedByContact.get(k)||0,Date.parse(b.created_at)||0))
      if (b.starts_at) confirmedSlots.add(k+':'+Date.parse(b.starts_at))
    }
  }
  const groups = new Map()
  let expiredAttempts = 0
  for (const h of holds || []) {
    const follow = latest(h.followup)
    const state = follow?.state || 'todo'
    if (state !== 'todo' || follow?.mail_state) block(h)
    if (h.converted_booking_id || h.status === 'converted') continue
    const bank = latest(h.bank)
    const paypal = latest(h.paypal)
    const isExpired = Number.isFinite(Date.parse(h.expires_at)) && Date.parse(h.expires_at) <= now
    const bankPending = bank?.status === 'pending'
    const uncertain = paypal?.status === 'capturing' || paypal?.capture_attempts > 0 || Boolean(paypal?.last_error_code && !ABANDONED.includes(paypal.last_error_code)) || ['payment_capturing','payment_captured'].includes(h.status) || Boolean(paypal?.captured_at) || Boolean(paypal?.paypal_capture_id) || paypal?.status === 'captured' || ['payment_capturing','capture_in_progress','capture_uncertain','captured_pending_reconciliation'].includes(paypal?.status)
    if (bankPending || uncertain || (!isExpired && h.status === 'payment_pending')) block(h)
    const incomplete = isExpired && ['payment_pending','expired'].includes(h.status) && (['expired','order_pending','payment_pending'].includes(paypal?.status) || bankPending)
    // Un virement en attente garde son créneau sans limite : il reste à confirmer, même non expiré.
    if (!incomplete && !uncertain && !bankPending) continue
    if (incomplete) expiredAttempts++
    const key = keyOf(h) || h.id
    const recovered = related(h).some(k => confirmedByContact.get(k) >= Date.parse(h.created_at)) ||
      related(h).some(k => confirmedSlots.has(k+':'+Date.parse(h.starts_at)))
    const priority = uncertain ? 3 : bankPending ? 2 : 1
    // A later booking does not settle a separate transfer or uncertain capture.
    if (recovered && priority === 1) continue
    const row = {
      state, version: follow?.version || 0, changed_at: follow?.changed_at, mail_state: follow?.mail_state,
      id: h.id, name: [h.customer_first_name,h.customer_last_name].filter(Boolean).join(' '),
      email: h.customer_email || null, phone: h.customer_phone || null, starts_at: h.starts_at,
      created_at: h.created_at, expires_at: h.expires_at, amount_cents: bankPending ? bank.amount_cents : paypal?.amount_cents ?? h.reservation_payment_cents,
      reason: uncertain ? 'payment_review' : bankPending ? 'bank_review' : 'expired_paypal',
      reference: bankPending ? bank.transfer_reference : null, approved: paypal?.paypal_order_state === 'APPROVED', recovered, attempts: 1, priority,
    }
    const groupKey = priority > 1 ? h.id : key
    const old = groups.get(groupKey)
    if (!old) groups.set(groupKey,row)
    else if (Date.parse(row.created_at) > Date.parse(old.created_at)) groups.set(groupKey,{...row,attempts:old.attempts+1})
    else old.attempts++
  }
  const rows = [...groups.values()].sort((a,b) => b.priority-a.priority || Date.parse(b.created_at)-Date.parse(a.created_at))
  const seen = new Set()
  const report = { new_24h: [], upcoming_48h: [], review: [] }
  for (const row of rows) {
    const keys = related({customer_email: row.email, customer_phone: row.phone})
    row.contact_allowed = row.priority === 1 && row.state === 'todo' && keys.length > 0 &&
      !keys.some(k => blocked.has(k) || seen.has(k))
    if (row.priority > 1 || ['claimed','review'].includes(row.mail_state)) report.review.push(row.id)
    if (!row.contact_allowed) continue
    keys.forEach(k => seen.add(k))
    const until = Date.parse(row.starts_at) - now
    if (Date.parse(row.expires_at) >= now - 86400000) report.new_24h.push(row.id)
    if (until >= 0 && until <= 172800000) report.upcoming_48h.push(row.id)
  }
  return { rows, report, expired_attempts: expiredAttempts }
}

export async function getIncompleteReservations({supabase,userId,practitionerId}) {
  if (!practitionerId) return {status:400,body:{error:'practitioner_required'}}
  const {data:owner,error:ownerError} = await supabase.from('booking_practitioners').select('id').eq('id',practitionerId).eq('owner_id',userId).maybeSingle()
  if (ownerError) return {status:503,body:{error:'owner_lookup_failed'}}
  if (!owner) return {status:403,body:{error:'forbidden'}}
  return loadIncompleteReservations(supabase,practitionerId)
}

export async function loadIncompleteReservations(supabase,practitionerId,now=Date.now()) {
  const [holds,bookings] = await Promise.all([
    readIdPages(() => supabase.from('rdv_booking_holds').select('id,customer_first_name,customer_last_name,customer_email,customer_phone,starts_at,created_at,expires_at,status,converted_booking_id,reservation_payment_cents,paypal:rdv_paypal_payments(status,created_at,amount_cents,captured_at,paypal_capture_id,capture_attempts,last_error_code,paypal_order_state),followup:rdv_incomplete_followup(state,version,changed_at,mail_state),bank:rdv_bank_booking_requests(status,created_at,amount_cents,transfer_reference)').eq('practitioner_id',practitionerId).is('converted_booking_id',null).gte('created_at',START),100),
    readIdPages(() => supabase.from('bookings').select('id,customer_email,customer_phone,starts_at,status,created_at').eq('practitioner_id',practitionerId).eq('status','confirmed').gte('created_at',START),100),
  ])
  if (holds.error || bookings.error) return {status:503,body:{error:'incomplete_reservations_unavailable'}}
  return {status:200,body:summarizeIncompleteReservations(holds.data,bookings.data,now)}
}

export async function setIncompleteFollowup({supabase,userId,practitionerId,input}) {
  if (!userId || !practitionerId || !input.id || !['todo','contacted','waiting','resolved','stop'].includes(input.state) ||
      !Number.isSafeInteger(input.version) || input.version < 0) return {status:400,body:{error:'invalid_followup'}}
  const {data,error} = await supabase.rpc('rdv_set_incomplete_followup',{
    p_practitioner:practitionerId,p_actor:userId,p_hold:input.id,p_state:input.state,p_version:input.version,
  })
  if (error) return {status:503,body:{error:'followup_unavailable'}}
  return data === true ? {status:200,body:{ok:true}} : {status:409,body:{error:'followup_conflict'}}
}
