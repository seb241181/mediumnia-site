import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CABINET_ADDRESS, CABINET_DIRECTIONS_URL, CABINET_LOCATION, CABINET_PRACTITIONER_SLUG,
  cabinetAddressEmailHtml, cabinetAddressEmailText, isCabinetAppointment,
} from '../lib/cabinetAddress.js'
import { buildRdvDepositConfirmation } from '../lib/rdvDepositConfirmationEmail.js'
import { buildAppointmentReminderEmail } from '../lib/rdvAppointmentReminders.js'

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('adresse centralisée : constantes et bouton d\u2019itin\u00e9raire', () => {
  assert.equal(CABINET_ADDRESS.line1, '1, impasse des Capucines')
  assert.equal(CABINET_ADDRESS.city, '59143 Lederzeele')
  assert.ok(CABINET_ADDRESS.hint.includes('tout au bout de l\u2019impasse'))
  assert.equal(CABINET_LOCATION, '1, impasse des Capucines, 59143 Lederzeele')
  assert.equal(CABINET_PRACTITIONER_SLUG, 'sebastien-seguin')
  assert.ok(CABINET_DIRECTIONS_URL.startsWith('https://www.google.com/maps/dir/?api=1&destination='))
  assert.ok(CABINET_DIRECTIONS_URL.includes(encodeURIComponent('1, impasse des Capucines, 59143 Lederzeele')))
})

test('isCabinetAppointment : vrai seulement pour Sébastien en présence', () => {
  assert.equal(isCabinetAppointment({ practitionerSlug: 'sebastien-seguin', modality: 'in-person' }), true)
  assert.equal(isCabinetAppointment({ practitionerSlug: 'sebastien-seguin', modality: ['in-person'] }), true)
  assert.equal(isCabinetAppointment({ practitionerSlug: 'sebastien-seguin', modality: 'video' }), false)
  assert.equal(isCabinetAppointment({ practitionerSlug: 'sebastien-seguin', modality: ['in-person', 'video'] }), false,
    'une prestation à double modalité sans choix client n\u2019affiche pas l\u2019adresse')
  assert.equal(isCabinetAppointment({ practitionerSlug: 'autre-praticien', modality: 'in-person' }), false)
  assert.equal(isCabinetAppointment({ practitionerSlug: null, modality: 'in-person' }), false)
})

test('blocs e-mail : contenu attendu et pas d\u2019autre adresse introduite', () => {
  const html = cabinetAddressEmailHtml()
  const text = cabinetAddressEmailText()
  assert.ok(html.includes('1, impasse des Capucines'))
  assert.ok(html.includes('59143 Lederzeele'))
  assert.ok(html.includes('Obtenir l\u2019itin\u00e9raire'))
  assert.ok(html.includes('background:#1A1535'))      // nuit
  assert.ok(html.includes('color:#C9A84C'))           // or
  assert.ok(text.includes('1, impasse des Capucines'))
  assert.ok(text.includes('Itinéraire : https://www.google.com/maps/dir/'))
  assert.ok(!html.includes('<script'), 'aucun script dans un e-mail')
})

test('e-mail arrhes : adresse présente seulement en présentiel chez Sébastien', () => {
  const base = {
    firstName: 'Anne', serviceTitle: 'Libération — En présence', startsAt: '2027-01-08T14:00:00Z',
    servicePriceCents: 8000, depositCents: 2000, cancelUrl: 'https://example.invalid/cancel',
  }
  const presentiel = buildRdvDepositConfirmation({ ...base, practitionerSlug: 'sebastien-seguin', modality: 'in-person' })
  assert.ok(presentiel.html.includes('1, impasse des Capucines'))
  assert.ok(presentiel.text.includes('1, impasse des Capucines'))
  const visio = buildRdvDepositConfirmation({ ...base, practitionerSlug: 'sebastien-seguin', modality: 'video', visio: 'Visio — WhatsApp' })
  assert.ok(!visio.html.includes('1, impasse des Capucines'))
  assert.ok(!visio.text.includes('1, impasse des Capucines'))
  const autreCab = buildRdvDepositConfirmation({ ...base, practitionerSlug: 'autre-praticien', modality: 'in-person' })
  assert.ok(!autreCab.html.includes('1, impasse des Capucines'))
})

test('e-mail rappel J-3 : adresse présente seulement en présentiel chez Sébastien', () => {
  const base = { firstName: 'Marc', serviceTitle: 'Guidance — En présence', startsAt: '2027-01-08T14:00:00Z' }
  const presentiel = buildAppointmentReminderEmail({ ...base, practitionerSlug: 'sebastien-seguin', modality: 'in-person' })
  assert.ok(presentiel.html.includes('1, impasse des Capucines'))
  assert.ok(presentiel.text.includes('1, impasse des Capucines'))
  const visio = buildAppointmentReminderEmail({ ...base, practitionerSlug: 'sebastien-seguin', modality: 'video', visio: 'Visio — WhatsApp' })
  assert.ok(!visio.html.includes('1, impasse des Capucines'))
})

test('composant partagé : branchement dans parcours + validation + espace client + Infos', () => {
  const deposit = read('src/components/rdv/RdvDepositCheckout.jsx')
  assert.match(deposit, /CabinetAddressIfPresent/)
  assert.match(deposit, /practitionerSlug=\{practitionerSlug\}/)

  const publique = read('src/components/rdv/RdvPublic.jsx')
  assert.match(publique, /CabinetAddressIfPresent/)
  assert.match(publique, /practitionerSlug=\{slug\}/)

  const account = read('src/components/account/AccountPage.jsx')
  assert.match(account, /CabinetAddressIfPresent/)
  assert.match(account, /booking\.practitionerSlug/)

  const infos = read('src/components/InfosPage.jsx')
  assert.match(infos, /import CabinetAddress from/)
  assert.match(infos, /<CabinetAddress/)
})

test('Google Agenda : location du cabinet quand présentiel Sébastien', () => {
  for (const file of ['api/rdv-book.js','lib/rdvDepositApiHandler.js','lib/rdvBankGoogleSync.js','lib/requestCalendarEvent.js']) {
    assert.match(read(file), /CABINET_LOCATION|cabinetAddress/, `${file} doit référencer l\u2019adresse du cabinet`)
    assert.match(read(file), /isCabinetAppointment|resolveCalendarLocation/, `${file} doit utiliser le helper de détection`)
  }
})

test('migration : la vue des rendez-vous expose practitioner_slug sans élargir l\u2019accès', () => {
  const sql = read('supabase/migrations/20261217120000_account_bookings_practitioner_slug.sql')
  assert.match(sql, /'practitioner_slug', p\.slug/)
  assert.match(sql, /revoke all on function public\.mediumia_account_bookings\(uuid\) from public, anon, authenticated/)
  assert.match(sql, /grant execute on function public\.mediumia_account_bookings\(uuid\) to service_role/)
  assert.match(sql, /SECURITY DEFINER/i)
  assert.ok(!/anon.*execute|authenticated.*execute/i.test(sql), 'ne jamais ouvrir l\u2019exécution à anon ou authenticated')
})
