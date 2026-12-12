import test from 'node:test'
import assert from 'node:assert/strict'
import { followupMessage, smsDraftHref, smsRecipient } from '../src/lib/rdvFollowupMessage.js'

test('SMS opens the intended recipient with the exact editable body, without sending',()=>{
  const text='Bonjour, êtes-vous disponible ? Sébastien 😇'
  const href=smsDraftHref('06 12 34 56 78',text)
  assert.equal(href,'sms:0612345678?body='+encodeURIComponent(text))
  assert.equal(decodeURIComponent(href.split('?body=')[1]),text)
  assert.equal(smsRecipient('0033 6 12 34 56 78'),'+33612345678')
  assert.equal(smsDraftHref('06?body=autre',text),null)
  assert.equal(smsDraftHref(null,text),null)
})
test('followup never claims a debit is impossible and asks not to pay twice',()=>{
  assert.match(followupMessage('unfinished_payment'),/ne payez pas une seconde fois/)
  assert.doesNotMatch(followupMessage('unfinished_payment'),/rien n.a été prélevé/)
  assert.match(followupMessage('bank_review'),/virement/)
  assert.match(followupMessage('payment_review'),/vérification/)
})
