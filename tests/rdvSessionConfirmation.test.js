import test from 'node:test'
import assert from 'node:assert/strict'
import { canConfirmStartedSession, isCollectionConfirmationCandidate } from '../lib/rdvSessionConfirmation.js'

const now = Date.parse('2026-12-10T12:30:00+01:00')
const pending = { status: 'confirmed', source: 'mediumia', session_outcome: 'pending', starts_at: '2026-12-10T12:00:00+01:00', ends_at: '2026-12-10T13:00:00+01:00' }
test('a started but not yet nominally ended session can be explicitly confirmed', () => {
  assert.equal(canConfirmStartedSession(pending, now), true)
})
test('fully paid sessions today remain selectable without permitting future attendance', () => {
  const later = { ...pending, starts_at: '2026-12-10T15:00:00+01:00', ends_at: '2026-12-10T16:00:00+01:00' }
  assert.equal(isCollectionConfirmationCandidate(later, now), true)
  assert.equal(canConfirmStartedSession(later, now), false)
  assert.equal(isCollectionConfirmationCandidate({ ...later, starts_at: '2026-12-11T08:00:00+01:00', ends_at: '2026-12-11T09:00:00+01:00' }, now), false)
})
test('cancelled, completed, to-reschedule and external appointments cannot be confirmed', () => {
  for (const patch of [{ status: 'cancelled' }, { session_outcome: 'completed' }, { session_outcome: 'to_reschedule' }, { source: 'reservio' }, { starts_at: null }]) {
    assert.equal(canConfirmStartedSession({ ...pending, ...patch }, now), false)
    assert.equal(isCollectionConfirmationCandidate({ ...pending, ...patch }, now), false)
  }
})
test('server candidate accepts booking_source and old pending sessions', () => {
  assert.equal(isCollectionConfirmationCandidate({ ...pending, source: undefined, booking_source: 'mediumia', starts_at: '2026-11-01T10:00:00+01:00' }, now), true)
})

test('rendez-vous saisis par le secrétariat : confirmables comme ceux de MediumIA', () => {
  assert.equal(canConfirmStartedSession({ ...pending, source: 'manual' }, now), true)
})

test('la fenêtre d’encaissement confirme aussi les séances saisies par le secrétariat', async () => {
  const { readFileSync } = await import('node:fs')
  const modal = readFileSync(new URL('../src/components/rdv/ManualPaymentModal.jsx', import.meta.url), 'utf8')
  assert.match(modal, /!\['mediumia', 'manual'\]\.includes\(booking\.source\)/)
  assert.doesNotMatch(modal, /booking\.source !== 'mediumia'/)
})
