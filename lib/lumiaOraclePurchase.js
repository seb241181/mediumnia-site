/* global process */
import {settleOracle,recordOracleRefund} from './oracleSettlement.js'
import {notifyLumiaAccess} from './lumiaAccessNotifications.js'
import {createHash} from 'node:crypto'
import {paypalAccessToken,paypalRequest} from './emailQuestions.js'
import {getLumiaSupabase,normalizeLumiaEmail,emailHash} from './lumiaOracle.js'

const TEST_URL='https://wnbwhnqiulsdjcvkuwos.supabase.co'
const REFERENCE='MEDIUMIA_ORACLE_AU_DELA_AME'
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const PP_ID=/^[A-Z0-9]{8,128}$/i
const hash=value=>createHash('sha256').update(value).digest('hex')
const err=(res,status,error)=>res.status(status).json({error})
const checkoutOrigin=env=>env.ORACLE_CHECKOUT_TEST_ORIGIN||(env.VERCEL_URL?'https://'+env.VERCEL_URL:'')
export function oracleCheckoutEnabled(env=process.env) {
  return env.VERCEL_ENV==='preview'&&env.SUPABASE_URL===TEST_URL&&env.VITE_SUPABASE_URL===TEST_URL&&
    env.PAYPAL_ENV==='sandbox'&&env.PAYPAL_ORACLE_ENABLED==='true'&&
    !!env.PAYPAL_CLIENT_ID&&!!env.PAYPAL_CLIENT_SECRET&&!!env.PAYPAL_ORACLE_WEBHOOK_ID&&
    PP_ID.test(env.PAYPAL_ORACLE_MERCHANT_ID||'')&&String(env.LUMIA_ACCESS_SECRET||'').length>=32&&
    /^https:\/\/mediumia-lumia-test-[a-z0-9-]+\.vercel\.app$/.test(checkoutOrigin(env))
}
export function oracleOrderBody(id,origin) {
  return {intent:'CAPTURE',purchase_units:[{
    reference_id:REFERENCE,custom_id:id,description:'Oracle Au-delà de l’Âme',
    amount:{currency_code:'EUR',value:'34.69',breakdown:{item_total:{currency_code:'EUR',value:'29.90'},shipping:{currency_code:'EUR',value:'4.79'}}},
    items:[{name:'Oracle Au-delà de l’Âme',sku:'oracle-au-dela-ame',quantity:'1',unit_amount:{currency_code:'EUR',value:'29.90'},category:'PHYSICAL_GOODS'}]
  }],payment_source:{paypal:{experience_context:{shipping_preference:'GET_FROM_FILE',user_action:'PAY_NOW',
    return_url:origin+'/oracle?oracleReturn=1',cancel_url:origin+'/oracle?oracleCancel=1'}}}}
}
function verifiedUnit(data,row,merchant) {
  const unit=data?.purchase_units?.length===1?data.purchase_units[0]:null
  const capture=unit?.payments?.captures?.length===1?unit.payments.captures[0]:null
  if(data?.id!==row.paypal_order_id||!unit||unit.reference_id!==REFERENCE||
    (unit.custom_id||capture?.custom_id)!==row.id||unit.payee?.merchant_id!==merchant||
    unit.amount?.currency_code!=='EUR'||unit.amount?.value!=='34.69')throw Error('order_mismatch')
  return {unit,capture}
}
function mainland(address) {
  return address?.country_code==='FR'&&/^(?:0[1-9]|[1-8][0-9]|9[0-5])\d{3}$/.test(address.postal_code||'')
}
export function verifiedOracleCapture(data,row,merchant) {
  const {unit,capture}=verifiedUnit(data,row,merchant)
  if(data.status!=='COMPLETED'||capture?.status!=='COMPLETED'||!PP_ID.test(capture.id||'')||
    capture.amount?.currency_code!=='EUR'||capture.amount?.value!=='34.69')
    throw Error('capture_unconfirmed')
  return {id:capture.id,shipping:{name:unit.shipping?.name?.full_name||'',address:unit.shipping?.address||null,review:!mainland(unit.shipping?.address)}}
}
function approval(data) {
  const href=data?.links?.find(l=>['approve','payer-action'].includes(l.rel))?.href
  const url=new URL(href||'https://invalid.invalid')
  if(url.origin!=='https://www.sandbox.paypal.com'||!PP_ID.test(data.id||'')||url.searchParams.get('token')!==data.id)throw Error('approval_invalid')
  return url.href
}
const select='id,secret_hash,buyer_email,beneficiary_email,beneficiary_hash,environment,paypal_order_id,approval_url,capture_started_at,paypal_capture_id,status,created_at,refunded_cents'
async function load(db,id) {
  const {data,error}=await db.from('lumia_oracle_orders').select(select).eq('id',id).maybeSingle()
  if(error)throw Error('order_load_failed')
  return data
}
async function inspect(access,id,request) {
  const r=await request('sandbox',access,'GET','/v2/checkout/orders/'+encodeURIComponent(id))
  if(!r.ok)throw Error('order_unavailable')
  return r.data
}
async function finalize(db,row,data,merchant,env) {
  const capture=verifiedOracleCapture(data,row,merchant)
  const status=await settleOracle(db,row,capture,data.purchase_units[0].payments.captures[0],env)
  await notifyLumiaAccess(db).catch(()=>{})
  return status
}

async function confirmApprovedOrder(db,row,access,request,env){
    let data=await inspect(access,row.paypal_order_id,request)
    if(data.status==='VOIDED'&&!data.purchase_units?.some(u=>u.payments?.captures?.length))return {status:'cancelled'}
    if(data.status==='COMPLETED')return {status:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)}
    const {unit}=verifiedUnit(data,row,env.PAYPAL_ORACLE_MERCHANT_ID)
    if(data.status!=='APPROVED')return {http:409,error:'Le paiement n’est pas encore confirmé.'}
    if(!mainland(unit.shipping?.address))return {http:409,error:'Livraison uniquement en France métropolitaine.'}
    // Compare-and-set: concurrent callbacks cannot both capture. Once claimed,
    // a timeout is resolved exclusively by GET or signed webhook.
    const {data:claimed,error}=await db.from('lumia_oracle_orders').update({capture_started_at:new Date().toISOString()})
      .eq('id',row.id).is('capture_started_at',null).is('paypal_capture_id',null).select('id').maybeSingle()
    if(error)throw Error('claim_failed')
    if(!claimed)return {http:503,error:'Paiement en cours de vérification. Ne paye pas une seconde fois.'}
    await request('sandbox',access,'POST','/v2/checkout/orders/'+encodeURIComponent(row.paypal_order_id)+'/capture',{},'oracle-capture-'+row.id)
    // Always reconcile the authoritative order, even after an uncertain result.
    data=await inspect(access,row.paypal_order_id,request)
    if(data.status!=='COMPLETED')return {http:503,error:'Paiement en cours de vérification. Ne paye pas une seconde fois.'}
    return {status:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)}
}

/** The only capture path claims the order atomically before a PayPal mutation.
 * Webhook delivery and browser retries only reconcile a verified capture. */
export async function handleOraclePurchase(req,res,action,{env=process.env,db,getAccess=paypalAccessToken,request=paypalRequest}={}) {
  res.setHeader('Cache-Control','no-store')
  if(action==='config'&&req.method==='GET')return res.status(200).json({enabled:oracleCheckoutEnabled(env),amount:3469})
  if(!oracleCheckoutEnabled(env)||req.method!=='POST')return err(res,503,'La commande est momentanément indisponible.')
  try{
    db ||= getLumiaSupabase()
    if(action==='webhook'){
      const fields=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>[k.replaceAll('-','_'),req.headers?.['paypal-'+k]]))
      if(Object.values(fields).some(v=>typeof v!=='string'||!v))return err(res,401,'Signature absente.')
      const access=await getAccess('sandbox')
      const signature=await request('sandbox',access,'POST','/v1/notifications/verify-webhook-signature',{...fields,webhook_id:env.PAYPAL_ORACLE_WEBHOOK_ID,webhook_event:req.body})
      if(!signature.ok)return err(res,signature.retryable?503:401,'Signature non confirmée.')
      if(signature.data?.verification_status!=='SUCCESS')return err(res,401,'Signature invalide.')
      if(req.body?.event_type==='PAYMENT.CAPTURE.REFUNDED'){
        const status=await recordOracleRefund(db,req.body.resource?.id,access,request)
        return res.status(200).json({status})
      }
      const approved=req.body?.event_type==='CHECKOUT.ORDER.APPROVED'
      if(!approved&&req.body?.event_type!=='PAYMENT.CAPTURE.COMPLETED')return res.status(200).json({ignored:true})
      const orderId=approved?req.body?.resource?.id:req.body?.resource?.supplementary_data?.related_ids?.order_id
      if(!PP_ID.test(orderId||''))return err(res,400,'Commande inconnue.')
      const {data:row,error}=await db.from('lumia_oracle_orders').select(select).eq('paypal_order_id',orderId).maybeSingle()
      if(error)throw Error('order_load_failed')
      if(!row||row.environment!=='sandbox')return res.status(200).json({ignored:true})
      if(approved){
        if(row.paypal_capture_id)return res.status(200).json({status:row.status})
        const result=await confirmApprovedOrder(db,row,access,request,env)
        return res.status(result.http||200).json(result)
      }
      const data=await inspect(access,orderId,request)
      if(verifiedOracleCapture(data,row,env.PAYPAL_ORACLE_MERCHANT_ID).id!==req.body.resource.id)return err(res,409,'Capture différente.')
      return res.status(200).json({status:await finalize(db,row,data,env.PAYPAL_ORACLE_MERCHANT_ID,env)})
    }
    const {id,secret}=req.body||{}
    if(!UUID.test(id||'')||!UUID.test(secret||''))return err(res,400,'Identifiant de commande invalide.')
    let row=await load(db,id)
    if(row?.secret_hash===hash(secret)&&row.refunded_cents>0)return err(res,409,'Remboursement enregistré. Vérifie ta commande auprès de MediumIA avant tout autre paiement.')
    if(action==='create'){
      const buyer=normalizeLumiaEmail(req.body?.buyerEmail),beneficiary=normalizeLumiaEmail(req.body?.beneficiaryEmail)
      if(req.body?.termsAccepted!==true)return err(res,400,'Accepte les conditions de vente avant de commander.')
      if(!buyer||!beneficiary)return err(res,400,'Vérifie les deux adresses e-mail.')
      if(!row){
        const ip=String(req.headers?.['x-vercel-forwarded-for']||req.headers?.['x-forwarded-for']||'unknown').split(',')[0].trim()
        for (const [key,endpoint,hour,day] of [[hash(ip),'oracle_purchase_client',8,20],[hash('oracle-purchase'),'oracle_purchase_global',60,200]]) {
          const quota=await db.rpc('consume_api_rate_limit',{p_ip_hash:key,p_endpoint:endpoint,p_hourly_limit:hour,p_daily_limit:day})
          if(quota.error||quota.data?.allowed!==true)return err(res,429,'Trop de tentatives. Réessaie plus tard.')
        }
        const {error}=await db.from('lumia_oracle_orders').upsert({id,secret_hash:hash(secret),buyer_email:buyer,beneficiary_email:beneficiary,
          beneficiary_hash:emailHash(beneficiary),environment:'sandbox',terms_version:'oracle-2026-12-19'},{onConflict:'id',ignoreDuplicates:true})
        if(error)throw Error('order_insert_failed')
        row=await load(db,id)
      }
      if(row?.environment!=='sandbox'||row?.secret_hash!==hash(secret)||row.buyer_email!==buyer||row.beneficiary_email!==beneficiary)return err(res,409,'Commande déjà associée à des coordonnées différentes.')
      if(row.paypal_capture_id)return res.status(200).json({status:row.status})
      if(row.paypal_order_id)return res.status(200).json({approval:row.approval_url})
      // PayPal keeps the request ID for a limited time. An ambiguous old
      // creation is reviewed rather than replayed with an expired key.
      if(Date.now()-Date.parse(row.created_at)>5*3600*1000)return err(res,409,'Cette tentative doit être vérifiée.')
      const access=await getAccess('sandbox')
      const created=await request('sandbox',access,'POST','/v2/checkout/orders',oracleOrderBody(id,checkoutOrigin(env)),'oracle-create-'+id)
      if(!created.ok)throw Error('create_uncertain')
      const url=approval(created.data)
      const {data:bound,error}=await db.from('lumia_oracle_orders').update({paypal_order_id:created.data.id,approval_url:url})
        .eq('id',id).is('paypal_order_id',null).select(select).maybeSingle()
      if(error)throw Error('bind_failed')
      const authoritative=bound||await load(db,id)
      if(authoritative?.paypal_order_id!==created.data.id)throw Error('bind_conflict')
      return res.status(200).json({approval:authoritative.approval_url})
    }
    if(!row||row.environment!=='sandbox'||row.secret_hash!==hash(secret))return err(res,404,'Commande introuvable.')
    if(action!=='confirm')return err(res,404,'Action indisponible.')
    if(row.paypal_capture_id)return res.status(200).json({status:row.status})
    if(!row.paypal_order_id)return err(res,409,'Commande en cours de préparation.')
    const access=await getAccess('sandbox')
    const result=await confirmApprovedOrder(db,row,access,request,env)
    return res.status(result.http||200).json(result)
  }catch{
    return err(res,503,'La commande doit être vérifiée. Ne paye pas une seconde fois.')
  }
}
