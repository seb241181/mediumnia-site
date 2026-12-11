import test from 'node:test'
import assert from 'node:assert/strict'
import { bankPendingAgendaEvents } from '../lib/rdvUnifiedAgenda.js'

test('unverified transfer occupies the agenda without claiming payment or editable booking',()=>{
  const [event]=bankPendingAgendaEvents([{id:'request',transfer_reference:'MDIA-TEST',amount_cents:2000,hold:{customer_first_name:'Test',customer_last_name:'Client',starts_at:'2026-12-29T10:00:00Z',ends_at:'2026-12-29T11:00:00Z',customer_phone:'0600000000',selected_modality:'video',service_id:'service'}}])
  assert.equal(event.source,'bank')
  assert.equal(event.status,'pending')
  assert.equal(event.bank_request_id,'request')
  assert.equal(event.bank_amount_cents,2000)
  assert.equal(event.payment,null)
  assert.equal(event.booking_id,undefined)
  assert.equal(event.permissions.move,false)
  assert.match(event.title,/Virement à vérifier/)
})
