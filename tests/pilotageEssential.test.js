import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const ui = await readFile(new URL('../src/components/rdv/PilotageDashboard.jsx', import.meta.url), 'utf8')
const api = await readFile(new URL('../api/rdv-admin.js', import.meta.url), 'utf8')

test('essential pilotage defaults to seven days and preserves detailed panels', () => {
  assert.match(ui, /\[days, setDays\] = useState\(7\)/)
  assert.match(ui, /data-pilotage-essential="v1"/)
  assert.match(ui, /Statistiques détaillées/)
  assert.match(ui, /CommercialPilotage/)
  assert.match(ui, /ReviewRequestPilotage/)
  assert.match(ui, /ProMembersAdmin/)
  assert.match(ui, /Compteurs de la période/)
  assert.match(ui, /Démonstration : aucun journal réel consulté/)
})

test('checkout diagnostics use existing authenticated analytics handler, no identifiers', () => {
  const section = api.slice(api.indexOf('async function handleAnalytics'), api.indexOf('// ── Router principal'))
  const guard = section.indexOf('if (!ownedAdmins?.length)')
  const query = section.indexOf(".from('rdv_checkout_events')")
  assert.ok(guard >= 0 && query > guard)
  assert.match(section, /\.select\('created_at,error_code'\)/)
  assert.match(section, /\.limit\(201\)/)
  assert.match(section, /checkout_diagnostics/)
  assert.doesNotMatch(section, /checkout_ref|customer_email|customer_phone|paypal_order_id/)
})
