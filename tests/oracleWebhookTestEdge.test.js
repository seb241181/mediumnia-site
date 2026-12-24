import test from 'node:test'
import assert from 'node:assert/strict'
import {createOracleWebhookTestHandler,oracleTestEnv,sandboxAccess} from '../lib/oracleWebhookTestEdge.js'
import {oracleEnvironment} from '../lib/oracleEnvironment.js'
const env={SUPABASE_URL:'https://wnbwhnqiulsdjcvkuwos.supabase.co',ORACLE_TEST_PAYPAL_CLIENT_ID:'client',ORACLE_TEST_PAYPAL_CLIENT_SECRET:'secret',
  ORACLE_TEST_PAYPAL_MERCHANT_ID:'MERCHANT1',ORACLE_TEST_PAYPAL_WEBHOOK_ID:'WEBHOOK1'}
const post=(body='{}',headers={})=>new Request('https://example.invalid',{method:'POST',body,headers})
const signed=Object.fromEntries(['auth-algo','cert-url','transmission-id','transmission-sig','transmission-time'].map(k=>['paypal-'+k,'x']))
const forbidden={from(){throw Error('database touched')},rpc(){throw Error('database touched')}}

test('Réservé au projet TEST et au Sandbox',async()=>{
  assert.equal(oracleEnvironment(oracleTestEnv(env)),'sandbox')
  const other={...env,SUPABASE_URL:'https://uotkpygeqqnekpolezts.supabase.co'}
  assert.equal(oracleEnvironment(oracleTestEnv(other)),null)
  assert.equal((await createOracleWebhookTestHandler({env:other,db:forbidden})(post())).status,503)
  await assert.rejects(sandboxAccess(oracleTestEnv(env))('live'),/sandbox_only/)
})
test('Méthode, taille, format et secrets manquants refusés sans toucher la base',async()=>{
  const run=createOracleWebhookTestHandler({env,db:forbidden})
  assert.equal((await run(new Request('https://example.invalid'))).status,405)
  assert.equal((await run(post('{'))).status,400)
  assert.equal((await run(post('"'+'a'.repeat(300000)+'"'))).status,413)
  const bare=createOracleWebhookTestHandler({env:{SUPABASE_URL:env.SUPABASE_URL},db:forbidden})
  assert.equal((await bare(post('{}',signed))).status,503)
})
test('Signature absente ou refusée par PayPal : 401 sans écriture',async t=>{
  const calls=[]
  const fake=async url=>{calls.push(String(url));return Response.json(String(url).endsWith('/oauth2/token')?{access_token:'t'}:{verification_status:'FAILURE'})}
  t.mock.method(globalThis,'fetch',fake)
  const run=createOracleWebhookTestHandler({env,db:forbidden,fetcher:fake})
  assert.equal((await run(post())).status,401)
  assert.equal(calls.length,0)
  assert.equal((await run(post('{}',signed))).status,401)
  assert.ok(calls.length===2&&calls.every(u=>u.startsWith('https://api-m.sandbox.paypal.com/')))
})
test('Seule l’action webhook est accessible',async()=>{
  let seen
  const run=createOracleWebhookTestHandler({env,db:forbidden,handle:async(req,res,action)=>{seen=action;res.status(200).json({})}})
  await run(new Request('https://example.invalid/?oraclePurchaseAction=recover',{method:'POST',body:'{}'}))
  assert.equal(seen,'webhook')
})
