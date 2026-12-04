import test from 'node:test'
import assert from 'node:assert/strict'
import { readAccountCounts } from '../lib/quizCommercialDetails.js'
import { getQuizCommercial } from '../lib/quizCommercial.js'
const start='2026-11-29T00:00:00Z',end='2026-12-01T00:00:00Z'
const user=(id,created_at='2026-11-29T01:00:00Z',extra={})=>({id,created_at,...extra})
const dbFor=(pages)=>({auth:{admin:{listUsers:async({page,perPage})=>{assert.equal(perPage,200);return pages[page-1]??{data:{users:[]}}}}}})
test('account count separates creation, current confirmation and total, excludes anonymous and boundaries',async()=>{
 const users=[user('a',start,{email_confirmed_at:start,email:'private@example.test'}),user('b'),user('c',end),user('d','2026-01-01T00:00:00Z'),user('e',start,{is_anonymous:true})]
 assert.deepEqual(await readAccountCounts(dbFor([{data:{users,total:5}}]),start,end),{available:true,created:2,confirmed:1,total:4})
})
test('account pagination counts every page and does not expose identity',async()=>{
 const first=Array.from({length:200},(_,i)=>user('u'+i))
 const second=[user('last',start,{email_confirmed_at:start})]
 assert.deepEqual(await readAccountCounts(dbFor([{data:{users:first,total:201}},{data:{users:second,total:201}}]),start,end),{available:true,created:201,confirmed:1,total:201})
})
test('account count fails closed on truncated, duplicate or failed reads',async()=>{
 for(const page of [{data:{users:[user('a')],total:2}},{data:{users:[user('a'),user('a')]}},{error:{message:'unavailable'}}]){
  assert.deepEqual(await readAccountCounts(dbFor([page]),start,end),{available:false})
 }
 assert.deepEqual(await readAccountCounts(dbFor([]),end,start),{available:false})
})
test('account listing unreachable in preview and for a non-owner',async()=>{
 let called=0
 const db={auth:{admin:{listUsers:async()=>{called++;throw Error('forbidden')}}},from(){return {select(){return this},eq(){return this},limit:async()=>({data:[],error:null})}}}
 assert.equal((await getQuizCommercial({db,userId:'other',method:'GET',period:'today',environment:'production'})).status,403)
 assert.equal((await getQuizCommercial({db,userId:'owner',method:'GET',period:'today',environment:'preview'})).status,403)
 assert.equal(called,0)
})
