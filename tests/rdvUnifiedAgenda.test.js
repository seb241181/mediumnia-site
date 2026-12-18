import test from 'node:test'
import assert from 'node:assert/strict'
import { agendaRange, mergeAgendaEvents, getUnifiedAgenda, resolveAgendaModality } from '../lib/rdvUnifiedAgenda.js'

const practitioner = '00000000-0000-4000-8000-000000000001'
const query = { practitioner_id: practitioner, from: '2026-10-01T00:00:00Z', to: '2026-11-01T00:00:00Z' }
const booking = { id: practitioner, starts_at: '2026-10-18T09:00:00Z', ends_at: '2026-10-18T10:00:00Z', status: 'confirmed', google_event_id: 'linked' }
const event = id => ({ id, summary: 'Fictif', start: { date: '2026-10-18' }, end: { date: '2026-10-19' } })
function db({ owner = true, ownerError = false, linksError = false, bookingsError = false, syncJobs = [] } = {}) {
  const calls = []
  return { calls, from(table) {
    const q = { select() { return q }, eq(...args) { calls.push([table, ...args]); return q }, lt() { return q }, gt() { return q },
      order() { return table === 'rdv_calendar_sync_jobs' ? { data: syncJobs, error: null } : q },
      async maybeSingle() { return { data: owner ? { id: practitioner } : null, error: ownerError } },
      async range() { return { data: [booking], error: bookingsError } },
      in() { return table === 'rdv_calendar_sync_jobs' ? q : { data: [{ google_event_id: 'outside' }], error: linksError } },
    }
    return q
  } }
}
const balances = async () => ({ status: 200, body: { balances: { [practitioner]: { total_cents: 5000, paid_cents: 2000, remaining_cents: 3000 } } } })
const google = async () => ({ status: 'ready', calendarId: 'test', events: [event('linked'), event('outside'), event('external')] })

test('agenda bounds require explicit UTC, positive interval and at most 62 days', () => {
  assert.ok(agendaRange(query.from, query.to))
  for (const [a, b] of [[query.to, query.from], [query.from, query.from], ['invalid', query.to], ['2026-10-01', query.to], [query.from, '2027-01-01T00:00:00Z']]) assert.equal(agendaRange(a, b), null)
})
test('merge suppresses linked, cancelled and duplicate Google events, not matching titles', () => {
  const events = mergeAgendaEvents({ bookings: [booking], googleEvents: [event('linked'), event('external'), event('external'), { ...event('cancelled'), status: 'cancelled' }], linkedIds: new Set(['linked']), calendarId: 'test' })
  assert.equal(events.length, 2)
  assert.equal(events[1].allDay || events[0].allDay, true)
  const external = events.find(e => e.source === 'google')
  assert.equal(external.end, '2026-10-19')
  assert.equal(external.payment, null)
  assert.deepEqual(external.permissions, { move: false, cancel: false, refund: false })
})
test('non-owner refused before any Google or financial access', async () => {
  const result = await getUnifiedAgenda({ supabase: db({ owner: false }), userId: 'other', query, loadGoogle() { throw Error('forbidden') }, loadBalances() { throw Error('forbidden') } })
  assert.equal(result.status, 403)
})
test('owner query failure is not represented as empty agenda', async () => {
  assert.equal((await getUnifiedAgenda({ supabase: db({ ownerError: true }), userId: 'owner', query })).status, 503)
})
test('booking lookup failure aborts before external access', async () => {
  assert.equal((await getUnifiedAgenda({ supabase: db({ bookingsError: true }), userId: 'owner', query })).status, 503)
})
test('owner scoped links exclude moved bookings outside the requested window', async () => {
  const supabase = db()
  const result = await getUnifiedAgenda({ supabase, userId: 'owner', query, loadGoogle: google, loadBalances: balances })
  assert.equal(result.status, 200)
  assert.equal(result.body.events.length, 2)
  assert.equal(result.body.events.find(e => e.source === 'mediumia').payment.provider_verified, false)
  assert.ok(supabase.calls.some(c => c[0] === 'booking_practitioners' && c[1] === 'owner_id' && c[2] === 'owner'))
  assert.ok(supabase.calls.filter(c => c[0] === 'bookings').every(c => c[1] === 'practitioner_id' && c[2] === practitioner))
})
test('failed link lookup fails closed instead of offering unsafe Google-only actions', async () => {
  assert.equal((await getUnifiedAgenda({ supabase: db({ linksError: true }), userId: 'owner', query, loadGoogle: google, loadBalances: balances })).status, 503)
})
test('Google outage retains MediumIA events and reports missing source', async () => {
  const result = await getUnifiedAgenda({ supabase: db(), userId: 'owner', query, loadGoogle: async () => ({ status: 'unavailable' }), loadBalances: balances })
  assert.equal(result.body.events.length, 1)
  assert.equal(result.body.sources.google, 'unavailable')
})
test('finance outage never becomes a zero balance or an unpaid assertion', async () => {
  const result = await getUnifiedAgenda({ supabase: db(), userId: 'owner', query, loadGoogle: google, loadBalances: async () => ({ status: 503 }) })
  assert.equal(result.body.sources.finance, 'unavailable')
  assert.equal(result.body.events.find(e => e.source === 'mediumia').payment, null)
})
test('invalid practitioner and range cause no database access', async () => {
  assert.equal((await getUnifiedAgenda({ supabase: {}, userId: 'owner', query: { ...query, practitioner_id: 'bad' } })).status, 400)
})
test('sync job read failure returns 503, never hides sync status', async () => {
  const broken = { calls: [], from(table) {
    const q = { select() { return q }, eq(...args) { broken.calls.push([table, ...args]); return q }, lt() { return q }, gt() { return q },
      order() { return table === 'rdv_calendar_sync_jobs' ? { data: null, error: { message: 'connection lost' } } : q },
      async maybeSingle() { return { data: { id: practitioner }, error: null } },
      async range() { return { data: [booking], error: null } },
      in() { return table === 'rdv_calendar_sync_jobs' ? q : { data: [{ google_event_id: 'outside' }], error: null } },
    }
    return q
  } }
  const result = await getUnifiedAgenda({ supabase: broken, userId: 'owner', query, loadGoogle: google, loadBalances: balances })
  assert.equal(result.status, 503)
  assert.equal(result.body.error, 'sync_jobs_unavailable')
})

test('agenda modality prefers the actual client choice, never guesses from multiple options', () => {
  assert.deepEqual(resolveAgendaModality({ requests: ['video'], serviceModalities: ['in-person', 'video'] }), { modality: 'video', source: 'selected' })
  assert.deepEqual(resolveAgendaModality({ holds: ['in-person'], serviceModalities: ['video'] }), { modality: 'in-person', source: 'selected' })
  assert.deepEqual(resolveAgendaModality({ holds: ['video'], requests: ['in-person'], serviceModalities: ['video'] }), { modality: null, source: 'conflict' })
  assert.deepEqual(resolveAgendaModality({ serviceModalities: ['video', 'in-person'] }), { modality: null, source: 'unknown' })
  assert.deepEqual(resolveAgendaModality({ serviceModalities: ['in-person'] }), { modality: 'in-person', source: 'service' })
  assert.deepEqual(resolveAgendaModality(), { modality: null, source: 'unknown' })
  assert.deepEqual(resolveAgendaModality({ booked: ['video'], serviceModalities: ['in-person', 'video'] }), { modality: 'video', source: 'selected' })
  assert.deepEqual(resolveAgendaModality({ booked: ['video'], serviceModalities: ['in-person'] }), { modality: 'video', source: 'selected' })
})
test('merged events expose only resolved MediumIA modalities, never assume Google-only type', () => {
  const result = mergeAgendaEvents({
    bookings: [booking], chosenModalities: { [booking.id]: { modality: 'video', source: 'selected' } },
    googleEvents: [event('external')], linkedIds: new Set(), calendarId: 'test',
  })
  assert.equal(result.find(e => e.source === 'mediumia').modality, 'video')
  assert.equal(result.find(e => e.source === 'mediumia').modality_source, 'selected')
  assert.equal(result.find(e => e.source === 'google').modality, null)
})


test('booking note is exposed only for MediumIA events, never inferred from Google', () => {
  const note = 'Merci de prévoir un moment pour mon oracle.'
  const events = mergeAgendaEvents({ bookings: [{ ...booking, customer_message: note }], googleEvents: [{ ...event('external'), description: 'private Google detail' }], linkedIds: new Set(), calendarId: 'test' })
  assert.equal(events.find(e => e.source === 'mediumia').customer_message, note)
  assert.equal(events.find(e => e.source === 'google').customer_message, undefined)
  assert.equal(mergeAgendaEvents({ bookings: [{ ...booking, customer_message: '  ' }], googleEvents: [], linkedIds: new Set(), calendarId: 'test' })[0].customer_message, null)
})


test('professional agenda projects the booking contact only from its own booking', () => {
  const events = mergeAgendaEvents({ bookings: [{ ...booking, customer_phone: '+33600000000' }], googleEvents: [event('external')], linkedIds: new Set(), calendarId: 'test' })
  assert.equal(events.find(e => e.source === 'mediumia').customer_phone, '+33600000000')
  assert.equal(events.find(e => e.source === 'google').customer_phone, undefined)
})
