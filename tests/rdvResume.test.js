import test from 'node:test'
import assert from 'node:assert/strict'
import { isSlotFree, parseResume } from '../src/lib/rdvNextSlots.js'

test('lien de reprise : prestation, jour et heure, rien d’autre', () => {
  assert.deepEqual(parseResume('#reprise=guidance-de-chemin-de-vie-visio,2027-01-19,09:30'), { service: 'guidance-de-chemin-de-vie-visio', date: '2027-01-19', time: '09:30' })
  for (const bad of ['', '#offre=abc', '#reprise=', '#reprise=x', '#reprise=<b>,2027-01-19,09:30', '#reprise=x,19/01,9h', null]) assert.equal(parseResume(bad), null)
})

test('l’horaire n’est repris que si l’agenda le confirme libre', async () => {
  const ask = (body, ok = true) => isSlotFree({ practitionerSlug: 'p', serviceSlug: 's', date: '2027-01-19', time: '09:30', fetchImpl: async () => ({ ok, json: async () => body }) })
  assert.equal(await ask({ mode: 'live', slots: [{ time: '09:30', available: true }] }), true)
  assert.equal(await ask({ mode: 'live', slots: [{ time: '09:30', available: false }] }), false)
  assert.equal(await ask({ mode: 'live', slots: [{ time: '11:00', available: true }] }), false)
  assert.equal(await ask({ mode: 'demo', slots: [{ time: '09:30', available: true }] }), false)
  assert.equal(await ask({}, false), false)
  assert.equal(await isSlotFree({ practitionerSlug: 'p', serviceSlug: 's', date: 'd', time: 't', fetchImpl: async () => { throw new Error('x') } }), false)
})
