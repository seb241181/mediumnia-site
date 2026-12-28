import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fetchHomePlaces, homePlaces, parsePlace, placeHash } from '../src/lib/homePlaces.js'
import { parseResume, parseSession } from '../src/lib/rdvNextSlots.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const today = new Date(2026, 11, 28, 14, 0)

test('trois jours, la première et la dernière heure de chacun', () => {
  const free = [['2027-01-15', '16:30'], ['2027-01-14', '08:00'], ['2027-01-14', '10:00'], ['2027-01-14', '16:30'], ['2027-01-19', '09:00'], ['2027-01-21', '08:00']].map(([date, time]) => ({ date, time }))
  assert.deepEqual(homePlaces(free), [
    { date: '2027-01-14', times: ['08:00', '16:30'] },
    { date: '2027-01-15', times: ['16:30'] },
    { date: '2027-01-19', times: ['09:00'] },
  ])
  assert.deepEqual(homePlaces([]), [])
})

test('la recherche s’arrête dès trois jours et se tait en cas de panne', async () => {
  const calls = []
  const answer = (free) => async (url) => { calls.push(new URL(url, 'https://x').searchParams); return { ok: true, json: async () => ({ mode: 'live', free }) } }
  const three = ['2027-01-14', '2027-01-15', '2027-01-19'].map(date => ({ date, time: '08:00' }))
  assert.equal((await fetchHomePlaces({ practitionerSlug: 'p', today, fetchImpl: answer(three) })).length, 3)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].get('from'), '2026-12-29')
  assert.equal(calls[0].get('all'), '1')
  calls.length = 0
  await fetchHomePlaces({ practitionerSlug: 'p', today, fetchImpl: answer([]) })
  assert.equal(calls.length, 2, 'jusqu’à la fin des réservations, pas au-delà')
  assert.deepEqual(await fetchHomePlaces({ practitionerSlug: 'p', today, fetchImpl: async () => { throw new Error('x') } }), [])
})

test('le lien garde un horaire à venir et rien d’autre', () => {
  const place = { date: '2027-01-14', time: '08:00' }
  assert.deepEqual(parsePlace(placeHash(place), today), place)
  for (const bad of ['', null, '#place=', '#place=2027-02-31,08:00', '#place=2027-01-14,25:00', '#place=2026-12-01,08:00', '#place=<b>,08:00']) assert.equal(parsePlace(bad, today), null)
  assert.equal(parseResume(placeHash(place)), null)
  assert.equal(parseSession(placeHash(place)), null)
})

test('l’horaire est revérifié avec la séance choisie, et lâché dès qu’un autre est touché', () => {
  const page = read('src/components/rdv/RdvPublic.jsx')
  assert.match(page, /isSlotFree\(\{ practitionerSlug: slug, serviceSlug: svc\.slug, date: keptPlace\.date, time: keptPlace\.time \}\)/)
  assert.match(page, /if \(check !== placeCheck\.current\) return/)
  assert.equal(page.match(/^ {4}dropPlace\(\)$/gm).length, 2)
})

test('chaque bouton de l’accueil est compté sous son nom', () => {
  const page = read('src/components/rdv/RdvPublic.jsx')
  const api = read('lib/mediumiaAnalytics.js')
  const board = read('src/components/rdv/PilotageDashboard.jsx')
  for (const source of ['home-places', 'home-final', 'home-mobile']) {
    assert.ok(page.includes(`'${source}'`))
    assert.ok(api.includes(`|${source}|`))
    assert.ok(board.includes(`'${source}':`))
  }
})

test('aucun faux compte à rebours sur l’accueil', () => {
  const block = read('src/components/HomePlaces.jsx')
  assert.doesNotMatch(block, /plus que|dépêchez|dernières places|vite/i)
  assert.ok(!block.includes('—'))
})
