import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fetchNextSlots, nextSlotRanges, slotLabel } from '../src/lib/rdvNextSlots.js'
import { joinSiteWaitlist, requestCategory } from '../lib/rdvSecretariat.js'
import { buildSecretariat } from '../lib/rdvSecretariatToday.js'

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const KEY = '11111111-1111-4111-8111-111111111111'
const service = { id: 'svc-1', modality: ['video'] }
const live = (next) => new Response(JSON.stringify({ mode: 'live', days: {}, next }), { status: 200 })

test('prochains créneaux : de demain à la fin de l’horizon, trois périodes au plus', () => {
  const today = new Date(2026, 11, 26)
  assert.deepEqual(nextSlotRanges(today, 365).map(r => [r.from, r.days]), [['2026-12-27', 31], ['2027-01-27', 31], ['2027-02-27', 31]])
  assert.deepEqual(nextSlotRanges(today, 10), [{ from: '2026-12-27', days: 10 }])
  assert.deepEqual(nextSlotRanges(today, 32).map(r => r.days), [31, 1])
  assert.deepEqual(nextSlotRanges(today, 0), [])
})

test('prochains créneaux : une seule requête si elle suffit, sinon la période suivante complète', async () => {
  const urls = []
  const answers = [[{ date: '2027-01-20', time: '09:30' }], [{ date: '2027-01-28', time: '11:00' }, { date: '2027-01-29', time: '09:30' }]]
  const fetchImpl = async (url) => { urls.push(new URL(url, 'https://x.test')); return live(answers.shift()) }
  const base = { practitionerSlug: 'p', serviceSlug: 's', horizonDays: 365, today: new Date(2026, 11, 26) }
  const slots = await fetchNextSlots({ ...base, fetchImpl })
  assert.deepEqual(slots.map(s => s.date), ['2027-01-20', '2027-01-28', '2027-01-29'])
  assert.deepEqual(urls.map(u => u.searchParams.get('next')), ['3', '2'])

  let calls = 0
  await fetchNextSlots({ ...base, fetchImpl: async () => { calls += 1; return live([1, 2, 3].map(d => ({ date: `2027-01-0${d}`, time: '09:30' }))) } })
  assert.equal(calls, 1)
})

test('prochains créneaux : agenda en panne ou ancien serveur, on laisse le calendrier', async () => {
  const base = { practitionerSlug: 'p', serviceSlug: 's', horizonDays: 60 }
  assert.deepEqual(await fetchNextSlots({ ...base, fetchImpl: async () => new Response(JSON.stringify({ mode: 'error', slots: [] })) }), [])
  assert.deepEqual(await fetchNextSlots({ ...base, fetchImpl: async () => new Response(JSON.stringify({ mode: 'live', days: {} })) }), [])
  assert.deepEqual(await fetchNextSlots({ ...base, fetchImpl: async () => new Response('{}', { status: 500 }) }), [])
  assert.deepEqual(slotLabel({ date: '2026-12-28', time: '09:30' }), { day: 'lundi 28 décembre', hour: '9 h 30' })
})

// Base simulée : lignes en mémoire, mêmes appels que le client Supabase.
function fakeDb(rows = [], { failInsert = null } = {}) {
  const writes = []
  return {
    rows, writes,
    from(table) {
      writes.push(table)
      const filters = []
      const match = () => rows.filter(row => filters.every(([k, v]) => row[k] === v))
      const query = {
        select: () => query,
        eq(k, v) { filters.push([k, v]); return query },
        limit: async () => ({ data: match(), error: null }),
        update(values) { query.values = values; return query },
        then(resolve) { for (const row of match()) Object.assign(row, query.values); resolve({ error: null }) },
        async insert(row) {
          if (failInsert) return { error: { code: failInsert } }
          rows.push({ id: `r${rows.length + 1}`, ...row }); return { error: null }
        },
      }
      return query
    },
  }
}
const join = (db, body) => joinSiteWaitlist(db, { practitionerId: 'p1', service, body: { idempotency_key: KEY, first_name: 'Marie', ...body } })

test('« Prévenez-moi » : la personne arrive dans la liste d’attente du secrétariat', async () => {
  const db = fakeDb()
  assert.deepEqual(await join(db, { phone: '06 12 34 56 78', period: 'morning' }), { status: 200, body: { ok: true } })
  const row = db.rows[0]
  assert.equal(requestCategory(row), 'waitlist')
  assert.equal(row.source_channel, 'form')
  assert.equal(row.customer_phone, '+33612345678')
  assert.equal(row.customer_email, null)
  assert.equal(row.preferred_period, 'Plutôt le matin')
  assert.equal(row.requested_modality, 'video')
  assert.equal(row.service_id, 'svc-1')
  assert.equal(row.status, 'pending')
  assert.ok(row.source_message_id)
  assert.deepEqual([...new Set(db.writes)], ['booking_requests'])
})

test('« Prévenez-moi » : une deuxième inscription met la première à jour, sans doublon ni indice', async () => {
  const db = fakeDb()
  const first = await join(db, { email: 'Marie@Exemple.fr' })
  const second = await join(db, { email: 'marie@exemple.fr', phone: '0612345678', period: 'afternoon', idempotency_key: KEY.replace(/^1/, '2') })
  assert.deepEqual(first, second)
  assert.equal(db.rows.length, 1)
  assert.equal(db.rows[0].preferred_period, 'Plutôt l’après-midi')
  assert.equal(db.rows[0].customer_phone, '+33612345678')
  // Une fiche déjà traitée n'est jamais rouverte : la nouvelle demande est créée.
  db.rows[0].status = 'handled'
  await join(db, { email: 'marie@exemple.fr' })
  assert.equal(db.rows.length, 2)
  assert.equal(db.rows[0].status, 'handled')
})

test('« Prévenez-moi » : coordonnées vérifiées, envoi répété accepté, panne signalée', async () => {
  const error = async (body) => (await join(fakeDb(), body)).body.error
  assert.equal(await error({}), 'contact_required')
  assert.equal(await error({ first_name: ' ', phone: '0612345678' }), 'first_name_required')
  assert.equal(await error({ phone: '12' }), 'invalid_phone')
  assert.equal(await error({ email: 'marie@' }), 'invalid_email')
  assert.equal(await error({ phone: '0612345678', period: 'toString' }), 'invalid_request')
  assert.equal(await error({ phone: '0612345678', idempotency_key: 'x' }), 'invalid_request')
  assert.equal((await join(fakeDb([], { failInsert: '23505' }), { phone: '0612345678' })).status, 200)
  assert.equal((await join(fakeDb([], { failInsert: '57014' }), { phone: '0612345678' })).status, 503)
})

test('« Aujourd’hui » : une seule ligne pour toutes les inscriptions du site', () => {
  const request = (id, extra) => ({ id, created_at: '2026-12-26T10:00:00Z', customer_first_name: 'A', intake_agent: 'waitlist', ...extra })
  const base = { now: new Date('2026-12-26T12:00:00Z'), maxPerDay: 5, bookings: [], services: [], entries: [], rules: [], exceptions: [], incomplete: { rows: [] }, monthEntries: [], payments: [], checkoutEvents: [], funnel: [] }
  const todo = (requests) => buildSecretariat({ ...base, requests }).todo.filter(t => t.kind === 'waitlist')
  assert.equal(todo([request('1', { source_channel: 'form' }), request('2', { source_channel: 'form' })])[0].title, '2 personnes attendent une place')
  assert.equal(todo([request('1', { source_channel: 'form' })]).length, 1)
  assert.equal(todo([request('1', { source_channel: 'other' }), request('2', { source_channel: 'form', followup_state: 'awaiting_reply' })]).length, 0)
})

test('page de réservation : anti-spam, piège à robots et aucun envoi automatique', () => {
  const api = read('api/rdv-book.js')
  const handler = api.split('async function handleWaitlist(')[1].split('\n}\n')[0]
  assert.match(handler, /if \(body\.website\) return/)
  assert.ok(handler.indexOf('checkBookingRateLimit') < handler.indexOf('joinSiteWaitlist('))
  assert.match(handler, /booking_mode !== 'instant'/)
  assert.doesNotMatch(handler, /sendEmail|GoogleCalendar|bookings'/)
  const page = read('src/components/rdv/RdvPublic.jsx')
  assert.match(page, /<NextSlots[\s\S]*<CalendarGrid[\s\S]*<SlotAlertForm/)
  assert.match(page, /function pickNextSlot[\s\S]*selectTime\(slot\.time\)[\s\S]*setStep\(2\)/)
  for (const file of ['NextSlots.jsx', 'SlotAlertForm.jsx']) assert.doesNotMatch(read(`src/components/rdv/${file}`), /—/)
})
