import test from 'node:test'
import assert from 'node:assert/strict'
import { isSubmissionEnter } from '../src/lib/imeSafeEnter.js'

test('only an uncomposed Enter can submit a message', () => {
  assert.equal(isSubmissionEnter({ key: 'Enter', isComposing: false, keyCode: 13 }), true)
  assert.equal(isSubmissionEnter({ key: 'Enter', isComposing: true, keyCode: 13 }), false)
  assert.equal(isSubmissionEnter({ key: 'Enter', isComposing: false, keyCode: 229 }), false)
  assert.equal(isSubmissionEnter({ key: 'a', isComposing: false, keyCode: 65 }), false)
})

test('React exposes ongoing composition on nativeEvent even with keyCode 13', () => {
  const event = { key: 'Enter', keyCode: 13, nativeEvent: { isComposing: true, keyCode: 13 } }
  assert.equal(isSubmissionEnter(event), false)
  assert.equal(isSubmissionEnter({ ...event, nativeEvent: { isComposing: false, keyCode: 13 } }), true)
})
