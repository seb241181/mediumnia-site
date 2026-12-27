/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { handlePaymentTransferAdmin, oracleShipping } from '../lib/paymentTransfer.js'
import { openQuestionByTransfer } from '../lib/emailQuestions.js'
import { openGiftByTransfer } from '../lib/giftCards.js'
import { openChronosphereByTransfer } from '../lib/chronospherePayPal.js'
import { openFormationByTransfer } from '../lib/paypalSandbox.js'
import { openRdvByTransfer } from '../lib/rdvBankBooking.js'
import { discoveryCaptureStatus } from '../lib/discoveryEligibility.js'
import { parseChronosphereSingleHash } from '../lib/chronosphereResume.js'
import { isTransferRef, transferRef } from '../lib/transferRef.js'
import { transferError, transferNotice } from '../src/lib/paymentTransferMessages.js'

const ID = '11111111-1111-4111-8111-111111111111'
const REF = 'VIREMENT-MIA-0123ABCD'

// Base en mémoire : filtres, mises à jour conditionnelles et insertions.
function memory(tables, rpc = async () => ({ data: null, error: null })) {
  const calls = []
  const from = (name) => {
    const rows = tables[name] ||= []
    const filters = []; let change = null; let added = null; let one = false
    const run = () => {
      if (added) { rows.push(...[].concat(added)); return { data: one ? [].concat(added)[0] : added, error: null } }
      const found = rows.filter((r) => filters.every((f) => f(r)))
      if (change) for (const r of found) Object.assign(r, change)
      const copy = found.map((r) => ({ ...r }))
      return { data: one ? copy[0] || null : copy, error: null }
    }
    const q = {
      select: () => q, order: () => q, limit: () => q,
      in: (k, v) => { filters.push((r) => v.includes(r[k])); return q },
      eq: (k, v) => { filters.push((r) => r[k] === v); return q },
      is: (k, v) => { filters.push((r) => (r[k] ?? null) === v); return q },
      update: (v) => { change = v; return q }, insert: (v) => { added = v; return q },
      single: () => { one = true; return q }, maybeSingle: () => { one = true; return q },
      then: (ok, ko) => Promise.resolve().then(run).then(ok, ko),
    }
    return q
  }
  return { tables, calls, from, rpc: async (name, args) => { calls.push([name, args]); return rpc(name, args) } }
}

const help = (over = {}) => ({ id: ID, source: 'question', order_id: 'ORDER1', email: 'claire@example.com', first_name: 'Claire', label: 'Guidance', amount_cents: 2900, reference: 'MIA-0123ABCD', status: 'sent', ...over })
const unpaid = async () => ({ ok: true, status: 200, data: { status: 'APPROVED', purchase_units: [{}] } })
function desk({ row = help(), claim = 'opening' } = {}) {
  const tables = { payment_help: [row], booking_practitioners: [] }
  const db = memory(tables, async (name) => name === 'payment_help_receive' ? { data: claim, error: null } : { data: name === 'payment_help_waiting' ? [row] : true, error: null })
  return { db }
}
const allow = (db, allowed = true) => { if (allowed) db.tables.booking_practitioners.push({ id: 'p', owner_id: 'owner', slug: 'sebastien-seguin' }) }
const press = (db, openers, over = {}) => handlePaymentTransferAdmin({ supabase: db, userId: 'owner', method: 'POST', input: { id: ID }, lookup: unpaid, openers, ...over })

test('seul le propriétaire voit et ouvre les virements', async () => {
  const { db } = desk(); allow(db, false)
  assert.equal((await handlePaymentTransferAdmin({ supabase: db, userId: 'x', method: 'GET' })).status, 403)
  assert.equal((await press(db, { question: () => assert.fail('interdit') })).status, 403)
})

test('un clic ouvre la commande avec la référence du virement, puis la note reçue', async () => {
  const { db } = desk(); allow(db)
  const seen = []
  const done = await press(db, { question: async (_, c) => { seen.push([c.orderId, c.ref]); return { ok: true, email: 'sent' } } })
  assert.equal(done.status, 200)
  assert.deepEqual(seen, [['ORDER1', REF]])
  assert.deepEqual(db.calls.map(([n, a]) => [n, a.p_result]), [['payment_help_receive', undefined], ['payment_help_received', 'received']])
})

test('carte finalement passée ou PayPal muet : rien n’est ouvert', async () => {
  for (const [lookup, code] of [
    [async () => ({ ok: true, status: 200, data: { status: 'COMPLETED', purchase_units: [{ payments: { captures: [{ status: 'COMPLETED' }] } }] } }), 'already_paid'],
    [async () => { throw new Error('réseau') }, 'paypal_unavailable'],
  ]) {
    const { db } = desk(); allow(db)
    const done = await press(db, { question: () => assert.fail('aucune ouverture') }, { lookup })
    assert.equal(done.body.error, code)
    assert.equal(db.calls.length, 0)
  }
})

test('double clic, déjà payé autrement, commande déjà reçue', async () => {
  for (const [claim, status, error] of [['busy', 409, 'busy'], ['paid', 409, 'already_paid'], ['gone', 409, 'order_unavailable'], ['received', 200, undefined]]) {
    const { db } = desk({ claim }); allow(db)
    const done = await press(db, { question: () => assert.fail('aucune ouverture') })
    assert.deepEqual([done.status, done.body.error], [status, error])
  }
})

test('refus : la ligne redevient en attente. Interruption : elle se reprend', async () => {
  for (const [opener, status, result] of [
    [async () => ({ error: 'slot_unavailable' }), 409, 'waiting'],
    [async () => { throw new Error('panne') }, 503, 'retry'],
  ]) {
    const { db } = desk(); allow(db)
    assert.equal((await press(db, { question: opener })).status, status)
    assert.equal(db.calls.at(-1)[1].p_result, result)
  }
})

test('Oracle : adresse complète en France métropolitaine obligatoire', async () => {
  const good = { name: 'Claire Test', street: '1 rue du Test', extra: '', postal: '59000', city: 'Lille' }
  assert.equal(oracleShipping(good).address.country_code, 'FR')
  for (const bad of [{ postal: '97400' }, { postal: '98000' }, { postal: '5900' }, { postal: '00100' }, { street: '' }, { name: '' }, { city: ' ' }]) assert.equal(oracleShipping({ ...good, ...bad }), null)
  assert.equal(oracleShipping({ ...good, phone: '06 00 00 00 00' }).phone, '06 00 00 00 00')
  assert.equal('phone' in oracleShipping(good), false)
  assert.equal(oracleShipping(undefined), null)
  const { db } = desk({ row: help({ source: 'oracle' }) }); allow(db)
  assert.equal((await press(db, { oracle: () => assert.fail('sans adresse') })).body.error, 'address_required')
})

test('guidance : payée une seule fois, e-mails envoyés, jamais par-dessus un paiement PayPal', async () => {
  const order = { id: 'q', paypal_order_id: 'ORDER1', status: 'payment_pending', paypal_capture_id: null }
  const db = memory({ mediumia_email_questions: [order] }); let mails = 0
  const send = async () => { mails += 1; return 'sent' }
  assert.deepEqual(await openQuestionByTransfer(db, { orderId: 'ORDER1', ref: REF, sendPurchase: send }), { ok: true, email: 'sent' })
  assert.equal(order.status, 'paid'); assert.equal(order.paypal_capture_id, REF); assert.ok(order.due_at)
  await openQuestionByTransfer(db, { orderId: 'ORDER1', ref: REF, sendPurchase: send })
  assert.equal(mails, 1)
  order.paypal_capture_id = 'PAYPAL1'
  assert.equal((await openQuestionByTransfer(db, { orderId: 'ORDER1', ref: REF, sendPurchase: send })).error, 'already_paid')
  Object.assign(order, { paypal_capture_id: null, status: 'payment_pending', capture_started_at: 'x' })
  assert.equal((await openQuestionByTransfer(db, { orderId: 'ORDER1', ref: REF, sendPurchase: send })).error, 'order_unavailable')
})

test('carte cadeau : activée, vente notée en virement, un seul envoi', async () => {
  const card = { id: 'g', paypal_order_id: 'ORDER1', status: 'payment_pending', paypal_capture_id: null, consultation_credit_cents: 5000, amount_cents: 5000, buyer_email: 'claire@example.com', buyer_name: 'Claire Test', buyer_first_name: 'Claire', kind: 'amount', product: 'amount' }
  const db = memory({ gift_cards: [card], gift_card_delivery_secrets: [{ gift_card_id: 'g', code: 'MDIA-TEST-0000', view_token: 'v'.repeat(32) }], booking_practitioners: [{ id: 'p', slug: 'sebastien-seguin', owner_id: 'o' }], rdv_financial_entries: [] })
  const mails = []
  const send = async (m) => { mails.push(m); return { status: 'sent' } }
  assert.deepEqual(await openGiftByTransfer(db, { orderId: 'ORDER1', ref: REF, send }), { ok: true, email: 'sent' })
  assert.equal(card.status, 'active'); assert.equal(card.balance_cents, 5000)
  assert.deepEqual(db.tables.rdv_financial_entries.map((e) => [e.payment_method, e.external_payment_ref]), [['transfer', `gift:${REF}`]])
  await openGiftByTransfer(db, { orderId: 'ORDER1', ref: REF, send })
  assert.equal(mails.length, 1); assert.equal(db.tables.rdv_financial_entries.length, 1)
  card.paypal_capture_id = 'PAYPAL1'
  assert.equal((await openGiftByTransfer(db, { orderId: 'ORDER1', ref: REF, send })).error, 'already_paid')
})

test('ChronoSphère : tirages crédités et nouveau lien personnel, reprise sans recréditer', async () => {
  const pack = { id: 'c', paypal_order_id: 'ORDER1', status: 'payment_pending', paypal_capture_id: null, product_type: 'pack3', credits_total: 3, credits_remaining: 0, pack_token_hash: 'ancien' }
  const db = memory({ chronosphere_credit_packs: [pack], chronosphere_paid_draws: [] }); const mails = []
  const ok = async (m) => { mails.push(m); return { status: 'sent' } }
  const args = { orderId: 'ORDER1', ref: REF, email: 'claire@example.com', firstName: 'Claire' }
  await assert.rejects(openChronosphereByTransfer(db, { ...args, send: async () => ({ status: 'error' }) }), /chronosphere_email_failed/)
  assert.deepEqual([pack.status, pack.credits_remaining, pack.paypal_capture_id], ['active', 3, REF])
  pack.credits_remaining = 2
  await openChronosphereByTransfer(db, { ...args, send: ok })
  assert.equal(pack.credits_remaining, 2); assert.notEqual(pack.pack_token_hash, 'ancien')
  assert.match(mails[0].text, /#resume=/); assert.doesNotMatch(mails[0].text + mails[0].html, /[—–]/)

  const draw = { id: 'd', paypal_order_id: 'ORDER2', status: 'payment_pending', paypal_capture_id: null, draw_token_hash: 'ancien' }
  const single = memory({ chronosphere_credit_packs: [], chronosphere_paid_draws: [draw] })
  await openChronosphereByTransfer(single, { ...args, orderId: 'ORDER2', send: ok })
  assert.equal(draw.status, 'ready')
  assert.ok(parseChronosphereSingleHash(mails[1].text.match(/#tirage=[\w-]+/)[0]))
  assert.equal((await openChronosphereByTransfer(single, { ...args, orderId: 'ABSENT', send: ok })).error, 'order_unavailable')
})

test('formation : refusée si le prix a changé ou si PayPal a déjà encaissé', async () => {
  const saved = { ...process.env }
  try {
    delete process.env.VERCEL_ENV
    const intent = { paypal_order_id: 'ORDER1', paypal_env: 'sandbox', product_code: 'discovery', amount_cents: 1, paypal_capture_id: null, status: 'created' }
    const db = memory({ mediumia_paypal_order_intents: [intent] })
    const args = { orderId: 'ORDER1', ref: REF, email: 'claire@example.com' }
    assert.equal((await openFormationByTransfer(db, args)).error, 'amount_changed')
    assert.equal(intent.status, 'created')
    intent.paypal_capture_id = 'PAYPAL1'
    assert.equal((await openFormationByTransfer(db, args)).error, 'already_paid')
    assert.equal((await openFormationByTransfer(db, { ...args, orderId: 'ABSENT' })).error, 'order_unavailable')
  } finally { process.env = saved }
})

test('rendez-vous : contrôle du créneau, demande puis confirmation, reprise sans doublon', async () => {
  const starts = new Date(Date.now() + 10 * 86_400_000).toISOString()
  const hold = { practitioner_id: 'p', service_id: 's', starts_at: starts, ends_at: starts, selected_modality: 'visio', video_channel: 'zoom', customer_first_name: 'Claire', customer_last_name: 'Test', customer_email: 'claire@example.com', customer_phone: null, customer_message: null, terms_version: 'v', early_performance_requested_at: starts }
  const world = () => memory({ rdv_paypal_payments: [{ paypal_order_id: 'ORDER1', hold }], booking_practitioners: [{ id: 'p', owner_id: 'owner' }], booking_services: [{ id: 's', price_cents: 8000, reservation_payment_cents: 3000 }], rdv_bank_booking_requests: [] }, async () => ({ data: { ok: true, request_id: ID }, error: null }))
  const args = { userId: 'owner', orderId: 'ORDER1', checkoutId: ID, amountCents: 3000, validate: async () => ({}), admin: async () => ({ status: 200, body: { ok: true, emailStatus: 'sent', googleSync: 'created' } }) }
  const db = world()
  assert.deepEqual(await openRdvByTransfer({ supabase: db, ...args }), { ok: true, email: 'sent', google: 'created' })
  assert.equal(db.calls[0][1].p_payment_choice, 'arrhes'); assert.equal(db.calls[0][1].p_client_checkout_id, ID)

  const taken = world()
  assert.equal((await openRdvByTransfer({ supabase: taken, ...args, validate: async () => { throw new Error('slot_unavailable') } })).error, 'slot_unavailable')
  assert.equal(taken.calls.length, 0)
  assert.equal((await openRdvByTransfer({ supabase: world(), ...args, amountCents: 1234 })).error, 'amount_changed')
  assert.equal((await openRdvByTransfer({ supabase: world(), ...args, userId: 'autre' })).error, 'forbidden')
  const inHours = (h) => { const w = world(); w.tables.rdv_paypal_payments[0].hold = { ...hold, starts_at: new Date(Date.now() + h * 3_600_000).toISOString() }; return w }
  assert.equal((await openRdvByTransfer({ supabase: inHours(48), ...args })).ok, true, 'argent reçu, séance dans deux jours')
  assert.equal((await openRdvByTransfer({ supabase: inHours(23), ...args })).error, 'bank_too_close')
  assert.match(transferError('bank_too_close'), /moins de 24 h/)
  const resumed = world(); resumed.tables.rdv_bank_booking_requests.push({ id: ID, client_checkout_id: ID, status: 'pending' })
  assert.equal((await openRdvByTransfer({ supabase: resumed, ...args, validate: () => assert.fail('déjà réservé') })).ok, true)
  assert.equal(resumed.calls.length, 0)
})

test('une commande réglée par virement n’est plus jamais débitée par PayPal', async () => {
  assert.equal(transferRef('MIA-0123ABCD'), REF)
  assert.equal(isTransferRef('8AB12345CD678901E'), false)
  assert.equal(await discoveryCaptureStatus('live', 'x', REF), 'paid')
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
  const chrono = read('../lib/chronospherePayPal.js')
  assert.equal(chrono.split("throw new Error('already_paid_by_transfer')").length - 1, 2)
  const formation = read('../lib/paypalSandbox.js').split('async function recoverOrCapture')[1]
  assert.ok(formation.indexOf('already_paid_by_transfer') < formation.indexOf('captureOrder('))
})

test('messages : simples, sans tiret long, et ce qui reste à faire est dit', () => {
  for (const source of ['rdv', 'question', 'gift', 'chronosphere', 'formation', 'parcours', 'oracle']) assert.doesNotMatch(transferNotice(source, { email: 'error', google: 'failed', review: true }), /[—–]|undefined/)
  assert.match(transferNotice('gift', { email: 'error' }), /n’est pas parti/)
  assert.doesNotMatch(transferNotice('gift', { email: 'sent' }), /n’est pas parti/)
  assert.match(transferError('slot_unavailable'), /n’est plus libre/)
  assert.match(transferError('inconnu'), /réessayez/)
})

test('la surveillance de l’Oracle n’écarte que les virements', () => {
  const sql = fs.readFileSync(new URL('../supabase/migrations/20261227100000_payment_transfer_received.sql', import.meta.url), 'utf8')
  assert.match(sql, /not like ''VIREMENT-MIA-%''/)
  assert.match(sql, /raise exception 'findings_changed'/)
  assert.match(sql, /revoke all on function public\.payment_help_waiting\(\)[\s\S]*from public, anon, authenticated/)
})
