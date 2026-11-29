import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFormationEmailSequence } from '../lib/formationEmailLead.js'

test('free exercise sequence introduces the 29 EUR next step only in its final email', () => {
  const sequence = buildFormationEmailSequence({ unsubscribeToken: 'x'.repeat(43), nowMs: Date.parse('2026-11-29T09:00:00Z') })
  assert.equal(sequence.length, 3)
  for (const email of sequence.slice(0, 2)) {
    assert.doesNotMatch(email.html, /Découvrir le Module 1 à 29/)
    assert.doesNotMatch(email.text, /Découvrir le Module 1 à 29/)
  }
  assert.match(sequence[2].html, /href="https:\/\/mediumia.fr\/formation#formation-decouverte"/)
  assert.match(sequence[2].text, /Découvrir le Module 1 à 29 €\nhttps:\/\/mediumia.fr\/formation#formation-decouverte/)
  for (const email of sequence) {
    assert.match(email.html, /Se désinscrire/)
    assert.match(email.text, /Se désinscrire/)
  }
})
