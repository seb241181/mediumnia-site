/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
import {oracleCheckoutEnabled,oracleOrderBody,verifiedOracleCapture,handleOraclePurchase} from '../lib/lumiaOraclePurchase.js'
import {deliverAccessNotice,notifyLumiaAccess} from '../lib/lumiaAccessNotifications.js'

const env={VERCEL_ENV:'preview',SUPABASE_URL:'https://wnbwhnqiulsdjcvkuwos.supabase.co',VITE_SUPABASE_URL:'https://wnbwhnqiulsdjcvkuwos.supabase.co',PAYPAL_ENV:'sandbox',PAYPAL_ORACLE_ENABLED:'true',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_ORACLE_WEBHOOK_ID:'fake',PAYPAL_ORACLE_MERCHANT_ID:'MERCHANT123',LUMIA_ACCESS_SECRET:'test-secret-not-a-real-secret-123456',ORACLE_CHECKOUT_TEST_ORIGIN:'https://mediumia-lumia-test-qa.vercel.app'}
const id=randomUUID(),secret=randomUUID(),orderId='ORDER12345',captureId='CAPTURE1234'
const row={id,secret_hash:createHash('sha256').update(secret).digest('hex'),paypal_order_id:orderId,environment:'sandbox',status:'created',capture_started_at:null,paypal_capture_id:null,buyer_email:'buyer@example.invalid',beneficiary_email:'gift@example.invalid'}
const order=(status='COMPLETED')=>({id:orderId,status,purchase_units:[{reference_id:'MEDIUMIA_ORACLE_AU_DELA_AME',custom_id:id,payee:{merchant_id:env.PAYPAL_ORACLE_MERCHANT_ID},
  amount:{value:'34.69',currency_code:'EUR'},shipping:{name:{full_name:'Fictif'},address:{address_line_1:'1 rue Fictive',admin_area_2:'Paris',country_code:'FR',postal_code:'75001'}},
  payments:{captures:status==='COMPLETED'?[{id:captureId,status:'COMPLETED',create_time:'2026-12-19T13:00:00Z',amount:{currency_code:'EUR',value:'34.69'}}]:[]}}]})
function response(){return {setHeader(){},status(s){this.s=s;return this},json(b){this.b=b;return this}}}
import {queueFixture} from './oracleQueueFixture.js'
function fixture({mode='sandbox',config=env,dbMode=mode,verified=true,adjust=()=>{}}={}){
  const queue=queueFixture()
  const data={...row,environment:mode},metrics={capture:0,finalize:0,signature:0};let state='APPROVED'
  const db={
    from(table){
      if(table==='lumia_oracle_mode')return {select(){return this},eq(){return this},single(){return {data:{environment:dbMode}}}}
      if(table==='lumia_oracle_receipts')return queue.from()
      let patch=null,filters=[]
      return {select(){return this},eq(k,v){filters.push([k,v]);return this},is(k,v){filters.push([k,v]);return this},update(v){patch=v;return this},
        async maybeSingle(){if(filters.some(([k,v])=>data[k]!==v))return {data:null};if(patch)Object.assign(data,patch);return {data:{...data}}}}
    },
    async rpc(name,args){
      if(name==='lumia_claim_oracle_stock'){
        if(!args.p_id)return {data:'available'}
        if(data.capture_started_at)return {data:'review'}
        data.capture_started_at=new Date().toISOString()
        return {data:'claimed'}
      }
      assert.equal(name,'lumia_oracle_settle');assert.equal(args.p_capture,captureId);if(!data.paypal_capture_id){data.paypal_capture_id=captureId;data.status='paid';metrics.finalize++}return {data:'paid'}}
  }
  async function request(environment,access,method,path){
    assert.equal(environment,mode)
    if(path.includes('verify-webhook-signature')){metrics.signature++;return {ok:true,data:{verification_status:verified?'SUCCESS':'FAILURE'}}}
    if(method==='POST'&&path.endsWith('/capture')){metrics.capture++;state='COMPLETED';return {ok:false,status:0}}
    const result=order(state);adjust(result.purchase_units[0]);return {ok:true,data:result}
  }
  async function run(action,body={id,secret},headers={}){
    const res=response()
    await handleOraclePurchase({method:'POST',body,headers},res,action,{env:config,db,getAccess:async target=>{assert.equal(target,mode);return 'fake'},request})
    return res
  }
  return {run,data,metrics,queue,setState:s=>{state=s}}
}
test('isolated Sandbox only and fixed price shipping included',()=>{
  assert.equal(oracleCheckoutEnabled(env),true)
  for(const changed of [{VERCEL_ENV:'production'},{PAYPAL_ENV:'live'},{SUPABASE_URL:'https://invalid.example'},{PAYPAL_ORACLE_WEBHOOK_ID:''}])assert.equal(oracleCheckoutEnabled({...env,...changed}),false)
  const unit=oracleOrderBody(id,env.ORACLE_CHECKOUT_TEST_ORIGIN).purchase_units[0]
  assert.equal(unit.amount.value,'34.69');assert.equal(unit.amount.breakdown.item_total.value,'29.90');assert.equal(unit.amount.breakdown.shipping.value,'4.79');assert.equal(unit.custom_id,id)
})
test('completed capture must correspond to exact order, recipient intent, merchant and price',()=>{
  assert.equal(verifiedOracleCapture(order(),row,env.PAYPAL_ORACLE_MERCHANT_ID).id,captureId)
  for(const change of [d=>d.status='APPROVED',d=>d.purchase_units[0].payments.captures[0].amount.currency_code='USD',d=>d.purchase_units[0].payments.captures[0].custom_id=randomUUID(),d=>d.purchase_units[0].custom_id=randomUUID(),d=>d.purchase_units[0].payee.merchant_id='OTHER',d=>d.purchase_units[0].payments.captures[0].amount.value='1.00',d=>d.purchase_units[0].payments.captures[0].status='PENDING']) {
    const d=order();change(d);assert.throws(()=>verifiedOracleCapture(d,row,env.PAYPAL_ORACLE_MERCHANT_ID))
  }
})
test('unapproved order creates no entitlement, uncertainty and simultaneous confirm use one capture',async()=>{
  const f=fixture()
  f.setState('CREATED');assert.equal((await f.run('confirm')).s,409);assert.equal(f.metrics.finalize,0)
  assert.equal((await f.run('confirm',{id,secret:randomUUID()})).s,404)
  f.setState('APPROVED')
  const results=await Promise.all([f.run('confirm'),f.run('confirm')])
  assert.ok(results.some(r=>r.b?.status==='paid'))
  assert.equal(f.metrics.capture,1);assert.equal(f.metrics.finalize,1)
  assert.equal((await f.run('confirm')).b.status,'paid')
  assert.equal(f.metrics.capture,1)
})
test('unsigned webhook refused, authentic repeated event reconciles once without capture',async()=>{
  const f=fixture();f.setState('COMPLETED')
  const event={id:'WH-TEST-1',event_type:'PAYMENT.CAPTURE.COMPLETED',resource:{id:captureId,supplementary_data:{related_ids:{order_id:orderId}}}}
  assert.equal((await f.run('webhook',event)).s,401)
  const headers=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'mock']))
  assert.equal((await f.run('webhook',event,headers)).b.status,'paid')
  assert.equal((await f.run('webhook',event,headers)).b.state,'idle')
  assert.equal(f.metrics.capture,0);assert.equal(f.metrics.finalize,1)
})
test('notification is single-claim even in parallel, TEST disables actual provider',async()=>{
  let lease=null,sent=null,sends=0
  const db={from(){
    let patch=null,filters=[]
    const exec=()=>{if(filters.some(([k,v])=>({lease_at:lease,sent_at:sent})[k]!==v))return {data:null}
      if(patch){if('lease_at'in patch)lease=patch.lease_at;if('sent_at'in patch)sent=patch.sent_at}
      return {data:{id:1}}}
    return {select(){return this},eq(){return this},is(k,v){filters.push([k,v]);return this},update(v){patch=v;return this},async single(){return {data:{issued_at:'today',suspended_at:null}}},async maybeSingle(){return exec()},then(resolve){return Promise.resolve(exec()).then(resolve)}}
  }}
  assert.deepEqual(await notifyLumiaAccess(null,env),{enabled:false})
  const notice={id:1,serial:501,recipient:'gift@example.invalid'}
  const send=async message=>{sends++;assert.equal(message.to,notice.recipient);assert.equal(message.idempotencyKey,'lumia-access/1');return {status:'sent',id:'mock'}}
  const results=await Promise.all([deliverAccessNotice(db,notice,send),deliverAccessNotice(db,notice,send)])
  assert.ok(results.includes('sent'));assert.equal(sends,1);assert.ok(sent)
})

test('checkout creation binds the selected beneficiary and refuses tampering or missing consent',async()=>{
  let stored=null,creates=0
  const db={
    from(){let patch=null,filters=[]
      return {select(){return this},eq(k,v){filters.push([k,v]);return this},is(k,v){filters.push([k,v]);return this},
        update(v){patch=v;return this},async upsert(v){if(!stored)stored={...v,created_at:new Date().toISOString(),paypal_order_id:null};return {}},
        async maybeSingle(){if(!stored||filters.some(([k,v])=>stored[k]!==v))return {data:null};if(patch)Object.assign(stored,patch);return {data:{...stored}}}}
    },
    async rpc(name){return {data:name==='lumia_claim_oracle_stock'?'available':{allowed:true}}}
  }
  async function request(environment,access,method,path,body,key){
    assert.equal(environment,'sandbox');assert.equal(method,'POST');assert.equal(path,'/v2/checkout/orders')
    assert.equal(body.purchase_units[0].custom_id,id);assert.equal(key,'oracle-create-'+id)
    assert.equal(JSON.stringify(body).includes('gift@example.invalid'),false)
    creates++;return {ok:true,data:{id:orderId,links:[{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token='+orderId}]}}
  }
  // Existing HMAC implementation reads the deployment's secret; use a fictitious
  // local value in this process only.
  const prior=process.env.LUMIA_ACCESS_SECRET
  process.env.LUMIA_ACCESS_SECRET=env.LUMIA_ACCESS_SECRET
  try{
    async function run(body){
      const res=response()
      await handleOraclePurchase({method:'POST',body,headers:{}},res,'create',{env,db,getAccess:async()=> 'fake',request})
      return res
    }
    const input={id,secret,buyerEmail:'buyer@example.invalid',beneficiaryEmail:'gift@example.invalid',termsAccepted:true}
    assert.equal((await run({...input,termsAccepted:false})).s,400)
    assert.equal(creates,0)
    assert.equal((await run(input)).s,200)
    assert.equal(stored.beneficiary_email,'gift@example.invalid')
    assert.equal(stored.terms_version,'oracle-2026-12-19')
    assert.equal((await run(input)).s,200);assert.equal(creates,1)
    assert.equal((await run({...input,beneficiaryEmail:'other@example.invalid'})).s,409)
    assert.equal((await run({...input,secret:randomUUID()})).s,409)
    assert.equal(creates,1)
  }finally{if(prior===undefined)delete process.env.LUMIA_ACCESS_SECRET;else process.env.LUMIA_ACCESS_SECRET=prior}
})

test('verified approval webhook and browser return can overlap without a second capture',async()=>{
  const f=fixture()
  const headers=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'mock']))
  const event={id:'WH-TEST-1',event_type:'CHECKOUT.ORDER.APPROVED',resource:{id:orderId}}
  const results=await Promise.all([f.run('webhook',event,headers),f.run('confirm')])
  assert.ok(results.some(r=>r.b?.status==='paid'))
  assert.equal(f.metrics.capture,1);assert.equal(f.metrics.finalize,1)
})
test('simulated Live: SQL lock, invalid signature, late capture with new sales closed, replay',async()=>{
  const url='https://uotkpygeqqnekpolezts.supabase.co'
  const config={...env,VERCEL_ENV:'production',PAYPAL_ENV:'live',PAYPAL_ORACLE_LIVE_APPROVED:'true',
    SUPABASE_URL:url,VITE_SUPABASE_URL:url,VERCEL_PROJECT_PRODUCTION_URL:'mediumia.fr',ORACLE_CHECKOUT_TEST_ORIGIN:'',
    ORACLE_RECOVERY_SECRET:'y'.repeat(32),ORACLE_VAT_BPS:'2000',PAYPAL_ORACLE_ENABLED:'false'}
  const mode='live'
  const headers=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'mock']))
  const event={id:'WH-LATE',event_type:'PAYMENT.CAPTURE.COMPLETED',resource:{id:captureId,supplementary_data:{related_ids:{order_id:orderId}}}}
  const wrong=fixture({mode,config,dbMode:'sandbox'})
  assert.equal((await wrong.run('webhook',event,headers)).s,503)
  assert.equal(wrong.metrics.signature,0)
  const bad=fixture({mode,config,verified:false})
  assert.equal((await bad.run('webhook',event,headers)).s,401)
  assert.equal(bad.queue.rows.length,0)
  const f=fixture({mode,config})
  assert.equal((await f.run('create')).s,503)
  f.setState('COMPLETED')
  assert.equal((await f.run('webhook',event,headers)).b.status,'paid')
  assert.equal((await f.run('webhook',event,headers)).b.state,'idle')
  assert.equal(f.metrics.finalize,1)
  assert.equal(f.metrics.capture,0)
})
test('server recovery authorizes a retry after a transient reconciliation failure',async()=>{
  const config={...env,ORACLE_RECOVERY_SECRET:'q'.repeat(32)}
  const f=fixture({config})
  const headers=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'mock']))
  const event={id:'WH-RETRY',event_type:'PAYMENT.CAPTURE.COMPLETED',resource:{id:captureId,supplementary_data:{related_ids:{order_id:orderId}}}}
  assert.equal((await f.run('webhook',event,headers)).s,503)
  assert.equal(f.metrics.finalize,0)
  f.queue.rows[0].next_at=''
  f.setState('COMPLETED')
  assert.equal((await f.run('recover',{}, {authorization:'Bearer '+config.ORACLE_RECOVERY_SECRET})).b.status,'paid')
  assert.equal(f.metrics.capture,0)
  assert.equal(f.metrics.finalize,1)
})
test('no capture on missing, foreign, overseas or incomplete shipping; no payment on a pending capture',async()=>{
  for(const adjust of [u=>delete u.shipping,u=>delete u.shipping.address.address_line_1,
    u=>u.shipping.address.country_code='BE',u=>u.shipping.address.postal_code='97100',
    u=>u.payments.captures.push({status:'PENDING'})]){
    const f=fixture({adjust})
    assert.ok([409,503].includes((await f.run('confirm')).s))
    assert.equal(f.metrics.capture,0)
    assert.equal(f.metrics.finalize,0)
  }
})
test('lost capture response never redirects or captures again; GET resolves the same payment',async()=>{
  const f=fixture()
  f.data.capture_started_at=new Date().toISOString()
  const retry=await f.run('create',{id,secret,buyerEmail:row.buyer_email,beneficiaryEmail:row.beneficiary_email,termsAccepted:true})
  assert.equal(retry.s,409)
  assert.equal(retry.b.approval,undefined)
  assert.equal((await f.run('confirm')).s,503)
  f.setState('COMPLETED')
  assert.equal((await f.run('confirm')).b.status,'paid')
  assert.equal(f.metrics.capture,0)
  assert.equal(f.metrics.finalize,1)
})
test('public availability fails closed without stock, valid TEST mode and authorized config',async()=>{
  for(const [mode,stock,expected] of [['sandbox','available',true],['sandbox','closed',false],['live','available',false],['sandbox',null,false]]){
    const res=response()
    const db={from(){return {select(){return this},eq(){return this},single(){return {data:{environment:mode}}}}},rpc:async()=>({data:stock})}
    await handleOraclePurchase({method:'GET'},res,'config',{env,db})
    assert.equal(res.b.enabled,expected)
  }
})
