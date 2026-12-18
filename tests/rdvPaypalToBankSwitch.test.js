import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { __bankSecretariatTest } from '../lib/rdvBankBooking.js'

const { resendBankRib } = __bankSecretariatTest
const USER = '55555555-5555-4555-8555-555555555555'
const REQ = '11111111-1111-4111-8111-111111111111'
const now = new Date('2026-12-18T10:00:00Z')
const row = (extra = {}) => ({ id: REQ, status: 'pending', transfer_reference: 'MDIA-ABC', amount_cents: 2000, rib_resent_at: null, rib_resend_count: 0,
  hold: { practitioner_id: 'p1', service_id: 's1', starts_at: '2027-01-05T10:00:00Z', expires_at: '9999-12-31T00:00:00Z', customer_first_name: 'Jo', customer_email: 'jo@example.invalid' }, ...extra })

function db({ request, owner = true, claimOk = true }) {
  const updates = []
  return {
    updates,
    from(table) {
      const q = { upd: null, select() { return q }, eq() { return q },
        update(v) { q.upd = v; updates.push(v); return q },
        async maybeSingle() {
          if (table === 'booking_practitioners') return { data: owner ? { id: 'p1' } : null, error: null }
          if (table === 'booking_services') return { data: { title: 'Guidance' }, error: null }
          if (q.upd) return { data: claimOk ? { id: REQ } : null, error: null }
          return { data: request, error: null }
        } }
      return q
    },
  }
}

const withBank = async (fn) => {
  const prev = { ...process.env }
  Object.assign(process.env, { BOOKING_BANK_HOLDER: 'MediumIA', BOOKING_BANK_IBAN: 'FR7630006000011234567890189', SUPABASE_URL: 'https://wnbwhnqiulsdjcvkuwos.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test' })
  try { return await fn() } finally { for (const k of Object.keys(process.env)) if (!(k in prev)) delete process.env[k]; Object.assign(process.env, prev) }
}

test('renvoi du RIB : un e-mail avec la même référence, compteur réservé avant l’envoi', async () => withBank(async () => {
  const sent = []
  const d = db({ request: row() })
  const r = await resendBankRib({ supabase: d, userId: USER, input: { request_id: REQ }, now, send: async m => { sent.push(m); return { status: 'sent' } } })
  assert.equal(r.status, 200); assert.equal(sent.length, 1)
  assert.match(sent[0].text, /MDIA-ABC/); assert.match(sent[0].text, /FR7630006000011234567890189/)
  assert.equal(sent[0].idempotencyKey, `bank-rib-resend/${REQ}/1`)
  assert.equal(d.updates[0].rib_resend_count, 1)
}))

test('renvoi refusé : trop tôt, demande close ou expirée, autre propriétaire, double clic', async () => withBank(async () => {
  const send = async () => { throw new Error('ne doit pas envoyer') }
  const recent = await resendBankRib({ supabase: db({ request: row({ rib_resent_at: '2026-12-18T09:55:00Z', rib_resend_count: 1 }) }), userId: USER, input: { request_id: REQ }, now, send })
  assert.equal(recent.status, 429)
  assert.equal((await resendBankRib({ supabase: db({ request: row({ status: 'confirmed' }) }), userId: USER, input: { request_id: REQ }, now, send })).status, 409)
  assert.equal((await resendBankRib({ supabase: db({ request: row({ hold: { ...row().hold, expires_at: '2026-12-17T00:00:00Z' } }) }), userId: USER, input: { request_id: REQ }, now, send })).status, 409)
  assert.equal((await resendBankRib({ supabase: db({ request: row(), owner: false }), userId: USER, input: { request_id: REQ }, now, send })).status, 403)
  assert.equal((await resendBankRib({ supabase: db({ request: row(), claimOk: false }), userId: USER, input: { request_id: REQ }, now, send })).status, 409)
}))

test('migration : tentative PayPal non encaissée clôturée, encaissement en cours bloquant', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261219130000_paypal_to_bank_switch.sql', import.meta.url), 'utf8')
  assert.match(sql, /last_error_code='switched_to_bank'/)
  assert.match(sql, /'payment_in_progress'/)
  assert.match(sql, /for update nowait/)
  assert.match(sql, /exception when lock_not_available then/)
  assert.match(sql, /p\.paypal_capture_id is null/)
  assert.match(sql, /not exists\(select 1 from public\.rdv_bank_booking_requests r where r\.hold_id=h\.id\)/)
  assert.match(sql, /raise exception 'create_rdv_bank_booking_request: ancre introuvable'/)
  const ui = readFileSync(new URL('../src/components/rdv/BankTransferOption.jsx', import.meta.url), 'utf8')
  assert.match(ui, /payment_in_progress:/)
  const lib = readFileSync(new URL('../lib/rdvBankBooking.js', import.meta.url), 'utf8')
  assert.match(lib, /'payment_in_progress'\]\.includes\(code\)/)
})
