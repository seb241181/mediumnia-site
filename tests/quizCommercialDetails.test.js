import test from 'node:test'
import assert from 'node:assert/strict'
import {summarizeLeads,summarizePurchases,summarizeJournal,readCommercialDetails} from '../lib/quizCommercialDetails.js'
test('unique subscription rows grouped by entry source and current status',()=>{
 const r=summarizeLeads([{source:'quiz_page',status:'active'},{source:'quiz_page',status:'unsubscribed'},{source:'formation_page',status:'failed'}])
 assert.equal(r.total,3);assert.equal(r.sources.quiz_page.active,1);assert.equal(r.sources.quiz_page.unsubscribed,1);assert.equal(r.sources.formation_page.failed,1)
 assert.throws(()=>summarizeLeads([{source:'unknown',status:'active'}]))
})
test('actual capture amounts preserve historical price and refunded gross',()=>{
 const r=summarizePurchases([{product_code:'discovery',status:'refunded',amount_cents:2900},{product_code:'full',status:'provisioned',amount_cents:49900},{product_code:'full',status:'provisioning_failed',amount_cents:56800}])
 assert.deepEqual(r.products.discovery,{count:1,cents:2900,refundedRecords:1,activationPending:0})
 assert.equal(r.products.full.cents,106700);assert.equal(r.products.full.activationPending,1)
 assert.throws(()=>summarizePurchases([{product_code:'full',status:'captured',amount_cents:-1}]))
})
test('journal keeps complementary payments and refunds separate; no duplicate one-off totals',()=>{
 const r=summarizeJournal([{kind:'monthly',amount_cents:5000},{kind:'unlock',amount_cents:56800},{kind:'refund',amount_cents:2900}])
 assert.equal(r.monthly.cents,5000);assert.equal(r.refund.cents,2900)
 assert.throws(()=>summarizeJournal([{kind:'discovery',amount_cents:2900}]))
})
test('details use live-only bounded aggregate reads and mark a failed source unavailable',async()=>{
 const calls=[]
 const db={from(table){const track=(op,...args)=>calls.push([table,op,...args]);return {
 select(s){track('select',s);return this},eq(...a){track('eq',...a);return this},in(...a){track('in',...a);return this},gte(...a){track('gte',...a);return this},lt(...a){track('lt',...a);return this},order(){return this},range:async()=>table==='mediumia_formation_payments'?{error:{code:'test'}}:{data:table==='oracle_email_sequence_subscriptions'?[{source:'quiz_page',status:'active'}]:[{product_code:'discovery',status:'captured',amount_cents:2900}]} }}}
 const r=await readCommercialDetails(db,{start:'2026-11-29',end:'2026-11-29'})
 assert.equal(r.leads.total,1);assert.equal(r.purchases.products.discovery.cents,2900);assert.deepEqual(r.journal,{available:false})
 assert(calls.some(x=>x[0]==='mediumia_paypal_purchases'&&x[1]==='eq'&&x[2]==='paypal_env'&&x[3]==='live'))
 assert(calls.some(x=>x[0]==='mediumia_formation_payments'&&x[1]==='eq'&&x[2]==='paypal_env'&&x[3]==='live'))
 assert(calls.some(x=>x[0]==='oracle_email_sequence_subscriptions'&&x[1]==='lt'&&x[3]==='2026-11-30T00:00:00.000Z'))
 assert(calls.filter(x=>x[1]==='select').every(x=>! /email|hash|paypal_ref|user_id/.test(x[2])))
})
