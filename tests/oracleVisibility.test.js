import test from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { readFileSync } from 'node:fs'
import { isPaypalReturn, keepAnchorInView, ORACLE_TOTAL_LABEL } from '../src/lib/oracleOffer.js'
import { countOracleBoxesSold } from '../lib/oracleSalesCount.js'
import { handleMediumiaAnalytics } from '../lib/mediumiaAnalytics.js'
import { oracleOrderBody } from '../lib/lumiaOraclePurchase.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const EVENTS = [
  ['oracle_box_home_click', 'home'], ['oracle_box_shop_click', 'home'], ['oracle_box_draw_click', 'oracle'],
  ['oracle_page_view', 'oracle'], ['oracle_order_started', 'oracle'], ['oracle_paypal_opened', 'oracle'],
  ['oracle_paypal_cancelled', 'oracle'], ['oracle_payment_refused', 'oracle'], ['oracle_order_error', 'oracle'],
]

function fakeWindow(hash) {
  const listeners = new Map()
  const seen = []
  const win = {
    location: { hash }, listeners, seen, resize: null, disconnected: false, timer: null,
    document: { body: {}, getElementById: (id) => ({ scrollIntoView: () => seen.push(id) }) },
    setTimeout: (fn) => { win.timer = fn; return 1 }, clearTimeout: () => {},
    addEventListener: (name, fn) => listeners.set(name, fn), removeEventListener: (name) => listeners.delete(name),
    ResizeObserver: class { constructor(fn) { win.resize = () => { if (!win.disconnected) fn() } } observe() {} disconnect() { win.disconnected = true } },
  }
  return win
}

test('the price shown everywhere is the price charged by PayPal', () => {
  assert.equal(oracleOrderBody('id', 'https://x.fr').purchase_units[0].amount.value.replace('.', ',') + ' €', ORACLE_TOTAL_LABEL)
})

test('the requested block stays in view while the page grows, until the first gesture', () => {
  const win = fakeWindow('#tirage-gratuit')
  keepAnchorInView(win)
  win.resize(); win.resize()
  assert.deepEqual(win.seen, ['tirage-gratuit', 'tirage-gratuit'])
  win.listeners.get('touchstart')()
  win.resize()
  assert.equal(win.seen.length, 2)
  assert.equal(win.listeners.size, 0)
})

test('the page is never moved without a known anchor, nor after the time limit', () => {
  const plain = fakeWindow('#autre')
  keepAnchorInView(plain)
  assert.equal(plain.resize, null)
  const win = fakeWindow('#oracle-commande')
  keepAnchorInView(win)
  win.timer(); win.resize()
  assert.deepEqual(win.seen, [])
})

test('coming back from PayPal is not a new visit', () => {
  assert.equal(isPaypalReturn('?oracleReturn=1&token=x'), true)
  assert.equal(isPaypalReturn('?oracleCancel=1'), true)
  assert.equal(isPaypalReturn('?src=facebook'), false)
})

test('every purchase step is accepted by the counter, and carries no personal data', async () => {
  // Les tests tournent aussi pendant la construction en Production, avec la vraie
  // base configurée : sans ces variables, rien ne peut y être compté.
  const hidden = ['VERCEL_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
  const saved = hidden.map((name) => [name, process.env[name]])
  for (const name of hidden) delete process.env[name]
  try {
    for (const [event, source] of EVENTS) {
      const res = { setHeader() {}, status(code) { this.code = code; return this }, json() { return this }, end() { return this } }
      await handleMediumiaAnalytics({ method: 'POST', body: { event, source }, headers: {} }, res, 'event')
      assert.equal(res.code, 204, event)
    }
  } finally {
    for (const [name, value] of saved) if (value !== undefined) process.env[name] = value
  }
  const purchase = read('src/components/OraclePurchase.jsx')
  assert.match(purchase, /const track=event=>trackMediumiaMetric\(event,'oracle'\)/)
  for (const [event] of EVENTS.slice(4)) assert.match(purchase, new RegExp(`track\\('${event}'\\)`))
})

test('sales are read from paid live orders, and a failed read is not a zero', async () => {
  const calls = []
  const db = (answer) => ({ from(table) {
    const q = { then: (ok) => ok(answer) }
    for (const name of ['select', 'eq', 'in', 'gte']) q[name] = (...args) => { calls.push([table, name, ...args]); return q }
    return q
  } })
  assert.equal(await countOracleBoxesSold(db({ count: 3, error: null }), '2026-12-01T00:00:00.000Z'), 3)
  assert.deepEqual(calls.find((c) => c[1] === 'eq'), ['lumia_oracle_orders', 'eq', 'environment', 'live'])
  assert.deepEqual(calls.find((c) => c[1] === 'select')[2], 'id')
  assert.equal(await countOracleBoxesSold(db({ count: 0, error: null }), 'x'), 0)
  assert.equal(await countOracleBoxesSold(db({ count: null, error: { code: 'x' } }), 'x'), null)
  assert.equal(await countOracleBoxesSold({ from() { throw Error('down') } }, 'x'), null)
})

test('the box is offered on the home page and after the free draw, owners keep their access', () => {
  const home = read('src/components/MuseHomeV2.jsx')
  assert.match(home, /Découvrir le coffret/)
  assert.match(home, /href="\/lumia"/)
  const draw = read('src/components/OracleTest.jsx')
  assert.ok(draw.indexOf('<OracleBoxOffer />') > draw.indexOf('{result.interpretation}</p>'))
  assert.match(read('src/components/OracleBoxOffer.jsx'), /href="#oracle-commande"/)
  assert.match(read('scripts/apply-pilotage-essential.mjs'), /<OracleSalesFunnel totals=\{totals\} \/>/)
})
