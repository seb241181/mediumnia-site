import test from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { readFileSync } from 'node:fs'
import { giftLabel, initialGiftKind, missingGiftFields } from '../src/lib/giftPurchase.js'
import { resolveGiftOffer, validateGiftPeople } from '../lib/giftCards.js'
import { countGiftCardsSold } from '../lib/giftSalesCount.js'
import { handleMediumiaAnalytics } from '../lib/mediumiaAnalytics.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const page = read('src/components/GiftCardsPage.jsx')
const money = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} €`
const catalog = {
  services: [{ id: 's1', title: 'Consultation', priceCents: 8000 }],
  chronosphere: [{ id: 'pack3', label: 'ChronoSphère — pack de 3 tirages', cents: 990 }],
}

test('the preview shows the very label of the card that will be sent', () => {
  for (const choice of [
    { kind: 'amount', amountCents: 5000 },
    { kind: 'consultation', serviceId: 's1' },
    { kind: 'coffret', serviceId: 's1' },
    { kind: 'chronosphere', chronosphereProduct: 'pack3' },
  ]) {
    const offer = resolveGiftOffer(choice, [{ id: 's1', title: 'Consultation', price_cents: 8000 }])
    assert.equal(giftLabel(catalog, choice, money), offer.label, choice.kind)
  }
  assert.equal(giftLabel(null, { kind: 'consultation', serviceId: '' }, money), '')
})

test('only what is really missing is listed, and nothing the server would refuse passes', () => {
  const form = { recipientName: 'A', recipientEmail: '', delivery: 'me', buyerName: 'B', buyerEmail: 'b@exemple.fr' }
  assert.deepEqual(missingGiftFields(form, true), [])
  assert.deepEqual(missingGiftFields({ ...form, buyerEmail: 'b@exemple' }, false), ['votre e-mail', 'votre accord sur les conditions'])
  assert.deepEqual(missingGiftFields({ ...form, delivery: 'recipient' }, true), ['son e-mail'])
  assert.deepEqual(missingGiftFields({ ...form, recipientName: ' ' }, true), ['le prénom de la personne'])
  assert.ok(validateGiftPeople({ ...form, termsAccepted: true }).people)
})

test('the home link opens the right choice, an unknown one falls back to an amount', () => {
  assert.equal(initialGiftKind('?offre=consultation'), 'consultation')
  assert.equal(initialGiftKind('?offre=autre'), 'amount')
  assert.equal(initialGiftKind(''), 'amount')
  assert.match(read('src/components/MuseHomeV2.jsx'), /href="\/cartes-cadeaux\?offre=consultation"/)
})

test('payment buttons stay in place while typing and use the latest details', () => {
  assert.match(page, /JSON\.stringify\(payloadRef\.current\)/)
  assert.match(page, /payloadRef\.current = payload \}, \[payload\]\)/)
  assert.match(page, /\}, \[catalog, ready\]\)/)
})

test('sales are read from paid live cards, and a failed read is not a zero', async () => {
  const calls = []
  const db = (answer) => ({ from(table) {
    const q = { then: (ok) => ok(answer) }
    for (const name of ['select', 'eq', 'gte']) q[name] = (...args) => { calls.push([table, name, ...args]); return q }
    return q
  } })
  assert.equal(await countGiftCardsSold(db({ count: 2, error: null }), 'x'), 2)
  assert.deepEqual(calls.find((c) => c[1] === 'eq'), ['gift_cards', 'eq', 'paypal_env', 'live'])
  assert.deepEqual(calls.find((c) => c[1] === 'gte'), ['gift_cards', 'gte', 'paid_at', 'x'])
  assert.equal(await countGiftCardsSold(db({ count: null, error: { code: 'x' } }), 'x'), null)
  assert.equal(await countGiftCardsSold({ from() { throw Error('down') } }, 'x'), null)
})

test('every step is counted without personal data', async () => {
  const inPage = ['gift_page_view', 'gift_order_started', 'gift_paypal_opened', 'gift_paypal_cancelled', 'gift_order_error']
  for (const event of inPage) assert.match(page, new RegExp(`track\\('${event}'\\)`))
  // Les tests tournent aussi pendant la construction en Production : rien ne doit y être compté.
  const hidden = ['VERCEL_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
  const saved = hidden.map((name) => [name, process.env[name]])
  for (const name of hidden) delete process.env[name]
  try {
    for (const [event, source] of [...inPage.map((e) => [e, 'gift']), ['gift_home_click', 'home'], ['gift_shop_click', 'home']]) {
      const res = { setHeader() {}, status(code) { this.code = code; return this }, json() { return this }, end() { return this } }
      await handleMediumiaAnalytics({ method: 'POST', body: { event, source }, headers: {} }, res, 'event')
      assert.equal(res.code, 204, event)
    }
  } finally {
    for (const [name, value] of saved) if (value !== undefined) process.env[name] = value
  }
})
