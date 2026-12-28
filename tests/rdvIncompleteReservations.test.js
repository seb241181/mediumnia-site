import test from 'node:test'
import assert from 'node:assert/strict'
import { summarizeIncompleteReservations } from '../lib/rdvIncompleteReservations.js'
const now = Date.parse('2026-12-10T12:00:00Z')
const hold = {id:'h1',customer_email:'test@example.invalid',customer_first_name:'Test',created_at:'2026-12-01T10:00:00Z',starts_at:'2026-12-15T10:00:00Z',expires_at:'2026-12-01T10:15:00Z',status:'payment_pending',converted_booking_id:null,reservation_payment_cents:2000,paypal:[{status:'order_pending',amount_cents:2000,created_at:'2026-12-01T10:00:00Z'}]}
test('expired PayPal attempts are grouped, not treated as paid',()=>{
  const result=summarizeIncompleteReservations([hold,{...hold,id:'h2',created_at:'2026-12-02T10:00:00Z'}],[],now)
  assert.equal(result.expired_attempts,2)
  assert.equal(result.rows.length,1)
  assert.equal(result.rows[0].id,'h2')
  assert.equal(result.rows[0].attempts,2)
  assert.equal(result.rows[0].reason,'expired_paypal')
})
test('later confirmed booking suppresses ordinary abandoned checkout',()=>{
  assert.equal(summarizeIncompleteReservations([hold],[{customer_email:'TEST@example.invalid',status:'confirmed',created_at:'2026-12-02T10:00:00Z'}],now).rows.length,0)
})
test('expired pending bank transfer and uncertain capture require distinct review even with later booking',()=>{
  const bank={...hold,id:'bank',paypal:[],bank:[{status:'pending',amount_cents:2000,transfer_reference:'MDIA-TEST'}]}
  const capture={...hold,id:'capture',status:'payment_captured',paypal:[{status:'captured',paypal_capture_id:'TEST'}]}
  const result=summarizeIncompleteReservations([bank,capture],[{customer_email:hold.customer_email,status:'confirmed',created_at:'2026-12-02T10:00:00Z'}],now)
  assert.deepEqual(result.rows.map(r=>r.reason),['payment_review','bank_review'])
  assert.equal(result.rows[1].reference,'MDIA-TEST')
})
test('no alert for converted, unexpired, cancelled or orderless attempts',()=>{
  const result=summarizeIncompleteReservations([{...hold,converted_booking_id:'booking'},{...hold,expires_at:'2026-12-11T00:00:00Z'},{...hold,status:'cancelled'},{...hold,paypal:[]}],[],now)
  assert.equal(result.rows.length,0)
})

test('Hermès: new and upcoming are separate, decisions and pending payments prevent contact',()=>{
  const recent = {...hold,expires_at:'2026-12-10T11:00:00Z',starts_at:'2026-12-12T12:00:00Z'}
  const summarize = (...rows)=>summarizeIncompleteReservations(rows,[],now)
  assert.deepEqual(summarize(recent).report,{new_24h:['h1'],upcoming_48h:['h1'],review:[]})
  for (const state of ['contacted','waiting','resolved','stop']) {
    assert.equal(summarize({...recent,followup:{state,version:1}}).rows[0].contact_allowed,false)
  }
  for(const other of [{bank:{status:'pending'}},{paypal:{status:'capturing'}},{paypal:{status:'expired',capture_attempts:1}}]){
    const result = summarize(recent,{...hold,id:'h2',...other})
    assert.ok(result.rows.every(r=>!r.contact_allowed))
    assert.deepEqual(result.report,{new_24h:[],upcoming_48h:[],review:['h2']})
  }
})
test('same telephone in different formats and a confirmed booking suppress ordinary contact',()=>{
  const result=summarizeIncompleteReservations([{...hold,customer_phone:'06 00 00 00 00'}],[{customer_phone:'+33600000000',status:'confirmed',created_at:hold.created_at}],now)
  assert.equal(result.rows.length,0)
})

test('un essai PayPal remplacé par un autre n’est pas un paiement à vérifier', () => {
  const h = (extra = {}) => ({ id: 'a', customer_email: 'c@example.invalid', customer_phone: '0600000000', starts_at: '2026-12-31T07:00:00Z', created_at: '2026-12-27T18:37:00Z', expires_at: '2026-12-27T18:52:00Z', status: 'expired', paypal: [{ status: 'expired', capture_attempts: 0, last_error_code: 'superseded_by_retry', created_at: '2026-12-27T18:37:00Z', ...extra }] })
  const now = Date.parse('2026-12-28T15:00:00Z')
  assert.equal(summarizeIncompleteReservations([h()], [], now).rows[0].reason, 'expired_paypal')
  // Le moindre signe d'encaissement garde la vérification.
  for (const extra of [{ capture_attempts: 1 }, { paypal_capture_id: 'X' }, { captured_at: '2026-12-27T18:40:00Z' }, { last_error_code: 'timeout' }])
    assert.equal(summarizeIncompleteReservations([h(extra)], [], now).rows[0].reason, 'payment_review')
  // Le virement en attente de la même personne reste, lui, à confirmer.
  const bank = { ...h(), id: 'b', status: 'payment_pending', expires_at: '9999-12-31T00:00:00Z', created_at: '2026-12-28T08:00:00Z', paypal: [], bank: [{ status: 'pending', amount_cents: 7000, transfer_reference: 'MDIA-1', created_at: '2026-12-28T08:00:00Z' }] }
  const rows = summarizeIncompleteReservations([bank, h()], [], now).rows
  assert.deepEqual([rows[0].id, rows[0].reason, rows[0].reference, rows[0].amount_cents], ['b', 'bank_review', 'MDIA-1', 7000])
  assert.ok(rows.filter((r) => r.contact_allowed).length === 0)
  assert.ok(!rows.some((r) => r.reason === 'payment_review'))
})
