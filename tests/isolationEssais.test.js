/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { productionDataBlocked } from '../lib/isolationEssais.js'
import { getSupabaseAdmin, isSupabaseConfigured, requireAuth } from '../lib/supabaseAdmin.js'
import { cancelScheduledEmail, sendEmail } from '../lib/transactionalEmail.js'

const LIVE = 'https://uotkpygeqqnekpolezts.supabase.co'
const TRIAL = 'https://wnbwhnqiulsdjcvkuwos.supabase.co'

async function withEnv(values, run) {
  const saved = { ...process.env }; const realFetch = globalThis.fetch; const calls = []
  globalThis.fetch = async (url) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => ({ id: 'x' }) } }
  Object.assign(process.env, values)
  try { return await run(calls) } finally {
    for (const key of Object.keys(process.env)) if (!(key in saved)) delete process.env[key]
    Object.assign(process.env, saved); globalThis.fetch = realFetch
  }
}
const settings = { SUPABASE_URL: LIVE, SUPABASE_SERVICE_ROLE_KEY: 'x', RESEND_API_KEY: 'x', RESEND_FROM_EMAIL: 'test@example.com' }

test('le vrai site n’est jamais bloqué', () => {
  assert.equal(productionDataBlocked({ VERCEL_ENV: 'production', SUPABASE_URL: LIVE, VITE_SUPABASE_URL: LIVE }), false)
  assert.equal(productionDataBlocked({ SUPABASE_URL: LIVE }), false)
})

test('une copie d’essai est bloquée sur la vraie base, pas sur la base de TEST', () => {
  for (const VERCEL_ENV of ['preview', 'development', 'essai']) {
    assert.equal(productionDataBlocked({ VERCEL_ENV, SUPABASE_URL: LIVE }), true)
    assert.equal(productionDataBlocked({ VERCEL_ENV, SUPABASE_URL: TRIAL, VITE_SUPABASE_URL: LIVE }), true)
    assert.equal(productionDataBlocked({ VERCEL_ENV, SUPABASE_URL: TRIAL, VITE_SUPABASE_URL: TRIAL }), false)
    assert.equal(productionDataBlocked({ VERCEL_ENV }), false)
  }
})

test('copie d’essai : ni base, ni compte, ni e-mail', () => withEnv({ ...settings, VERCEL_ENV: 'preview' }, async (calls) => {
  assert.equal(isSupabaseConfigured(), false)
  assert.throws(() => getSupabaseAdmin(), /supabase_not_configured/)
  assert.equal((await requireAuth({ headers: { authorization: 'Bearer x' } })).status, 503)
  assert.equal((await sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).status, 'not_configured')
  assert.equal((await cancelScheduledEmail('x')).status, 'not_configured')
  assert.deepEqual(calls, [])
}))

test('vrai site : base et e-mails inchangés', () => withEnv({ ...settings, VERCEL_ENV: 'production' }, async (calls) => {
  assert.equal(isSupabaseConfigured(), true)
  assert.ok(getSupabaseAdmin())
  assert.equal((await sendEmail({ to: 'a@example.com', subject: 's', text: 't' })).status, 'sent')
  assert.equal(calls.length, 1)
}))

test('les vrais réglages sont retirés avant la suite de tests', () => {
  const { scripts } = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  for (const name of ['test', 'prebuild']) assert.match(scripts[name], /node --import \.\/tests\/setup\.mjs --test tests\/\*\.test\.js$/)
  if (process.execArgv.some((arg) => arg.includes('setup.mjs'))) assert.equal(process.env.SUPABASE_URL, undefined)
})
