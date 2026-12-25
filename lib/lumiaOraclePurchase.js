/* global process */
import {oracleEnvironment,oracleOrigin as checkoutOrigin} from './oracleEnvironment.js'
import {oracleReceipt,recoverOracleEvent} from './oracleWebhookRecovery.js'
import {oracleTax,settleOracle,recordOracleRefund,isOtherSale} from './oracleSettlement.js'
import {createHash} from 'node:crypto'
import {paypalAccessToken,paypalRequest} from './emailQuestions.js'
import {getLumiaSupabase,normalizeLumiaEmail,emailHash} from './lumiaOracle.js'

const REFERENCE='MEDIUMIA_ORACLE_AU_DELA_AME'
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const REFUSED=['INSTRUMENT_DECLINED','TRANSACTION_REFUSED','PAYER_CANNOT_PAY','CARD_EXPIRED','PAYER_ACCOUNT_RESTRICTED','PAYER_ACCOUNT_LOCKED_OR_CLOSED']
const MAX_DECLINES=5
const PP_ID=/^[A-Z0-9]{8,128}$/i
const hash=value=>createHash('sha256').update(value).digest('hex')
const err=(res,status,error)=>res.status(status).json({error})
function processingEnabled(env){
  try{oracleTax(env)}catch{return false}
  return !!oracleEnvironment(env)&&(oracleEnvironment(env)!=='live'||env.ORACLE_RECOVERY_SECRET?.length>=32)&&!!env.PAYPAL_CLIENT_ID&&!!env.PAYPAL_CLIENT_SECRET&&!!env.PAYPAL_ORACLE_WEBHOOK_ID&&
    PP_ID.test(env.PAYPAL_ORACLE_MERCHANT_ID||'')&&String(env.LUMIA_ACCESS_SECRET||'').length>=32
}
export function oracleCheckoutEnabled(env=process.env) {
  return processingEnabled(env)&&env.PAYPAL_ORACLE_ENABLED==='true'
}
export function oracleOrderBody(id,origin) {
  return {intent:'CAPTURE',purchase_units:[{
    reference_id:REFERENCE,custom_id:id,description:'Oracle Au-de-l’Âme',
    amount:{currency_code:'EUR',value:'34.69',breakdown:{item_total:{currency_code:'EUR',value:'29.90'},shipping:{currency_code:'EUR',value:'4.79'}}},
    items:[{name:'Oracle Au-de-l’Âme',sku:'oracle-au-dela-ame',quantity:'1',unit_amount:{currency_code:'EUR',value:'29.90'},category:'PHYSICAL_GOODS'}]
  }],payment_source:{paypal:{experience_context:{shipping_preference:'GET_FROM_FILE',user_action:'PAY_NOW',
    return_url:origin+'/oracle?oracleReturn=1',cancel_url:origin+'/oracle?oracleCancel=1'}}}}
}
async function stock(db,mode,row){
  const {data,error}=await db.rpc('lumia_claim_oracle_stock',{
    p_environment:mode,p_id:row?.id??null,p_order:row?.paypal_order_id??null,
    ...(row?.declines>0?{p_declines:row.declines}:{})
  })
  if(error)throw Error('stock_check_failed')
  return data
}
function verifiedUnit(data,row,merchant) {
  const unit=data?.purchase_units?.length===1?data.purchase_units[0]:null
  const capture=unit?.payments?.captures?.length===1?unit.payments.captures[0]:null
  if(data?.id!==row.paypal_order_id||!unit||unit.reference_id!==REFERENCE||
    (unit.custom_id||capture?.custom_id)!==row.id||(capture?.custom_id!=null&&capture.custom_id!==row.id)||unit.payee?.merchant_id!==merchant||
    unit.amount?.currency_code!=='EUR'||unit.amount?.value!=='34.69')throw Error('order_mismatch')
  return {unit,capture}
}
function mainland(address) {
  return address?.country_code==='FR'&&/^(?:0[1-9]|[1-8][0-9]|9[0-5])\d{3}$/.test(address.postal_code||'')
}
function deliverable(shipping){
  const address=shipping?.address
  return mainland(address)&&[shipping.name?.full_name,address.address_line_1,address.admin_area_2]
    .every(value=>typeof value==='string'&&value.trim().length>0)
}
export function verifiedOracleCapture(data,row,merchant) {
  const {unit,capture}=verifiedUnit(data,row,merchant)
  if(data.status!=='COMPLETED'||capture?.status!=='COMPLETED'||!PP_ID.test(capture.id||'')||
    capture.amount?.currency_code!=='EUR'||capture.amount?.value!=='34.69')
    throw Error('capture_unconfirmed')
  return {id:capture.id,shipping:{name:unit.shipping?.name?.full_name||'',address:unit.shipping?.address||null,review:!deliverable(unit.shipping)}}
}
function approval(data,mode) {
  const href=data?.links?.find(l=>['approve','payer-action'].includes(l.rel))?.href
  const url=new URL(href||'https://invalid.invalid')
  if(url.origin!==(mode==='live'?'https://www.paypal.com':'https://www.sandbox.paypal.com')||!PP_ID.test(data.id||'')||url.searchParams.get('token')!==data.id)throw Error('approval_invalid')
  return url.href
}
const select='id,secret_hash,buyer_email,beneficiary_email,beneficiary_hash,environment,paypal_order_id,approval_url,capture_started_at,paypal_capture_id,status,created_at,refunded_cents,declines'
async function load(db,id) {
  const {data,error}=await db.from('lumia_oracle_orders').select(select).eq('id',id).maybeSingle()
  if(error)throw Error('order_load_failed')
  return data
}
async function inspect(mode,access,id,request) {
  const r=await request(mode,access,'GET','/v2/checkout/orders/'+encodeURIComponent(id))
  if(!r.ok)throw Object.assign(Error('order_unavailable'),{gone:r.status===404})
  return r.data
}
const capturesOf=data=>data?.purchase_units?.flatMap(unit=>unit.payments?.captures||[])||[]
// Tells the sales guard that PayPal answered: a payment under review is not a fault.
async function notePending(db,row,data) {
  const captures=capturesOf(data)
  // Informative only: a missing or failing guard must never affect a payment.
  if(captures.length===1&&captures[0].status==='PENDING')
    try{await db.rpc('lumia_oracle_note_capture',{p_id:row.id,p_state:'pending'})}catch{/* ignored */}
}
// The order was consumed by a refused capture: PayPal will never charge it.
const spent=data=>data?.status==='COMPLETED'&&capturesOf(data).length>0&&
  capturesOf(data).every(c=>['DECLINED','FAILED'].includes(c.status))
// Certain only when PayPal refused the capture AND the order, read again, holds none.
const refusedCapture=(attempt,data)=>attempt?.status===422&&data?.status==='APPROVED'&&
  data.purchase_units?.length===1&&!capturesOf(data).length&&
  !!attempt.data?.details?.some(d=>REFUSED.includes(d.issue))
/** What the buyer sees after a refusal. The same PayPal order is offered again, so it
 * can be charged once at most; without approval, only a new order is possible. */
function declinedAnswer(row,mode,reusable=true) {
  const again=reusable&&row.declines<MAX_DECLINES
  return {status:'declined',declines:row.declines,
    approval:again?approval({id:row.paypal_order_id,links:[{rel:'approve',href:row.approval_url}]},mode):null}
}
async function release(db,row,mode,reusable) {
  const {data,error}=await db.rpc('lumia_oracle_release_declined',{p_id:row.id,p_order:row.paypal_order_id})
  if(error||!(data>0))throw Error('release_failed')
  return declinedAnswer({...row,declines:data},mode,reusable)
}
async function finalize(db,row,data,merchant,env) {
  await notePending(db,row,data)
  const capture=verifiedOracleCapture(data,row,merchant)
  const status=await settleOracle(db,row,capture,data.purchase_units[0].payments.captures[0],env)
  // Access notices are queued by SQL. Never drain the shared queue on checkout.
  return status
}

/** `retry` is the refusal count the buyer saw before going back to PayPal. Nothing else
 * (webhook, page reload, second tab) may charge an order that was already refused. */
async function confirmApprovedOrder(db,row,access,request,env,retry=0){
    const mode=oracleEnvironment(env)
    let data
    try{data=await inspect(mode,access,row.paypal_order_id,request)}
    catch(error){
      // PayPal forgets unpaid orders after a while: a refused one can simply be replaced.
      if(error.gone&&row.declines>0&&!row.capture_started_at)return declinedAnswer(row,mode,false)
      throw error
    }
    if(data.status==='VOIDED'&&!data.purchase_units?.some(u=>u.payments?.captures?.length))return {status:'cancelled'}
    if(spent(data)){
      verifiedUnit(data,row,env.PAYPAL_ORACLE_MERCHANT_ID)
      return release(db,row,mode,false)
    }
    if(data.status==='COMPLETED')return {status:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)}
    const {unit}=verifiedUnit(data,row,env.PAYPAL_ORACLE_MERCHANT_ID)
    if(!row.capture_started_at&&row.declines>0&&(row.declines!==retry||row.declines>=MAX_DECLINES))return declinedAnswer(row,mode)
    if(!oracleCheckoutEnabled(env))return {http:409,error:'Commande suspendue.'}
    if(data.status!=='APPROVED')return {http:409,error:'Le paiement n’est pas encore confirmé.'}
    if(!deliverable(unit.shipping))return {http:409,error:'Vérifie ton adresse complète de livraison en France métropolitaine dans PayPal.'}
    if(unit.payments?.captures?.length||row.capture_started_at)return {http:503,error:'Capture à vérifier. Ne paie pas une seconde fois.'}
    const claim=await stock(db,mode,row)
    if(claim==='closed')return {http:409,error:'Stock indisponible. Contacte MediumIA avant tout nouvel essai.'}
    if(claim==='declined'){
      const fresh=await load(db,row.id)
      if(fresh?.declines>0&&!fresh.capture_started_at&&!fresh.paypal_capture_id)return declinedAnswer(fresh,mode)
    }
    if(claim!=='claimed')return {http:503,error:'Paiement en cours de vérification. Ne paye pas une seconde fois.'}
    // PayPal replays the first answer for a known key: each accepted retry needs its own.
    const key='oracle-capture-'+row.id+(row.declines>0?'-'+(row.declines+1):'')
    const attempt=await request(mode,access,'POST','/v2/checkout/orders/'+encodeURIComponent(row.paypal_order_id)+'/capture',{},key)
    // Always reconcile the authoritative order, even after an uncertain result.
    data=await inspect(mode,access,row.paypal_order_id,request)
    if(spent(data)||refusedCapture(attempt,data))return release(db,row,mode,!spent(data))
    if(data.status!=='COMPLETED'){
      await notePending(db,row,data)
      return {http:503,error:'Paiement en cours de vérification. Ne paye pas une seconde fois.'}
    }
    return {status:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)}
}

/** Owner tool: settles a payment PayPal already completed. It never captures, so it
 * works with sales closed and cannot charge anyone. */
export async function reconcileOracleOrder({id,db,env=process.env,getAccess=paypalAccessToken,request=paypalRequest}){
  if(!UUID.test(id||''))return {http:400,error:'Commande introuvable.'}
  const mode=oracleEnvironment(env)
  if(!processingEnabled(env))return {http:503,error:'Vérification PayPal indisponible.'}
  try{
    const row=await load(db,id)
    if(!row||row.environment!==mode||!row.paypal_order_id)return {http:404,error:'Commande introuvable chez PayPal.'}
    if(row.paypal_capture_id)return {http:200,state:row.status}
    const data=await inspect(mode,await getAccess(mode),row.paypal_order_id,request)
    if(data.status!=='COMPLETED')return {http:200,state:'not_paid'}
    if(spent(data)){
      verifiedUnit(data,row,env.PAYPAL_ORACLE_MERCHANT_ID)
      await release(db,row,mode,false)
      return {http:200,state:'not_paid'}
    }
    if(capturesOf(data)[0]?.status==='PENDING'){
      await notePending(db,row,data)
      return {http:200,state:'pending'}
    }
    return {http:200,state:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)}
  }catch{return {http:503,error:'PayPal n’a pas confirmé. Réessaie dans quelques minutes.'}}
}

/** The only capture path claims the order atomically before a PayPal mutation.
 * Webhook delivery and browser retries only reconcile a verified capture. */
export async function handleOraclePurchase(req,res,action,{env=process.env,db,getAccess=paypalAccessToken,request=paypalRequest}={}) {
  res.setHeader('Cache-Control','no-store')
  if(action==='config'&&req.method==='GET'){
    let enabled=oracleCheckoutEnabled(env),soldOut=false
    if(enabled){
      try{
        db ||= getLumiaSupabase()
        const check=await db.from('lumia_oracle_mode').select('environment,stock_limit').eq('singleton',true).single()
        const bound=!check.error&&check.data?.environment===oracleEnvironment(env)
        enabled=bound&&await stock(db,oracleEnvironment(env))==='available'
        soldOut=bound&&!enabled&&check.data.stock_limit>0
      }catch{enabled=false}
    }
    return res.status(200).json({enabled,amount:3469,...(soldOut?{soldOut}:{})})
  }
  const mode=oracleEnvironment(env)
  const recovery=action==='recover'
  if(recovery&&(!(env.ORACLE_RECOVERY_SECRET?.length>=32)||req.headers?.authorization!=='Bearer '+env.ORACLE_RECOVERY_SECRET))return err(res,403,'Accès refusé.')
  if(!processingEnabled(env)||(action==='create'&&!oracleCheckoutEnabled(env))||req.method!=='POST')return err(res,503,'La commande est momentanément indisponible.')
  try{
    db ||= getLumiaSupabase()
    if(mode==='live'){
      const check=await db.from('lumia_oracle_mode').select('environment').eq('singleton',true).single()
      if(check.error||check.data?.environment!==mode)throw Error('wrong_database')
    }
    const dispatch=async event=>{
      const access=await getAccess(mode)
      if(event.kind==='PAYMENT.CAPTURE.REFUNDED')
        return {status:await recordOracleRefund(db,event.resource_id,access,request,mode)}
      const approved=event.kind==='CHECKOUT.ORDER.APPROVED'
      const orderId=approved?event.resource_id:event.order_id
      const {data:row,error}=await db.from('lumia_oracle_orders').select(select).eq('paypal_order_id',orderId).maybeSingle()
      // The PayPal app also serves appointments and training: their events land here too.
      if(!error&&!row&&isOtherSale(await inspect(mode,access,orderId,request),orderId))return {status:'ignored'}
      if(error||!row||row.environment!==mode)throw Error('order_not_bound')
      if(approved){
        if(row.paypal_capture_id)return {status:row.status}
        if(!oracleCheckoutEnabled(env))throw Error('sales_closed')
        const result=await confirmApprovedOrder(db,row,access,request,env)
        return result.http?null:{status:result.status}
      }
      if(row.paypal_capture_id===event.resource_id)return {status:row.status}
      const data=await inspect(mode,access,orderId,request)
      if(verifiedOracleCapture(data,row,env.PAYPAL_ORACLE_MERCHANT_ID).id!==event.resource_id)throw Error('capture_mismatch')
      return {status:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)}
    }
    if(recovery){
      const result=await recoverOracleEvent({db,environment:mode,dispatch})
      return res.status(200).json(result)
    }
    if(action==='webhook'){
      const fields=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>[k.replaceAll('-','_'),req.headers?.['paypal-'+k]]))
      if(Object.values(fields).some(v=>typeof v!=='string'||!v))return err(res,401,'Signature absente.')
      const access=await getAccess(mode)
      const signature=await request(mode,access,'POST','/v1/notifications/verify-webhook-signature',{...fields,webhook_id:env.PAYPAL_ORACLE_WEBHOOK_ID,webhook_event:req.body})
      if(!signature.ok)return err(res,signature.retryable?503:401,'Signature non confirmée.')
      if(signature.data?.verification_status!=='SUCCESS')return err(res,401,'Signature invalide.')
      const receipt=oracleReceipt(req.body,mode)
      if(!receipt)return res.status(200).json({ignored:true})
      const result=await recoverOracleEvent({db,environment:mode,receipt,dispatch})
      // An unfinished attempt must remain retryable even during scheduler downtime.
      if(result.state!=='done'){
        const stored=await db.from('lumia_oracle_receipts').select('finished').eq('environment',mode).eq('event_id',receipt.event_id).maybeSingle()
        if(!stored.data?.finished||stored.error)return res.status(503).json({state:result.state})
      }
      return res.status(200).json(result)
    }
    const {id,secret}=req.body||{}
    if(!UUID.test(id||'')||!UUID.test(secret||''))return err(res,400,'Identifiant de commande invalide.')
    let row=await load(db,id)
    if(row&&row.environment!==mode)return err(res,404,'Commande introuvable.')
    if(row?.secret_hash===hash(secret)&&row.refunded_cents>0)return err(res,409,'Remboursement enregistré. Vérifie ta commande auprès de MediumIA avant tout autre paiement.')
    if(action==='create'){
      const buyer=normalizeLumiaEmail(req.body?.buyerEmail),beneficiary=normalizeLumiaEmail(req.body?.beneficiaryEmail)
      if(req.body?.termsAccepted!==true)return err(res,400,'Accepte les conditions de vente avant de commander.')
      if(!buyer||!beneficiary)return err(res,400,'Vérifie les deux adresses e-mail.')
      if(!row){
        if(await stock(db,mode)!=='available')return err(res,409,'Stock indisponible.')
        const ip=String(req.headers?.['x-vercel-forwarded-for']||req.headers?.['x-forwarded-for']||'unknown').split(',')[0].trim()
        for (const [key,endpoint,hour,day] of [[hash(ip),'oracle_purchase_client',8,20],[hash('oracle-purchase'),'oracle_purchase_global',60,200]]) {
          const quota=await db.rpc('consume_api_rate_limit',{p_ip_hash:key,p_endpoint:endpoint,p_hourly_limit:hour,p_daily_limit:day})
          if(quota.error||quota.data?.allowed!==true)return err(res,429,'Trop de tentatives. Réessaie plus tard.')
        }
        const {error}=await db.from('lumia_oracle_orders').upsert({id,secret_hash:hash(secret),buyer_email:buyer,beneficiary_email:beneficiary,
          beneficiary_hash:emailHash(beneficiary),environment:mode,terms_version:'oracle-2026-12-19'},{onConflict:'id',ignoreDuplicates:true})
        if(error)throw Error('order_insert_failed')
        row=await load(db,id)
      }
      if(row?.environment!==mode||row?.secret_hash!==hash(secret)||row.buyer_email!==buyer||row.beneficiary_email!==beneficiary)return err(res,409,'Commande déjà associée à des coordonnées différentes.')
      if(row.paypal_capture_id)return res.status(200).json({status:row.status})
      if(row.capture_started_at)return err(res,409,'Utilise « Vérifier mon paiement existant ». Ne paie pas une seconde fois.')
      if(row.declines>0)return res.status(200).json(declinedAnswer(row,mode))
      if(row.paypal_order_id){
        if(await stock(db,mode)!=='available')return err(res,409,'Stock indisponible. Vérifie ton paiement existant.')
        const url=approval({id:row.paypal_order_id,links:[{rel:'approve',href:row.approval_url}]},mode)
        return res.status(200).json({approval:url})
      }
      // PayPal keeps the request ID for a limited time. An ambiguous old
      // creation is reviewed rather than replayed with an expired key.
      if(Date.now()-Date.parse(row.created_at)>5*3600*1000)return err(res,409,'Cette tentative doit être vérifiée.')
      const access=await getAccess(mode)
      const created=await request(mode,access,'POST','/v2/checkout/orders',oracleOrderBody(id,checkoutOrigin(env)),'oracle-create-'+id)
      if(!created.ok)throw Error('create_uncertain')
      const url=approval(created.data,mode)
      const {data:bound,error}=await db.from('lumia_oracle_orders').update({paypal_order_id:created.data.id,approval_url:url})
        .eq('id',id).is('paypal_order_id',null).select(select).maybeSingle()
      if(error)throw Error('bind_failed')
      const authoritative=bound||await load(db,id)
      if(authoritative?.paypal_order_id!==created.data.id)throw Error('bind_conflict')
      return res.status(200).json({approval:authoritative.approval_url})
    }
    if(!row||row.environment!==mode||row.secret_hash!==hash(secret))return err(res,404,'Commande introuvable.')
    if(action!=='confirm')return err(res,404,'Action indisponible.')
    if(row.paypal_capture_id)return res.status(200).json({status:row.status})
    if(!row.paypal_order_id)return err(res,409,'Commande en cours de préparation.')
    const access=await getAccess(mode)
    const retry=Number.isSafeInteger(req.body.retry)?req.body.retry:0
    const result=await confirmApprovedOrder(db,row,access,request,env,retry)
    return res.status(result.http||200).json(result)
  }catch{
    return err(res,503,'La commande doit être vérifiée. Ne paye pas une seconde fois.')
  }
}
