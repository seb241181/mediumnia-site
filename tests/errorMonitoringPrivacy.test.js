import { test } from 'node:test'
import assert from 'node:assert/strict'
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
  for (const key of ['user', 'request', 'message', 'extra', 'contexts', 'breadcrumbs']) assert(!(key in clean))
  assert.equal(event.exception.values[0].value, secret)
})

test('drops messages, replay, traces and events without a production application frame', () => {
  for (const event of [{ message: 'private' }, { type: 'transaction' }, { type: 'replay_event' },
    { exception: { values: [{ stacktrace: { frames: [{ filename: 'https://other.invalid/app.js' }] } }] } }]) {
    assert.equal(sanitizeTechnicalEvent(event), null)
  }
})
