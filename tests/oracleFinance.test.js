import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizeOracle} from '../lib/oracleIncome.js'
import {recordOracleRefund,oracleTax} from '../lib/oracleSettlement.js'
test('tax and provider fees stay separate, including unknown refund fees',()=>{
 const sale={amount_cents:3469,vat_bps:2000,paypal_fee_cents:143}
 const s=summarizeOracle([sale,sale],[])
 assert.deepEqual([s.gross,s.net,s.vat,s.fee],[6938,5782,1156,286])
 const r=summarizeOracle([sale],[{cents:3469,net_cents:2891,fee_credit_cents:null}])
 assert.deepEqual([r.gross,r.net,r.vat,r.fee],[0,0,0,null])
 assert.equal(oracleTax({ORACLE_VAT_BPS:'550'}),550)
 assert.throws(()=>oracleTax({VERCEL_ENV:'production'}))
})
test('refund only after authoritative Sandbox GET of refund and related capture',async()=>{
 const refund={id:'REFUND01',status:'COMPLETED',create_time:'2026-12-20T08:30:00Z',amount:{currency_code:'EUR',value:'34.69'},links:[{rel:'up',href:'https://api.sandbox.paypal.com/v2/payments/captures/CAPTURE01'}]}
 const capture={id:'CAPTURE01',amount:refund.amount,status:'REFUNDED',supplementary_data:{related_ids:{order_id:'ORDER01'}}}
 let calls=0
 const db={from(){return this},select(){return this},eq(){return this},maybeSingle(){return {data:{paypal_order_id:'ORDER01'}}},rpc(name,args){assert.equal(name,'lumia_oracle_refund');assert.equal(args.p_cents,3469);calls++;return {data:'refunded'}}}
 const run=()=>recordOracleRefund(db,refund.id,'mock',async(env,key,method,path)=>{
  assert.deepEqual([env,method],['sandbox','GET']);return {ok:true,data:path.includes('refunds')?refund:capture}
 })
 assert.equal(await run(),'refunded')
 capture.status='COMPLETED';await assert.rejects(run)
 refund.status='PENDING';await assert.rejects(run)
 refund.status='COMPLETED';refund.links[0].href='https://invalid.invalid';await assert.rejects(run)
 assert.equal(calls,1)
})
