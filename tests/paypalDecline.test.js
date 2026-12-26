import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { captureKey, captureOnce, paypalDecline, PayPalDeclinedError } from '../lib/paypalDecline.js'
import { reopenPayPal } from '../src/lib/paypalDeclined.js'
import { missingQuestionFields } from '../src/lib/questionForm.js'

const ORDER = '9P99943869582473S'
const order = (status, update = 'T1', captures) => ({ id: ORDER, status, update_time: update, purchase_units: [{ payments: captures ? { captures } : undefined }] })
const issue = (code) => ({ details: [{ issue: code }] })
const seen = (o = {}) => paypalDecline({ captureStatus: 422, captureData: issue('INSTRUMENT_DECLINED'), orderOk: true, orderData: order('APPROVED'), ...o })

test('refus : seulement si PayPal le dit et que rien n’est encaissé', () => {
  assert.deepEqual(seen(), { restartable: true })
  assert.deepEqual(seen({ captureData: issue('TRANSACTION_REFUSED') }), { restartable: false })
  assert.equal(seen({ captureStatus: 500 }), null)
  assert.equal(seen({ orderOk: false }), null)
  assert.equal(seen({ captureData: issue('ORDER_ALREADY_CAPTURED') }), null)
  assert.equal(seen({ orderData: order('COMPLETED') }), null)
  assert.equal(seen({ orderData: order('APPROVED', 'T1', [{ status: 'PENDING' }]) }), null)
  assert.equal(seen({ orderData: { status: 'APPROVED' } }), null)
})

function fakePayPal(orders, captures) {
  const calls = []
  const reply = (v) => { if (v instanceof Error) throw v; return { ok: v.status < 300, status: v.status, json: async () => v.data } }
  return { calls, fetchImpl: async (url, o = {}) => {
    calls.push({ url, method: o.method || 'GET', key: o.headers['PayPal-Request-Id'] })
    return reply(url.endsWith('/capture') ? captures.shift() : orders.length > 1 ? orders.shift() : orders[0])
  } }
}
const run = (p) => captureOnce({ base: 'https://x', accessToken: 'a', orderId: ORDER, keyPrefix: 'gift-capture', fetchImpl: p.fetchImpl })
const ok = (data) => ({ status: 200, data })

test('encaissement : déjà payé, aucun second envoi', async () => {
  const p = fakePayPal([ok(order('COMPLETED'))], [])
  assert.equal((await run(p)).status, 'COMPLETED')
  assert.deepEqual(p.calls.map((c) => c.method), ['GET'])
})

test('encaissement : refus, puis nouvelle carte sous une autre clé', async () => {
  const refused = fakePayPal([ok(order('APPROVED'))], [{ status: 422, data: issue('INSTRUMENT_DECLINED') }])
  await assert.rejects(run(refused), (e) => e instanceof PayPalDeclinedError && e.restartable === true)
  const paid = fakePayPal([ok(order('APPROVED', 'T2'))], [{ status: 201, data: order('COMPLETED') }])
  assert.equal((await run(paid)).status, 'COMPLETED')
  assert.notEqual(refused.calls[1].key, paid.calls[1].key)
  assert.equal(captureKey('k', ORDER, order('APPROVED')), captureKey('k', ORDER, order('APPROVED')))
  assert.equal(captureKey('k', ORDER, null), `k-${ORDER}`)
})

test('encaissement : réponse perdue, la relecture tranche, jamais un faux refus', async () => {
  const saved = fakePayPal([ok(order('APPROVED')), ok(order('COMPLETED'))], [new Error('perdue')])
  assert.equal((await run(saved)).status, 'COMPLETED')
  const lost = fakePayPal([ok(order('APPROVED'))], [new Error('perdue')])
  await assert.rejects(run(lost), (e) => !(e instanceof PayPalDeclinedError) && e.message === 'paypal_capture_failed')
})

test('page : PayPal ne se rouvre que sur un refus relançable', () => {
  let n = 0
  const actions = { restart: () => { n += 1 } }
  assert.equal(reopenPayPal({ error: 'paypal_instrument_declined', restartable: true }, actions), true)
  assert.equal(reopenPayPal({ error: 'paypal_instrument_declined', restartable: false }, actions), false)
  assert.equal(reopenPayPal({ error: 'paypal_capture_failed', restartable: true }, actions), false)
  assert.equal(n, 1)
})

test('guidance, cartes cadeaux et ChronoSphère traitent toutes le refus', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  for (const page of ['QuestionPage', 'GiftCardsPage', 'ChronospherePage', 'ChronosphereMaxPage']) {
    const source = read(`src/components/${page}.jsx`)
    assert.match(source, /onApprove: async \(data, actions\)/)
    assert.match(source, /reopenPayPal\(/)
  }
  for (const file of ['giftCards', 'chronospherePayPal']) assert.match(read(`lib/${file}.js`), /instanceof PayPalDeclinedError\) \{\s+await notePaymentDecline\([\s\S]{0,320}return res\.status\(402\)/)
})

test('guidance : dit précisément ce qu’il manque', () => {
  const base = { firstName: 'Claire', email: 'c@example.fr', questions: ['Une question bien posée', ''], contexts: ['Un contexte suffisamment long.', ''], count: 1, rulesOk: true, waived: true }
  assert.deepEqual(missingQuestionFields(base), [])
  assert.deepEqual(missingQuestionFields({ ...base, contexts: ['court', ''], waived: false }), ['le contexte (20 caractères minimum)', 'la deuxième case à cocher'])
  assert.deepEqual(missingQuestionFields({ ...base, count: 2 }), ['la question 2 (10 caractères minimum)', 'le contexte de la question 2 (20 caractères minimum)'])
})
