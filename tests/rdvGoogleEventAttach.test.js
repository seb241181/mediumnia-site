import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { attachGoogleEvent, listAttachableGoogleEvents } from '../lib/rdvGoogleEventAttach.js'

const USER = '55555555-5555-4555-8555-555555555555'
const BOOK = '44444444-4444-4444-8444-444444444444'
const PRACT = '33333333-3333-4333-8333-333333333333'
const booking = { id: BOOK, practitioner_id: PRACT, starts_at: '2027-03-10T13:00:00.000Z', ends_at: '2027-03-10T14:00:00.000Z', updated_at: 'v1', status: 'confirmed', booking_source: 'manual', google_event_id: null }
const ev = (id, s, e, extra = {}) => ({ id, summary: 'Consultation Ada', start: { dateTime: s }, end: { dateTime: e }, ...extra })
const exact = ev('abc12345', '2027-03-10T14:00:00+01:00', '2027-03-10T15:00:00+01:00')

function fakeDb({ row = booking, prior = null, linked = [], rpc } = {}) {
  const calls = { rpc: [] }
  return {
    calls,
    rpc: async (name, args) => { calls.rpc.push([name, args]); return rpc ? rpc(args) : { data: { ok: true, booking_id: BOOK, google_event_id: args.p_google_event_id }, error: null } },
    from(table) {
      const q = { select() { return q }, eq() { return q },
        in() { return Promise.resolve({ data: linked.map(id => ({ google_event_id: id })), error: null }) },
        async maybeSingle() { return { data: table === 'bookings' ? row : prior, error: null } } }
      return q
    },
  }
}
const input = (extra = {}) => ({ booking_id: BOOK, expected_updated_at: 'v1', google_event_id: 'abc12345', idempotency_key: 'agenda.attach:abcdef12', ...extra })
const list = (events, status = 'ready') => async () => ({ status, events })

test('rattache un événement au même horaire, sans jamais écrire dans Google', async () => {
  const db = fakeDb(); const calls = []
  const r = await attachGoogleEvent({ supabase: db, userId: USER, input: input(), list: async (a) => { calls.push(a); return { status: 'ready', events: [exact] } } })
  assert.equal(r.status, 200)
  assert.equal(db.calls.rpc[0][0], 'rdv_admin_attach_google_event')
  assert.equal(db.calls.rpc[0][1].p_forced_time_mismatch, false)
  const src = readFileSync(new URL('../lib/rdvGoogleEventAttach.js', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /method:\s*'(PATCH|PUT|POST|DELETE)'/)
})

test('horaire différent : refus forçable, puis rattachement forcé', async () => {
  const shifted = ev('abc12345', '2027-03-10T14:30:00+01:00', '2027-03-10T15:30:00+01:00')
  const db = fakeDb()
  const r1 = await attachGoogleEvent({ supabase: db, userId: USER, input: input(), list: list([shifted]) })
  assert.equal(r1.status, 409); assert.equal(r1.body.forceable, true); assert.equal(db.calls.rpc.length, 0)
  const r2 = await attachGoogleEvent({ supabase: db, userId: USER, input: input({ force: true }), list: list([shifted]) })
  assert.equal(r2.status, 200); assert.equal(db.calls.rpc[0][1].p_forced_time_mismatch, true)
})

test('refus non forçables : sans chevauchement, journée entière, introuvable, annulé, provisoire virement', async () => {
  const far = ev('abc12345', '2027-03-11T14:00:00+01:00', '2027-03-11T15:00:00+01:00')
  for (const [events, code] of [[[far], 'google_event_not_overlapping'], [[{ id: 'abc12345', start: { date: '2027-03-10' }, end: { date: '2027-03-11' } }], 'google_event_all_day'], [[], 'google_event_not_found'], [[{ ...exact, status: 'cancelled' }], 'google_event_not_found']]) {
    const r = await attachGoogleEvent({ supabase: fakeDb(), userId: USER, input: input({ force: true }), list: list(events) })
    assert.equal(r.body.error, code)
  }
  const p = await attachGoogleEvent({ supabase: fakeDb(), userId: USER, input: input({ google_event_id: 'mdiabk1234567' }), list: list([]) })
  assert.equal(p.status, 409); assert.equal(p.body.error, 'provisional_event_not_attachable')
})

test('rendez-vous d’un autre propriétaire : aucune lecture Google', async () => {
  let read = false
  const r = await attachGoogleEvent({ supabase: fakeDb({ row: null }), userId: USER, input: input(), list: async () => { read = true; return { status: 'ready', events: [] } } })
  assert.equal(r.status, 404); assert.equal(read, false)
})

test('conflits en base renvoyés en 409', async () => {
  for (const code of ['google_event_already_linked', 'booking_already_linked', 'booking_changed', 'google_sync_pending']) {
    const r = await attachGoogleEvent({ supabase: fakeDb({ rpc: () => ({ data: { ok: false, error: code }, error: null }) }), userId: USER, input: input(), list: list([exact]) })
    assert.equal(r.status, 409); assert.equal(r.body.error, code)
  }
})

test('rejeu de la même clé : pas de relecture Google', async () => {
  let read = false
  const r = await attachGoogleEvent({ supabase: fakeDb({ prior: { booking_id: BOOK } }), userId: USER, input: input(), list: async () => { read = true; return { status: 'unavailable', events: [] } } })
  assert.equal(r.status, 200); assert.equal(read, false)
})

test('liste des candidats : exclut les liés, provisoires et annulés, met l’horaire exact en premier', async () => {
  const other = ev('zzz99999', '2027-03-10T14:30:00+01:00', '2027-03-10T15:30:00+01:00')
  const events = [other, exact, ev('linked001', '2027-03-10T14:00:00+01:00', '2027-03-10T15:00:00+01:00'), ev('mdiabk00001', '2027-03-10T14:00:00+01:00', '2027-03-10T15:00:00+01:00'), { ...ev('gone00001', '2027-03-10T14:00:00+01:00', '2027-03-10T15:00:00+01:00'), status: 'cancelled' }]
  const r = await listAttachableGoogleEvents({ supabase: fakeDb({ linked: ['linked001'] }), userId: USER, input: { booking_id: BOOK }, list: list(events) })
  assert.equal(r.status, 200)
  assert.deepEqual(r.body.candidates.map(c => [c.id, c.exact]), [['abc12345', true], ['zzz99999', false]])
})

test('migration : garde-fous en base et droits service_role uniquement', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261219100000_attach_google_event.sql', import.meta.url), 'utf8')
  for (const s of ['google_event_already_linked', 'booking_already_linked', 'booking_changed', 'provisional_event_not_attachable', "like 'mdiabk%'", 'google_sync_pending', 'idempotency_conflict', 'pg_advisory_xact_lock']) assert.ok(sql.includes(s), s)
  assert.match(sql, /to service_role;/)
  const api = readFileSync(new URL('../api/rdv-admin.js', import.meta.url), 'utf8')
  assert.match(api, /op === 'attach_google'\) result = await attachGoogleEvent/)
})
