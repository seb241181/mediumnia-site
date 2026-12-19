/* global process */
import {sendEmail} from './transactionalEmail.js'

export async function deliverAccessNotice(db,notice,send){
  const access=await db.from('lumia_collector_access').select('suspended_at,issued_at')
    .eq('serial',notice.serial).single()
  if(access.error||!access.data?.issued_at||access.data.suspended_at)return 'review'
  const claim=await db.from('lumia_access_notifications').update({lease_at:new Date().toISOString()})
    .eq('id',notice.id).is('lease_at',null).is('sent_at',null).select('id').maybeSingle()
  if(claim.error||!claim.data)return 'skipped'
  let result
  try{
    result=await send({to:notice.recipient,subject:'Ton accès à Lumïa est disponible',
      text:'Ton accès à Lumïa, l’accompagnatrice de l’Oracle Au-delà de l’Âme, est disponible. Connecte-toi avec cette adresse sur https://mediumia.fr/lumia. Si tu n’as pas encore ton espace MediumIA, vérifie ton adresse par code e-mail.',
      html:'<p>Ton accès à Lumïa, l’accompagnatrice de l’Oracle Au-delà de l’Âme, est disponible.</p><p><a href="https://mediumia.fr/lumia">Retrouver Lumïa</a> avec cette adresse e-mail.</p><p>Si tu n’as pas encore ton espace MediumIA, vérifie ton adresse par code e-mail.</p>',
      idempotencyKey:'lumia-access/'+notice.id,messageType:'lumia_access'})
  }catch{return 'uncertain'}
  if(result.status==='sent'&&result.id){
    const recorded=await db.from('lumia_access_notifications').update({sent_at:new Date().toISOString(),provider_id:result.id}).eq('id',notice.id)
    return recorded.error?'uncertain':'sent'
  }
  // An ambiguous result retains the lease. Do not retry after an unknown send.
  if(result.uncertain)return 'uncertain'
  await db.from('lumia_access_notifications').update({lease_at:null}).eq('id',notice.id).is('sent_at',null)
  return 'pending'
}
export async function notifyLumiaAccess(db,env=process.env){
  // TEST only records the outbox. Sending requires a separate production GO.
  if(env.VERCEL_ENV!=='production'||env.SUPABASE_URL!=='https://uotkpygeqqnekpolezts.supabase.co'||
    env.LUMIA_ACCESS_NOTIFICATIONS_ENABLED!=='true'||!env.RESEND_API_KEY)return {enabled:false}
  const {data,error}=await db.from('lumia_access_notifications').select('id,serial,recipient').is('sent_at',null).is('lease_at',null).order('id').limit(10)
  if(error)throw Error('notification_queue_unavailable')
  const results=[]
  for(const item of data)results.push(await deliverAccessNotice(db,item,sendEmail))
  return {enabled:true,results}
}
