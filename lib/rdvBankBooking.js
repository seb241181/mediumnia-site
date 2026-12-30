import { syncBookingPaymentDescription } from './rdvPaymentCalendarProjection.js'
import { titreSansTiret } from './sansTiretsLongs.js'
import { RDV_TERMS_VERSION, RDV_TERMS_URL, rdvRefundGuidance } from './rdvCancellationTerms.js'
/* global process */
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { recordBookingConsent } from './marketingConsent.js'
import { validateServerAvailability } from './rdvDepositApiHandler.js'
import { sendEmail, escapeHtml } from './transactionalEmail.js'
import { cancelProvisionalGoogleEventForBankHold, createProvisionalGoogleEventForBankHold, promoteProvisionalGoogleEventToBooking, syncBankBookingWithoutProvisional } from './rdvBankGoogleSync.js'
import { createCancellationToken, bookingCancellationUrl } from './bookingCancellation.js'
import { buildRdvDepositConfirmation } from './rdvDepositConfirmationEmail.js'
import { accountSpaceUrl } from './rdvContactMode.js'
import { parseParisWallTime } from './rdvAgendaOperations.js'
import { bankSettleInfo, settlePastBankRequest } from './rdvBankSettle.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const MIN_LEAD_HOURS = 24
const NO_EXPIRY = '9999-12-31T00:00:00Z'
// En dessous de 4 jours, un virement classique risque d'arriver trop tard : on demande l'instantané.
const INSTANT_UNDER_HOURS = 96
export const needsInstantTransfer = (startsAt, now = Date.now()) => new Date(startsAt).getTime() < now + INSTANT_UNDER_HOURS * 3600000
const INSTANT_NOTE = 'Votre séance est proche : faites un virement instantané aujourd’hui. Choisissez « virement instantané » dans votre banque, il arrive en général en quelques secondes.'
const TERMS_VERSION = RDV_TERMS_VERSION
const MONEY = n => (Number(n) / 100).toFixed(2).replace('.', ',') + ' €'
export const bankDetails = () => ({
  holder: String(process.env.BOOKING_BANK_HOLDER || '').trim(),
  iban: String(process.env.BOOKING_BANK_IBAN || '').replace(/\s/g,'').toUpperCase(),
  bic: String(process.env.BOOKING_BANK_BIC || '').replace(/\s/g,'').toUpperCase(),
})
export const bankReady = () => {
  const b = bankDetails()
  return !!(b.holder && /^FR[0-9A-Z]{25}$/.test(b.iban) && isSupabaseConfigured())
}
function sanitizeError(code) {
  return ['bank_too_close','payment_in_progress','slot_unavailable','daily_limit_reached','checkout_context_changed',
    'outside_horizon','invalid_customer','request_expired','service_not_payable'].includes(code) ? code : 'bank_booking_unavailable'
}
// Vérifie qu'une demande en cours décrit encore le même contexte que la requête
// que la cliente rejoue : client (email), praticien, prestation et créneau.
// Même règle que la garde SQL du RPC (checkout_context_changed), mais déplacée
// avant validateServerAvailability pour éviter que notre propre événement Google
// provisoire bloque le retry du client.
export function bankRequestContextMatches(hold, { practitionerId, serviceId, date, time, email }) {
  if (!hold) return false
  if (hold.practitioner_id !== practitionerId) return false
  if (hold.service_id !== serviceId) return false
  if (String(hold.customer_email || '').toLowerCase() !== String(email || '').trim().toLowerCase()) return false
  const d = new Date(hold.starts_at)
  if (Number.isNaN(d.getTime())) return false
  const g = {}
  for (const p of new Intl.DateTimeFormat('fr-FR', {
    year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', hour12:false, timeZone:'Europe/Paris',
  }).formatToParts(d)) if (p.type !== 'literal') g[p.type] = p.value
  const hour = g.hour === '24' ? '00' : g.hour
  return `${g.year}-${g.month}-${g.day}` === date && `${hour}:${g.minute}` === time
}
export function bankMail({firstName,serviceTitle,startsAt,amountCents,deadline,reference,bank,afterFailure=false}) {
  const when = new Intl.DateTimeFormat('fr-FR', {dateStyle:'full',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(startsAt))
  const persistent = Date.parse(deadline) >= Date.parse('9999-01-01T00:00:00Z')
  const by = persistent ? null : new Intl.DateTimeFormat('fr-FR', {dateStyle:'full',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(deadline))
  const instant = needsInstantTransfer(startsAt)
  const failed = 'Votre paiement en ligne n’est pas passé, mais votre rendez-vous est bien enregistré. Voici le RIB pour faire votre virement avant la séance.'
  const lines = [
    'Bonjour '+firstName+',','',...(afterFailure ? [failed] : []),persistent ? 'Votre rendez-vous est réservé. Votre virement reste à vérifier par Sébastien.' : 'Votre créneau est provisoirement bloqué, mais votre rendez-vous n’est pas encore confirmé.',
    'Prestation : '+titreSansTiret(serviceTitle),'Date : '+when,'Virement demandé : '+MONEY(amountCents),
    'Référence à indiquer impérativement : '+reference,'Titulaire : '+bank.holder,
    'IBAN : '+bank.iban,'BIC : '+(bank.bic || 'non nécessaire pour un virement SEPA dans l’EEE'),
    ...(instant ? [INSTANT_NOTE] : []),
    ...(persistent ? ['Votre créneau n’est pas annulé automatiquement. Merci de réaliser le virement avant la séance. Sébastien vérifiera sa réception.'] : ['Date limite de réception et validation : '+by,'Le créneau sera libéré si le paiement n’est pas réceptionné et validé avant cette échéance.']),
    'Ne payez pas une deuxième fois si le virement est déjà parti : contactez Sébastien en précisant la référence.',
    'Conditions de réservation et d’annulation : '+RDV_TERMS_URL,
    'Pensez à vérifier les courriers indésirables (spams) pour les futurs e-mails de MediumIA.',
    'À bientôt,','Sébastien · MediumIA',
  ]
  return {
    subject:afterFailure&&persistent ? 'MediumIA : votre rendez-vous est enregistré, voici le RIB' : persistent ? 'MediumIA : rendez-vous réservé, virement à vérifier' : 'MediumIA : virement demandé, créneau bloqué provisoirement',
    text:lines.join('\n'),
    html:'<!doctype html><html lang="fr"><meta charset="utf-8"><body style="font-family:Georgia,serif;color:#1A1535;max-width:650px;margin:auto;padding:24px;"><h2>MediumIA : virement bancaire</h2>'+
      '<p>Bonjour '+escapeHtml(firstName)+',</p>'+(afterFailure ? '<p>'+escapeHtml(failed)+'</p>' : '')+'<p><strong>'+(persistent ? 'Votre rendez-vous est réservé. Votre virement reste à vérifier par Sébastien.' : 'Votre créneau est bloqué provisoirement, mais non confirmé tant que le virement n’est pas reçu et validé.')+'</strong></p>'+
      '<p>Prestation : '+escapeHtml(titreSansTiret(serviceTitle))+'<br>Date : '+escapeHtml(when)+'<br>Montant : <strong>'+MONEY(amountCents)+'</strong></p>'+
      '<div style="padding:16px;background:#f5f0e5;border-radius:10px;"><p>Référence obligatoire : <strong>'+escapeHtml(reference)+'</strong></p>'+
      '<p>Titulaire : '+escapeHtml(bank.holder)+'<br>IBAN : '+escapeHtml(bank.iban)+'<br>BIC : '+escapeHtml(bank.bic || 'non requis dans l’EEE')+'</p></div>'+
      (instant ? '<p><strong>'+escapeHtml(INSTANT_NOTE)+'</strong></p>' : '')+
      (persistent ? '<p>Votre créneau n’est pas annulé automatiquement. Merci de réaliser le virement avant la séance. Sébastien vérifiera sa réception.</p>' : '<p><strong>Limite de réception et validation : '+escapeHtml(by)+'</strong>. Après cette échéance, le créneau est automatiquement libéré.</p>')+
      '<p>Un virement déjà envoyé ? Ne payez pas une seconde fois ; écrivez à contact@mediumia.fr avec votre référence.</p>'+
      '<p><a href="'+RDV_TERMS_URL+'">Consulter les conditions de réservation et d’annulation</a>.</p>'+
      '<p><strong>Pensez à consulter le dossier spam ou courriers indésirables.</strong></p><p>Sébastien · MediumIA</p></body></html>',
  }
}
export async function handleBankBookingPublic(req,res,action) {
  res.setHeader('Cache-Control','no-store')
  if(action==='config' && req.method==='GET') return res.status(200).json({enabled:bankReady(),minLeadHours:MIN_LEAD_HOURS,instantUnderHours:INSTANT_UNDER_HOURS})
  if(action!=='create'||req.method!=='POST')return res.status(405).json({error:'method_not_allowed'})
  if(!bankReady())return res.status(503).json({error:'bank_booking_unavailable'})
  if(req.body?.offer_token)return res.status(400).json({error:'bank_booking_unavailable'})
  if(req.body?.termsAccepted!==true||req.body?.earlyPerformance!==true)return res.status(400).json({error:'terms_required'})
  const {practitioner_slug,service_slug,date,time,customer,client_checkout_id,payment_choice}=req.body||{}
  if(practitioner_slug!=='sebastien-seguin'||!DAY_RE.test(date||'')||!TIME_RE.test(time||'')
    ||!UUID_RE.test(client_checkout_id||'')||!['arrhes','full_payment'].includes(payment_choice)
    ||!customer?.firstName||!customer?.lastName||!customer?.email)
    return res.status(400).json({error:'invalid_request'})
  const supabase=getSupabaseAdmin()
  const {data:practitioner}=await supabase.from('booking_practitioners')
    .select('id,slug,is_active,booking_enabled,min_advance_hours,booking_horizon_days').eq('slug',practitioner_slug).maybeSingle()
  if(!practitioner?.is_active||!practitioner?.booking_enabled)return res.status(503).json({error:'booking_unavailable'})
  const {data:service}=await supabase.from('booking_services')
    .select('id,slug,title,duration_min,modality,price_cents,reservation_payment_cents,reservation_payment_kind,booking_mode,is_active')
    .eq('slug',service_slug).eq('practitioner_id',practitioner.id).maybeSingle()
  if(!service?.is_active||service.booking_mode!=='instant'||service.reservation_payment_kind!=='arrhes')
    return res.status(400).json({error:'service_not_payable'})
  const selectedModality=service.modality?.includes('video')?'video':'in-person'
  // Paiement en ligne non abouti, séance en présence : confirmée, réglée le jour même.
  const onSite=req.body?.on_site===true&&selectedModality==='in-person'
  // Retry du client : si une demande existe déjà pour ce client_checkout_id
  // AVEC le même client, praticien, prestation et créneau, on renvoie ses
  // coordonnées sans refaire la validation de disponibilité (sinon notre propre
  // event Google provisoire bloquerait son retry). Si le contexte a changé, on
  // laisse le RPC répondre checkout_context_changed : jamais renvoyer les
  // coordonnées d'une ancienne demande si la cliente a modifié sa réservation.
  const existing = await supabase.from('rdv_bank_booking_requests')
    .select('id,transfer_reference,amount_cents,status,pending_email_sent_at,hold:rdv_booking_holds!inner(expires_at,converted_booking_id,practitioner_id,service_id,starts_at,customer_email)')
    .eq('client_checkout_id', client_checkout_id)
    .maybeSingle()
  const sameRequest = existing.data && bankRequestContextMatches(existing.data.hold, {
    practitionerId: practitioner.id, serviceId: service.id, date, time, email: customer.email,
  })
  // Réponse perdue : le rendez-vous est déjà confirmé, on le redit sans rien recréer.
  if (sameRequest && existing.data.status === 'on_site' && existing.data.hold?.converted_booking_id)
    return res.status(200).json(await announceOnSite(supabase, { result: { request_id: existing.data.id, booking_id: existing.data.hold.converted_booking_id, price_cents: service.price_cents } }))
  if (existing.data && !onSite && existing.data.status === 'pending'
    && bankRequestContextMatches(existing.data.hold, {
      practitionerId: practitioner.id, serviceId: service.id, date, time, email: customer.email,
    })) {
    const bank = bankDetails()
    const expires = existing.data.hold?.expires_at
    const persistent = Date.parse(expires) >= Date.parse('9999-01-01T00:00:00Z')
    return res.status(200).json({
      pending: true, idempotent: true, instant: needsInstantTransfer(existing.data.hold.starts_at),
      amountCents: existing.data.amount_cents, priceCents: service.price_cents,
      reference: existing.data.transfer_reference,
      expiresAt: persistent ? null : expires, noAutoExpiry: persistent,
      holder: bank.holder, iban: bank.iban, bic: bank.bic,
      emailStatus: existing.data.pending_email_sent_at ? 'already_sent' : 'pending',
    })
  }
  let slot
  // Horaire déjà gardé par sa propre demande : la base revérifie tout avant de confirmer.
  if(onSite&&sameRequest&&existing.data.status==='pending')slot={startsAt:new Date(existing.data.hold.starts_at),endsAt:new Date(Date.parse(existing.data.hold.starts_at)+service.duration_min*60000)}
  else try { slot=await validateServerAvailability({supabase,practitioner,service,date,time}) }
  catch { return res.status(409).json({error:'slot_unavailable'}) }
  if(slot.startsAt.getTime()<Date.now()+MIN_LEAD_HOURS*3600000)
    return res.status(409).json({error:'bank_too_close'})
  const {data:result,error}=await supabase.rpc(onSite?'create_rdv_on_site_booking':'create_rdv_bank_booking_request',{
    p_practitioner_id:practitioner.id,p_service_id:service.id,
    p_starts_at:slot.startsAt.toISOString(),p_ends_at:slot.endsAt.toISOString(),
    p_selected_modality:selectedModality,p_video_channel:customer.videoChannel||null,
    p_first_name:customer.firstName,p_last_name:customer.lastName,
    p_email:customer.email,p_phone:customer.phone||null,p_message:customer.message||null,
    p_client_checkout_id:client_checkout_id,p_payment_choice:payment_choice,
    p_terms_version:TERMS_VERSION,p_early_performance:true,
  })
  if(error){console.error('[bank-booking] creation SQL failed',error.code);return res.status(503).json({error:'bank_booking_unavailable'})}
  if(!result?.ok)return res.status(409).json({error:sanitizeError(result?.error)})
  // Marketing indépendant de la réservation : enregistrer le choix seulement
  // s'il a effectivement été proposé. Ne jamais bloquer le virement sur une panne.
  if (!result.existing && typeof customer.marketingOptIn === 'boolean') {
    try {
      const {data:requestRow}=await supabase.from('rdv_bank_booking_requests')
        .select('hold_id').eq('id',result.request_id).maybeSingle()
      if(requestRow?.hold_id)await recordBookingConsent(supabase,{
        email:customer.email,optIn:customer.marketingOptIn,holdId:requestRow.hold_id,
      })
    }catch { /* opt-in facultatif, sans effet sur le paiement */ }
  }
  if(onSite)return res.status(200).json(await announceOnSite(supabase,{result}))
  return res.status(200).json(await announceBankRequest(supabase,{result,service,startsAt:slot.startsAt,firstName:customer.firstName,email:customer.email,afterFailure:req.body?.after_failure===true}))
}
// Rendez-vous enregistré : le RIB part par e-mail et l'agenda Google est prévenu.
// Une panne d'e-mail ou de Google n'annule jamais la réservation.
export async function announceBankRequest(supabase,{result,service,startsAt,firstName,email,afterFailure=false,send=sendEmail,google=createProvisionalGoogleEventForBankHold}) {
  const bank=bankDetails()
  let mailStatus='pending'
  const {data:bankRow}=await supabase.from('rdv_bank_booking_requests').select('pending_email_sent_at,hold_id')
    .eq('id',result.request_id).single()
  if(bankRow&&!bankRow.pending_email_sent_at){
    const sent=await send({to:email,...bankMail({
      firstName,serviceTitle:service.title,startsAt,
      amountCents:result.amount_cents,deadline:result.expires_at,reference:result.reference,bank,afterFailure,
    }),idempotencyKey:'bank-pending/'+result.request_id})
    mailStatus=sent.status
    if(sent.status==='sent') await supabase.from('rdv_bank_booking_requests')
      .update({pending_email_sent_at:new Date().toISOString()}).eq('id',result.request_id).is('pending_email_sent_at',null)
  } else if(bankRow?.pending_email_sent_at)mailStatus='already_sent'
  // Événement Google provisoire (jaune banane) : jamais bloquant pour la cliente.
  // Repris automatiquement par retryBankHoldGoogleSync en cas d'indisponibilité Google.
  try {
    if(bankRow?.hold_id) await google({supabase,holdId:bankRow.hold_id})
  } catch { /* état persisté sur le hold, repris par retryBankHoldGoogleSync */ }
  const persistent=Date.parse(result.expires_at)>=Date.parse('9999-01-01T00:00:00Z')
  return {pending:true,amountCents:result.amount_cents,priceCents:service.price_cents,
    reference:result.reference,expiresAt:persistent?null:result.expires_at,
    instant:needsInstantTransfer(startsAt),noAutoExpiry:persistent,
    holder:bank.holder,iban:bank.iban,bic:bank.bic,emailStatus:mailStatus}
}
// Séance en présence confirmée sans acompte : agenda Google et e-mail de confirmation, sans RIB.
export async function announceOnSite(supabase,{result,finalize=finalizeBankBooking}) {
  const done=await finalize(supabase,result.booking_id,result.request_id).catch(()=>({emailStatus:'pending'}))
  return {pending:true,onSite:true,priceCents:result.price_cents,emailStatus:done.emailStatus}
}
async function listBankRequests(supabase,userId,practitionerId) {
  const {data:owned}=await supabase.from('booking_practitioners').select('id')
    .eq('id',practitionerId).eq('owner_id',userId).maybeSingle()
  if(!owned)return {status:403,body:{error:'forbidden'}}
  const {data,error}=await supabase.from('rdv_bank_booking_requests')
    .select('id,transfer_reference,amount_cents,payment_choice,status,confirmed_booking_id,created_at,hold:rdv_booking_holds!inner(practitioner_id,customer_first_name,customer_last_name,customer_email,customer_phone,starts_at,expires_at,status,service_id,service_price_cents,service:booking_services(title),terms_version,google_sync_status,google_sync_error)')
    .eq('hold.practitioner_id',practitionerId).neq('status','on_site').order('created_at',{ascending:false}).limit(100)
  if(error)return {status:500,body:{error:'bank_lookup_failed'}}
  // Afficher les remboursements de virements confirmés mais annulés.
  // Les coordonnées du payeur ne sont pas disponibles : remboursement bancaire manuel, jamais un débit automatique.
  const ids=(data||[]).filter(r=>r.confirmed_booking_id).map(r=>r.confirmed_booking_id)
  let refundsToReview=[]
  if(ids.length){
    const serviceIds=[...new Set((data||[]).filter(r=>r.confirmed_booking_id).map(r=>r.hold.service_id))]
    const [{data:bookings,error:bErr},{data:services,error:sErr},{data:refundLedger,error:lErr}]=await Promise.all([
      supabase.from('bookings').select('id,starts_at,cancelled_at,cancel_reason,status').in('id',ids),
      supabase.from('booking_services').select('id,reservation_payment_cents').in('id',serviceIds),
      supabase.from('rdv_financial_entries').select('booking_id,gross_cents').in('booking_id',ids).eq('direction','refund').eq('payment_method','transfer'),
    ])
    if(bErr||sErr||lErr)return {status:503,body:{error:'bank_refunds_lookup_failed'}}
    const byId=new Map((bookings||[]).map(b=>[b.id,b]))
    const arrhes=new Map((services||[]).map(s=>[s.id,Number(s.reservation_payment_cents||0)]))
    const returned=new Map()
    for(const entry of refundLedger||[])returned.set(entry.booking_id,(returned.get(entry.booking_id)||0)+Number(entry.gross_cents||0))
    refundsToReview=(data||[]).filter(r=>r.confirmed_booking_id).flatMap(r=>{
      const b=byId.get(r.confirmed_booking_id)
      if(!b||b.status!=='cancelled')return []
      const guidance=rdvRefundGuidance({
        termsVersion:r.hold.terms_version,cancelledAt:b.cancelled_at,startsAt:b.starts_at,
        cancelReason:b.cancel_reason,paidCents:r.amount_cents,
        arrhesCents:arrhes.get(r.hold.service_id),
      })
      const alreadyRefunded=returned.get(b.id)||0
      const refundDue=guidance.recommendedRefundCents
      if(refundDue!=null && alreadyRefunded>=refundDue)return []
      return [{
        request_id:r.id,reference:r.transfer_reference,customer_name:[r.hold.customer_first_name,r.hold.customer_last_name].join(' '),
        customer_email:r.hold.customer_email,starts_at:b.starts_at,cancelled_at:b.cancelled_at,amount_cents:r.amount_cents,
        already_refunded_cents:alreadyRefunded,
        recommended_refund_cents:refundDue==null?null:Math.max(0,refundDue-alreadyRefunded),
        guidance_code:guidance.code,
      }]
    })
  }
  return {status:200,body:{refunds_to_review:refundsToReview,requests:(data||[]).map(r=>({
    id:r.id,reference:r.transfer_reference,amount_cents:r.amount_cents,payment_choice:r.payment_choice,
    status:r.status==='pending'&&new Date(r.hold.expires_at)<=new Date()?'expired':r.status,
    customer_name:[r.hold.customer_first_name,r.hold.customer_last_name].join(' '),
    customer_email:r.hold.customer_email,customer_phone:r.hold.customer_phone,starts_at:r.hold.starts_at,
    no_auto_expiry:Date.parse(r.hold.expires_at)>=Date.parse('9999-01-01T00:00:00Z'),
    expires_at:Date.parse(r.hold.expires_at)>=Date.parse('9999-01-01T00:00:00Z')?null:r.hold.expires_at,
    booking_id:r.confirmed_booking_id,price_cents:r.hold.service_price_cents??null,service_title:r.hold.service?.title||null,
    google_alert:r.hold.google_sync_status==='review'?(r.hold.google_sync_error||'review'):null,
  }))}}
}
async function finalizeBankBooking(supabase,bookingId,requestId,{sendConfirmation=true,attachedHoldId=null}={}) {
  const {data:booking}=await supabase.from('bookings')
    .select('id,practitioner_id,service_id,customer_first_name,customer_last_name,customer_email,customer_phone,customer_message,starts_at,ends_at,timezone,google_event_id,booked_price_cents,reservation_payment_cents,modality,video_channel,cancellation_token_hash')
    .eq('id',bookingId).single()
  if(!booking)return {googleSync:'pending',emailStatus:'pending'}
  const [{data:service},{data:practitioner},{data:request}]=await Promise.all([
    supabase.from('booking_services').select('title,modality').eq('id',booking.service_id).single(),
    supabase.from('booking_practitioners').select('name,timezone,slug').eq('id',booking.practitioner_id).single(),
    supabase.from('rdv_bank_booking_requests').select('confirmation_email_sent_at').eq('id',requestId).single(),
  ])
  if(!service)return {googleSync:'pending',emailStatus:'pending'}
  // Jamais de doublon : on promeut l'événement provisoire créé à la demande.
  // S'il n'y en a pas (rattrapage manuel), on retombe sur la création normale.
  let googleSync={status:'pending'}
  if(attachedHoldId){
    // RDV rattaché à un événement Google existant (créé à la main) : on ne le
    // modifie pas et on supprime seulement l'événement jaune provisoire.
    try{
      const cleanup=await cancelProvisionalGoogleEventForBankHold({supabase,holdId:attachedHoldId})
      googleSync={status:['deleted','already_deleted'].includes(cleanup.status)?'attached':'attached_cleanup_pending'}
    }catch{ googleSync={status:'attached_cleanup_pending'} }
  } else try{
    const promoted=await promoteProvisionalGoogleEventToBooking({supabase,bookingId:booking.id})
    if(promoted.status==='promoted') googleSync={status:'synced'}
    else if(promoted.status==='skipped' && promoted.reason==='no_provisional_event'){
      googleSync=await syncBankBookingWithoutProvisional({supabase,bookingId:booking.id})
    } else googleSync={status:promoted.status||'failed'}
  }catch{ /* Google ne bloque jamais la confirmation : reprise par le cron */ }
  if (!attachedHoldId && googleSync.status === 'synced') await syncBookingPaymentDescription({ supabase, bookingId })
  if(request?.confirmation_email_sent_at)return {googleSync:googleSync.status,emailStatus:'already_sent'}
  if(!sendConfirmation)return {googleSync:googleSync.status,emailStatus:'not_requested'}
  let cancellation=null
  if(!booking.cancellation_token_hash){
    cancellation=createCancellationToken()
    const {error}=await supabase.from('bookings').update({
      cancellation_token_hash:cancellation.tokenHash,cancellation_token_created_at:new Date().toISOString(),
    }).eq('id',booking.id).is('cancellation_token_hash',null)
    if(error)cancellation=null
  }
  const visio=booking.modality==='video' ? 'Visio — '+(booking.video_channel||'canal à confirmer') : null
  const message=buildRdvDepositConfirmation({
    firstName:booking.customer_first_name,serviceTitle:service.title,startsAt:booking.starts_at,
    servicePriceCents:booking.booked_price_cents,depositCents:booking.reservation_payment_cents,
    cancelUrl:cancellation?bookingCancellationUrl(cancellation.token):accountSpaceUrl(),
    timezone:practitioner?.timezone||'Europe/Paris',visio,
    phone:booking.customer_phone,accountUrl:accountSpaceUrl(),
    balanceReminderEnabled:booking.modality==='video'&&booking.reservation_payment_cents<booking.booked_price_cents,
    practitionerSlug:practitioner?.slug,modality:booking.modality,
  })
  const sent=await sendEmail({to:booking.customer_email,...message,idempotencyKey:'bank-confirm/'+booking.id})
  if(sent.status==='sent')await supabase.from('rdv_bank_booking_requests').update({
    confirmation_email_sent_at:new Date().toISOString(),
  }).eq('id',requestId).is('confirmation_email_sent_at',null)
  return {googleSync:googleSync.status,emailStatus:sent.status}
}
const KEY_RE=/^[A-Za-z0-9_.:-]{8,160}$/
const parisTimeToIso=local=>parseParisWallTime(local)?.toUTC().toISO()??'invalid'
const LOCAL_RE=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/
const GOOGLE_ID_RE=/^[A-Za-z0-9_-]{1,1024}$/
const PROVISIONAL_ID_RE=/^mdiabk[0-9a-f]{32}$/
const BANK_ERRORS=['request_not_found','forbidden','request_not_pending','slot_in_past','invalid_duration','booking_busy',
  'payment_busy','slot_offered','idempotency_conflict','invalid_received_at','possible_double_payment',
  'booking_already_exists','google_event_already_linked','invalid_google_event_id','request_expired','slot_unavailable']
const bankError=e=>({status:e==='forbidden'?403:409,body:{error:BANK_ERRORS.includes(e)?e:'bank_request_unavailable'}})

async function moveBankRequest({supabase,userId,input,fetchImpl=fetch,loadBusy=null,syncHold=null}) {
  const local=String(input.starts_at_local||'')
  const key=String(input.idempotency_key||'')
  if(!LOCAL_RE.test(local)||!KEY_RE.test(key))return {status:400,body:{error:'invalid_request'}}
  const {data:row}=await supabase.from('rdv_bank_booking_requests')
    .select('id,status,hold:rdv_booking_holds!inner(id,practitioner_id,google_event_id,service:booking_services!inner(duration_min),practitioner:booking_practitioners!inner(owner_id,buffer_before_min,buffer_after_min))')
    .eq('id',input.request_id).maybeSingle()
  if(!row)return bankError('request_not_found')
  // Propriété vérifiée AVANT toute lecture de l'agenda Google personnel.
  if(row.hold.practitioner?.owner_id!==userId)return bankError('forbidden')
  const duration=Number(row.hold.service?.duration_min)
  if(!Number.isInteger(duration)||duration<1)return {status:503,body:{error:'bank_request_unavailable'}}
  const startsAt=new Date(parisTimeToIso(local))
  if(Number.isNaN(startsAt.getTime()))return {status:400,body:{error:'invalid_paris_local_time'}}
  const endsAt=new Date(startsAt.getTime()+duration*60000)
  if(input.force!==true){
    // Les rendez-vous MediumIA sont contrôlés par la base ; ici on vérifie en
    // plus l'agenda Google (événements personnels), contournable à dessein.
    const busyLoader=loadBusy||(await import('./rdvAvailability.js')).loadGoogleBusy
    const before=Number(row.hold.practitioner?.buffer_before_min||0)*60000
    const after=Number(row.hold.practitioner?.buffer_after_min||0)*60000
    const from=startsAt.getTime()-before, to=endsAt.getTime()+after
    const google=await busyLoader({db:supabase,practitionerId:row.hold.practitioner_id,
      timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),
      excludeGoogleEventId:row.hold.google_event_id||null,fetchImpl})
    if(!google.ok)return {status:503,body:{error:'google_calendar_unavailable'}}
    if(google.busy.some(b=>b.start<to&&b.end>from))
      return {status:409,body:{error:'google_busy',forceable:true}}
  }
  const {data,error}=await supabase.rpc('move_rdv_bank_booking_request',{
    p_actor:userId,p_request_id:row.id,p_starts_at:startsAt.toISOString(),p_ends_at:endsAt.toISOString(),
    p_idempotency_key:key,p_note:input.note?String(input.note).slice(0,500):null,
  })
  if(error)return {status:503,body:{error:'bank_request_unavailable'}}
  if(!data?.ok)return bankError(data?.error)
  let googleSync='not_required'
  if(data.google_event_id){
    try{
      const sync=syncHold||(await import('./rdvBankGoogleSync.js')).rescheduleProvisionalGoogleEventForBankHold
      googleSync=(await sync({supabase,holdId:data.hold_id})).status
    }catch{ googleSync='retry' }
  }
  return {status:200,body:{ok:true,request_id:row.id,starts_at:data.starts_at,ends_at:data.ends_at,
    previous_starts_at:data.previous_starts_at,idempotent:!!data.idempotent,google_sync:googleSync}}
}

// Date de réception (jour) → instant : midi à Paris, jamais dans le futur.
export function receivedDateToIso(day,now=new Date()){
  if(!DAY_RE.test(String(day||'')))return null
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris'}).format(now)
  if(day>today)return null
  const noon=new Date(parisTimeToIso(day+'T12:00'))
  if(Number.isNaN(noon.getTime()))return null
  return (day===today&&noon>now?now:noon).toISOString()
}

async function regularizeBankRequest({supabase,userId,input}) {
  const key=String(input.idempotency_key||'')
  const receivedAt=receivedDateToIso(input.received_date)
  const googleId=String(input.google_event_id||'').trim()
  if(!KEY_RE.test(key)||!receivedAt)return {status:400,body:{error:'invalid_request'}}
  if(googleId&&(!GOOGLE_ID_RE.test(googleId)||PROVISIONAL_ID_RE.test(googleId)))return bankError('invalid_google_event_id')
  const {data,error}=await supabase.rpc('regularize_rdv_bank_booking_request',{
    p_actor:userId,p_request_id:input.request_id,p_received_at:receivedAt,p_idempotency_key:key,
    p_google_event_id:googleId||null,p_note:input.note?String(input.note).slice(0,500):null,
  })
  if(error)return {status:503,body:{error:'bank_request_unavailable'}}
  if(!data?.ok)return bankError(data?.error)
  const finalized=await finalizeBankBooking(supabase,data.booking_id,input.request_id,{
    sendConfirmation:input.send_confirmation===true,
    attachedHoldId:data.attached_google_event_id?data.hold_id:null,
  })
  return {status:200,body:{ok:true,booking_id:data.booking_id,received_at:data.received_at,
    attached_google_event_id:data.attached_google_event_id||null,idempotent:!!data.idempotent,...finalized}}
}

export async function handleBankBookingAdmin({supabase,userId,method,query,input}) {
  const practitionerId=String(query.practitioner_id||input.practitioner_id||'')
  if(method==='GET')return listBankRequests(supabase,userId,practitionerId)
  if(method==='POST'&&UUID_RE.test(input.request_id||'')&&input.op==='move')
    return moveBankRequest({supabase,userId,input})
  if(method==='POST'&&UUID_RE.test(input.request_id||'')&&input.op==='regularize')
    return regularizeBankRequest({supabase,userId,input})
  if(method==='POST'&&UUID_RE.test(input.request_id||'')&&input.op==='settle_info')
    return bankSettleInfo({supabase,userId,input})
  if(method==='POST'&&UUID_RE.test(input.request_id||'')&&input.op==='settle')
    return settlePastBankRequest({supabase,userId,input,toInstant:receivedDateToIso,
      close:()=>handleBankBookingAdmin({supabase,userId,method,query,input:{request_id:input.request_id,op:'cancel'}})})
  if(method!=='POST'||!UUID_RE.test(input.request_id||'')||!['confirm','cancel'].includes(input.op))
    return {status:400,body:{error:'invalid_request'}}
  const rpc=input.op==='confirm'?'confirm_rdv_bank_booking_request':'cancel_rdv_bank_booking_request'
  const {data,error}=await supabase.rpc(rpc,{
    p_actor:userId,p_request_id:input.request_id,
    ...(input.op==='confirm'?{p_received_at:new Date().toISOString()}:{})
  })
  if(error)return {status:503,body:{error:'bank_request_unavailable'}}
  if(!data?.ok)return {status:data?.error==='forbidden'?403:409,body:{error:data?.error||'bank_request_unavailable'}}
  if(input.op==='cancel'){
    // Récupère le hold pour supprimer son événement Google provisoire s'il existe.
    try {
      const {data:row}=await supabase.from('rdv_bank_booking_requests').select('hold_id').eq('id',input.request_id).maybeSingle()
      if(row?.hold_id) await cancelProvisionalGoogleEventForBankHold({supabase,holdId:row.hold_id})
    } catch { /* retry asynchrone via retryBankHoldGoogleSync */ }
    return {status:200,body:{ok:true,cancelled:true}}
  }
  const finalized=await finalizeBankBooking(supabase,data.booking_id,input.request_id)
  return {status:200,body:{ok:true,booking_id:data.booking_id,already_confirmed:!!data.already_confirmed,...finalized}}
}

// Virement reçu après l'e-mail avec le RIB : le créneau n'était pas gardé. On repasse par
// la demande de virement habituelle (mêmes contrôles d'agenda), puis on la confirme.
export async function openRdvByTransfer({supabase,userId,orderId,checkoutId,amountCents,validate=validateServerAvailability,admin=handleBankBookingAdmin}) {
  const opened=await requestFromOrder({supabase,ownerId:userId,orderId,checkoutId,amountCents,validate})
  if(opened.error)return {error:opened.error}
  const done=await admin({supabase,userId,method:'POST',query:{},input:{op:'confirm',request_id:opened.result.request_id}})
  if(done.status!==200)throw new Error('rdv_confirm_failed')
  return {ok:true,email:done.body.emailStatus,google:done.body.googleSync}
}

// Commande PayPal jamais encaissée : son rendez-vous repasse par la demande de virement
// habituelle. `dryRun` : seulement dire si l'horaire est encore libre.
export async function requestFromOrder({supabase,ownerId=null,orderId,checkoutId,amountCents,validate=validateServerAvailability,dryRun=false,allowOnSite=false}) {
  const {data:payment,error}=await supabase.from('rdv_paypal_payments')
    .select('hold:rdv_booking_holds!inner(practitioner_id,service_id,starts_at,ends_at,selected_modality,video_channel,customer_first_name,customer_last_name,customer_email,customer_phone,customer_message,terms_version,early_performance_requested_at)')
    .eq('paypal_order_id',orderId).maybeSingle()
  if(error)throw new Error('rdv_open_failed')
  const h=payment?.hold
  if(!h)return {error:'order_unavailable'}
  let owned=supabase.from('booking_practitioners')
    .select('id,slug,is_active,booking_enabled,min_advance_hours,booking_horizon_days').eq('id',h.practitioner_id)
  if(ownerId)owned=owned.eq('owner_id',ownerId)
  const {data:practitioner}=await owned.maybeSingle()
  if(!practitioner)return {error:'forbidden'}
  const {data:prior,error:priorError}=await supabase.from('rdv_bank_booking_requests').select('id,status,transfer_reference,amount_cents').eq('client_checkout_id',checkoutId).maybeSingle()
  if(priorError)throw new Error('rdv_open_failed')
  const {data:service}=await supabase.from('booking_services')
    .select('id,slug,title,duration_min,price_cents,reservation_payment_cents').eq('id',h.service_id).maybeSingle()
  if(prior?.status==='cancelled')return {error:'slot_unavailable'}
  const onSite=allowOnSite&&h.selected_modality==='in-person'
  if(prior&&!(onSite&&!dryRun&&prior.status!=='confirmed'))return {hold:h,service,onSite,prior:prior.status,result:{request_id:prior.id,reference:prior.transfer_reference,amount_cents:prior.amount_cents,expires_at:NO_EXPIRY}}
  const choice=service?.price_cents===amountCents?'full_payment':service?.reservation_payment_cents===amountCents?'arrhes':null
  if(!choice)return {error:'amount_changed'}
  if(Date.parse(h.starts_at)<Date.now()+MIN_LEAD_HOURS*3600000)return {error:'bank_too_close'}
  const [date,time]=new Intl.DateTimeFormat('sv-SE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(h.starts_at)).split(' ')
  if(!prior)try{await validate({supabase,practitioner,service,date,time})}
  catch(e){
    if(e?.message==='google_calendar_unavailable')throw new Error('google_calendar_unavailable')
    return {error:'slot_unavailable'}
  }
  if(dryRun)return {hold:h,service,onSite}
  const {data:created,error:createError}=await supabase.rpc(onSite?'create_rdv_on_site_booking':'create_rdv_bank_booking_request',{
    p_practitioner_id:h.practitioner_id,p_service_id:h.service_id,p_starts_at:h.starts_at,p_ends_at:h.ends_at,
    p_selected_modality:h.selected_modality,p_video_channel:h.video_channel,
    p_first_name:h.customer_first_name,p_last_name:h.customer_last_name,p_email:h.customer_email,
    p_phone:h.customer_phone,p_message:h.customer_message,p_client_checkout_id:checkoutId,p_payment_choice:choice,
    p_terms_version:h.terms_version||TERMS_VERSION,p_early_performance:Boolean(h.early_performance_requested_at),
  })
  if(createError)throw new Error('rdv_open_failed')
  if(!created?.ok)return {error:sanitizeError(created?.error)}
  return {hold:h,service,onSite,result:created}
}

export const __bankSecretariatTest={moveBankRequest,regularizeBankRequest}
