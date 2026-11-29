import test from 'node:test'
import assert from 'node:assert/strict'
import { quizPeriod,summarizeQuiz,getQuizCommercial } from '../lib/quizCommercial.js'
import { readQuizCampaign,quizMetricSource } from '../src/lib/quizCampaign.js'
test('UTC period boundaries including month and yesterday',()=>{
 const now=new Date('2026-03-01T00:10:00Z')
 assert.deepEqual(quizPeriod('yesterday',now),{start:'2026-02-28',end:'2026-02-28'})
 assert.deepEqual(quizPeriod('month',now),{start:'2026-03-01',end:'2026-03-01'})
 assert.deepEqual(quizPeriod('7',now),{start:'2026-02-23',end:'2026-03-01'})
 assert.equal(quizPeriod('invalid',now),null)
})
test('campaign only from allowlisted link, retained for same session, explicit other source clears it',()=>{
 const m=new Map(),storage={getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}
 assert.equal(readQuizCampaign('https://mediumia.fr/quiz-sensibilite?src=instagram',storage),'instagram')
 assert.equal(readQuizCampaign('https://mediumia.fr/quiz-sensibilite',storage),'instagram')
 assert.equal(quizMetricSource('quiz_completed','quiz','instagram'),'quiz:instagram')
 assert.equal(quizMetricSource('formation_view','formation','instagram'),'formation')
 assert.equal(readQuizCampaign('https://mediumia.fr/quiz-sensibilite?src=story-quiz',storage),null)
 assert.equal(readQuizCampaign('https://mediumia.fr/quiz-sensibilite',storage),null)
})
test('aggregates historical and marked quiz events exactly once',()=>{
 const s=summarizeQuiz([{event_name:'quiz_view',source:'quiz',event_count:71},{event_name:'quiz_view',source:'quiz:instagram',event_count:'5'},{event_name:'quiz_completed',source:'quiz:instagram',event_count:3},{event_name:'quiz_view',source:'unknown',event_count:999}])
 assert.equal(s.totals.quiz_view,76)
 assert.equal(s.sources['quiz:instagram'].quiz_completed,3)
 assert.equal(s.totals.quiz_email_optin_completed,0)
})
test('non production, invalid method and unauthenticated fail before any data access',async()=>{
 const db={from(){throw Error('unexpected')}}
 assert.equal((await getQuizCommercial({db,userId:'a',method:'GET',period:'today',environment:'preview'})).status,403)
 assert.equal((await getQuizCommercial({db,userId:null,method:'GET',period:'today',environment:'production'})).status,401)
 assert.equal((await getQuizCommercial({db,userId:'a',method:'POST',period:'today',environment:'production'})).status,405)
})
test('non-owner cannot read commercial data',async()=>{
 const db={from(table){assert.equal(table,'booking_practitioners');return {select(){return this},eq(){return this},limit:async()=>({data:[],error:null})}}}
 assert.equal((await getQuizCommercial({db,userId:'other',method:'GET',period:'today',environment:'production'})).status,403)
})
test('owner reads bounded rows and paginates without exposing personal data',async()=>{
 const pages=[],db={from(table){if(table==='booking_practitioners')return {select(){return this},eq(){return this},limit:async()=>({data:[{id:'owner'}],error:null})};return {select(s){assert.equal(s,'event_date,event_name,source,event_count');return this},gte(){return this},lte(){return this},in(){return this},order(){return this},range:async(a,b)=>{pages.push([a,b]);return {data:a===0?Array.from({length:500},()=>({event_name:'quiz_view',source:'quiz',event_count:1})):[{event_name:'quiz_view',source:'quiz:facebook',event_count:2}],error:null}}}}}
 const r=await getQuizCommercial({db,userId:'owner',method:'GET',period:'today',environment:'production'})
 assert.equal(r.status,200);assert.equal(r.body.totals.quiz_view,502);assert.deepEqual(pages,[[0,499],[500,999]])
})
