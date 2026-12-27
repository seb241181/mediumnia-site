import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { bankMail, needsInstantTransfer } from '../lib/rdvBankBooking.js'
import { buildUnfinishedEmail } from '../lib/paymentHelp.js'
import { summarizeIncompleteReservations } from '../lib/rdvIncompleteReservations.js'

const H = 3_600_000
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const NEW = read('supabase/migrations/20261228120000_rdv_bank_instant_24h.sql')
const OLD = read('supabase/migrations/20261211224000_rdv_bank_booking_no_auto_expiry.sql')

test('virement instantané demandé sous 4 jours seulement', () => {
  const now = Date.now()
  assert.equal(needsInstantTransfer(new Date(now + 84 * H), now), true)
  assert.equal(needsInstantTransfer(new Date(now + 97 * H), now), false)
})

test('e-mail du RIB : consigne instantanée pour une séance proche, inchangé au-delà', () => {
  const mail = (h) => bankMail({ firstName: 'Claire', serviceTitle: 'Guidance', startsAt: new Date(Date.now() + h * H), amountCents: 3000, deadline: '9999-12-31T00:00:00Z', reference: 'MDIA-TEST', bank: { holder: 'TEST', iban: 'FR00TEST', bic: '' } })
  for (const part of [mail(84).text, mail(84).html]) { assert.match(part, /virement instantané/); assert.match(part, /MDIA-TEST/); assert.doesNotMatch(part, /[—–]/) }
  assert.ok(mail(84).text.indexOf('BIC :') < mail(84).text.indexOf('virement instantané'), 'le RIB reste d’un seul bloc')
  for (const part of [mail(200).text, mail(200).html]) assert.doesNotMatch(part, /instantané/)
})

test('rappel de réservation : le virement est proposé tant qu’il est possible', () => {
  const row = (h) => ({ source: 'rdv', reason: 'unfinished', first_name: 'Claire', label: 'Guidance', service_slug: 'guidance', starts_at: new Date(Date.now() + h * H).toISOString() })
  assert.match(buildUnfinishedEmail(row(60)).text, /Virement bancaire/)
  assert.doesNotMatch(buildUnfinishedEmail(row(20)).text, /Virement bancaire/)
})

test('passer de PayPal au virement n’est pas un paiement incertain', () => {
  const at = (h) => new Date(Date.now() + h * H).toISOString()
  const hold = (code) => ({ id: code, customer_email: `${code}@example.com`, starts_at: at(80), created_at: at(-1), expires_at: at(-0.5), status: 'expired', paypal: [{ status: 'expired', last_error_code: code, capture_attempts: 0, created_at: at(-1) }] })
  const rows = summarizeIncompleteReservations([hold('switched_to_bank'), hold('capture_uncertain')], []).rows
  assert.deepEqual(rows.map((r) => [r.id, r.reason]), [['capture_uncertain', 'payment_review'], ['switched_to_bank', 'expired_paypal']])
})

test('migration : la fonction de Production, avec seulement la limite et le passage PayPal vers virement', () => {
  const body = (s) => s.split('$function$')[1].split('\n')
  const old = body(OLD); const next = body(NEW)
  const removed = old.filter((l) => !next.includes(l))
  assert.equal(removed.length, 2)
  assert.match(removed.join(), /4 days[\s\S]*bank_min_4_days/)
  assert.match(NEW, /interval '24 hours'/)
  assert.match(NEW, /timestamptz '9999-12-31/)
  assert.match(NEW, /payment_in_progress/)
  assert.doesNotMatch(NEW, /delete from|grant |update public\.(bookings|rdv_bank)/i)
})

test('page : refus clair sous 24 h, reprise du RIB par l’identifiant de la demande', () => {
  const ui = read('src/components/rdv/BankTransferOption.jsx')
  assert.match(ui, /moins de 24 h/); assert.match(ui, /virement instantané/)
  assert.doesNotMatch(ui + read('lib/rdvBankBooking.js'), /bank_min_4_days/)
  assert.match(read('lib/rdvBankBooking.js'), /\.eq\('client_checkout_id', client_checkout_id\)/)
})
