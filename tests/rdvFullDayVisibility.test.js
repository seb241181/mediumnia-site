import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('day agenda lists all visible events in chronological order without filtering elapsed or settled appointments', async () => {
  const source = await read('src/components/rdv/UnifiedAgenda.jsx')
  assert.match(source, /aria-label="Liste complète de la journée"/)
  assert.match(source, /dayRecords\.map\(event/)
  assert.match(source, /Date\.parse\(a\.start\) - Date\.parse\(b\.start\)/)
  assert.match(source, /Afficher tous les rendez-vous/)
  assert.match(source, /changeView\('timeGridDay'\)/)
  assert.match(source, /mediumia:finance-saved/)
  assert.match(source, /window\.addEventListener\('focus'/)
})

test('daily cash displays only the selected date and retains all noncancelled bookings', async () => {
  const source = await read('src/components/rdv/DailyPayments.jsx')
  const server = await read('lib/rdvDayPayments.js')
  assert.match(source, /data\?\.day === day \? data : null/)
  assert.match(source, /dayData\.bookings\.map/)
  assert.match(source, /window\.addEventListener\('focus'/)
  assert.match(server, /\.gte\('starts_at', start\)/)
  assert.match(server, /\.lt\('starts_at', end\)/)
  assert.match(server, /\.neq\('status', 'cancelled'\)/)
})
