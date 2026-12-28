import test from 'node:test'
import assert from 'node:assert/strict'
import { groupAttempts } from '../src/lib/questionAttempts.js'

const row = (id, email, created_at, extra = {}) => ({ id, email, first_name: email.split('@')[0], created_at, status: 'payment_pending', questions: [{ q: 'Avenir' }], ...extra })
const at = (d, h = '10') => `2026-12-${d}T${h}:00:00+00:00`

test('six essais d’une même personne font une seule ligne, question lue une fois', () => {
  const rows = ['20', '21', '22'].map((h, i) => row('d' + i, i ? 'David@x.fr' : 'david@x.fr ', at(16, h)))
  const { waiting, settled } = groupAttempts([...rows, row('e', 'evan@x.fr', at(12))])
  assert.deepEqual(waiting.map((g) => [g.last.id, g.rows.length, g.questions.length]), [['d2', 3, 1], ['e', 1, 1]])
  assert.equal(settled.length, 0)
})

test('les essais réglés ensuite sont masqués, un autre achat ancien ne masque rien', () => {
  const paid = row('p', 'jackie@x.fr', at(28), { status: 'paid', paid_at: at(28), questions: [{ q: 'Autre' }] })
  const r = groupAttempts([paid, row('a', 'jackie@x.fr', at(27)), row('b', 'jackie@x.fr', at(10), { questions: [{ q: 'Ancienne' }] }), row('c', 'david@x.fr', at(27))])
  assert.deepEqual(r.settled.map((g) => g.rows.map((x) => x.id)), [['a']])
  assert.deepEqual(r.waiting.map((g) => g.last.id), ['c', 'b'])
  // Même question déjà payée : masquée même plus tard. Remboursée : reste visible.
  const q = [{ q: ' AVENIR ' }]
  assert.equal(groupAttempts([row('p', 's@x.fr', at(1), { status: 'answered', paid_at: at(1), questions: q }), row('a', 's@x.fr', at(20))]).settled.length, 1)
  assert.equal(groupAttempts([row('p', 's@x.fr', at(19), { status: 'refunded', paid_at: at(19) }), row('a', 's@x.fr', at(20))]).waiting.length, 1)
})

test('un essai encaissé chez PayPal n’est jamais masqué et passe en premier', () => {
  const rows = [row('p', 'jackie@x.fr', at(28), { status: 'paid', paid_at: at(28) }), row('a', 'jackie@x.fr', at(27)), row('z', 'jackie@x.fr', at(26)), row('d', 'david@x.fr', at(28))]
  const r = groupAttempts(rows, { a: { classification: 'capture_confirmed_readonly' } })
  assert.deepEqual([r.waiting[0].last.id, r.waiting[0].captured, r.waiting[0].rows.length], ['a', true, 1])
  assert.deepEqual(r.settled[0].rows.map((x) => x.id), ['z'])
  assert.deepEqual(groupAttempts(), { waiting: [], settled: [] })
})
