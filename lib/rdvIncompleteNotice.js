import { getRdvDepositPayPalOrder, rdvDepositCustomId, formatRdvDepositAmount } from './rdvDepositPayPal.js'
import { sendEmail } from './transactionalEmail.js'

export const noticeText = [
  'Bonjour,',
  'Votre demande de rendez-vous sur MediumIA a expiré sans confirmation de réservation.',
  'Ne vous déplacez pas sans confirmation de MediumIA. Si vous avez effectué un règlement ou si vous avez un doute, ne payez pas une seconde fois. Répondez à cet e-mail pour que nous vérifiions votre dossier.',
  'Aurélie\nSecrétariat de Sébastien 😇',
].join('\n\n')

// Neither an expired hold nor an HTTP error establishes the outcome of an order.
export async function processNotice(db,hold,since,{lookup=getRdvDepositPayPalOrder,send=sendEmail,now=Date.now()}={}) {
  const p = hold.paypal
  const email = hold.customer_email?.trim().toLowerCase()
  if (!(Date.parse(hold.created_at) >= Date.parse(since) && Date.parse(hold.expires_at) <= now && Date.parse(hold.starts_at) > now)
    || hold.converted_booking_id || hold.followup || hold.bank || !['payment_pending','expired'].includes(hold.status)
    || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email || '') || !p?.paypal_order_id || p.capture_attempts !== 0
    || p.last_error_code || p.paypal_capture_id || p.captured_at || !['order_pending','expired'].includes(p.status)
    || p.amount_cents !== hold.reservation_payment_cents || p.currency !== 'EUR') return 'excluded'
  const {cfg,data} = await lookup(p.paypal_order_id)
  const unit = data?.purchase_units?.[0]
  if (data?.status !== 'VOIDED' || data.id !== p.paypal_order_id || cfg.env !== p.paypal_env ||
      !Array.isArray(data.purchase_units) || data.purchase_units.length !== 1 || !unit || unit.payments != null ||
      unit.reference_id !== cfg.referenceId || unit.custom_id !== rdvDepositCustomId(hold.id) ||
      unit.amount?.currency_code !== 'EUR' || unit.amount?.value !== formatRdvDepositAmount(p.amount_cents)) return 'unverified'
  const claim = await db.rpc('rdv_claim_incomplete_notice',{
    p_hold:hold.id,p_order:data.id,p_env:cfg.env,p_since:since,p_email:email,p_cents:p.amount_cents,
  })
  if (claim.error) return 'review'
  if (claim.data !== true) return 'excluded'
  // Never release a claim on timeout, including failure to store delivery status.
  let state = 'review'
  try {
    const result = await send({to:email,subject:'Votre demande de rendez-vous MediumIA reste non confirmée',
      text:noticeText, html:'<p>'+noticeText.replaceAll('\n','<br>')+'</p>',idempotencyKey:'rdv-incomplete-'+hold.id})
    if (result?.status === 'sent' && result.id) state = 'sent'
  } catch { /* delivery uncertain */ }
  const saved = await db.from('rdv_incomplete_followup').update({mail_state:state})
    .eq('id',hold.id).eq('mail_state','claimed').select('id').single()
  return saved.error || !saved.data ? 'review' : state
}

// Called only by the authenticated sweep. Two independent opt-ins, no historical backfill.
export async function sweepIncompleteNotices(db) {
  const {data:activations,error} = await db.from('rdv_incomplete_notice_activation').select('practitioner_id,enabled_at')
  if (error) return {unavailable:true}
  const counts = {}
  for (const a of activations) {
    const now = new Date().toISOString()
    const {data,error} = await db.from('rdv_booking_holds')
      .select('id,status,customer_email,converted_booking_id,created_at,expires_at,starts_at,reservation_payment_cents,paypal:rdv_paypal_payments!inner(paypal_order_id,paypal_env,amount_cents,currency,capture_attempts,last_error_code,status,captured_at,paypal_capture_id),bank:rdv_bank_booking_requests(id),followup:rdv_incomplete_followup(id)')
      .eq('practitioner_id',a.practitioner_id).gte('created_at',a.enabled_at).lte('expires_at',now).gt('starts_at',now)
      .in('status',['expired','payment_pending']).is('converted_booking_id',null).is('bank',null).is('followup',null)
      .order('starts_at').limit(10)
    if (error) return {...counts,unavailable:true}
    for (const hold of data) {
      const outcome = await processNotice(db,hold,a.enabled_at).catch(()=>'review')
      counts[outcome]=(counts[outcome] || 0)+1
    }
  }
  return counts
}
