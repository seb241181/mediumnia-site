import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { bankSettleInfo, settlePastBankRequest } from '../lib/rdvBankSettle.js'
import { receivedDateToIso } from '../lib/rdvBankBooking.js'

const REQ = '11111111-1111-4111-8111-111111111111', NOW = new Date('2026-12-28T16:00:00Z')
const make = () => {
  const db = { entries: [], closed: 0, failAt: null, row: { id: REQ, status: 'pending', created_at: '2026-12-04T06:53:00Z', transfer_reference: 'MDIA-1',
    hold: { id: 'h', practitioner_id: 'p', service_id: 's', starts_at: '2026-12-15T10:00:00Z', customer_first_name: 'Mireille', customer_last_name: 'Exemple', customer_email: 'm@exemple.test', practitioner: { owner_id: 'u' } } } }
  const rx = value => new RegExp('^' + value.replace(/\\(.)|%|[.*+?^${}()|[\]]/g, (m, c) => m === '%' ? '.*' : c || '\\' + m) + '$', 'i')
  db.supabase = { from(table) {
    let rows = table === 'rdv_financial_entries' ? [...db.entries] : [db.row]
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: rows[0], error: null }),
      like: (k, v) => { rows = rows.filter(r => rx(v).test(r[k] || '')); return q }, ilike: (k, v) => { rows = rows.filter(r => rx(v).test(r[k] || '')); return q },
      gte: (k, v) => { rows = rows.filter(r => r[k] >= v); return q }, then: (ok, ko) => Promise.resolve({ data: rows, error: null }).then(ok, ko) }
    return q
  } }
  db.pay = async ({ body }) => {
    const ref = 'manual:' + body.client_request_id
    if (db.entries.some(e => e.external_payment_ref === ref)) return { status: 200, body: { ok: true, already_recorded: true } }
    if (db.failAt === db.entries.length) return { status: 500, body: { error: 'finance_insert_error' } }
    db.entries.push({ id: ref, external_payment_ref: ref, ...body }); return { status: 201, body: { ok: true, cheque_tracking: body.payment_method === 'check' ? 'tracked' : undefined } }
  }
  db.go = (extra = {}, userId = 'u') => settlePastBankRequest({ supabase: db.supabase, userId, now: NOW, toInstant: receivedDateToIso, pay: db.pay,
    close: async () => { db.closed++; db.row.status = 'cancelled'; return { status: 200, body: {} } },
    input: { request_id: REQ, session_local: '2026-12-15T11:00', lines: [{ method: 'transfer', amount_cents: 2000, date: '2026-12-06' }, { method: 'check', amount_cents: 6000, date: '2026-12-20' }], ...extra } })
  return db
}

test('séance faite : virement et chèque notés, puis la demande est fermée', async () => {
  const db = make(), r = await db.go()
  assert.equal(r.status, 200); assert.equal(db.closed, 1)
  assert.deepEqual(db.entries.map(e => [e.payment_method, e.gross_cents, e.service_id, e.customer_name]), [['transfer', 2000, 's', 'Mireille Exemple'], ['check', 6000, 's', 'Mireille Exemple']])
  assert.equal(db.entries[0].appointment_starts_at, '2026-12-15T10:00:00.000Z')
  assert.equal(db.entries[1].occurred_at, '2026-12-20T11:00:00.000Z')
  assert.ok(db.entries[1].cheque && !db.entries[0].cheque)
  assert.ok(db.entries.every(e => e.client_request_id.length <= 120))
  // Deuxième appui : rien en plus.
  assert.equal((await db.go()).body.idempotent, true); assert.equal(db.entries.length, 2)
})

test('coupure au milieu : la reprise ne compte jamais deux fois', async () => {
  const db = make(); db.failAt = 1
  assert.equal((await db.go()).status, 500); assert.equal(db.entries.length, 1); assert.equal(db.closed, 0)
  db.failAt = null
  const changed = await db.go({ lines: [{ method: 'transfer', amount_cents: 2500, date: '2026-12-06' }] })
  assert.equal(changed.body.error, 'settle_already_started')
  assert.equal((await db.go()).status, 200); assert.equal(db.entries.length, 2); assert.equal(db.closed, 1)
})

test('règlement déjà noté pour cette personne : prévenu avant, jamais compté en silence', async () => {
  const db = make()
  db.entries.push({ id: 'x', external_payment_ref: 'manual:autre', customer_name: 'EXEMPLE Mireille', occurred_at: '2026-12-20T11:00:00.000Z', gross_cents: 6000, payment_method: 'check' })
  const r = await db.go()
  assert.equal(r.status, 409); assert.equal(r.body.forceable, true); assert.equal(r.body.entries.length, 1); assert.equal(db.entries.length, 1)
  assert.equal((await db.go({ force: true })).status, 200); assert.equal(db.entries.length, 3)
})

test('formulaire : les règlements déjà comptés sont repris, ceux d’un autre rendez-vous seulement montrés', async () => {
  const db = make()
  db.entries.push({ id: 'pp', external_payment_ref: 'paypal:1', customer_email: 'M@exemple.test', occurred_at: '2026-12-04T10:00:00Z', gross_cents: 2000, payment_method: 'paypal', booking_id: null, appointment_starts_at: '2026-12-15T10:00:00+00:00' },
    { id: 'autre', external_payment_ref: 'paypal:2', customer_email: 'm@exemple.test', occurred_at: '2026-12-10T10:00:00Z', gross_cents: 7000, payment_method: 'paypal', booking_id: 'b', appointment_starts_at: '2027-01-08T10:00:00+00:00' },
    { id: 'vieux', external_payment_ref: 'paypal:3', customer_email: 'm@exemple.test', occurred_at: '2026-10-10T10:00:00Z', gross_cents: 7000, payment_method: 'paypal' })
  const info = await bankSettleInfo({ supabase: db.supabase, userId: 'u', input: { request_id: REQ } })
  assert.deepEqual(info.body.entries.map(e => [e.id, e.other_appointment]), [['pp', null], ['autre', '2027-01-08T10:00:00+00:00']])
  assert.equal((await bankSettleInfo({ supabase: db.supabase, userId: 'autre', input: { request_id: REQ } })).status, 403)
  const lines = [{ method: 'check', amount_cents: 6000, date: '2026-12-20' }]
  // Un règlement arrivé après l'ouverture du formulaire bloque encore.
  assert.equal((await db.go({ lines, seen: ['pp'] })).status, 409); assert.equal(db.entries.length, 3)
  assert.equal((await db.go({ lines, seen: ['pp', 'autre'] })).status, 200); assert.equal(db.entries.length, 4)
})

test('refus avant toute écriture', async () => {
  const line = { method: 'check', amount_cents: 6000, date: '2026-12-20' }
  for (const [extra, code] of [[{ lines: [] }, 'invalid_lines'], [{ lines: [line, { ...line, amount_cents: 0 }] }, 'invalid_lines'], [{ lines: [{ ...line, date: '2027-01-02' }] }, 'invalid_lines'],
    [{ lines: [{ ...line, method: 'paypal' }] }, 'invalid_lines'], [{ session_local: '2027-01-04T08:00' }, 'invalid_session_date'], [{ session_local: '' }, 'invalid_session_date']]) {
    const db = make(); assert.equal((await db.go(extra)).body.error, code); assert.equal(db.entries.length + db.closed, 0)
  }
  const other = make(); assert.equal((await other.go({}, 'autre')).status, 403)
  const future = make(); future.row.hold.starts_at = '2027-01-04T07:00:00Z'; assert.equal((await future.go()).body.error, 'session_not_past')
  const closed = make(); closed.row.status = 'confirmed'; assert.equal((await closed.go()).body.error, 'request_not_pending')
  assert.equal(other.entries.length + future.entries.length + closed.entries.length, 0)
})

test('écran : une date passée propose de noter ou de fermer, plus de confirmer', () => {
  const ui = readFileSync(new URL('../src/components/rdv/BankTransferAdminPanel.jsx', import.meta.url), 'utf8')
  assert.match(ui, /isPast\(row\)&&<BankRequestSettle/)
  assert.match(ui, /row\.status==='pending'&&!isPast\(row\)&&<div/)
  const api = readFileSync(new URL('../lib/rdvBankBooking.js', import.meta.url), 'utf8')
  assert.match(api, /input\.op==='settle'/)
})
