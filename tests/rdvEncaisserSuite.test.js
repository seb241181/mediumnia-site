import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const modal = read('src/components/rdv/ManualPaymentModal.jsx')
const panel = read('src/components/rdv/CollectionPanel.jsx')

test('séance confirmée depuis la liste : on revient à la liste, la fenêtre ne se ferme pas', () => {
  const confirm = modal.slice(modal.indexOf('async function confirmCompletedSession'), modal.indexOf('const confirmation = paidBookingId'))
  assert.match(confirm, /if \(listing\) backToList\('Séance confirmée\.', !confirmationOnly\)\s*else leave\(\)/)
  assert.doesNotMatch(confirm, /closeModal/)
  assert.match(modal, /if \(listing\) backToList\(null\); else leave\(\)[\s\S]{0,120}Pas maintenant/)
  // La liste reste affichée dessous : rubrique, recherche et position sont gardées.
  assert.match(modal, /if \(confirmation && !listing\) return confirmation/)
  assert.match(modal, /\{confirmation\}\s*<\/>\)/)
})

test('règlement saisi sans rendez-vous : formulaire vidé avant de revenir à la liste', () => {
  const after = modal.slice(modal.indexOf("mode !== 'booking' && !initialBookingId"), modal.indexOf('} else leave()'))
  for (const field of ['setCustomerName', 'setCustomerEmail', 'setAmount', 'setNote', 'setAppointmentAt']) assert.ok(after.includes(`${field}('')`), field)
  assert.match(after, /requestRef\.current = null/)
})

test('liste : la dernière lecture demandée gagne toujours', () => {
  assert.match(panel, /const turn = \+\+reading\.current/)
  assert.match(panel, /signal\?\.aborted \|\| turn !== reading\.current\) return\s*setData/)
})

test('encaissement ouvert depuis « Aujourd’hui » : la fermeture y ramène, sauf vers un créneau d’urgence', () => {
  const dashboard = read('src/components/rdv/RdvDashboard.jsx')
  const back = dashboard.slice(dashboard.indexOf("'mediumia:payment-closed'"))
  assert.match(back, /^'mediumia:payment-closed', event => \{\s*if \(event\.detail\?\.stay\) return\s*setWorkspace\('pilotage'\)/)
  assert.match(back.slice(0, 400), /\{ once: true \}/)
  assert.match(modal, /'mediumia:payment-closed', \{ detail: \{ stay: true \} \}/)
})
