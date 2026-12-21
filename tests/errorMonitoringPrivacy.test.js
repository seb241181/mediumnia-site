import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as Sentry from '@sentry/react'
import { sanitizeTechnicalEvent } from '../src/lib/errorMonitoringPrivacy.js'

test('only application stack coordinates survive, even when customer content is nested', () => {
  const secret = 'fixture@example.invalid MESSAGE_CLIENT TOKEN_SECRET'
  const event = { event_id: 'a'.repeat(32), user: { email: secret }, message: secret,
    request: { url: 'https://mediumia.fr/lumia?token=' + secret }, extra: { secret },
    contexts: { private: secret }, breadcrumbs: [{ message: secret }],
    exception: { values: [{ type: 'TypeError', value: secret, stacktrace: { frames: [
      { filename: 'https://mediumia.fr/assets/index-ABC123.js?token=secret#private', lineno: 1, colno: 42, function: secret, vars: { secret }, pre_context: [secret] },
      { filename: 'https://evil.invalid/assets/index.js', lineno: 1 },
      { filename: 'https://mediumia.fr/private/customer@example.invalid.js', lineno: 1 },
    ] } }] } }
  const clean = sanitizeTechnicalEvent(event)
  assert.deepEqual(clean.exception.values[0].stacktrace.frames, [{ filename: 'https://mediumia.fr/assets/index-ABC123.js', in_app: true, lineno: 1, colno: 42 }])
  assert(!JSON.stringify(clean).includes('secret'))
  assert(!JSON.stringify(clean).includes('fixture'))
  for (const key of ['request', 'message', 'extra', 'contexts', 'breadcrumbs']) assert(!(key in clean))
  assert.deepEqual(clean.user, { ip_address: '0.0.0.0' })
  assert.equal(event.exception.values[0].value, secret)
  assert.equal(clean.sdk.settings.infer_ip, 'never')
})

test('real SDK envelope preserves the instruction disabling server IP inference', async () => {
  const envelopes = []
  Sentry.init({ dsn: 'https://fixture@o0.ingest.sentry.io/1', defaultIntegrations: false,
    dataCollection: { userInfo: false }, beforeSend: sanitizeTechnicalEvent,
    transport: () => ({ send: envelope => { envelopes.push(envelope); return Promise.resolve({ statusCode: 200 }) }, flush: () => Promise.resolve(true) }) })
  try {
    Sentry.captureEvent({ user: { email: 'private@fixture.invalid' }, exception: { values: [
      { type: 'Error', value: 'private message', stacktrace: { frames: [{ filename: 'https://mediumia.fr/assets/test.js', lineno: 1 }] } },
    ] } })
    assert.equal(await Sentry.flush(1000), true)
    const event = envelopes.flatMap(envelope => envelope[1]).find(item => item[0].type === 'event')[1]
    assert.equal(event.sdk.settings.infer_ip, 'never')
    assert.deepEqual(event.user, { ip_address: '0.0.0.0' })
    assert(!JSON.stringify(event).includes('private'))
  } finally { await Sentry.close() }
})

test('drops messages, replay, traces and events without a production application frame', () => {
  for (const event of [{ message: 'private' }, { type: 'transaction' }, { type: 'replay_event' },
    { exception: { values: [{ stacktrace: { frames: [{ filename: 'https://other.invalid/app.js' }] } }] } }]) {
    assert.equal(sanitizeTechnicalEvent(event), null)
  }
})
