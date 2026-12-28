import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { buildPaymentHelpEmail, buildUnfinishedEmail, handlePaymentHelp, orderOutcome, resumeLink, sendPaymentHelp } from '../lib/paymentHelp.js'
import { notePaymentDecline } from '../lib/paymentDeclineNote.js'

const bank = { holder: 'TITULAIRE TEST', iban: 'FR7612345678901234567890123', bic: 'TESTFRPP' }
const row = (over = {}) => ({ id: 'a1', source: 'question', order_id: 'ORDER1', reason: 'declined', email: 'claire@example.com', first_name: 'Claire', label: 'Guidance par e-mail', amount_cents: 1990, starts_at: null, reference: 'MIA-ABCD1234', ...over })
const unpaid = async () => ({ ok: true, status: 200, data: { status: 'APPROVED', purchase_units: [{}] } })

function fakeDb(rows, claim = 'sending') {
  const calls = []
  return { calls, rpc: async (name, args) => {
    calls.push([name, args])
    if (name === 'payment_help_due') return { data: rows, error: null }
    if (name === 'payment_help_claim') return { data: claim, error: null }
    return { data: true, error: null }
  } }
}

test('règlement refusé, rien de payé depuis : un e-mail avec le RIB et une copie à Sébastien', async () => {
  const db = fakeDb([row()]); const mails = []
  const counts = await sendPaymentHelp(db, { lookup: unpaid, bank, owner: 'owner@example.com', send: async (m) => { mails.push(m); return { status: 'sent', id: '1' } } })
  assert.deepEqual(counts, { sent: 1 })
  assert.deepEqual(mails.map((m) => m.to), ['claire@example.com', 'owner@example.com'])
  assert.match(mails[0].text, /FR76 1234 5678 9012 3456 7890 123/)
  assert.match(mails[0].text, /19,90 €/)
  assert.match(mails[0].text, /MIA-ABCD1234/)
  assert.match(mails[0].text, /rien n’a été débité/)
  assert.doesNotMatch(mails[1].text, /FR76/)
  assert.deepEqual(db.calls.at(-1), ['payment_help_finish', { p_id: 'a1', p_status: 'sent' }])
})

test('PayPal a encaissé, ou ne répond pas : aucun e-mail', async () => {
  for (const [lookup, expected] of [
    [async () => ({ ok: true, status: 200, data: { status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ status: 'COMPLETED' }] } }] } }), { paid: 1 }],
    [async () => ({ ok: true, status: 200, data: { status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ status: 'PENDING' }] } }] } }), { paid: 1 }],
    [async () => ({ ok: false, status: 0, data: {} }), { unknown: 1 }],
    [async () => ({ ok: false, status: 503, data: {} }), { unknown: 1 }],
  ]) {
    const db = fakeDb([row()])
    assert.deepEqual(await sendPaymentHelp(db, { lookup, bank, send: async () => assert.fail('aucun envoi') }), expected)
    assert.equal(db.calls.some(([n]) => n === 'payment_help_claim'), false)
  }
  assert.equal(orderOutcome({ ok: false, status: 404, data: {} }), 'unpaid')
  assert.equal(orderOutcome({ ok: true, status: 200, data: {} }), 'unknown')
})

test('payé autrement ou RIB déjà reçu : aucun e-mail', async () => {
  for (const claim of ['paid', 'skipped', 'gone', 'off']) {
    assert.deepEqual(await sendPaymentHelp(fakeDb([row()], claim), { lookup: unpaid, bank, send: async () => assert.fail('aucun envoi') }), { [claim]: 1 })
  }
})

test('envoi incertain : jamais relancé ; refus franc de la messagerie : repris plus tard', async () => {
  for (const [result, state] of [[{ status: 'error', uncertain: true }, 'review'], [{ status: 'error', httpStatus: 500 }, 'pending']]) {
    const db = fakeDb([row()]); let sends = 0
    await sendPaymentHelp(db, { lookup: unpaid, bank, owner: 'owner@example.com', send: async () => { sends += 1; return result } })
    assert.equal(sends, 1, 'pas de copie sans envoi réussi')
    assert.equal(db.calls.at(-1)[1].p_status, state)
  }
})

test('rendez-vous : le créneau n’est jamais annoncé comme réservé', () => {
  const at = (h) => new Date(Date.now() + h * 3_600_000).toISOString()
  const near = buildPaymentHelpEmail(row({ source: 'rdv', label: 'Guidance — Visio', starts_at: at(10) }), bank)
  assert.match(near.text, /créneau n’est pas réservé/)
  assert.match(near.text, /Avant de faire le virement, répondez/)
  assert.doesNotMatch(near.text, /#garder/, 'trop proche pour un virement')
  const mail = buildPaymentHelpEmail(row({ source: 'rdv', label: 'Guidance — Visio', starts_at: at(200) }), bank)
  assert.match(mail.text, /n’est pas encore enregistré[\s\S]*Enregistrez-le d’abord/)
  assert.match(mail.html, /#garder=a1"[^>]*>Enregistrer mon rendez-vous</)
  assert.ok(mail.text.indexOf('#garder=a1') < mail.text.indexOf('FR76'), 'enregistrer d’abord, virement ensuite')
  assert.doesNotMatch(buildPaymentHelpEmail(row(), bank).text, /#garder/, 'seulement pour un rendez-vous')
})

test('aucun tiret long et saisie échappée', () => {
  for (const source of ['rdv', 'question', 'gift', 'chronosphere', 'formation', 'parcours', 'oracle']) {
    const mail = buildPaymentHelpEmail(row({ source, first_name: '<b>x</b>' }), bank)
    assert.doesNotMatch(mail.text + mail.html + mail.subject, /[—–]|undefined/)
    assert.doesNotMatch(mail.html, /<b>x/)
  }
})

test('un site de test n’envoie rien, un appel sans jeton non plus', async () => {
  const saved = { ...process.env }
  const call = async (body) => { const res = { status(c) { this.code = c; return this }, json() { return this } }; await handlePaymentHelp({ method: 'POST', body }, res); return res.code }
  try {
    process.env.VERCEL_ENV = 'preview'
    assert.equal(await call({ tick: 'x' }), 404)
    Object.assign(process.env, { VERCEL_ENV: 'production', BOOKING_BANK_HOLDER: bank.holder, BOOKING_BANK_IBAN: bank.iban, SUPABASE_URL: 'https://x.invalid', SUPABASE_SERVICE_ROLE_KEY: 'k' })
    delete process.env.MEDIUMIA_ISOLATED_TEST
    assert.equal(await call({}), 401)
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
  }
})

test('noter un refus ne peut jamais faire échouer un paiement', async () => {
  const base = { source: 'gift', orderId: 'O1', env: 'live', email: ' Claire@Example.com ', amountCents: 5000, label: 'Carte' }
  assert.equal(await notePaymentDecline({}, base), false)
  assert.equal(await notePaymentDecline({ rpc: async () => { throw new Error('x') } }, base), false)
  assert.equal(await notePaymentDecline({ rpc: async () => assert.fail('adresse absente') }, { ...base, email: null }), false)
  let args
  assert.equal(await notePaymentDecline({ rpc: async (_, a) => { args = a; return { error: null } } }, base), true)
  assert.equal(args.p_email, 'claire@example.com')
})

test('migration : éteinte par défaut, fermée au public', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261226200000_payment_help_rib.sql', import.meta.url), 'utf8')
  assert.match(sql, /insert into public\.payment_help_settings default values/)
  assert.equal((sql.match(/enable row level security/g) || []).length, 3)
  assert.match(sql, /revoke all on function[\s\S]+from public, anon, authenticated/)
  assert.doesNotMatch(sql, /update public\.(rdv_|bookings|gift_cards|mediumia_|lumia_)/)
})

const unfinished = (over = {}) => row({ source: 'rdv', reason: 'unfinished', label: 'Guidance de chemin de vie — Visio', service_slug: 'guidance-de-chemin-de-vie-visio', starts_at: '2099-01-19T08:30:00Z', ...over })

test('réservation laissée au paiement : un rappel sans RIB, avec un lien vers le même horaire', async () => {
  const db = fakeDb([unfinished()]); const mails = []
  const counts = await sendPaymentHelp(db, { lookup: unpaid, bank, owner: 'owner@example.com', send: async (m) => { mails.push(m); return { status: 'sent', id: '1' } } })
  assert.deepEqual(counts, { sent: 1 })
  assert.equal(mails.length, 2)
  for (const mail of mails) assert.doesNotMatch(mail.text + mail.html, /IBAN|FR76|MIA-/)
  assert.match(mails[0].text, /#reprise=guidance-de-chemin-de-vie-visio,2099-01-19,09:30/)
  assert.match(mails[0].html, /#garder=a1"[^>]*>Enregistrer mon rendez-vous</)
  assert.match(mails[0].text, /l’horaire n’est pas gardé/)
  assert.doesNotMatch(mails[0].text, /claire@example/)
  assert.match(mails[1].subject, /Rappel envoyé/)
})

test('rappel : jamais si PayPal a encaissé ou si la personne a réservé depuis', async () => {
  const paid = async () => ({ ok: true, status: 200, data: { status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ status: 'COMPLETED' }] } }] } })
  assert.deepEqual(await sendPaymentHelp(fakeDb([unfinished()]), { lookup: paid, bank, send: async () => assert.fail('aucun envoi') }), { paid: 1 })
  assert.deepEqual(await sendPaymentHelp(fakeDb([unfinished()], 'skipped'), { lookup: unpaid, bank, send: async () => assert.fail('aucun envoi') }), { skipped: 1 })
})

test('rappel : heure de Paris été comme hiver, aucun tiret long, saisie échappée', () => {
  assert.match(resumeLink(unfinished({ starts_at: '2027-07-06T06:00:00Z' })), /,2027-07-06,08:00$/)
  const mail = buildUnfinishedEmail(unfinished({ first_name: '<b>x</b>' }))
  assert.doesNotMatch(mail.text + mail.html + mail.subject, /[—–]|undefined/)
  assert.doesNotMatch(mail.html, /<b>x/)
})

test('migration du rappel : éteinte par défaut, fermée au public, sans toucher aux réservations', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261227140000_rdv_unfinished_reminder.sql', import.meta.url), 'utf8')
  assert.match(sql, /add column unfinished_since timestamptz;/)
  assert.doesNotMatch(sql, /set unfinished_since|unfinished_since timestamptz default/)
  assert.match(sql, /revoke all on function public\.payment_help_unfinished_ok\(text\), public\.payment_help_collect_unfinished\(\) from public, anon, authenticated/)
  assert.doesNotMatch(sql, /(update|delete from|insert into) public\.(rdv_|bookings|gift_cards|mediumia_|lumia_)/)
})
