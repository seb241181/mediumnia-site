import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fetchNearbyFree, nearbyDays, nearbyWindow } from '../src/lib/rdvNearbyDays.js'

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const today = new Date(2026, 11, 28)
const free = [['2027-01-05', '08:00'], ['2027-01-14', '13:30'], ['2027-01-14', '08:00'], ['2027-01-15', '09:30'], ['2027-01-18', '08:00'], ['2027-01-19', '16:30'], ['2027-01-20', '09:30']].map(([date, time]) => ({ date, time }))

test('jours proches : les trois plus près, dans l’ordre, sans le jour déjà ouvert', () => {
  assert.deepEqual(nearbyDays(free, '2027-01-15').map((d) => d.date), ['2027-01-14', '2027-01-18', '2027-01-19'])
  assert.deepEqual(nearbyDays(free, '2027-01-05').map((d) => d.date), ['2027-01-14', '2027-01-15', '2027-01-18'])
  assert.deepEqual(nearbyDays(free, '2027-01-15')[0].times, ['08:00', '13:30'])
  assert.deepEqual(nearbyDays([{ date: '2027-01-15', time: '09:30' }], '2027-01-15'), [])
  assert.deepEqual(nearbyDays([], '2027-01-15'), [])
})

test('période lue : jamais avant demain, ni après la fin des réservations, 31 jours au plus', () => {
  assert.deepEqual(nearbyWindow(new Date(2026, 11, 30), today, 365), { from: '2026-12-29', days: 28 })
  assert.deepEqual(nearbyWindow(new Date(2027, 0, 14), today, 365), { from: '2027-01-04', days: 28 })
  // Même semaine, même période : pas de nouvelle lecture de l'agenda.
  assert.deepEqual(nearbyWindow(new Date(2027, 0, 17), today, 365), nearbyWindow(new Date(2027, 0, 11), today, 365))
  assert.deepEqual(nearbyWindow(new Date(2027, 0, 14), today, 20), { from: '2027-01-04', days: 14 })
  // Passage à l'heure d'été.
  assert.deepEqual(nearbyWindow(new Date(2027, 2, 30), today, 120), { from: '2027-03-22', days: 28 })
})

test('agenda muet ou en erreur : rien de proposé, jamais une heure supposée', async () => {
  const ask = (response, moment) => fetchNearbyFree({ practitionerSlug: 'p', serviceSlug: 's', from: '2027-01-04', days: 28, moment, fetchImpl: response })
  const json = (body, status = 200) => async () => new Response(JSON.stringify(body), { status })
  assert.deepEqual(await ask(json({ mode: 'error', slots: [] })), [])
  assert.deepEqual(await ask(json({}, 500)), [])
  assert.deepEqual(await ask(async () => { throw new Error('réseau') }), [])
  let url
  assert.equal((await ask(async (u) => { url = new URL(u, 'https://x.test').searchParams; return new Response(JSON.stringify({ mode: 'live', free })) }, 'late')).length, free.length)
  assert.equal(url.get('all'), '1')
  assert.equal(url.get('moment'), 'late')
})

test('page de réservation : un jour voisin se choisit d’un geste, et se mesure', () => {
  const page = read('src/components/rdv/RdvPublic.jsx')
  assert.match(page, /onPick=\{slot => pickNextSlot\(slot, 'rdv_nearby_chosen'\)\}/)
  assert.match(page, /onPick=\{slot => pickNextSlot\(slot\)\}/)
  assert.ok(read('lib/mediumiaAnalytics.js').includes("'rdv_nearby_chosen'"))
  assert.ok(read('src/components/rdv/PilotageDashboard.jsx').includes('rdv_nearby_chosen:'))
})
