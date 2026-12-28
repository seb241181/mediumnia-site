import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { byWeek, daysToShow, fetchPlaces, monday, placesRanges, placesText } from '../src/lib/placesLibres.js'

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const free = [
  { date: '2027-01-05', time: '08:00' }, { date: '2027-01-14', time: '13:30' }, { date: '2027-01-14', time: '08:00' },
  { date: '2027-01-15', time: '09:30' }, ...['18', '19', '20', '21', '22'].map((d) => ({ date: `2027-01-${d}`, time: '11:00' })),
]

test('semaines : du lundi, avec celles qui n’ont aucune place', () => {
  assert.equal(monday('2027-01-03'), '2026-12-28')
  assert.equal(monday('2027-01-04'), '2027-01-04')
  const days = Object.fromEntries(['2026-12-30', '2027-01-05', '2027-01-14', '2027-01-15', '2027-01-18'].map((d) => [d, true]))
  assert.deepEqual(byWeek(days, free).map((w) => [w.monday, w.places]), [['2026-12-28', 0], ['2027-01-04', 1], ['2027-01-11', 3], ['2027-01-18', 5]])
})

test('période : semaines entières, jamais plus de 31 jours par lecture', () => {
  for (const today of ['2026-12-28T10:00:00Z', '2027-01-03T10:00:00Z', '2027-03-27T10:00:00Z', '2026-12-28T23:30:00Z']) {
    const ranges = placesRanges(new Date(today))
    assert.ok(ranges.every((r) => r.days >= 1 && r.days <= 31))
    const last = new Date(`${ranges.at(-1).from}T12:00:00Z`)
    last.setUTCDate(last.getUTCDate() + ranges.at(-1).days - 1)
    assert.equal(last.getUTCDay(), 0)
  }
  assert.deepEqual(placesRanges(new Date('2026-12-28T10:00:00Z')), [{ from: '2026-12-29', days: 31 }, { from: '2027-01-29', days: 3 }])
})

test('image et texte : six jours au plus, heures dans l’ordre, lien suivi, aucun tiret long', () => {
  assert.equal(daysToShow(free).length, 6)
  const days = daysToShow(free, '2027-01-11')
  assert.deepEqual(days, [{ date: '2027-01-14', times: ['08:00', '13:30'], more: false }, { date: '2027-01-15', times: ['09:30'], more: false }])
  const text = placesText({ days, week: '2027-01-11', practitionerSlug: 'sebastien-seguin' })
  assert.match(text, /semaine du 11 janvier/)
  assert.match(text, /• Jeudi 14 janvier : 8 h, 13 h 30/)
  assert.match(text, /https:\/\/mediumia\.fr\/rdv\/sebastien-seguin\?src=places$/)
  assert.doesNotMatch(text, /[—–]/)
  const full = daysToShow(['16:30', '08:00', '09:30', '11:00', '13:30', '15:00'].map((time) => ({ date: '2027-01-19', time })))
  assert.deepEqual(full, [{ date: '2027-01-19', times: ['08:00', '13:30', '16:30'], more: true }])
  assert.match(placesText({ days: full }), /D’autres horaires sont libres/)
  assert.doesNotMatch(text, /D’autres horaires/)
  assert.match(placesText({ days: [{ date: '2027-02-01', times: ['08:00'] }] }), /Lundi 1er février/)
})

test('agenda muet : une erreur, jamais « aucune place »', async () => {
  const reply = (body, ok = true) => ({ ok, json: async () => body })
  const config = { services: [{ slug: 's', booking_mode: 'instant', reservation_payment_cents: 2000 }] }
  const answers = (availability) => async (url) => (url.includes('rdv-config') ? reply(config) : availability)
  for (const bad of [reply({ mode: 'error', slots: [] }), reply({}, false), reply({ mode: 'live', days: {} })]) {
    await assert.rejects(fetchPlaces({ practitionerSlug: 'x', fetchImpl: answers(bad) }))
  }
  const good = await fetchPlaces({ practitionerSlug: 'x', today: new Date('2026-12-28T10:00:00Z'), fetchImpl: answers(reply({ mode: 'live', days: { '2027-01-05': true }, free: [free[0]] })) })
  assert.equal(good.free.length, 2)
})

test('source « places » acceptée des deux côtés, rien ne part tout seul', () => {
  assert.match(read('lib/mediumiaAnalytics.js'), /RDV_SOURCE_RE = .*\|places\|/)
  assert.match(read('src/components/rdv/RdvPublic.jsx'), /RDV_SOURCES = .*'places'/)
  const ui = read('src/components/rdv/PlacesLibres.jsx')
  assert.doesNotMatch(ui, /method: 'POST'/)
  assert.match(ui, /Rien n’est publié tout seul/)
})
