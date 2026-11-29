import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { buildReviewRequestEmail } from '../lib/rdvReviewRequests.js'
const read = path => readFile(new URL('../'+path,import.meta.url),'utf8')
test('payment UI offers a separate confirmation only for an ended, pending, matching booking', async () => {
  const ui = await read('src/components/rdv/ManualPaymentModal.jsx')
  assert.match(ui,/context\?\.id === bookingId && context\.source === 'mediumia' && context\.status === 'confirmed' && context\.session_outcome === 'pending'/)
  assert.match(ui,/Date\.parse\(context\.ends_at\) <= Date\.now\(\)/)
  assert.match(ui,/if \(canConfirmSession\) setPaidBookingId\(bookingId\)/)
  const confirmation = ui.slice(ui.indexOf('async function confirmCompletedSession'),ui.indexOf('if (paidBookingId) return'))
  assert.match(confirmation,/expected_updated_at: booking\.updated_at/)
  assert.match(confirmation,/outcome: 'completed'/)
  assert.doesNotMatch(confirmation,/action=finance.*POST/)
  assert.match(ui,/Pas maintenant/)
  assert.match(ui,/Ne saisissez pas une seconde fois le paiement/)
  const api=await read('lib/rdvManualPaymentsAdmin.js')
  assert.match(api,/ends_at: booking\.ends_at/)
  assert.match(api,/updated_at: booking\.updated_at/)
  assert.match(api,/session_outcome: booking\.session_outcome/)
})
test('review invitation is neutral and contains both review destinations', () => {
  const result=buildReviewRequestEmail({firstName:'Test',serviceTitle:'Consultation',startsAt:'2026-11-29T12:00:00Z',timezone:'Europe/Paris',writeUrl:'https://example.com/review'})
  for(const body of [result.text,result.html]) {
    assert.match(body,/quelle que soit votre expérience/)
    assert.match(body,/https:\/\/example\.com\/review/)
    assert.match(body,/https:\/\/mediumia\.fr\/avis/)
    assert.doesNotMatch(body,/Si cette rencontre vous a apporté quelque chose/)
  }
})

test('daily cash desk permits independent confirmation even for a paid appointment', async () => {
  const ui = await read('src/components/rdv/DailyPayments.jsx')
  assert.match(ui,/booking\.source === 'mediumia' && booking\.status === 'confirmed' && booking\.session_outcome === 'pending'/)
  assert.match(ui,/Date\.parse\(booking\.ends_at\) <= Date\.now\(\)/)
  assert.match(ui,/expected_updated_at: booking\.updated_at/)
  assert.match(ui,/Confirmer : séance effectuée/)
  const api=await read('lib/rdvDayPayments.js')
  assert.match(api,/session_outcome: b\.session_outcome/)
  assert.match(api,/updated_at: b\.updated_at/)
})
