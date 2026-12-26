import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildRdvDepositConfirmation } from '../lib/rdvDepositConfirmationEmail.js'
import { buildAppointmentReminderEmail } from '../lib/rdvAppointmentReminders.js'
import { buildReviewRequestEmail } from '../lib/rdvReviewRequests.js'
import { buildRdvBalanceReminder, buildRdvBalancePaidConfirmation, buildRdvBalanceAutoCancellation, buildRdvBalanceRestored } from '../lib/rdvBalanceEmail.js'
import { buildEmailGuidanceAnswer } from '../lib/emailQuestions.js'
import { buildGiftEmail } from '../lib/giftCards.js'
import { buildMarketingConfirmationEmail } from '../lib/marketingConsent.js'
import { invitationEmail } from '../lib/proWorkspace.js'
import { buildOracleEmailSequence } from '../lib/oracleEmailSequence.js'
import { buildFormationEmailSequence } from '../lib/formationEmailLead.js'
import { buildConferencePassEmail, buildConferencePassConfirmationEmail, buildConferencePassPdfEmail } from '../lib/conferencePassEmail.js'
import { buildReminderEmail } from '../lib/defiIntuitionServer.js'
import { buildAppointmentSms } from '../lib/rdvSmsReminders.js'
import { visioLabel } from '../lib/visioChannel.js'
import { sendEmail } from '../lib/transactionalEmail.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const TIRET = /[—–]|&[mn]dash;/

const seance = {
  firstName: 'Élise', serviceTitle: 'Libération — Visio', startsAt: '2027-02-10T13:00:00Z', timezone: 'Europe/Paris',
  visio: 'Visio — WhatsApp', phone: '0600000000', servicePriceCents: 9000, depositCents: 3000, totalCents: 9000, paidCents: 3000,
  balanceCents: 6000, deadlineAt: '2027-02-08T13:00:00Z', dueAt: '2027-02-08T13:00:00Z', lateUntil: '2027-02-09T13:00:00Z',
  paymentUrl: 'https://mediumia.fr/x', cancelUrl: 'https://mediumia.fr/y', accountUrl: 'https://mediumia.fr/z', writeUrl: 'https://mediumia.fr/a',
  practitionerSlug: 'sebastien-seguin', modality: 'video',
}
const carte = {
  label: 'ChronoSphère — pack de 3 tirages', buyer_name: 'Marc', recipient_name: 'Élise', recipient_email: 'elise@exemple.fr',
  expires_at: '2027-12-01T00:00:00Z', consultation_credit_cents: 9000, chronosphere_product: 'pack3',
}
const jeton = 'a'.repeat(43)
const pass = {
  firstName: 'Élise', eventTitle: 'Conférence', expiresAt: '2027-02-10T13:00:00Z', passUrl: 'https://mediumia.fr/p', offerLabel: 'Offre', amountCents: 49900, normalAmountCents: 59700,
  consentAt: '2027-01-10T13:00:00Z', amount: '499.00', capturedAt: '2027-01-10T13:00:00Z', accessExpiresAt: '2028-01-10T13:00:00Z', captureId: 'C1', termsVersion: 'v1',
  termsAcceptedAt: '2027-01-10T13:00:00Z', immediateAccessAcceptedAt: '2027-01-10T13:00:00Z', pdfUrl: 'https://mediumia.fr/pdf', pdfExpiresAt: '2027-02-10T13:00:00Z', licenseNumber: 'L1',
}

test('aucun e-mail client ne contient de tiret long, même avec un titre enregistré qui en a un', () => {
  const emails = {
    confirmation: buildRdvDepositConfirmation(seance),
    rappel: buildAppointmentReminderEmail(seance),
    avis: buildReviewRequestEmail(seance),
    solde: buildRdvBalanceReminder(seance),
    regle: buildRdvBalancePaidConfirmation(seance),
    annule: buildRdvBalanceAutoCancellation(seance),
    maintenu: buildRdvBalanceRestored(seance),
    guidance: buildEmailGuidanceAnswer({ first_name: 'Élise', questions: [{ q: 'Et demain ?' }] }, 'Une porte — la vôtre — s’ouvre.'),
    cadeauAcheteur: buildGiftEmail({ card: carte, code: 'ABCD', viewUrl: 'https://mediumia.fr/c', forRecipient: false }),
    cadeauDestinataire: buildGiftEmail({ card: carte, code: 'ABCD', viewUrl: 'https://mediumia.fr/c', forRecipient: true }),
    cadeauMax: buildGiftEmail({ card: { ...carte, label: 'ChronoSphère MAX — suivi en 3 lectures', chronosphere_product: 'max3' }, code: 'ABCD', viewUrl: 'https://mediumia.fr/c', forRecipient: true }),
    actualites: buildMarketingConfirmationEmail({ confirmUrl: 'https://mediumia.fr/k' }),
    invitation: invitationEmail({ email: 'pro@exemple.fr', practitionerName: 'Élise' }),
    pass: buildConferencePassEmail(pass),
    commande: buildConferencePassConfirmationEmail(pass),
    pdf: buildConferencePassPdfEmail(pass),
    defi: buildReminderEmail('https://mediumia.fr/u'),
    defiBienvenue: buildReminderEmail('https://mediumia.fr/u', true),
  }
  for (const [index, email] of Object.values(buildOracleEmailSequence({ unsubscribeToken: jeton })).entries()) emails[`oracle${index}`] = email
  for (const [index, email] of Object.values(buildFormationEmailSequence({ unsubscribeToken: jeton })).entries()) emails[`formation${index}`] = email
  for (const [nom, email] of Object.entries(emails)) {
    const contenu = JSON.stringify(email)
    assert.ok(contenu.length > 150, `${nom} : e-mail vide`)
    assert.doesNotMatch(contenu, TIRET, `${nom} : ${contenu.match(/.{0,50}[—–].{0,30}/)?.[0]}`)
  }
  assert.match(emails.confirmation.text, /Prestation : Libération · Visio/)
  assert.match(emails.confirmation.text, /Modalité : Visio · WhatsApp/)
  assert.match(emails.guidance.text, /Une porte, la vôtre, s’ouvre\./)
})

test('les e-mails construits dans les pages de réservation nettoient aussi le titre', () => {
  const blocs = [
    ['api/rdv-book.js', ['function buildClientEmailHtml', 'function buildClientEmailText', 'function buildInstantConfirmationHtml', 'function buildInstantConfirmationText', 'function buildCancellationConfirmationHtml', 'function buildCancellationConfirmationText']],
    ['api/rdv-admin.js', ['function buildConfirmationHtml', 'function buildConfirmationText', 'async function sendConfirmationEmailClient']],
    ['lib/rdvBankBooking.js', ['function bankMail']],
    ['api/oracle-interpret.js', ['function buildOracleEmail']],
  ]
  for (const [path, debuts] of blocs) {
    const source = read(path)
    for (const debut of debuts) {
      const depart = source.indexOf(debut)
      assert.ok(depart >= 0, `${path} : ${debut}`)
      const corps = source.slice(depart, source.indexOf('\n}\n', depart))
      assert.doesNotMatch(corps, TIRET, `${path} : ${debut}`)
      assert.doesNotMatch(corps, /\$\{(?:escapeHtml\()?(?:svcTitle|visio)\)?\}|escapeHtml\(serviceTitle\)|'\+serviceTitle/, `${path} : ${debut}`)
    }
  }
  for (const path of ['api/retractation.js', 'supabase/functions/conference-public/index.ts']) {
    assert.doesNotMatch(read(path).replace(/^.*Rétractation — \$\{prenom\}.*$/m, '').replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, ''), TIRET, path)
  }
})

test('les SMS et le nom d’expéditeur n’ont pas de tiret long', async () => {
  assert.doesNotMatch(buildAppointmentSms(seance), TIRET)
  assert.doesNotMatch(read('src/lib/rdvFollowupMessage.js'), TIRET)
  const offre = read('src/components/rdv/SlotOfferModal.jsx')
  assert.match(offre, /« \$\{titreSansTiret\(serviceTitle\)\} »[\s\S]{0,140}Sébastien · MediumIA/)

  const { fetch } = globalThis
  const { RESEND_API_KEY } = process.env
  let envoye
  process.env.RESEND_API_KEY = 'test'
  globalThis.fetch = async (url, init) => { envoye = JSON.parse(init.body); return { ok: true, json: async () => ({ id: 'e1' }) } }
  try {
    await sendEmail({ to: 'x@exemple.fr', from: 'Sébastien — MediumIA <s@exemple.fr>', subject: 'Test', text: 'Test', html: 'Test' })
  } finally {
    globalThis.fetch = fetch
    if (RESEND_API_KEY === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = RESEND_API_KEY
  }
  assert.equal(envoye.from, 'Sébastien · MediumIA <s@exemple.fr>')
})

test('l’agenda, les paiements et les pages de rendez-vous gardent leurs repères', () => {
  assert.equal(visioLabel('whatsapp'), 'Visio — WhatsApp')
  assert.match(read('lib/googleCalendarEvents.js'), /startsWith\(`\$\{previousTitle\} — `\)/)
  assert.match(read('api/rdv-book.js'), /title: +`\$\{service\.title\} — \$\{customer\.firstName/)
  assert.match(read('lib/rdvDepositPayPal.js'), /MediumIA — \$\{paymentLabel\}/)
  assert.match(read('src/components/rdv/RdvCancellation.jsx'), /titreSansTiret\(booking\?\.service\)/)
  assert.match(read('public/rdv-solde.html'), /serviceTitle \|\| 'Rendez-vous MediumIA'\)\.replace\(/)
})
