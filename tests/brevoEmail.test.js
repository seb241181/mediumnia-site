import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { brevoAccepted, brevoConfigured, sendBrevoEmail } from '../lib/brevoEmail.js'

const ENV = { BREVO_API_KEY: 'cle-fictive', BREVO_FROM_EMAIL: 'MediumIA <bonjour@exemple.fr>', VERCEL_ENV: 'production' }
const MAIL = { to: 'lea@example.org', subject: 'Sujet', html: '<p>Bonjour</p>', text: 'Bonjour', messageType: 'campaign_link' }
const answer = (status, body) => { const calls = []; return { calls, fetcher: async (url, init) => { calls.push([url, init]); return Response.json(body, { status }) } } }

test('Brevo : clé et expéditeur obligatoires, rien ne part sinon', async () => {
  assert.ok(brevoConfigured(ENV))
  assert.ok(brevoConfigured({ ...ENV, BREVO_FROM_EMAIL: 'bonjour@exemple.fr' }))
  for (const env of [{}, { ...ENV, BREVO_API_KEY: ' ' }, { ...ENV, BREVO_FROM_EMAIL: '' }, { ...ENV, BREVO_FROM_EMAIL: 'MediumIA' }]) {
    assert.equal(brevoConfigured(env), false)
    assert.deepEqual(await sendBrevoEmail(MAIL, { env, fetcher: () => assert.fail('aucun appel') }), { status: 'not_configured' })
  }
})

test('Brevo : demande complète, clé en en-tête seulement, essai sans envoi possible', async () => {
  const ok = answer(201, { messageId: '<abc@exemple>' })
  assert.deepEqual(await sendBrevoEmail(MAIL, { env: ENV, fetcher: ok.fetcher }), { status: 'sent', id: '<abc@exemple>' })
  const [[url, init]] = ok.calls
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
  assert.equal(init.headers['api-key'], 'cle-fictive')
  const body = JSON.parse(init.body)
  assert.deepEqual([body.sender, body.to, body.subject, body.htmlContent, body.textContent, body.tags],
    [{ email: 'bonjour@exemple.fr', name: 'MediumIA' }, [{ email: 'lea@example.org' }], 'Sujet', '<p>Bonjour</p>', 'Bonjour', ['campaign_link']])
  assert.equal(body.headers, undefined)
  assert.doesNotMatch(init.body, /cle-fictive/)
  const sandbox = answer(201, {})
  await sendBrevoEmail(MAIL, { env: { ...ENV, BREVO_SANDBOX: 'true' }, fetcher: sandbox.fetcher })
  assert.deepEqual(JSON.parse(sandbox.calls[0][1].body).headers, { 'X-Sib-Sandbox': 'drop' })
})

test('Brevo : refus franc, quota atteint et doute sur l’envoi sont distingués', async () => {
  const log = console.error
  console.error = () => {}
  try {
    assert.deepEqual(await sendBrevoEmail(MAIL, { env: ENV, fetcher: answer(400, { code: 'invalid_parameter' }).fetcher }), { status: 'error', httpStatus: 400 })
    assert.deepEqual(await sendBrevoEmail(MAIL, { env: ENV, fetcher: answer(402, { code: 'not_enough_credits' }).fetcher }), { status: 'error', httpStatus: 402, quotaReached: true })
    assert.deepEqual(await sendBrevoEmail(MAIL, { env: ENV, fetcher: answer(503, {}).fetcher }), { status: 'error', httpStatus: 503, uncertain: true })
    assert.deepEqual(await sendBrevoEmail(MAIL, { env: ENV, fetcher: async () => { throw new Error('coupure') } }), { status: 'error', uncertain: true })
  } finally { console.error = log }
})

test('Brevo : jamais depuis une copie d’essai reliée à la vraie base, ni vers le navigateur', async () => {
  const env = { ...ENV, VERCEL_ENV: 'preview', SUPABASE_URL: 'https://uotkpygeqqnekpolezts.supabase.co' }
  assert.deepEqual(await sendBrevoEmail(MAIL, { env, fetcher: () => assert.fail('aucun appel') }), { status: 'not_configured' })
  const files = readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter((name) => /\.jsx?$/.test(name))
  for (const name of files) assert.doesNotMatch(readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8'), /BREVO_API_KEY|brevoEmail|api\.brevo\.com/, name)
})

test('Brevo : journal des envois, oui, non ou « on ne sait pas »', async () => {
  const look = (status, body, env = ENV) => { const a = answer(status, body); return brevoAccepted('lien-1', { env, fetcher: a.fetcher }).then((r) => [r, a.calls]) }
  const [yes, calls] = await look(200, { events: [{ event: 'requests', tag: 'lien-1' }] })
  assert.equal(yes, true)
  assert.equal(new URL(calls[0][0]).searchParams.get('tags'), '["lien-1"]')
  assert.doesNotMatch(calls[0][0], /@|cle-fictive/)
  assert.equal((await look(200, {}))[0], false)
  assert.equal((await look(200, { events: [{ event: 'requests', tag: 'autre' }] }))[0], false)
  assert.equal((await look(500, {}))[0], null)
  assert.equal((await look(200, {}, {}))[0], null)
  assert.equal(await brevoAccepted('lien-1', { env: ENV, fetcher: async () => { throw new Error('coupure') } }), null)
  const tagged = answer(201, {})
  await sendBrevoEmail({ ...MAIL, trackingTag: 'lien-1' }, { env: ENV, fetcher: tagged.fetcher })
  assert.deepEqual(JSON.parse(tagged.calls[0][1].body).tags, ['lien-1'])
})
