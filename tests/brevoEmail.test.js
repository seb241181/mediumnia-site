import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { brevoConfigured, readBrevoLog, sendBrevoEmail } from '../lib/brevoEmail.js'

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

test('Brevo : journal lu une fois pour tous. « Pas parti » exige un journal complet ; un vide ne prouve rien', async () => {
  const log = console.error
  console.error = () => {}
  try {
    const sentAt = '2027-01-02T07:00:00Z'
    const now = Date.parse('2027-01-03T07:00:00Z')
    const late = { event: 'requests', tag: 'campaign_link', date: '2027-01-02T12:00:00.000+01:00' }
    const early = { ...late, date: '2027-01-02T07:30:00.000+01:00' }
    const mine = { event: 'requests', tag: 'lien-1', date: '2027-01-02T08:00:01.000+01:00' }
    const look = async (answers, options = {}) => {
      const urls = []
      const fetcher = async (url) => { urls.push(new URL(url)); const a = answers[urls.length - 1]; if (a instanceof Error) throw a; return typeof a === 'number' ? Response.json({}, { status: a }) : Response.json(a ? { events: a } : {}) }
      const answer = await readBrevoLog({ since: sentAt, env: ENV, fetcher, now, ...options })
      return [answer('lien-1', sentAt), urls]
    }
    const [yes, urls] = await look([[late, mine]])
    assert.deepEqual([yes, urls.length], [true, 1])
    assert.deepEqual([urls[0].searchParams.get('event'), urls[0].searchParams.get('days'), urls[0].searchParams.has('tags')], ['requests', '3', false])
    assert.doesNotMatch(urls[0].href, /@|cle-fictive/)
    assert.equal((await look([[late, early]]))[0], false, 'journal complet, envoi absent')
    assert.equal((await look([null]))[0], null, 'journal vide')
    assert.equal((await look([[]]))[0], null)
    assert.equal((await look([[early]]))[0], null, 'journal arrêté avant l’envoi')
    const fullPage = Array.from({ length: 2500 }, () => late)
    assert.deepEqual((await look([fullPage, fullPage])).map((v) => v?.length ?? v), [null, 2], 'trop long pour être lu en entier')
    assert.equal((await look([fullPage, [mine]]))[0], true)
    assert.equal((await look([fullPage, [early]]))[0], false)
    for (const broken of [[429], [500], [new Error('coupure')], [fullPage, 429]]) assert.equal((await look(broken))[0], null)
    assert.equal((await look([[late]], { env: {} }))[0], null)
    assert.equal((await look([[late]], { since: undefined }))[0], null)
  } finally { console.error = log }
})

test('Brevo : réponse perdue, une seule relance avec la même clé anti-doublon', async () => {
  const log = console.error
  console.error = () => {}
  try {
    const send = async (answers, mail = { ...MAIL, trackingTag: 'lien-1', uniqueId: 'b2c3d4e5-f6a7-4b2c-9d3e-4f5a6b7c8d9e' }) => {
      const bodies = []
      const result = await sendBrevoEmail(mail, { env: ENV, fetcher: async (_url, init) => { bodies.push(JSON.parse(init.body)); const a = answers[bodies.length - 1]; if (a instanceof Error) throw a; return Response.json(a[1], { status: a[0] }) } })
      return [result, bodies]
    }
    const [ok, bodies] = await send([new Error('délai'), [201, { messageId: 'x' }]])
    assert.equal(ok.status, 'sent')
    assert.deepEqual(bodies[0], bodies[1])
    assert.equal(bodies[0].headers.idempotencyKey, 'b2c3d4e5-f6a7-4b2c-9d3e-4f5a6b7c8d9e')
    assert.deepEqual(bodies[0].tags, ['lien-1'])
    const [twice, seen] = await send([[502, {}], [400, { code: 'duplicate_parameter' }]])
    assert.deepEqual([twice.status, twice.uncertain, seen.length], ['error', true, 2], 'déjà reçue : ni renvoyée, ni tenue pour partie')
    assert.equal((await send([[502, {}], [502, {}]]))[1].length, 2)
    assert.equal((await send([[400, { code: 'invalid_parameter' }]]))[1].length, 1, 'refus franc : pas de relance')
    assert.equal((await send([[502, {}]], MAIL))[1].length, 1, 'sans clé : pas de relance')
  } finally { console.error = log }
})
