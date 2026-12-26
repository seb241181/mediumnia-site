import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleAccountApi } from '../lib/accountApiHandler.js'
import { buildAccountChronosphere, deliveryHash } from '../lib/accountChronosphere.js'

const NOW = new Date('2026-12-26T10:00:00.000Z')
const ALICE = { id: 'user-alice', email: 'Alice@Example.fr', email_confirmed_at: '2026-11-01T00:00:00Z' }
const BOB = { id: 'user-bob', email: 'bob@example.fr', email_confirmed_at: '2026-11-01T00:00:00Z' }
const A = deliveryHash('alice@example.fr')
const B = deliveryHash('bob@example.fr')
const result = (theme) => ({
  theme, profile: { fullName: 'Alice SECRET', birthDate: '1980-01-02', birthPlace: 'Lille' }, sky: { place: 'Lille' },
  cards: [{ number: 7, name: 'Le Seuil', gesture: 'g', decree: 'd' }], interpretation: `Texte complet ${theme}`,
})
const single = (id, hash, extra = {}) => ({ id, status: 'completed', delivery_email_hash: hash, amount_cents: 500, paypal_env: 'live', paypal_capture_id: 'CAPSECRET', captured_at: '2026-10-01T10:00:00Z', completed_at: '2026-10-01T10:05:00Z', result_json: result(id), ...extra })
const draw = (id, pack, hash, extra = {}) => ({ id, pack_id: pack, status: 'completed', delivery_email_hash: hash, completed_at: '2026-11-01T10:00:00Z', result_json: result(id), ...extra })
const pack = (id, extra = {}) => ({ id, user_id: null, product_type: 'pack3', status: 'active', credits_total: 3, credits_remaining: 1, amount_cents: 990, paypal_env: 'live', paypal_capture_id: 'CAPSECRET', captured_at: '2026-10-30T10:00:00Z', pack_token_hash: 'TOKENSECRET', ...extra })

function fake(tables, { failOn = null, allowed = true } = {}) {
  const users = { a: ALICE, b: BOB, u: { ...ALICE, email_confirmed_at: null } }
  const all = { mediumia_account_emails: [{ user_id: ALICE.id, email: 'alice@example.fr' }, { user_id: BOB.id, email: 'bob@example.fr' }], chronosphere_paid_draws: [], chronosphere_pack_draws: [], chronosphere_credit_packs: [], chronosphere_timelines: [], ...tables }
  return {
    auth: { async getUser(token) { return users[token] ? { data: { user: users[token] }, error: null } : { data: {}, error: new Error('x') } } },
    async rpc(name) { return name === 'consume_api_rate_limit' ? { data: { allowed }, error: null } : { data: { ok: true }, error: null } },
    from(table) {
      let rows = all[table]
      let columns = []
      const query = {
        select(list) { columns = list.split(',').map((name) => name.trim()); return query },
        eq(key, value) { rows = rows.filter((row) => row[key] === value); return query },
        in(key, values) { rows = rows.filter((row) => values.includes(row[key])); return query },
        order() { return query },
        limit(n) { rows = rows.slice(0, n); return query },
        then(ok, ko) {
          const data = rows.map((row) => Object.fromEntries(columns.map((name) => [name, row[name] ?? null])))
          return Promise.resolve(table === failOn ? { data: null, error: new Error('x') } : { data, error: null }).then(ok, ko)
        },
      }
      return query
    },
  }
}

async function call(tables, { token = 'a', method = 'GET', query = {}, ...options } = {}) {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v }, status(code) { this.code = code; return this }, json(body) { this.body = body; return this } }
  await handleAccountApi({ method, query, headers: token ? { authorization: `Bearer ${token}` } : {} }, res, 'chronosphere', { supabase: fake(tables, options), now: NOW })
  return res
}
const ids = (list) => list.map((item) => item.id)

test('chacun ne voit que les lectures envoyées à son adresse vérifiée', async () => {
  const tables = { chronosphere_paid_draws: [single('s-alice', A), single('s-bob', B), single('s-sans-adresse', null)] }
  const alice = await call(tables, { query: { email: 'bob@example.fr', userId: BOB.id } })
  assert.equal(alice.code, 200)
  assert.equal(alice.headers['Cache-Control'], 'no-store')
  assert.deepEqual(ids(alice.body.readings), ['s-alice'])
  assert.deepEqual(ids(alice.body.payments), ['s-alice'])
  assert.deepEqual(ids((await call(tables, { token: 'b' })).body.readings), ['s-bob'])
})

test('sans session, adresse non confirmée, limite atteinte ou panne : rien ne sort', async () => {
  const tables = { chronosphere_paid_draws: [single('s-alice', A)] }
  assert.equal((await call(tables, { token: null })).code, 401)
  assert.equal((await call(tables, { token: 'inconnu' })).code, 401)
  assert.equal((await call(tables, { token: 'u' })).code, 403)
  assert.equal((await call(tables, { method: 'POST' })).code, 405)
  assert.equal((await call(tables, { allowed: false })).code, 429)
  const broken = await call(tables, { failOn: 'chronosphere_paid_draws' })
  assert.deepEqual([broken.code, broken.body], [503, { error: 'account_unavailable' }])
})

test('ni naissance, ni jeton, ni référence PayPal, ni empreinte dans la réponse', async () => {
  const { body } = await call({ chronosphere_paid_draws: [single('s1', A)], chronosphere_pack_draws: [draw('d1', 'p1', A)], chronosphere_credit_packs: [pack('p1')] })
  const raw = JSON.stringify(body)
  assert.doesNotMatch(raw, /SECRET|1980-01-02|Lille/)
  assert.equal(raw.includes(A), false)
  const [first] = body.readings
  assert.deepEqual(first.cards, [{ number: 7, name: 'Le Seuil' }])
  assert.match(first.plainText, /Texte complet/)
})

test('pack partagé avec un proche : la lecture reçue, mais pas le règlement ni les tirages restants', async () => {
  const shared = { chronosphere_credit_packs: [pack('p1')], chronosphere_pack_draws: [draw('d1', 'p1', A), draw('d2', 'p1', B)] }
  const { body } = await call(shared)
  assert.deepEqual(ids(body.readings), ['d1'])
  assert.deepEqual([body.payments, body.openPacks], [[], []])
  const own = await call({ chronosphere_credit_packs: [pack('p1')], chronosphere_pack_draws: [draw('d1', 'p1', A), draw('d2', 'p1', A)] })
  assert.deepEqual(own.body.payments.map((p) => [p.label, p.amountCents, p.method]), [['Pack de 3 tirages', 990, 'PayPal']])
  assert.deepEqual([own.body.openPacks[0].remaining, own.body.openPacks[0].expiresAt], [1, '2027-04-30T10:00:00.000Z'])
})

test('un suivi MAX appartient à son compte, une seule fois, et s’ouvre dans sa page', async () => {
  const tables = { chronosphere_credit_packs: [pack('m1', { product_type: 'max3', user_id: BOB.id, amount_cents: 1990, credits_remaining: 2 })], chronosphere_pack_draws: [draw('d1', 'm1', A), draw('d2', 'm1', B)] }
  const alice = await call(tables)
  assert.deepEqual(alice.body, { readings: [], followUps: [], openPacks: [], payments: [] })
  const bob = await call(tables, { token: 'b' })
  assert.equal(bob.body.readings.length, 0)
  assert.deepEqual(bob.body.followUps.map((f) => [f.used, f.total, f.remaining]), [[1, 3, 2]])
  assert.deepEqual(bob.body.payments.map((p) => p.amountCents), [1990])
})

test('deux suivis MAX : le plus récent s’ouvre dans sa page, les lectures de l’ancien restent lisibles', async () => {
  const max = (id, created, extra = {}) => pack(id, { product_type: 'max3', user_id: ALICE.id, amount_cents: 1990, created_at: created, ...extra })
  const tables = {
    chronosphere_credit_packs: [max('ancien', '2026-10-01T00:00:00Z', { status: 'exhausted', credits_remaining: 0 }), max('recent', '2026-12-01T00:00:00Z')],
    chronosphere_pack_draws: [draw('d-ancien', 'ancien', deliveryHash('autre@example.fr')), draw('d-recent', 'recent', A)],
  }
  const consent = (at) => ({ chronosphere_timelines: ['ancien', 'recent'].map((id) => ({ max_pack_id: id, user_id: ALICE.id, memory_consent_at: at })) })
  const { body } = await call({ ...tables, ...consent('2026-10-01T00:00:00Z') })
  assert.deepEqual([ids(body.followUps), ids(body.readings), body.payments.length], [['recent'], ['d-ancien'], 2])
  // Sans accord de mémoire, même règle que la page MAX : pas de relecture.
  assert.deepEqual((await call({ ...tables, ...consent(null) })).body.readings, [])
})

test('paiements de test ou non encaissés ignorés, cadeaux sans montant, pack expiré à zéro', async () => {
  const { body } = await call({
    chronosphere_paid_draws: [single('test', A, { paypal_env: 'sandbox' })],
    chronosphere_credit_packs: [
      pack('attente', { status: 'payment_pending', user_id: ALICE.id, product_type: 'max3', paypal_capture_id: null, captured_at: null }),
      pack('bac', { paypal_env: 'sandbox' }),
      pack('carte', { paypal_capture_id: 'GIFT-SECRET', status: 'exhausted', credits_remaining: 0 }),
      pack('offert', { product_type: 'gift1', paypal_env: null, paypal_capture_id: null, captured_at: null, amount_cents: 0, credits_total: 1, credits_remaining: 0, status: 'exhausted' }),
    ],
    chronosphere_pack_draws: [draw('d-bac', 'bac', A), draw('d-carte', 'carte', A), draw('d-offert', 'offert', A)],
  })
  assert.deepEqual(ids(body.readings).sort(), ['d-carte', 'd-offert'])
  assert.deepEqual(body.payments.map((p) => [p.id, p.amountCents, p.method]), [['carte', null, 'Carte cadeau']])
  const later = buildAccountChronosphere({ userId: ALICE.id, hashes: [A], packs: [pack('m', { product_type: 'max3', user_id: ALICE.id }), pack('p')], packDeliveries: [draw('d', 'p', A)], now: new Date('2027-05-01T00:00:00Z') })
  assert.deepEqual([later.followUps[0].expired, later.followUps[0].remaining, later.openPacks], [true, 0, []])
})

test('la rubrique est branchée dans Mon espace', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const page = read('src/components/account/AccountPage.jsx')
  assert.match(page, /\['chronospheres', 'Mes ChronoSphères'\]/)
  assert.match(page, /<ChronospherePayments state=\{chronosphere\} \/>/)
  assert.match(read('src/components/account/MesChronospheres.jsx'), /accountAction=chronosphere/)
  assert.match(read('src/components/LegalPages.jsx'), /ChronoSphère et espace client/)
})
