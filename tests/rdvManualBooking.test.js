import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createManualBooking } from '../lib/rdvManualBooking.js'

const PRACT = '33333333-3333-4333-8333-333333333333'
const SERV = '66666666-6666-4666-8666-666666666666'
const USER = '55555555-5555-4555-8555-555555555555'
const BOOK = '44444444-4444-4444-8444-444444444444'
const practitioner = { id: PRACT, slug: 'seb-test', owner_id: USER, buffer_before_min: 0, buffer_after_min: 0, max_per_day: null, min_advance_hours: 0, booking_horizon_days: 400 }
const service = { id: SERV, title: 'Consultation', duration_min: 60 }
const booking = { id: BOOK, practitioner_id: PRACT, status: 'confirmed', starts_at: '2027-03-10T13:00:00.000Z', ends_at: '2027-03-10T14:00:00.000Z', customer_first_name: 'Ada', customer_last_name: 'Test', customer_email: 'ada@example.invalid', google_event_id: null }
const rules = [{ day_of_week: 2, start_time: '09:00:00', end_time: '19:00:00' }]

function fakeDb({ rows = {}, rpc } = {}) {
  const calls = { rpc: [], selects: [] }
  return {
    calls,
    rpc: async (name, args) => { calls.rpc.push([name, args]); return rpc ? rpc(args) : { data: { ok: true, booking_id: BOOK, starts_at: args.p_starts_at }, error: null } },
    from(table) {
      const q = { select() { calls.selects.push(table); return q }, eq() { return q },
        async maybeSingle() { return { data: table in rows ? rows[table] : null, error: null } } }
      return q
    },
  }
}
const base = { booking_practitioners: practitioner, booking_services: service, bookings: booking, rdv_manual_booking_actions: null }
const input = (extra = {}) => ({ practitioner_id: PRACT, service_id: SERV, starts_at_local: '2027-03-10T14:00', first_name: 'Ada', last_name: 'Test', email: 'ada@example.invalid', idempotency_key: 'manual.create:abcdef12', ...extra })
const now = new Date('2026-12-18T10:00:00Z')
const deps = (busy = []) => ({
  loadAvailability: async () => ({ rules, exceptions: [], bookings: [], holds: [], offers: [] }),
  loadBusy: async () => ({ ok: true, busy }),
})

test('crée le rendez-vous, synchronise Google, n’envoie rien', async () => {
  const db = fakeDb({ rows: base }); const synced = []
  const r = await createManualBooking({ supabase: db, userId: USER, input: input(), now, ...deps(), syncBooking: async (a) => { synced.push(a); return { status: 'synced' } } })
  assert.equal(r.status, 200); assert.equal(r.body.google_sync, 'synced')
  assert.equal(db.calls.rpc[0][0], 'rdv_admin_create_manual_booking')
  assert.equal(db.calls.rpc[0][1].p_starts_at, '2027-03-10T13:00:00.000Z')
  assert.match(synced[0].event.description, /saisi par le secrétariat/)
})

test('refuse un praticien d’un autre propriétaire avant toute lecture Google', async () => {
  let googleRead = false
  const db = fakeDb({ rows: { ...base, booking_practitioners: null } })
  const r = await createManualBooking({ supabase: db, userId: USER, input: input(), now, loadAvailability: async () => ({}), loadBusy: async () => { googleRead = true; return { ok: true, busy: [] } } })
  assert.equal(r.status, 403); assert.equal(googleRead, false); assert.equal(db.calls.rpc.length, 0)
})

test('Google occupé : refus forçable, puis création forcée', async () => {
  const busy = [{ start: Date.parse('2027-03-10T13:00:00Z'), end: Date.parse('2027-03-10T14:00:00Z') }]
  const db = fakeDb({ rows: base })
  const r1 = await createManualBooking({ supabase: db, userId: USER, input: input(), now, ...deps(busy), syncBooking: async () => ({ status: 'synced' }) })
  assert.equal(r1.status, 409); assert.equal(r1.body.forceable, true); assert.equal(db.calls.rpc.length, 0)
  const r2 = await createManualBooking({ supabase: db, userId: USER, input: input({ force: true }), now, ...deps(busy), syncBooking: async () => ({ status: 'synced' }) })
  assert.equal(r2.status, 200)
})

test('hors horaires : forçable', async () => {
  const db = fakeDb({ rows: base })
  const r = await createManualBooking({ supabase: db, userId: USER, input: input({ starts_at_local: '2027-03-10T21:00' }), now, ...deps() })
  assert.equal(r.status, 409); assert.equal(r.body.error, 'outside_availability'); assert.equal(r.body.forceable, true)
})

test('conflit en base (paiement en cours, doublon) : 409 non forçable', async () => {
  for (const code of ['payment_busy', 'booking_busy', 'slot_offered', 'duplicate_booking']) {
    const db = fakeDb({ rows: base, rpc: () => ({ data: { ok: false, error: code }, error: null }) })
    const r = await createManualBooking({ supabase: db, userId: USER, input: input({ force: true }), now, ...deps() })
    assert.equal(r.status, 409); assert.equal(r.body.error, code); assert.equal(r.body.forceable, undefined)
  }
})

test('rejeu de la même clé : pas de nouveau contrôle Google', async () => {
  let googleRead = false
  const db = fakeDb({ rows: { ...base, rdv_manual_booking_actions: { booking_id: BOOK } }, rpc: () => ({ data: { ok: true, booking_id: BOOK, idempotent: true }, error: null }) })
  const r = await createManualBooking({ supabase: db, userId: USER, input: input(), now, loadAvailability: async () => ({}), loadBusy: async () => { googleRead = true; return { ok: false } }, syncBooking: async () => ({ status: 'already_synced' }) })
  assert.equal(r.status, 200); assert.equal(r.body.idempotent, true); assert.equal(googleRead, false)
})

test('Google en échec : rendez-vous créé, signalé', async () => {
  const db = fakeDb({ rows: base })
  const r = await createManualBooking({ supabase: db, userId: USER, input: input(), now, ...deps(), syncBooking: async () => ({ status: 'failed' }) })
  assert.equal(r.status, 200); assert.equal(r.body.google_sync, 'failed')
})

test('entrées invalides', async () => {
  const db = fakeDb({ rows: base })
  assert.equal((await createManualBooking({ supabase: db, userId: USER, input: input({ idempotency_key: 'x' }), now, ...deps() })).status, 400)
  assert.equal((await createManualBooking({ supabase: db, userId: USER, input: input({ starts_at_local: '10/03/2027' }), now, ...deps() })).status, 400)
})

test('migration : protections en base et droits service_role uniquement', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261219090000_secretariat_manual_booking.sql', import.meta.url), 'utf8')
  for (const s of ['booking_busy', 'payment_busy', 'slot_offered', 'duplicate_booking', 'idempotency_conflict', "'manual'", 'pg_advisory_xact_lock', "payment_capturing"]) assert.ok(sql.includes(s), s)
  assert.match(sql, /to service_role;/)
  assert.match(sql, /from public, anon, authenticated;/)
})

test('route agenda : op create_manual branchée, aucune nouvelle fonction serverless', () => {
  const api = readFileSync(new URL('../api/rdv-admin.js', import.meta.url), 'utf8')
  assert.match(api, /op === 'create_manual'\) result = await createManualBooking/)
})

test('cycle de vie : rendez-vous manuels déplaçables et annulables, Reservio exclu', () => {
  const ops = readFileSync(new URL('../lib/rdvAgendaOperations.js', import.meta.url), 'utf8')
  assert.match(ops, /EDITABLE_SOURCES = new Set\(\['mediumia', 'manual'\]\)/)
  assert.doesNotMatch(ops, /booking_source !== 'mediumia'/)
  const sql = readFileSync(new URL('../supabase/migrations/20261219091000_manual_booking_lifecycle.sql', import.meta.url), 'utf8')
  assert.match(sql, /rdv_admin_reschedule_booking/)
  assert.match(sql, /lumia_execute_mediumia_booking_cancel/)
  assert.match(sql, /raise exception/)
  const chat = readFileSync(new URL('../lib/lumiaBookingCancelChat.js', import.meta.url), 'utf8')
  assert.match(chat, /\.in\('booking_source', \['mediumia', 'manual'\]\)/)
})
