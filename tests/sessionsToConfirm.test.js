import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSessionsToConfirmEmail, confirmableSince, loadSessionsToConfirm, sendSessionsToConfirmReminder } from '../lib/rdvSessionsToConfirm.js'
import { sendReviewRequests } from '../lib/rdvReviewRequests.js'
import { setSessionOutcome } from '../src/lib/sessionOutcome.js'

const PROD = { VERCEL_ENV: 'production', BOOKING_NOTIFICATION_EMAIL: 'praticien@exemple.test' }
const MORNING = new Date('2026-12-10T07:20:00Z')
const row = (id, starts, extra = {}) => ({
  id, practitioner_id: 'p1', service_id: 's1', status: 'confirmed', booking_source: 'mediumia', session_outcome: 'pending',
  review_request_sent_at: null, customer_first_name: 'Claire', customer_last_name: 'M.', customer_email: 'client@exemple.test',
  starts_at: starts, ends_at: new Date(Date.parse(starts) + 3_600_000).toISOString(), ...extra,
})

// Base simulée : chaque filtre est réellement appliqué.
function db(bookings) {
  const tables = { bookings, booking_services: [{ id: 's1', title: 'Guidance — Visio' }], booking_practitioners: [{ id: 'p1', slug: 'sebastien-seguin' }] }
  return { from(name) {
    let rows = tables[name]
    const keep = (f) => { rows = rows.filter(f); return q }
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => keep((r) => r[k] === v), is: (k, v) => keep((r) => r[k] === v), in: (k, v) => keep((r) => v.includes(r[k])),
      gte: (k, v) => keep((r) => Date.parse(r[k]) >= Date.parse(v)), lte: (k, v) => keep((r) => Date.parse(r[k]) <= Date.parse(v)),
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok, ko) => Promise.resolve({ data: rows, error: null }).then(ok, ko),
    }
    return q
  } }
}

test('à confirmer : seulement les séances terminées, sans réponse, encore dans les temps', async () => {
  const list = await loadSessionsToConfirm(db([
    row('hier', '2026-12-09T09:00:00Z'),
    row('faite', '2026-12-09T10:00:00Z', { session_outcome: 'completed' }),
    row('deplacer', '2026-12-09T11:00:00Z', { session_outcome: 'to_reschedule' }),
    row('absent', '2026-12-09T12:00:00Z', { status: 'no_show' }),
    row('annule', '2026-12-09T12:30:00Z', { status: 'cancelled' }),
    row('google', '2026-12-09T13:00:00Z', { booking_source: 'google' }),
    row('demandee', '2026-12-09T14:00:00Z', { review_request_sent_at: '2026-12-10T07:00:00Z' }),
    row('avenir', '2026-12-10T09:00:00Z'),
    row('en-cours', '2026-12-10T07:00:00Z'),
    row('trop-tard', '2026-12-06T09:00:00Z'),
    row('autre', '2026-12-09T09:00:00Z', { practitioner_id: 'p2' }),
  ]), 'p1', MORNING)
  assert.deepEqual(list.map((r) => r.id), ['hier'])
  assert.deepEqual(Object.keys(list[0]), ['id', 'starts_at', 'ends_at', 'name', 'service_title'], 'ni e-mail ni téléphone')
})

test('toute séance proposée reçoit encore sa demande d’avis au matin suivant', () => {
  for (const iso of ['2026-12-10T00:30:00Z', '2026-12-10T06:59:00Z', '2026-12-10T07:00:00Z', '2026-12-10T12:00:00Z', '2026-12-10T23:30:00Z']) {
    const now = new Date(iso)
    const oldest = confirmableSince(now).getTime()
    const next = new Date(now); next.setUTCHours(7, 59, 0, 0)
    if (now.getUTCHours() >= 7) next.setUTCDate(next.getUTCDate() + 1)
    assert.ok(next > now)
    assert.ok(next.getTime() - oldest <= 4 * 86_400_000, iso)
  }
})

test('e-mail du matin : une fois par jour, au praticien seulement, rien s’il ne reste rien', async () => {
  const sent = []
  const send = async (m) => { sent.push(m); return { status: 'sent' } }
  const two = [row('a', '2026-12-08T09:00:00Z'), row('b', '2026-12-09T09:00:00Z', { customer_first_name: '<b>Zoé' })]
  assert.deepEqual(await sendSessionsToConfirmReminder(db(two), MORNING, send, PROD), { status: 'sent', count: 2 })
  assert.equal(sent[0].to, 'praticien@exemple.test')
  assert.equal(sent[0].subject, '2 séances à confirmer')
  assert.equal(sent[0].idempotencyKey, 'rdv-sessions-to-confirm/2026-12-10')
  assert.match(sent[0].html, /&lt;b&gt;Zoé/)
  assert.doesNotMatch(sent[0].html + sent[0].text, /—|client@exemple/)
  assert.deepEqual(await sendSessionsToConfirmReminder(db([]), MORNING, send, PROD), { status: 'none', count: 0 })
  assert.deepEqual(await sendSessionsToConfirmReminder(db(two), MORNING, send, { ...PROD, VERCEL_ENV: 'preview' }), { status: 'not_configured' })
  assert.equal(sent.length, 1)
  assert.equal(buildSessionsToConfirmEmail([row('a', '2026-12-08T09:00:00Z')]).subject, 'Une séance à confirmer')
})

test('l’e-mail au praticien ne déclenche aucune demande d’avis : sans confirmation, le client ne reçoit rien', async () => {
  const sent = []
  const out = await sendReviewRequests(db([row('a', '2026-12-09T09:00:00Z')]), MORNING, async (m) => { sent.push(m); return { status: 'sent' } })
  assert.deepEqual([out.sent, sent.length], [0, 0])
  const cron = readFileSync(new URL('../lib/rdvBalanceCronHandler.js', import.meta.url), 'utf8')
  assert.ok(cron.indexOf('sendReviewRequests(supabase)') < cron.indexOf('sendSessionsToConfirmReminder(supabase)'), 'les demandes partent avant le rappel')
})

function api(booking, answer = {}) {
  const calls = []
  return { calls, fetchImpl: async (url, init = {}) => {
    if (init.method !== 'POST') return { ok: true, json: async () => ({ booking }) }
    const body = JSON.parse(init.body); calls.push(body)
    return { ok: true, json: async () => ({ ok: true, outcome: body.outcome, ...answer }) }
  } }
}
const asked = row('a', '2026-12-09T09:00:00Z')
const call = (a, outcome = 'completed') => setSessionOutcome({ row: asked, outcome, practitionerId: 'p1', token: 't', fetchImpl: a.fetchImpl, now: MORNING.getTime() })
const fresh = { ...asked, updated_at: '2026-12-09T08:00:00.123456+00:00' }

test('un geste : relecture, puis écriture avec la version exacte du rendez-vous', async () => {
  const a = api(fresh)
  await call(a)
  assert.deepEqual(a.calls, [{ op: 'session_outcome', booking_id: 'a', outcome: 'completed', expected_updated_at: fresh.updated_at }])
  const undo = api({ ...fresh, session_outcome: 'completed' })
  await call(undo, 'pending')
  assert.equal(undo.calls[0].outcome, 'pending')
  const already = api({ ...fresh, session_outcome: 'completed' })
  await call(already)
  assert.equal(already.calls.length, 0)
})

test('rendez-vous déplacé, annulé, à venir ou à reprogrammer : rien n’est écrit', async () => {
  for (const patch of [{ starts_at: '2026-12-15T09:00:00Z' }, { status: 'no_show' }, { ends_at: '2026-12-10T09:00:00Z' }, { session_outcome: 'to_reschedule' }, { updated_at: null }]) {
    const a = api({ ...fresh, ...patch })
    await assert.rejects(call(a), /booking_changed/)
    assert.equal(a.calls.length, 0)
  }
  await assert.rejects(call(api(fresh, { ok: false })), /write_failed/)
})
