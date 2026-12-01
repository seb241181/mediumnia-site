import test from 'node:test'
import assert from 'node:assert/strict'
import { productionOwnerEmail, ownerNotificationRecipient, existingAlertRecipient, mediumiaReplyTo } from '../lib/mediumiaOwnerEmail.js'
const owner = 'owner@example.test'
const prod = { VERCEL_ENV: 'production', BOOKING_NOTIFICATION_EMAIL: owner }
test('destination production, validation et isolation du bac à sable', () => {
  assert.equal(productionOwnerEmail(prod), owner)
  assert.equal(productionOwnerEmail({...prod, VERCEL_ENV: 'preview'}), null)
  assert.equal(productionOwnerEmail({...prod, MEDIUMIA_ISOLATED_TEST: 'true'}), null)
  assert.equal(productionOwnerEmail({...prod, BOOKING_NOTIFICATION_EMAIL: 'bad'}), null)
  assert.equal(productionOwnerEmail({}), null)
  assert.equal(ownerNotificationRecipient('old@example.test', prod), owner)
  assert.equal(ownerNotificationRecipient('test@example.test', {...prod, VERCEL_ENV:'preview'}), 'test@example.test')
})
test('conserve les alertes facultatives désactivées et leurs destinations de test', () => {
  assert.equal(existingAlertRecipient(null, prod), null)
  assert.equal(existingAlertRecipient('old@example.test', prod), owner)
  assert.equal(existingAlertRecipient('test@example.test', {...prod, VERCEL_ENV:'preview'}), 'test@example.test')
})
test('réponses client centralisées, destinataires et réponses explicites préservés', () => {
  assert.equal(mediumiaReplyTo(undefined, 'client@example.test', prod), owner)
  assert.equal(mediumiaReplyTo('contact@mediumia.fr', 'client@example.test', prod), owner)
  assert.equal(mediumiaReplyTo('accompagnement.medium@gmail.com', 'client@example.test', prod), owner)
  assert.equal(mediumiaReplyTo('client@example.test', owner, prod), 'client@example.test')
  assert.equal(mediumiaReplyTo(undefined, owner, prod), undefined)
  assert.equal(mediumiaReplyTo(undefined, ['other@example.test', owner], prod), undefined)
  assert.equal(mediumiaReplyTo(undefined, 'client@example.test', {...prod, VERCEL_ENV:'preview'}), undefined)
})
