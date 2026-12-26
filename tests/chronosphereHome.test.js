import test from 'node:test'
import assert from 'node:assert/strict'
import process from 'node:process'
import { readFileSync } from 'node:fs'
import { homeNumbers, keepHomeNumbers, readChronosphereDraft, writeChronosphereDraft } from '../src/lib/chronosphereDraft.js'
import { handleMediumiaAnalytics } from '../lib/mediumiaAnalytics.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const page = read('src/components/ChronospherePage.jsx')
const home = read('src/components/DiscoverSection.jsx')

function withTab(run) {
  const store = new Map()
  globalThis.sessionStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) }
  try { return run() } finally { delete globalThis.sessionStorage }
}

test('the three stars chosen on the home page are waiting in the form', () => withTab(() => {
  writeChronosphereDraft({ fullName: 'Prénom Exemple', theme: 'travail', numbers: ['', '', ''] })
  keepHomeNumbers(['7', '21', '44'])
  const draft = readChronosphereDraft()
  assert.deepEqual(draft.numbers, ['7', '21', '44'])
  assert.equal(draft.fromHome, true)
  assert.equal(draft.fullName, 'Prénom Exemple', 'what was already filled in is kept')
  assert.equal(draft.theme, 'travail')
  assert.deepEqual(homeNumbers(), ['7', '21', '44'])
}))

test('an unfinished choice is kept but never announced as ready', () => withTab(() => {
  keepHomeNumbers(['7', '', ''])
  assert.equal(readChronosphereDraft().fromHome, false)
  assert.deepEqual(homeNumbers(), ['7', '', ''])
}))

test('numbers outside the 58 cards or chosen twice never block the sphere', () => withTab(() => {
  writeChronosphereDraft({ numbers: ['99', '12', '012'] })
  assert.deepEqual(homeNumbers(), ['', '12', ''])
  writeChronosphereDraft({ numbers: ['0', 'abc', '58'] })
  assert.deepEqual(homeNumbers(), ['', '', '58'])
}))

test('without tab storage the home page still opens', () => {
  assert.deepEqual(homeNumbers(), ['', '', ''])
  assert.doesNotThrow(() => keepHomeNumbers(['1', '2', '3']))
})

test('the page announces the cards once, never during a payment or a reading', () => {
  assert.match(page, /draft\.fromHome && !reading && !result && !showPayment && !pendingPayment && !legacyPendingPayment && numbers\.every\(Boolean\)/)
  assert.match(page, /href="#chronosphere-start"/)
  const saved = page.match(/writeChronosphereDraft\(\{[^}]*\}\)/)[0]
  assert.doesNotMatch(saved, /fromHome/)
})

test('cards stay face down on the home page and the price is said before entering', () => {
  assert.match(home, /<CartesPosees numbers=\{numbers\} \/>/)
  assert.doesNotMatch(home, /TirageCartes|CarteLigne numero/)
  assert.match(home, /n’engage à rien\. La lecture : <span[^>]*>5 € TTC/)
  assert.match(read('src/components/CosmicLibraryHero.jsx'), /href="#decouvrir"/)
})

test('clicks and chosen cards from the home page are counted', async () => {
  assert.match(home, /trackMediumiaMetric\('home_door_click', 'home:chronosphere'\)/)
  assert.match(home, /trackMediumiaMetric\('chronosphere_home_cards', 'home'\)/)
  // Les tests tournent aussi pendant la construction en Production : rien ne doit y être compté.
  const hidden = ['VERCEL_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']
  const saved = hidden.map((name) => [name, process.env[name]])
  for (const name of hidden) delete process.env[name]
  try {
    for (const [event, source] of [['home_door_click', 'home:chronosphere'], ['chronosphere_home_cards', 'home']]) {
      const res = { setHeader() {}, status(code) { this.code = code; return this }, json() { return this }, end() { return this } }
      await handleMediumiaAnalytics({ method: 'POST', body: { event, source }, headers: {} }, res, 'event')
      assert.equal(res.code, 204, event)
    }
  } finally {
    for (const [name, value] of saved) if (value !== undefined) process.env[name] = value
  }
})
