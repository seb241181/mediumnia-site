import test from 'node:test'
import assert from 'node:assert/strict'
import {queueFixture} from './oracleQueueFixture.js'
import {oracleReceipt,recoverOracleEvent} from '../lib/oracleWebhookRecovery.js'
import {oracleCheckoutEnabled,handleOraclePurchase} from '../lib/lumiaOraclePurchase.js'
import {oracleEnvironment} from '../lib/oracleEnvironment.js'
import {allowance} from '../lib/lumiaReliability.js'
const environment='sandbox'
const receipt=oracleReceipt({id:'WH-01',event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{id:'REFUND01',name:'ignored'}},environment)
test('receipt stores only IDs and kind, survives interruption, settles once, isolates Live',async()=>{
 const db=queueFixture()
 let calls=0
 const run=options=>recoverOracleEvent({environment,db,now:123,dispatch:async()=>{calls++;return {status:'paid'}},...options})
 assert.equal(receipt.name,undefined)
 assert.equal((await run({receipt,dispatch:async()=>{throw Error()}})).state,'retry')
 assert.equal((await run({receipt})).state,'idle')
 assert.equal((await run({environment:'live',now:65000})).state,'idle')
 const results=await Promise.all([run({now:65000}),run({now:65000,receipt})])
 assert.equal(results.filter(x=>x.state==='done').length,1)
 assert.equal(calls,1)
 assert.equal((await run({receipt,now:888888})).state,'idle')
 assert.equal(db.rows.length,1)
})
test('lease expiry, eight failures, bounded review',async()=>{
 const db=queueFixture()
 const run=now=>recoverOracleEvent({environment,db,receipt,now,dispatch:async()=>null})
 for(let i=0;i<8;i++)assert.equal((await run(i*4000000)).state,i===7?'review':'retry')
 assert.equal((await run(50000000)).state,'idle')
 assert.equal(db.rows[0].attempts,8)
})
test('Live requires independent locks, TEST and Live never interchangeable',async()=>{
 const url='https://uotkpygeqqnekpolezts.supabase.co'
 const env={SUPABASE_URL:url,VITE_SUPABASE_URL:url,VERCEL_ENV:'production',PAYPAL_ENV:'live',VERCEL_PROJECT_PRODUCTION_URL:'mediumia.fr',
 PAYPAL_ORACLE_ENABLED:'true',PAYPAL_ORACLE_MERCHANT_ID:'MERCHANT1',PAYPAL_ORACLE_WEBHOOK_ID:'fake',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',LUMIA_ACCESS_SECRET:'x'.repeat(32),ORACLE_VAT_BPS:'2000'}
 assert.equal(oracleEnvironment(env),null)
 env.PAYPAL_ORACLE_LIVE_APPROVED='true'
 assert.equal(oracleCheckoutEnabled(env),false)
 env.ORACLE_RECOVERY_SECRET='y'.repeat(32)
 assert.equal(oracleCheckoutEnabled(env),true)
 for(const change of [{VERCEL_ENV:'preview'},{VITE_SUPABASE_URL:'test'},{PAYPAL_ENV:'sandbox'},{ORACLE_VAT_BPS:undefined},{PAYPAL_ORACLE_ENABLED:'false'}])
   assert.equal(oracleCheckoutEnabled({...env,...change}),false)
 const res={setHeader(){},status(s){this.s=s;return this},json(){}}
 await handleOraclePurchase({method:'POST',headers:{}},res,'recover',{env})
 assert.equal(res.s,403)
 assert.equal(allowance({max_output_tokens:10},{LUMIA_MONTHLY_USD_CENTS:'999'}).p_month,3000000)
})
import {oracleRows} from '../src/lib/oracleExport.js'
test('Live export never carries the Sandbox label',()=>{
 const line=oracleRows([{gross:3469,net:2891,vat:578,fee:143,ref:'PAY-1'}],()=>'',false)[0]
 assert.equal(line[4],'PayPal')
 assert.equal(line.includes('Oracle TEST'),false)
})
test('interruption after claim leaves an expiring lease',async()=>{
 const db=queueFixture()
 db.rows.push({...receipt,attempts:1,finished:false,next_at:new Date(120000).toISOString()})
 const run=now=>recoverOracleEvent({environment,db,now,dispatch:async()=>({status:'refunded'})})
 assert.equal((await run(119999)).state,'idle')
 assert.equal((await run(120001)).status,'refunded')
})
