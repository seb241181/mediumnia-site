import test from 'node:test'
import assert from 'node:assert/strict'
import { getRdvMessageHistory } from '../lib/rdvMessageHistory.js'

const pid = '12345678-1234-1234-1234-123456789abc'
const id = '87654321-4321-4321-4321-cba987654321'
const userId = 'owner-test'
const now = new Date('2026-12-08T12:00:00Z')
const query = { practitioner_id: pid, id, kind: 'request', phone: '+33699999999', owner_id: 'other' }

function fakeDb({ owner = { id: pid }, dossier = { id, customer_phone: '06 12 34 56 78' }, messages = [], inboxError = null } = {}) {
  const calls = []
  const db = { from(table) {
    calls.push(['from', table])
    const chain = {}
    for (const method of ['select', 'eq', 'in', 'gte', 'order', 'limit']) {
      chain[method] = (...args) => { calls.push([table, method, ...args]); return chain }
    }
    chain.maybeSingle = async () => ({ data: table === 'booking_practitioners' ? owner : dossier, error: null })
    chain.then = (resolve, reject) => Promise.resolve({ data: messages, error: inboxError }).then(resolve, reject)
    return chain
  } }
  return { db, calls }
}

test('reads only the saved normalized number of the owned dossier, latest 50 messages in chronological order', async () => {
  const messages = Array.from({ length: 51 }, (_, i) => ({ id: String(51-i), is_from_me: i%2===0 }))
  const { db, calls } = fakeDb({ messages })
  const r = await getRdvMessageHistory({ db, userId, query, now })
  assert.equal(r.status, 200)
  assert.equal(r.body.messages.length, 50)
  assert.equal(r.body.messages[0].id, '2')
  assert.equal(r.body.messages.at(-1).id, '51')
  assert.equal(r.body.truncated, true)
  assert.ok(calls.some(c => c.join('|') === 'booking_practitioners|eq|owner_id|owner-test'))
  assert.ok(calls.some(c => c.join('|') === 'booking_requests|eq|practitioner_id|' + pid))
  assert.ok(calls.some(c => c.join('|') === 'lumia_message_inbox|eq|owner_id|owner-test'))
  assert.ok(calls.some(c => c.join('|') === 'lumia_message_inbox|eq|counterpart|+33612345678'))
  assert.ok(calls.some(c => c.join('|') === 'lumia_message_inbox|gte|message_sent_at|2026-09-09T12:00:00.000Z'))
  assert.ok(!calls.some(c => c.includes('+33699999999') || c.includes('other')))
})

test('rejects unauthorized and unknown dossiers before touching the inbox', async () => {
  for (const [options, expected] of [[{ owner: null }, 403], [{ dossier: null }, 404]]) {
    const { db, calls } = fakeDb(options)
    assert.equal((await getRdvMessageHistory({ db, userId, query, now })).status, expected)
    assert.ok(!calls.some(c => c.includes('lumia_message_inbox')))
  }
})

test('offer with no saved number never queries the inbox', async () => {
  const { db, calls } = fakeDb({ dossier: { id, customer_phone: null } })
  const r = await getRdvMessageHistory({ db, userId, query: { ...query, kind: 'offer' }, now })
  assert.equal(r.status, 200)
  assert.equal(r.body.reason, 'no_phone')
  assert.ok(calls.some(c => c.includes('booking_slot_offers')))
  assert.ok(!calls.some(c => c.includes('lumia_message_inbox')))
})

test('invalid inputs are rejected and missing sync differs from an empty history', async () => {
  const { db, calls } = fakeDb({ inboxError: { code: 'db_error' } })
  assert.equal((await getRdvMessageHistory({ db, userId, query: { ...query, kind: 'other' }, now })).status, 400)
  assert.equal(calls.length, 0)
  assert.equal((await getRdvMessageHistory({ db, userId, query, now })).status, 503)
  const empty = fakeDb()
  assert.deepEqual((await getRdvMessageHistory({ db: empty.db, userId, query, now })).body, { messages: [], truncated: false })
})
