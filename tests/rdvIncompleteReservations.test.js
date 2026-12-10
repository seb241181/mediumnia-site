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
