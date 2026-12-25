import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {queueFixture} from './oracleQueueFixture.js'
import {handleOraclePurchase} from '../lib/lumiaOraclePurchase.js'

const url='https://uotkpygeqqnekpolezts.supabase.co',ORDER='ORDER12345',CAPTURE='CAPTURE1234',REFUND='REFUND1234'
const env={VERCEL_ENV:'production',SUPABASE_URL:url,VITE_SUPABASE_URL:url,PAYPAL_ENV:'live',PAYPAL_ORACLE_LIVE_APPROVED:'true',PAYPAL_ORACLE_ENABLED:'false',
  VERCEL_PROJECT_PRODUCTION_URL:'mediumia.fr',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_ORACLE_WEBHOOK_ID:'fake',PAYPAL_ORACLE_MERCHANT_ID:'MERCHANT1',
  LUMIA_ACCESS_SECRET:'x'.repeat(32),ORACLE_RECOVERY_SECRET:'y'.repeat(32),ORACLE_VAT_BPS:'2000'}
const headers=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'mock']))
const paid={id:'WH-PAID',event_type:'PAYMENT.CAPTURE.COMPLETED',resource:{id:CAPTURE,supplementary_data:{related_ids:{order_id:ORDER}}}}
const approved={id:'WH-OK',event_type:'CHECKOUT.ORDER.APPROVED',resource:{id:ORDER}}
const refunded={id:'WH-REFUND',event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{id:REFUND}}
async function run(event,{reference='MEDIUMIA_RDV',custom,known=null,orderOk=true}={}){
  const queue=queueFixture(),posts=[]
  const db={
    from(table){
      if(table==='lumia_oracle_mode')return {select(){return this},eq(){return this},single(){return {data:{environment:'live'}}}}
      if(table==='lumia_oracle_receipts')return queue.from()
      const f={};return {select(){return this},eq(k,v){f[k]=v;return this},async maybeSingle(){return {data:f.id&&f.id===known?{id:known}:null}}}
    },
    async rpc(name){throw Error('écriture interdite '+name)}
  }
  const request=async(mode,access,method,path)=>{
    if(path.includes('verify-webhook-signature'))return {ok:true,data:{verification_status:'SUCCESS'}}
    if(method!=='GET')posts.push(path)
    if(path.includes('/refunds/'))return {ok:true,data:{id:REFUND,status:'COMPLETED',create_time:'2026-12-20T10:00:00Z',links:[{rel:'up',href:'https://api.paypal.com/v2/payments/captures/'+CAPTURE}]}}
    if(path.includes('/captures/'))return {ok:true,data:{id:CAPTURE,status:'REFUNDED',custom_id:custom,supplementary_data:{related_ids:{order_id:ORDER}}}}
    return orderOk?{ok:true,data:{id:ORDER,purchase_units:[{reference_id:reference}]}}:{ok:false,status:404}
  }
  const res={setHeader(){},status(s){this.s=s;return this},json(b){this.b=b;return this}}
  await handleOraclePurchase({method:'POST',headers,body:event},res,'webhook',{env,db,getAccess:async()=>'t',request})
  assert.deepEqual(posts,[])
  return {http:res.s,status:res.b.status,finished:queue.rows[0]?.finished}
}
const dropped={http:200,status:'ignored',finished:true},kept={http:503,status:undefined,finished:false}
test('appointment and training events are closed at once, with sales open or closed',async()=>{
  for(const event of [paid,approved,refunded])assert.deepEqual(await run(event),dropped)
  assert.deepEqual(await run(refunded,{custom:randomUUID()}),dropped)
  assert.deepEqual(await run(refunded,{custom:'TERMS-2026'}),dropped)
})
test('an Oracle sale that is not bound, or any doubt, stays in the retry queue',async()=>{
  for(const event of [paid,approved,refunded]){
    assert.deepEqual(await run(event,{reference:'MEDIUMIA_ORACLE_AU_DELA_AME'}),kept)
    assert.deepEqual(await run(event,{reference:undefined,orderOk:false}),kept)
  }
  const id=randomUUID()
  assert.deepEqual(await run(refunded,{custom:id,known:id}),kept)
})
