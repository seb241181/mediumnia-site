import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordChequeForEntry, listChequeDeposits, updateChequeDeposit, parisToday } from '../lib/rdvChequeDeposits.js'

const USER = '55555555-5555-4555-8555-555555555555'
const PRACT = '33333333-3333-4333-8333-333333333333'
const CHQ = '77777777-7777-4777-8777-777777777777'
const now = new Date('2026-12-18T10:00:00Z')

function fakeDb({ owner = true, row = null, rows = [], updateResult } = {}) {
  const calls = { upserts: [], updates: [] }
  return {
    calls,
    from(table) {
      const q = {
        _filters: [],
        select() { return q }, eq(k, v) { q._filters.push([k, v]); return q }, in() { return q }, gte() { return q }, order() { return q }, limit() { return Promise.resolve({ data: rows, error: null }) },
        range(a, b) { const src = table === 'rdv_cheque_deposits' && !q._entriesOnly ? rows : []; return Promise.resolve({ data: src.slice(a, b + 1), error: null }) },
        upsert(v, opts) { calls.upserts.push([v, opts]); return Promise.resolve({ error: null }) },
        update(v) { calls.updates.push({ v, filters: q._filters }); q._updating = true; return q },
        async maybeSingle() {
          if (table === 'booking_practitioners') return { data: owner ? { id: PRACT } : null, error: null }
          if (q._updating) return updateResult ?? { data: { id: CHQ, status: 'deposited', updated_at: 'v2' }, error: null }
          return { data: row, error: null }
        },
      }
      return q
    },
  }
}

test('un encaissement par chèque crée un seul suivi, sans toucher à l’écriture', async () => {
  const db = fakeDb()
  const r = await recordChequeForEntry({ supabase: db, practitionerId: PRACT, entry: { id: 'e1', booking_id: null, payment_method: 'check', gross_cents: 8000, occurred_at: '2026-12-18T09:00:00Z' }, cheque: { number: '0012345', bank: 'CA', deposit_planned_on: '2027-01-05' } })
  assert.equal(r.status, 'recorded')
  const [row, opts] = db.calls.upserts[0]
  assert.equal(row.financial_entry_id, 'e1'); assert.equal(row.amount_cents, 8000)
  assert.equal(row.received_on, '2026-12-18'); assert.equal(row.deposit_planned_on, '2027-01-05')
  assert.deepEqual(opts, { onConflict: 'financial_entry_id', ignoreDuplicates: true })
})

test('autres moyens de paiement : aucun suivi ; date prévue antérieure ignorée', async () => {
  const db = fakeDb()
  assert.equal((await recordChequeForEntry({ supabase: db, practitionerId: PRACT, entry: { id: 'e1', payment_method: 'cash', gross_cents: 1 } })).status, 'skipped')
  await recordChequeForEntry({ supabase: db, practitionerId: PRACT, entry: { id: 'e2', payment_method: 'check', gross_cents: 100, occurred_at: '2026-12-18T09:00:00Z' }, cheque: { deposit_planned_on: '2026-12-01' } })
  assert.equal(db.calls.upserts[0][0].deposit_planned_on, null)
})

test('liste : à remettre maintenant, totaux, accès refusé', { skip: false }, async () => {
  const rows = [
    { id: 'a', amount_cents: 8000, status: 'pending', received_on: '2026-12-10', deposit_planned_on: '2026-12-15', entry: { customer_name: 'Claire Exemple', appointment_starts_at: null } },
    { id: 'b', amount_cents: 2000, status: 'pending', received_on: '2026-12-10', deposit_planned_on: '2027-01-10' },
    { id: 'c', amount_cents: 5000, status: 'bounced', received_on: '2026-12-01', bounced_on: '2026-12-05' },
  ]
  const r = await listChequeDeposits({ supabase: fakeDb({ rows }), userId: USER, query: { practitioner_id: PRACT }, now })
  assert.equal(r.status, 200)
  assert.deepEqual(r.body.totals, { pending_count: 2, pending_cents: 10000, due_count: 1, bounced_count: 1, untracked_count: 0 })
  assert.equal(r.body.cheques[0].customer_name, 'Claire Exemple', 'nom du client du règlement affiché')
  assert.equal('entry' in r.body.cheques[0], false)
  assert.equal((await listChequeDeposits({ supabase: fakeDb({ owner: false }), userId: USER, query: { practitioner_id: PRACT }, now })).status, 403)
})

const base = { practitioner_id: PRACT, id: CHQ, expected_updated_at: 'v1' }
const pending = { id: CHQ, status: 'pending', received_on: '2026-12-10', updated_at: 'v1' }

test('remise en banque : mise à jour conditionnelle à la version', async () => {
  const db = fakeDb({ row: pending })
  const r = await updateChequeDeposit({ supabase: db, userId: USER, input: { ...base, op: 'deposit', date: '2026-12-17' }, now })
  assert.equal(r.status, 200)
  assert.equal(db.calls.updates[0].v.status, 'deposited'); assert.equal(db.calls.updates[0].v.deposited_on, '2026-12-17')
  assert.ok(db.calls.updates[0].filters.some(([k, v]) => k === 'updated_at' && v === 'v1'))
})

test('refus : version périmée, date future, avant réception, déjà remis, concurrence', async () => {
  assert.equal((await updateChequeDeposit({ supabase: fakeDb({ row: pending }), userId: USER, input: { ...base, expected_updated_at: 'old', op: 'deposit' }, now })).body.error, 'cheque_changed')
  assert.equal((await updateChequeDeposit({ supabase: fakeDb({ row: pending }), userId: USER, input: { ...base, op: 'deposit', date: '2026-12-25' }, now })).body.error, 'date_in_future')
  assert.equal((await updateChequeDeposit({ supabase: fakeDb({ row: pending }), userId: USER, input: { ...base, op: 'deposit', date: '2026-12-01' }, now })).body.error, 'invalid_date')
  assert.equal((await updateChequeDeposit({ supabase: fakeDb({ row: { ...pending, status: 'deposited' } }), userId: USER, input: { ...base, op: 'deposit' }, now })).body.error, 'cheque_not_pending')
  assert.equal((await updateChequeDeposit({ supabase: fakeDb({ row: pending, updateResult: { data: null, error: null } }), userId: USER, input: { ...base, op: 'deposit' }, now })).body.error, 'cheque_changed')
  assert.equal((await updateChequeDeposit({ supabase: fakeDb({ owner: false, row: pending }), userId: USER, input: { ...base, op: 'deposit' }, now })).status, 403)
})

test('planifier une date future est permis ; impayé efface la remise', async () => {
  const db = fakeDb({ row: pending })
  assert.equal((await updateChequeDeposit({ supabase: db, userId: USER, input: { ...base, op: 'plan', date: '2027-02-01' }, now })).status, 200)
  const db2 = fakeDb({ row: { ...pending, status: 'deposited' } })
  await updateChequeDeposit({ supabase: db2, userId: USER, input: { ...base, op: 'bounce' }, now })
  assert.deepEqual([db2.calls.updates[0].v.status, db2.calls.updates[0].v.deposited_on, db2.calls.updates[0].v.bounced_on], ['bounced', null, parisToday(now)])
})

test('le suivi ne crée ni ne modifie aucune écriture comptable', () => {
  const src = readFileSync(new URL('../lib/rdvChequeDeposits.js', import.meta.url), 'utf8')
  // Lecture seule des écritures (chèques sans suivi) : jamais d'écriture.
  assert.doesNotMatch(src, /\.(insert|upsert|update|delete)\([^)]*\)[^;]*rdv_financial_entries/)
  assert.doesNotMatch(src, /rdv_financial_entries'\)\s*\.(insert|update|upsert|delete)/)
  const sql = readFileSync(new URL('../supabase/migrations/20261219110000_cheque_deposits.sql', import.meta.url), 'utf8')
  assert.match(sql, /financial_entry_id uuid not null unique/)
  assert.match(sql, /revoke all on public\.rdv_cheque_deposits from public, anon, authenticated/)
  const pay = readFileSync(new URL('../lib/rdvManualPaymentsAdmin.js', import.meta.url), 'utf8')
  assert.equal((pay.match(/recordChequeForEntry\(/g) || []).length, 3, 'nouvel encaissement + 2 rejeux')
})

test('liste paginée : plus de 500 chèques comptés en entier ; chèques sans suivi signalés', async () => {
  const deposits = Array.from({ length: 1500 }, (_, i) => ({ id: `d${i}`, financial_entry_id: `e${i}`, amount_cents: 100, status: 'pending', received_on: '2026-12-10', deposit_planned_on: '2027-01-10' }))
  const entries = [...deposits.map(d => ({ id: d.financial_entry_id, gross_cents: 100 })), { id: 'lost', gross_cents: 4200, customer_name: 'Ada' }]
  const supabase = {
    from(table) {
      const q = { select() { return q }, eq() { return q }, in() { return q }, gte() { return q }, order() { return q },
        range(a, b) { const src = table === 'rdv_financial_entries' ? entries : deposits; return Promise.resolve({ data: src.slice(a, b + 1), error: null }) },
        maybeSingle() { return Promise.resolve({ data: { id: PRACT }, error: null }) } }
      return q
    },
  }
  const r = await listChequeDeposits({ supabase, userId: USER, query: { practitioner_id: PRACT }, now })
  assert.equal(r.status, 200)
  assert.equal(r.body.totals.pending_count, 1500)
  assert.equal(r.body.totals.pending_cents, 150000)
  assert.deepEqual(r.body.untracked.map(u => u.financial_entry_id), ['lost'])
})
