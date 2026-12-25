import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID,createHash} from 'node:crypto'
import {handleOraclePurchase,reconcileOracleOrder} from '../lib/lumiaOraclePurchase.js'
import {oracleSalesGuard} from '../lib/oracleSalesGuard.js'
import {ORACLE_RULES,RECONCILABLE} from '../src/lib/oracleSalesRules.js'

const url='https://wnbwhnqiulsdjcvkuwos.supabase.co',ORDER='ORDER12345',CAPTURE='CAPTURE1234'
const env={VERCEL_ENV:'preview',SUPABASE_URL:url,VITE_SUPABASE_URL:url,PAYPAL_ENV:'sandbox',ORACLE_CHECKOUT_TEST_ORIGIN:'https://mediumia-lumia-test-qa.vercel.app',
  PAYPAL_ORACLE_ENABLED:'true',PAYPAL_CLIENT_ID:'fake',PAYPAL_CLIENT_SECRET:'fake',PAYPAL_ORACLE_WEBHOOK_ID:'fake',PAYPAL_ORACLE_MERCHANT_ID:'MERCHANT1',LUMIA_ACCESS_SECRET:'x'.repeat(32)}
const id=randomUUID(),secret=randomUUID()
function shop({stock='claimed',state='APPROVED',capture=null,after=null,guard=true}={}){
  const row={id,secret_hash:createHash('sha256').update(secret).digest('hex'),paypal_order_id:ORDER,environment:'sandbox',status:'created',
    capture_started_at:null,paypal_capture_id:null,buyer_email:'a@example.invalid',beneficiary_email:'a@example.invalid'}
  const seen={captures:0,notes:[],settled:0}
  const db={
    from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:{...row}}}}),
    async rpc(name,args){
      if(name==='lumia_claim_oracle_stock'){if(stock==='claimed')row.capture_started_at='x';return {data:stock}}
      if(name==='lumia_oracle_note_capture'){if(!guard)throw Error('missing');seen.notes.push(args.p_state);return {}}
      assert.equal(name,'lumia_oracle_settle');seen.settled++;row.paypal_capture_id=args.p_capture;row.status='paid';return {data:'paid'}
    }
  }
  const request=async(mode,access,method,path)=>{
    if(method==='POST'){assert.match(path,/\/capture$/);seen.captures++;if(after)({state,capture}=after);return after?.reply||{ok:true,status:201,data:{}}}
    return {ok:true,data:{id:ORDER,status:state,purchase_units:[{reference_id:'MEDIUMIA_ORACLE_AU_DELA_AME',custom_id:id,payee:{merchant_id:'MERCHANT1'},amount:{currency_code:'EUR',value:'34.69'},
      shipping:{name:{full_name:'Fictif'},address:{address_line_1:'1 rue Fictive',admin_area_2:'Paris',country_code:'FR',postal_code:'75001'}},
      payments:{captures:capture?[{id:CAPTURE,status:capture,create_time:'2026-12-25T10:00:00Z',amount:{currency_code:'EUR',value:'34.69'}}]:[]}}]}}
  }
  const deps={env,db,getAccess:async()=>'t',request}
  const confirm=async()=>{
    const res={setHeader(){},status(s){this.s=s;return this},json(b){this.b=b;return this}}
    await handleOraclePurchase({method:'POST',headers:{},body:{id,secret}},res,'confirm',deps);return res
  }
  return {seen,row,confirm,reconcile:()=>reconcileOracleOrder({id,...deps})}
}
const refused={ok:false,status:422,data:{details:[{issue:'INSTRUMENT_DECLINED'}]}}
test('a refused card and a PayPal review are recorded as such, never as a blocked payment',async()=>{
  const card=shop({after:{state:'APPROVED',capture:null,reply:refused}})
  assert.equal((await card.confirm()).s,503);assert.deepEqual(card.seen.notes,['declined'])
  const review=shop({after:{state:'COMPLETED',capture:'PENDING'}})
  assert.equal((await review.confirm()).s,503);assert.deepEqual(review.seen.notes,['pending']);assert.equal(review.seen.settled,0)
})
test('a silent PayPal is not excused: the guard keeps counting',async()=>{
  for(const reply of [{ok:false,status:0,data:{}},{ok:false,status:500,data:{}},{ok:false,status:422,data:{details:[{issue:'DUPLICATE_INVOICE_ID'}]}}]){
    const f=shop({after:{state:'APPROVED',capture:null,reply}})
    assert.equal((await f.confirm()).s,503);assert.deepEqual(f.seen.notes,[])
  }
})
test('payments work the same without the guard installed',async()=>{
  assert.equal((await shop({guard:false,after:{state:'APPROVED',capture:null,reply:refused}}).confirm()).s,503)
  const ok=shop({guard:false,after:{state:'COMPLETED',capture:'COMPLETED'}})
  assert.equal((await ok.confirm()).b.status,'paid');assert.equal(ok.seen.settled,1)
})
test('sales closed: a new approval is not charged, a payment already taken is settled',async()=>{
  const fresh=shop({stock:'closed'})
  assert.equal((await fresh.confirm()).s,409);assert.equal(fresh.seen.captures,0)
  const taken=shop({stock:'closed',state:'COMPLETED',capture:'COMPLETED'})
  assert.equal((await taken.confirm()).b.status,'paid');assert.equal(taken.seen.captures,0)
})
test('owner reconciliation settles once and can never charge',async()=>{
  const taken=shop({stock:'closed',state:'COMPLETED',capture:'COMPLETED'})
  assert.deepEqual(await taken.reconcile(),{http:200,state:'paid'})
  assert.deepEqual(await taken.reconcile(),{http:200,state:'paid'})
  assert.equal(taken.seen.settled,1)
  const open=shop({state:'APPROVED'}),review=shop({state:'COMPLETED',capture:'PENDING'})
  assert.equal((await open.reconcile()).state,'not_paid');assert.equal((await review.reconcile()).state,'pending')
  for(const f of [taken,open,review])assert.equal(f.seen.captures,0)
  assert.equal((await reconcileOracleOrder({id:'x',env})).http,400)
})
test('dashboard actions map every refusal and stay quiet when the guard is absent',async()=>{
  const db=(data,error)=>({rpc:async()=>({data,error})})
  assert.deepEqual(await oracleSalesGuard({db:db(null,{code:'PGRST202'}),action:'salesStatus'}),{http:200,installed:false})
  assert.equal((await oracleSalesGuard({db:db(null,{code:'X'}),action:'salesStatus'})).http,503)
  assert.equal((await oracleSalesGuard({db:db(224),action:'salesReopen',body:{note:'ok'}})).http,403)
  assert.deepEqual(await oracleSalesGuard({db:db(224),action:'salesReopen',actor:'u',body:{note:'vérifié'}}),{http:200,stock:224})
  for(const [message,http] of [['forbidden',403],['note_required',400],['incidents_open',409],['not_closed_by_guard',409],['autre',503]])
    assert.equal((await oracleSalesGuard({db:db(null,{message}),action:'salesReopen',actor:'u'})).http,http)
  assert.equal((await oracleSalesGuard({db:db('resolved'),action:'salesResolve',actor:'u',body:{incidentId:'1;'}})).http,400)
})
test('every SQL cause has a plain explanation, and only order causes offer a PayPal check',()=>{
  const sql=readFileSync(new URL('../supabase/migrations/20261225120000_oracle_sales_guard.sql',import.meta.url),'utf8')
  const rules=new Set([...sql.matchAll(/select '([a-z_]+)',(?:id::text|event_id|r\.event_id),(?:true|false)/g)].map(m=>m[1]))
  assert.deepEqual([...rules].sort(),Object.keys(ORACLE_RULES).sort());assert.equal(rules.size,15)
  assert.ok(RECONCILABLE.every(rule=>rules.has(rule)))
  assert.doesNotMatch(sql,/(?:update|delete from|insert into) public\.(?:lumia_oracle_orders|lumia_collector_access|lumia_oracle_refunds|booking)/i)
})
