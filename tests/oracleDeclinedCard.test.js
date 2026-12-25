import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import {handleOraclePurchase,reconcileOracleOrder} from '../lib/lumiaOraclePurchase.js'
import {queueFixture} from './oracleQueueFixture.js'

const url='https://wnbwhnqiulsdjcvkuwos.supabase.co',ORDER='ORDER12345',CAPTURE='CAPTURE1234',link='https://www.sandbox.paypal.com/checkoutnow?token='+ORDER
const env={VERCEL_ENV:'preview',SUPABASE_URL:url,VITE_SUPABASE_URL:url,PAYPAL_ENV:'sandbox',ORACLE_CHECKOUT_TEST_ORIGIN:'https://mediumia-lumia-test-qa.vercel.app',
  PAYPAL_ORACLE_ENABLED:'true',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_ORACLE_WEBHOOK_ID:'fake',PAYPAL_ORACLE_MERCHANT_ID:'MERCHANT1',LUMIA_ACCESS_SECRET:'x'.repeat(32)}
const id=randomUUID(),secret=randomUUID()
const refusal=(issue='INSTRUMENT_DECLINED')=>({ok:false,status:422,data:{details:[{issue}]}})
/** `cards`: what PayPal does at each capture attempt. The claim mirrors the SQL rules. */
function shop(...cards){
  const queue=queueFixture()
  const row={id,secret_hash:createHash('sha256').update(secret).digest('hex'),paypal_order_id:ORDER,approval_url:link,environment:'sandbox',status:'created',
    capture_started_at:null,paypal_capture_id:null,buyer_email:'a@example.invalid',beneficiary_email:'a@example.invalid',refunded_cents:0,declines:0}
  const paypal={state:'APPROVED',capture:null,gone:false},seen={keys:[],settled:0,sales:'open'}
  const db={
    from(table){
      if(table==='lumia_oracle_receipts')return queue.from()
      return {select(){return this},eq(){return this},async maybeSingle(){return {data:{...row}}}}
    },
    async rpc(name,args){
      if(name==='lumia_claim_oracle_stock'){
        if(row.capture_started_at||row.paypal_capture_id)return {data:'review'}
        if(row.declines!==(args.p_declines??0))return {data:'declined'}
        if(seen.sales!=='open')return {data:'closed'}
        row.capture_started_at='x';return {data:'claimed'}
      }
      if(name==='lumia_oracle_release_declined'){if(row.capture_started_at){row.capture_started_at=null;row.declines++}return {data:row.declines}}
      if(name==='lumia_oracle_note_capture')return {}
      assert.equal(name,'lumia_oracle_settle');if(!row.paypal_capture_id){seen.settled++;row.paypal_capture_id=args.p_capture;row.status='paid'}return {data:'paid'}
    }
  }
  const request=async(mode,access,method,path,body,key)=>{
    if(path.includes('verify-webhook-signature'))return {ok:true,data:{verification_status:'SUCCESS'}}
    if(method==='POST'){
      seen.keys.push(key);const card=cards[seen.keys.length-1]||'ok'
      await seen.wait
      if(card==='ok'){paypal.state='COMPLETED';paypal.capture='COMPLETED';return {ok:true,status:201,data:{}}}
      if(card==='spent'){paypal.state='COMPLETED';paypal.capture='DECLINED';return {ok:true,status:201,data:{}}}
      return card
    }
    if(paypal.gone)return {ok:false,status:404,data:{}}
    return {ok:true,data:{id:ORDER,status:paypal.state,purchase_units:[{reference_id:'MEDIUMIA_ORACLE_AU_DELA_AME',custom_id:id,payee:{merchant_id:'MERCHANT1'},amount:{currency_code:'EUR',value:'34.69'},
      shipping:{name:{full_name:'Fictif'},address:{address_line_1:'1 rue Fictive',admin_area_2:'Paris',country_code:'FR',postal_code:'75001'}},
      payments:{captures:paypal.capture?[{id:CAPTURE,status:paypal.capture,create_time:'2026-12-25T10:00:00Z',amount:{currency_code:'EUR',value:'34.69'}}]:[]}}]}}
  }
  const deps={env,db,getAccess:async()=>'t',request}
  const run=async(action,body={},headers={})=>{
    const res={setHeader(){},status(s){this.s=s;return this},json(b){this.b=b;return this}}
    await handleOraclePurchase({method:'POST',headers,body},res,action,deps);return res
  }
  return {row,seen,paypal,queue,run,confirm:retry=>run('confirm',{id,secret,...(retry===undefined?{}:{retry})}),reconcile:()=>reconcileOracleOrder({id,...deps})}
}
const headers=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'mock']))
const approved=n=>({id:'WH-'+n,event_type:'CHECKOUT.ORDER.APPROVED',resource:{id:ORDER}})

test('refused card: nothing charged, order released, second card pays the same PayPal order once',async()=>{
  const f=shop(refusal(),'ok')
  const first=await f.confirm()
  assert.equal(first.s,200);assert.deepEqual(first.b,{status:'declined',declines:1,approval:link})
  assert.equal(f.row.capture_started_at,null);assert.equal(f.seen.settled,0)
  assert.equal((await f.confirm(1)).b.status,'paid')
  assert.deepEqual(f.seen.keys,['oracle-capture-'+id,'oracle-capture-'+id+'-2']);assert.equal(f.seen.settled,1)
  assert.equal((await f.confirm(1)).b.status,'paid');assert.equal(f.seen.keys.length,2)
})
test('only the buyer who saw the refusal can try again: reload, webhook and forged counts never charge',async()=>{
  const f=shop(refusal())
  await f.confirm()
  for(const retry of [undefined,0,2,'1',null,1.5])assert.equal((await f.confirm(retry)).b.status,'declined')
  const hook=await f.run('webhook',approved(1),headers)
  assert.equal(hook.b.state,'done');assert.equal(hook.b.approval,undefined);assert.ok(f.queue.rows[0].finished)
  assert.equal((await f.run('create',{id,secret,buyerEmail:'a@example.invalid',beneficiaryEmail:'a@example.invalid',termsAccepted:true})).b.status,'declined')
  assert.equal(f.seen.keys.length,1)
})
test('webhook meets the refusal first: the returning buyer is told instead of being charged again',async()=>{
  const f=shop(refusal(),'ok')
  assert.equal((await f.run('webhook',approved(1),headers)).b.status,'declined')
  assert.equal((await f.confirm()).b.status,'declined');assert.equal(f.seen.keys.length,1)
  assert.equal((await f.confirm(1)).b.status,'paid')
})
test('overlaps: refusal during a webhook, then two tabs retrying, still one charge',async()=>{
  const f=shop(refusal(),'ok')
  const [a,b]=await Promise.all([f.confirm(),f.run('webhook',approved(1),headers)])
  assert.equal(f.seen.keys.length,1);assert.ok([a,b].some(r=>r.b.status==='declined'))
  const tabs=await Promise.all([f.confirm(1),f.confirm(1)])
  assert.equal(f.seen.keys.length,2);assert.equal(f.seen.settled,1);assert.ok(tabs.some(r=>r.b.status==='paid'))
})
test('an uncertain answer never releases the payment',async()=>{
  for(const card of [{ok:false,status:0,data:{}},{ok:false,status:500,data:{}},{ok:false,status:409,data:{details:[{issue:'PREVIOUS_REQUEST_IN_PROGRESS'}]}},refusal('DUPLICATE_INVOICE_ID'),refusal('MAX_NUMBER_OF_PAYMENT_ATTEMPTS_EXCEEDED')]){
    const f=shop(card)
    assert.equal((await f.confirm()).s,503);assert.equal(f.row.capture_started_at,'x');assert.equal(f.row.declines,0)
    assert.equal((await f.confirm(1)).s,503);assert.equal(f.seen.keys.length,1)
  }
  const lost=shop(refusal());lost.paypal.capture='PENDING'
  assert.equal((await lost.confirm()).s,503);assert.equal(lost.seen.keys.length,0)
})
test('spent or expired order: no link back to PayPal, the buyer may order again',async()=>{
  const spent=shop('spent')
  assert.deepEqual((await spent.confirm()).b,{status:'declined',declines:1,approval:null})
  assert.deepEqual((await spent.confirm(1)).b,{status:'declined',declines:1,approval:null});assert.equal(spent.seen.keys.length,1)
  const late=shop('spent');late.row.capture_started_at='x';late.paypal.state='COMPLETED';late.paypal.capture='DECLINED'
  assert.deepEqual(await late.reconcile(),{http:200,state:'not_paid'});assert.equal(late.row.declines,1);assert.equal(late.seen.keys.length,0)
  const old=shop(refusal());await old.confirm();old.paypal.gone=true
  assert.equal((await old.confirm()).b.approval,null)
  const unknown=shop();unknown.paypal.gone=true
  assert.equal((await unknown.confirm()).s,503)
})
test('five refusals at most, and closed sales still block a retry before any charge',async()=>{
  const f=shop(...Array(6).fill(refusal()))
  for(let n=0;n<4;n++)assert.equal((await f.confirm(n)).b.approval,link)
  assert.equal((await f.confirm(4)).b.approval,null)
  assert.equal((await f.confirm(5)).b.approval,null);assert.equal(f.seen.keys.length,5)
  const closed=shop(refusal());await closed.confirm();closed.seen.sales='closed'
  assert.equal((await closed.confirm(1)).s,409);assert.equal(closed.seen.keys.length,1)
})
test('availability: sold out and closed sales are told apart, with no promised date',async()=>{
  const ask=async(answer,stock_limit)=>{
    const res={setHeader(){},status(){return this},json(b){this.b=b;return this}}
    const db={from(){return {select(){return this},eq(){return this},single(){return {data:{environment:'sandbox',stock_limit}}}}},rpc:async()=>({data:answer})}
    await handleOraclePurchase({method:'GET'},res,'config',{env,db});return res.b
  }
  assert.deepEqual(await ask('available',224),{enabled:true,amount:3469})
  assert.deepEqual(await ask('closed',224),{enabled:false,amount:3469,soldOut:true})
  assert.deepEqual(await ask('closed',0),{enabled:false,amount:3469})
  const page=readFileSync(new URL('../src/components/OraclePurchase.jsx',import.meta.url),'utf8')
  assert.doesNotMatch(page,/décembre|prévu le|20\d\d/)
})
