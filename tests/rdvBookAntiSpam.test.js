/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'

process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://fake.supabase.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test'
const { __checkBookingRateLimitForTests: check } = await import('../api/rdv-book.js')

const SECRET = 'a'.repeat(64)
const req = { headers: { 'x-forwarded-for': '203.0.113.5' } }
function fakeRes() {
  const res = { statusCode: 200, body: null }
  res.status = (c) => { res.statusCode = c; return res }
  res.json = (b) => { res.body = b; return res }
  return res
}
const db = (result) => ({ rpc: async () => result })

// Décision du 10/12/2026 : la limite anti-spam reste, mais une panne de la
// vérification ne bloque jamais une vraie demande.
test('demande gratuite : la limite anti-spam bloque toujours les envois en rafale', async () => {
  process.env.RDV_RATE_LIMIT_SECRET = SECRET
  const res = fakeRes()
  assert.equal(await check(req, res, db({ data: { allowed: false }, error: null })), true)
  assert.equal(res.statusCode, 429)
  assert.equal(await check(req, fakeRes(), db({ data: { allowed: true }, error: null })), false)
})

test('demande gratuite : une panne de la vérification laisse passer la demande', async () => {
  process.env.RDV_RATE_LIMIT_SECRET = SECRET
  const down = fakeRes()
  assert.equal(await check(req, down, db({ data: null, error: { message: 'db down' } })), false)
  assert.equal(down.body, null, 'aucun message d’erreur au client')
  assert.equal(await check(req, fakeRes(), { rpc: async () => { throw new Error('network') } }), false)

  process.env.RDV_RATE_LIMIT_SECRET = ''
  assert.equal(await check(req, fakeRes(), db({ data: { allowed: false }, error: null })), false, 'réglage manquant : demande acceptée')
  process.env.RDV_RATE_LIMIT_SECRET = SECRET
  assert.equal(await check({ headers: {} }, fakeRes(), db({ data: { allowed: false }, error: null })), false, 'adresse illisible : demande acceptée')
})
