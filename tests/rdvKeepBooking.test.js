import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { keepBooking } from '../lib/rdvKeepBooking.js'
import { announceBankRequest, requestFromOrder } from '../lib/rdvBankBooking.js'
import { buildTransferReminder, keepLink, sendTransferReminders } from '../lib/paymentHelp.js'
import { parseKeep } from '../src/lib/rdvNextSlots.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const REF = '11111111-1111-4111-8111-111111111111'
const REQ = '22222222-2222-4222-8222-222222222222'
const at = (h) => new Date(Date.now() + h * 3_600_000).toISOString()

function world({ starts = at(100), rpc = { ok: true, request_id: REQ, reference: 'MDIA-ABC', amount_cents: 3000, expires_at: '9999-12-31T00:00:00Z' }, bookings = [], requests = [] } = {}) {
  const calls = []
  const hold = { practitioner_id: 'p', service_id: 's', starts_at: starts, ends_at: starts, selected_modality: 'video', video_channel: null, customer_first_name: 'Claire', customer_last_name: 'Test', customer_email: 'claire@example.com', customer_phone: '0600000001', terms_version: 'v', early_performance_requested_at: starts }
  const tables = {
    payment_help: [{ id: REF, source: 'rdv', order_id: 'O1', email: 'claire@example.com', amount_cents: 3000, starts_at: starts, label: 'Guidance', reference: 'MIA-0123ABCD', first_try_at: at(-3) }],
    rdv_paypal_payments: [{ paypal_order_id: 'O1', hold }], booking_practitioners: [{ id: 'p', owner_id: 'o' }],
    booking_services: [{ id: 's', title: 'Guidance', price_cents: 8000, reservation_payment_cents: 3000 }], bookings, rdv_bank_booking_requests: requests,
  }
  const from = (name) => {
    const tests = []; let change = null; let one = false
    const q = {
      select: () => q, limit: () => q, gte: (k, v) => { tests.push((r) => r[k] >= v); return q }, is: () => q,
      eq: (k, v) => { tests.push((r) => r[k] === v); return q }, update: (v) => { change = v; return q },
      single: () => { one = true; return q }, maybeSingle: () => { one = true; return q },
      then: (ok, ko) => { const found = tables[name].filter((r) => tests.every((t) => t(r))); if (change) found.forEach((r) => Object.assign(r, change)); return Promise.resolve({ data: one ? found[0] || null : found, error: null }).then(ok, ko) },
    }
    return q
  }
  return { tables, calls, from, rpc: async (name, args) => {
    calls.push([name, args])
    if (rpc.ok) tables.rdv_bank_booking_requests.push({ id: REQ, client_checkout_id: args.p_client_checkout_id, status: 'pending', transfer_reference: rpc.reference, amount_cents: rpc.amount_cents, hold_id: 'h', created_at: at(0), hold: { customer_email: 'claire@example.com' } })
    return { data: rpc, error: null }
  } }
}
const free = (args) => requestFromOrder({ ...args, validate: async () => ({}) })
const told = () => { const mails = []; return { mails, announce: (db, a) => announceBankRequest(db, { ...a, send: async (m) => { mails.push(m); return { status: 'sent' } }, google: async () => {} }) } }

test('ouvrir le lien n’enregistre rien ; le bouton enregistre, une seule fois, avec un seul e-mail', async () => {
  const db = world(); const { mails, announce } = told()
  assert.equal((await keepBooking(db, REF, { open: free, announce })).body.state, 'free')
  assert.equal(db.calls.length + mails.length, 0)
  const kept = (await keepBooking(db, REF, { confirm: true, open: free, announce })).body
  assert.deepEqual([kept.state, kept.reference, kept.noAutoExpiry, kept.amountCents], ['kept', 'MIA-0123ABCD', true, 3000])
  assert.equal(db.calls[0][1].p_client_checkout_id, REF); assert.equal(db.calls[0][1].p_payment_choice, 'arrhes')
  assert.equal(mails.length, 1); assert.match(mails[0].text, /MIA-0123ABCD/); assert.match(mails[0].text, /Votre rendez-vous est réservé/)
  const again = (await keepBooking(db, REF, { confirm: true, open: free, announce })).body
  assert.deepEqual([again.state, again.reference], ['kept', 'MIA-0123ABCD'])
  assert.deepEqual([db.calls.length, mails.length], [1, 1])
})

test('horaire pris, trop proche, paiement en cours, déjà réservée : rien n’est créé et c’est dit', async () => {
  const taken = (args) => requestFromOrder({ ...args, validate: async () => { throw new Error('slot_unavailable') } })
  const go = async (db, open = free) => (await keepBooking(db, REF, { confirm: true, open, announce: assert.fail })).body.state
  assert.equal(await go(world(), taken), 'taken')
  assert.equal(await go(world({ starts: at(20) })), 'too_close')
  assert.equal(await go(world({ rpc: { ok: false, error: 'payment_in_progress' } })), 'paying')
  assert.equal(await go(world({ bookings: [{ practitioner_id: 'p', status: 'confirmed', created_at: at(-1), customer_email: 'Claire@example.com' }] })), 'already')
  assert.equal(await go(world({ requests: [{ client_checkout_id: 'autre', status: 'pending', created_at: at(-1), hold: { customer_email: 'claire@example.com' } }] })), 'already')
  assert.equal(await go(world({ requests: [{ id: REQ, client_checkout_id: REF, status: 'confirmed' }] })), 'confirmed')
  assert.equal(await go(world({ requests: [{ id: REQ, client_checkout_id: REF, status: 'cancelled' }] })), 'taken')
  await assert.rejects(keepBooking(world(), REF, { open: (a) => requestFromOrder({ ...a, validate: async () => { throw new Error('google_calendar_unavailable') } }) }), /google/)
})

test('lien inconnu ou d’un autre achat : rien', async () => {
  for (const ref of ['', 'x', REQ]) assert.equal((await keepBooking(world(), ref, { open: assert.fail })).status, 404)
  const db = world(); db.tables.payment_help[0].source = 'gift'
  assert.equal((await keepBooking(db, REF, { open: assert.fail })).status, 404)
  assert.equal(parseKeep(`#garder=${REF}`), REF); assert.equal(parseKeep('#garder=../x'), null)
  assert.match(keepLink({ id: REF, source: 'rdv', starts_at: at(60) }), /#garder=1111/)
  assert.equal(keepLink({ id: REF, source: 'rdv', starts_at: at(24.5) }), null)
})

const due = (over = {}) => ({ id: 'q1', email: 'claire@example.com', first_name: '<b>C</b>', label: 'Guidance — Visio', starts_at: at(60), amount_cents: 3000, reference: 'MIA-0123ABCD', ...over })
const bank = { holder: 'TITULAIRE TEST', iban: 'FR7612345678901234567890123', bic: '' }
const remindDb = (claim = true) => { const calls = []; return { calls, rpc: async (n) => { calls.push(n); return n.endsWith('due') ? { data: [due()], error: null } : { data: claim, error: null } } } }

test('rappel de virement : une fois, jamais en double, rendu seulement après un refus franc', async () => {
  const mail = buildTransferReminder(due(), bank)
  assert.match(mail.text, /bien enregistré/); assert.match(mail.text, /30,00 €/); assert.match(mail.text, /ne payez pas une seconde fois/)
  assert.doesNotMatch(mail.text + mail.html + mail.subject, /[—–]|undefined/); assert.doesNotMatch(mail.html, /<b>C/)
  assert.deepEqual(await sendTransferReminders(remindDb(), { bank, send: async () => ({ status: 'sent' }) }), { sent: 1 })
  assert.deepEqual(await sendTransferReminders(remindDb(false), { bank, send: assert.fail }), { gone: 1 })
  const refused = remindDb(); assert.deepEqual(await sendTransferReminders(refused, { bank, send: async () => ({ status: 'error' }) }), { pending: 1 }); assert.ok(refused.calls.includes('rdv_transfer_reminder_release'))
  const unsure = remindDb(); assert.deepEqual(await sendTransferReminders(unsure, { bank, send: async () => { throw new Error('x') } }), { review: 1 }); assert.ok(!unsure.calls.includes('rdv_transfer_reminder_release'))
  assert.deepEqual(await sendTransferReminders({ rpc: async () => ({ error: { code: 'x' } }) }, { bank, send: assert.fail }), {}, 'fonction absente : les autres e-mails partent')
})

test('page : proposée après un refus, une fermeture ou une panne, jamais si le créneau est pris', () => {
  const ui = read('src/components/rdv/RdvDepositCheckout.jsx')
  assert.ok(ui.split("setKeepOffer('failed')").length - 1 >= 7)
  assert.match(ui, /\['slot_unavailable', 'slot_held', 'daily_limit_reached'\]\.includes\(error\?\.message\)\) setKeepOffer/)
  assert.match(read('src/components/rdv/KeepWithoutPaying.jsx'), /rien à payer maintenant/)
  assert.match(read('src/components/rdv/KeepWithoutPaying.jsx'), /focus \? 'Le paiement n’est pas passé, mais vous pouvez tout de même valider votre rendez-vous\.'/)
  assert.match(read('src/components/rdv/KeepBooking.jsx'), /Cet horaire est encore libre/)
  const sql = read('supabase/migrations/20261228234500_rdv_transfer_reminder.sql')
  assert.match(sql, /add column transfer_reminder_since timestamptz;/); assert.doesNotMatch(sql, /set transfer_reminder_since/)
})
