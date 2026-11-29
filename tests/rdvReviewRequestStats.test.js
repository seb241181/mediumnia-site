import test from 'node:test'
import assert from 'node:assert/strict'
import { getReviewRequestStats } from '../lib/rdvReviewRequestStats.js'

function fakeDb(owned = true, failed = false) {
  const queries = []
  return { queries, from(table) {
    const calls = []
    queries.push({table,calls})
    const chain = { then(resolve) {
      if (table === 'booking_practitioners') return Promise.resolve({data:owned?[{id:'owner-practitioner'}]:[]}).then(resolve)
      if (failed) return Promise.resolve({error:{code:'test'}}).then(resolve)
      return Promise.resolve({count:24,data:[]}).then(resolve)
    }}
    for (const name of ['select','eq','limit','gte','lte','lt','not','neq','is','in','order']) chain[name] = (...args) => { calls.push([name,...args]); return chain }
    return chain
  }}
}
test('private review counters require production, owner and GET', async () => {
  const db=fakeDb(false)
  assert.equal((await getReviewRequestStats({db,userId:'u',method:'POST',environment:'production'})).status,405)
  assert.equal((await getReviewRequestStats({db,userId:'u',method:'GET',environment:'preview'})).status,403)
  assert.equal((await getReviewRequestStats({db,userId:'u',method:'GET',environment:'production'})).status,403)
  assert.equal(db.queries.length,1)
})
test('review counters scope every query and distinguish pending from completed', async () => {
  const db=fakeDb()
  const r=await getReviewRequestStats({db,userId:'u',method:'GET',environment:'production',now:new Date('2026-11-29T18:00:00Z')})
  assert.equal(r.status,200)
  assert.equal(r.body.sent30,24)
  assert.equal(r.body.expired30,24)
  assert.ok(db.queries.slice(1).every(q=>q.calls.some(c=>c[0]==='eq'&&c[1]==='practitioner_id'&&c[2]==='owner-practitioner')))
  assert.ok(db.queries[2].calls.some(c=>c[1]==='session_outcome'&&c[2]==='pending'))
  assert.ok(db.queries[3].calls.some(c=>c[1]==='session_outcome'&&c[2]==='completed'))
  assert.equal((await getReviewRequestStats({db:fakeDb(true,true),userId:'u',method:'GET',environment:'production'})).status,503)
})
