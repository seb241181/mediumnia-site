/* Entrée webhook PayPal Oracle, Supabase TEST et Sandbox uniquement.
 * La Preview Vercel reste protégée : seule l'action webhook est exposée ici, avec
 * le même handler que /api/rdv-config (signature vérifiée auprès de PayPal). */
import {Buffer} from 'node:buffer'
import {handleOraclePurchase} from './lumiaOraclePurchase.js'

const TEST_URL='https://wnbwhnqiulsdjcvkuwos.supabase.co'
const PAYPAL='https://api-m.sandbox.paypal.com'
const MAX=256*1024
const json=(status,body)=>new Response(JSON.stringify(body),{status,
  headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}})

/** Dedicated secret names: no credential of another TEST function is reused. */
export function oracleTestEnv(env){
  return {VERCEL_ENV:'preview',SUPABASE_URL:env.SUPABASE_URL,VITE_SUPABASE_URL:TEST_URL,
    PAYPAL_ENV:'sandbox',ORACLE_CHECKOUT_TEST_ORIGIN:'https://mediumia-lumia-test-edge.vercel.app',
    PAYPAL_CLIENT_ID:env.ORACLE_TEST_PAYPAL_CLIENT_ID,PAYPAL_CLIENT_SECRET:env.ORACLE_TEST_PAYPAL_CLIENT_SECRET,
    PAYPAL_ORACLE_MERCHANT_ID:env.ORACLE_TEST_PAYPAL_MERCHANT_ID,PAYPAL_ORACLE_WEBHOOK_ID:env.ORACLE_TEST_PAYPAL_WEBHOOK_ID,
    PAYPAL_ORACLE_ENABLED:'true',ORACLE_VAT_BPS:'2000',
    // Presence check only. E-mails are hashed at order creation, never by a webhook.
    LUMIA_ACCESS_SECRET:'unused-by-webhook-'.padEnd(40,'-')}
}
export function sandboxAccess(env,fetcher=fetch){
  return async mode=>{
    if(mode!=='sandbox')throw Error('sandbox_only')
    const res=await fetcher(PAYPAL+'/v1/oauth2/token',{method:'POST',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Basic '+Buffer.from(env.PAYPAL_CLIENT_ID+':'+env.PAYPAL_CLIENT_SECRET).toString('base64'),
        'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'})
    const data=await res.json().catch(()=>({}))
    if(!res.ok||!data.access_token)throw Error('paypal_auth_failed')
    return data.access_token
  }
}
export function createOracleWebhookTestHandler({env,db,handle=handleOraclePurchase,fetcher=fetch}){
  return async request=>{
    if(env.SUPABASE_URL!==TEST_URL)return json(503,{error:'project_mismatch'})
    if(request.method!=='POST')return json(405,{error:'method_not_allowed'})
    if(!db)return json(503,{error:'database_unavailable'})
    const bytes=await request.arrayBuffer()
    if(bytes.byteLength>MAX)return json(413,{error:'invalid_body'})
    let body
    try{body=JSON.parse(new TextDecoder().decode(bytes))}catch{return json(400,{error:'invalid_body'})}
    const oracle=oracleTestEnv(env)
    let status=200,response=json(500,{error:'no_response'})
    const res={setHeader(){},status(code){status=code;return res},json(value){response=json(status,value);return res}}
    await handle({method:'POST',headers:Object.fromEntries(request.headers),body},res,'webhook',
      {env:oracle,db,getAccess:sandboxAccess(oracle,fetcher)})
    return response
  }
}
