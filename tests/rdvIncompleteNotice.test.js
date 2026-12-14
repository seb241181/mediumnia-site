import test from 'node:test'
import assert from 'node:assert/strict'
import { processNotice, noticeText } from '../lib/rdvIncompleteNotice.js'
import { rdvDepositCustomId } from '../lib/rdvDepositPayPal.js'

const since = '2027-01-01T00:00Z'
const paypal = {paypal_order_id:'ORDER',paypal_env:'sandbox',amount_cents:2000,status:'expired',currency:'EUR',capture_attempts:0}
const h = {id:'qa',status:'expired',created_at:'2027-01-02T00:00Z',starts_at:'2027-01-04T00:00Z',expires_at:'2027-01-02T00:15Z',
  customer_email:'qa@example.invalid',reservation_payment_cents:2000,paypal}
const unit = {custom_id:rdvDepositCustomId('qa'),reference_id:'QA',amount:{currency_code:'EUR',value:'20.00'}}
function fake() {
  let claimed=false
  const calls = []
  const db = {
    async rpc(name,args) {
      assert.equal(name,'rdv_claim_incomplete_notice')
      assert.equal(args.p_hold,h.id)
      if (claimed) return {data:false}
      claimed=true
      return {data:true}
    },
    from(){return this}, update(){return this},eq(){return this},select(){return this},single(){return {data:{id:h.id}}}
  }
  const opts = {now:Date.parse('2027-01-03T00:00Z'),
    lookup:async()=>({cfg:{env:'sandbox',referenceId:'QA'},data:{status:'VOIDED',id:'ORDER',purchase_units:[unit]}}),
    send:async msg=>{calls.push(msg); return {status:'sent',id:'mock'}}}
  return {calls,opts,run:(patch={})=>processNotice(db,{...h,...patch},since,opts)}
}
test('no historical, converted, active, bank, manually handled or uncertain attempts',async()=>{
  for(const patch of [{created_at:'2026-12-31'}, {converted_booking_id:'done'}, {expires_at:h.starts_at},{starts_at:h.created_at},
    {bank:{}},{followup:{}},{paypal:{...paypal,capture_attempts:1}},{paypal:{...paypal,last_error_code:'timeout'}}]){
    const {opts,run}=fake()
    opts.lookup=()=>assert.fail('unexpected order lookup')
    assert.equal(await run(patch),'excluded')
  }
})
test('only an explicitly voided matching order without payment data is accepted',async()=>{
  for(const patch of [{id:'other'},...['CREATED','APPROVED','COMPLETED','UNKNOWN'].map(status=>({status})),
    ...[{payments:{captures:[{}]}},{amount:{}},{custom_id:'different'}].map(u=>({purchase_units:[{...unit,...u}]}))]){
    const {opts,run,calls}=fake()
    const result=await opts.lookup()
    Object.assign(result.data,patch)
    opts.lookup=async()=>result
    assert.equal(await run(),'unverified')
    assert.equal(calls.length,0)
  }
})
test('single notice even with concurrent workers, without an invitation to pay',async()=>{
  const {run,calls}=fake()
  assert.deepEqual((await Promise.all([run(),run()])).sort(),['excluded','sent'])
  assert.equal(calls.length,1)
  assert.equal(calls[0].text,noticeText)
  assert.match(noticeText,/Ne vous déplacez pas sans confirmation/)
  assert.match(noticeText,/Aurélie\nSecrétariat de Sébastien 😇$/)
})
test('uncertain delivery remains claimed, no retries',async()=>{
  const {opts,run}=fake()
  opts.send=async()=>{throw new Error('timeout')}
  assert.equal(await run(),'review')
  assert.equal(await run(),'excluded')
})
