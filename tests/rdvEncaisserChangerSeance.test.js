import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SERVICE_CHANGE_ERRORS, afterChange, minutesOf, serviceChoices } from '../src/lib/serviceChange.js'
import { buildCollection } from '../lib/rdvCollectionList.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const services = [
  { id: 'lib', title: 'Libération', duration_min: 60, price_cents: 8000 },
  { id: 'gui', title: 'Guidance', duration_min: 60, price_cents: 7000 },
  { id: 'court', title: 'Courte', duration_min: 30, price_cents: 4000 },
  { id: 'sans', title: 'Sans prix', duration_min: 60, price_cents: null },
  { id: 'vieux', title: 'Retirée', duration_min: 60, price_cents: 5000, is_active: false },
]

test('libération à 80 € passée en guidance à 70 €, 20 € d’arrhes : il reste 50 €', () => {
  assert.deepEqual(afterChange(7000, 2000), { total: 7000, remaining: 5000, over: 0 })
  assert.deepEqual(afterChange(7000, 7000), { total: 7000, remaining: 0, over: 0 })
  assert.deepEqual(afterChange(7000, 8000), { total: 7000, remaining: 0, over: 1000 })
})

test('seules les séances que le serveur accepte sont proposées', () => {
  const ids = (extra) => serviceChoices({ services, current: 'lib', minutes: 60, origin: 'mediumia', ...extra }).map(s => s.id)
  assert.deepEqual(ids(), ['gui'])
  assert.deepEqual(ids({ origin: 'reservio' }), [])
  assert.deepEqual(ids({ minutes: 0 }), [])
  assert.equal(minutesOf('2026-12-28T12:30:00Z', '2026-12-28T13:30:00Z'), 60)
  assert.equal(minutesOf(null, null), 0)
  const server = read('lib/rdvAgendaOperations.js')
  assert.ok(server.includes("EDITABLE_SOURCES = new Set(['mediumia', 'manual'])"))
  for (const code of Object.keys(SERVICE_CHANGE_ERRORS)) assert.ok(server.includes(`'${code}'`), code)
})

test('la liste à encaisser donne de quoi changer la séance sans écraser une modification', () => {
  const booking = { id: 'b1', service_id: 'lib', status: 'confirmed', booked_price_cents: 8000, starts_at: '2026-12-28T12:30:00Z', ends_at: '2026-12-28T13:30:00Z', updated_at: 'v1', booking_source: 'mediumia', session_outcome: 'pending', customer_first_name: 'Cliente', customer_last_name: 'Fictive' }
  const { rows } = buildCollection({ bookings: [booking], services, entries: [], items: [], cheques: [], google: { status: 'ready', events: [] }, now: new Date('2026-12-28T14:00:00Z'), ledgerSince: '2026-09-01T00:00:00Z' })
  assert.equal(rows[0].updated_at, 'v1')
  assert.equal(rows[0].ends_at, booking.ends_at)
  assert.match(read('lib/rdvCollectionList.js'), /booked_price_cents, starts_at, ends_at, updated_at,/)
  assert.match(read('lib/rdvCollectionList.js'), /'id, title, price_cents, duration_min, is_active'/)
})

test('un seul chemin d’écriture : celui du Planning, avec la version lue', () => {
  const ui = read('src/components/rdv/ServiceSwitch.jsx')
  assert.match(ui, /op: 'change_service', booking_id: bookingId, service_id: target\.id, expected_updated_at: updatedAt/)
  assert.equal(ui.match(/fetch\(/g).length, 1)
  assert.match(read('src/components/rdv/UnifiedAgenda.jsx'), /from '\.\.\/\.\.\/lib\/serviceChange\.js'/)
  assert.ok(!ui.includes('—'))
})
