/* global process, Buffer */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

process.env.SUPABASE_URL = 'https://fake.supabase.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role'
process.env.RDV_RATE_LIMIT_SECRET = 'ab'.repeat(32)

const { START_MAX_MS, START_MIN_MS, buildGiftCodeEmail, canonicalEmail, handleCampaigns, isDisposable } = await import('../lib/campaigns.js')
const { aiCost, isCampaignGift, reserveCampaignAi, settleCampaignAi, UNKNOWN_CALL_MICROUSD } = await import('../lib/campaignAi.js')
const { summarizeChronosphereIncome } = await import('../lib/chronosphereFinance.js')
const { MARKETING_CONSENT_SHA256 } = await import('../lib/marketingConsent.js')
const { MARKETING_CONSENT_VERSION } = await import('../lib/marketingConsentText.js')
const sha = (value) => createHash('sha256').update(value).digest('hex')

const CAMPAIGN = { id: '11111111-1111-4111-8111-111111111111', slug: 'enveloppe-des-possibles', name: 'L’Enveloppe des Possibles', giftTitle: 'Un tirage offert', giftDescription: 'Trois cartes', message: 'Bonne année', appearance: {}, startsAt: '2026-12-31T23:00:00Z', endsAt: '2027-01-07T23:00:00Z', quota: 300, state: 'open' }

// Fausse base : chaque fonction SQL répond ce que le test décide, et tout est noté.
let rpc = {}
let calls = []
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input?.url || input))
  assert.equal(url.hostname, 'fake.supabase.test', 'aucun autre service n’est appelé')
  const name = url.pathname.replace('/rest/v1/', '').replace('rpc/', '')
  const body = init.body ? JSON.parse(init.body) : null
  calls.push({ name, method: init.method, body, query: url.search })
  const value = typeof rpc[name] === 'function' ? rpc[name](body) : rpc[name]
  if (value instanceof Error) return Response.json({ code: 'XX000', message: 'panne' }, { status: 500 })
  return Response.json(value ?? null)
}
const reset = (extra = {}) => {
  calls = []
  rpc = { consume_api_rate_limit: { allowed: true }, mediumia_campaign_current: CAMPAIGN, mediumia_campaign_request_code: { ok: true, id: 'demande-1' }, mediumia_campaign_claim: { ok: true, outcome: 'granted', optinEmail: null }, record_mediumia_marketing_consent: { ok: true }, ...extra }
}
const called = (name) => calls.filter((c) => c.name === name)

const NOW = Date.parse('2027-01-02T10:00:00Z')
async function api(action, { method = action === 'current' || action === 'banner' ? 'GET' : 'POST', body, query = {}, now = NOW, send = async () => ({ status: 'sent' }), agent = 'Mozilla/5.0 (iPhone)' } = {}) {
  const headers = {}
  let out = null
  const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v }, status(code) { res.statusCode = code; return res }, json(data) { out = data; return res }, end() { return res } }
  await handleCampaigns({ method, query, body, headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': agent } }, res, action, { now, send })
  return { status: res.statusCode, data: out, headers }
}
const start = async (at = NOW - 60_000) => (await api('current', { now: at })).data.start

test('la page reçoit la campagne, sans rien révéler de la base', async () => {
  reset({ mediumia_campaign_current: { ...CAMPAIGN, granted_count: 299, status: 'active', aiBudget: 1 } })
  const { status, data } = await api('current')
  assert.equal(status, 200)
  assert.deepEqual(Object.keys(data.campaign).sort(), ['appearance', 'endsAt', 'giftDescription', 'giftTitle', 'message', 'name', 'quota', 'slug', 'startsAt', 'state'])
  assert.doesNotMatch(JSON.stringify(data), /299|11111111|service-role|abababab/)
})

test('accueil : invitation seulement pendant une campagne ouverte', async () => {
  for (const state of ['upcoming', 'paused', 'full', 'ended']) {
    reset({ mediumia_campaign_current: { ...CAMPAIGN, state } })
    assert.equal((await api('banner')).data.campaign, null, state)
  }
  reset()
  const open = await api('banner')
  assert.equal(open.data.campaign.name, CAMPAIGN.name)
  assert.deepEqual(Object.keys(open.data.campaign), ['name', 'giftTitle', 'intro', 'seal'])
  assert.equal(open.data.campaign.seal, 'chronosphere')
  assert.match(open.headers['Cache-Control'], /s-maxage=60/)
  reset({ mediumia_campaign_current: new Error('panne') })
  assert.deepEqual((await api('banner')).data, { campaign: null, configured: true })
  assert.equal((await api('current')).status, 503)
})

test('sans configuration : rien ne s’ouvre, rien ne s’appelle', async () => {
  const secret = process.env.RDV_RATE_LIMIT_SECRET
  delete process.env.RDV_RATE_LIMIT_SECRET
  reset()
  assert.deepEqual((await api('current')).data, { campaign: null, configured: false })
  assert.equal((await api('code', { body: {} })).status, 503)
  assert.equal(calls.length, 0)
  process.env.RDV_RATE_LIMIT_SECRET = secret
})

test('code : l’adresse n’est transmise qu’en empreinte, et le code n’est jamais stocké', async () => {
  reset()
  const sent = []
  const token = await start()
  const { status, data } = await api('code', { body: { slug: CAMPAIGN.slug, email: ' Lea.Essai+cadeau@Gmail.com ', source: 'facebook-pub', start: token, optIn: 'true', quota: 9999, state: 'open' }, send: async (mail) => { sent.push(mail); return { status: 'sent' } } })
  assert.deepEqual([status, data], [200, { ok: true }])
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, 'lea.essai+cadeau@gmail.com')
  const [request] = called('mediumia_campaign_request_code')
  assert.equal(request.body.p_email_hash, sha('leaessai@gmail.com'))
  assert.equal(request.body.p_contact_hash, sha('lea.essai+cadeau@gmail.com'))
  assert.equal(request.body.p_source, 'facebook-pub')
  // « true » en texte n'est pas une case cochée.
  assert.equal(request.body.p_optin_email, null)
  assert.doesNotMatch(JSON.stringify(calls), /gmail|203\.0\.113/i)
  const code = /(\d{3}) (\d{3})/.exec(sent[0].subject).slice(1).join('')
  assert.doesNotMatch(JSON.stringify(calls), new RegExp(`"${code}"`))
  const link = /#cadeau=(\S+)/.exec(sent[0].text)[1]
  assert.equal(request.body.p_link_hash, sha(link))
  assert.deepEqual(Object.keys(request.body).sort(), ['p_campaign_id', 'p_code_hash', 'p_contact_hash', 'p_email_hash', 'p_link_hash', 'p_optin_email', 'p_source'])
})

test('accord aux actualités : facultatif, transmis seulement si la case est cochée', async () => {
  reset()
  await api('code', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', start: await start(), optIn: true } })
  assert.equal(called('mediumia_campaign_request_code')[0].body.p_optin_email, 'lea@example.org')
  reset({ mediumia_campaign_claim: { ok: true, outcome: 'granted', optinEmail: 'lea@example.org' } })
  await api('claim', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', code: '123456' } })
  const [consent] = called('record_mediumia_marketing_consent')
  assert.equal(consent.body.p_text_version, MARKETING_CONSENT_VERSION)
  assert.equal(consent.body.p_text_sha256, MARKETING_CONSENT_SHA256)
  assert.equal(consent.body.p_identity_verified, true)
  // Une panne de ce côté ne retire pas le cadeau.
  reset({ mediumia_campaign_claim: { ok: true, outcome: 'granted', optinEmail: 'lea@example.org' }, record_mediumia_marketing_consent: new Error('panne') })
  assert.equal((await api('claim', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', code: '123456' } })).data.outcome, 'granted')
  reset()
  await api('claim', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', code: '123456' } })
  assert.equal(called('record_mediumia_marketing_consent').length, 0)
})

test('robots : champ caché, départ forgé, instantané ou trop ancien', async () => {
  reset()
  const good = { slug: CAMPAIGN.slug, email: 'lea@example.org' }
  const token = await start()
  let sent = 0
  const send = async () => { sent += 1; return { status: 'sent' } }
  calls = []
  assert.deepEqual((await api('code', { body: { ...good, start: token, website: 'http://spam' }, send })).data, { ok: true })
  for (const [value, now, error] of [
    ['', NOW, 'session_expired'], ['demo', NOW, 'session_expired'], [`${NOW - 60_000}.forge`, NOW, 'session_expired'],
    [token.replace(/^\d{13}/, String(NOW - 50_000)), NOW, 'session_expired'],
    [await start(NOW), NOW + START_MIN_MS - 1, 'too_fast'], [await start(NOW), NOW + START_MAX_MS + 1, 'session_expired'],
  ]) assert.equal((await api('code', { body: { ...good, start: value }, now, send })).data.error, error)
  assert.equal(sent, 0)
  assert.equal(called('mediumia_campaign_request_code').length, 0)
  assert.equal((await api('code', { body: { ...good, start: token }, send })).status, 200)
})

test('adresses : mêmes boîtes reconnues, adresses jetables et fausses refusées', async () => {
  assert.equal(canonicalEmail('L.e.a+2@googlemail.com'), 'lea@gmail.com')
  assert.equal(canonicalEmail('l.ea+2@orange.fr'), 'l.ea@orange.fr')
  for (const bad of ['', null, 'lea', 'lea@x', '+tag@gmail.com', 'a b@c.fr', `${'a'.repeat(260)}@c.fr`]) assert.equal(canonicalEmail(bad), null)
  assert.ok(isDisposable('x@yopmail.com') && isDisposable('x@sous.mailinator.com') && !isDisposable('x@orange.fr'))
  reset()
  const token = await start()
  assert.equal((await api('code', { body: { slug: CAMPAIGN.slug, email: 'x@yopmail.com', start: token } })).data.error, 'disposable_email')
  assert.equal((await api('code', { body: { slug: CAMPAIGN.slug, email: { $ne: 1 }, start: token } })).data.error, 'invalid_email')
})

test('trop de demandes, ou compteur en panne : on ne laisse pas passer', async () => {
  for (const limit of [{ allowed: false }, new Error('panne')]) {
    reset()
    const token = await start()
    rpc.consume_api_rate_limit = limit
    assert.equal((await api('code', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', start: token } })).data.error, 'rate_limited')
    assert.equal((await api('claim', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', code: '123456' } })).data.error, 'rate_limited')
    assert.equal(called('mediumia_campaign_claim').length + called('mediumia_campaign_request_code').length, 0)
  }
})

test('les refus de la base (dates, quota, arrêt) arrivent en clair à la personne', async () => {
  for (const reason of ['upcoming', 'ended', 'paused', 'full', 'too_soon', 'too_many', 'daily_limit']) {
    reset({ mediumia_campaign_request_code: { ok: false, reason } })
    const refused = await api('code', { body: { slug: CAMPAIGN.slug, email: 'lea@example.org', start: await start() }, send: async () => assert.fail('aucun e-mail') })
    assert.equal(refused.data.error, reason)
    assert.ok(refused.status >= 400 && refused.data.message.length > 10)
  }
})

test('e-mail refusé : la demande est retirée ; doute sur l’envoi : elle reste', async () => {
  const body = async () => ({ slug: CAMPAIGN.slug, email: 'lea@example.org', start: await start() })
  reset()
  assert.equal((await api('code', { body: await body(), send: async () => ({ status: 'error' }) })).status, 502)
  assert.equal(called('mediumia_campaign_codes')[0]?.method, 'DELETE')
  reset()
  assert.equal((await api('code', { body: await body(), send: async () => { throw new Error('coupure') } })).status, 502)
  assert.equal(called('mediumia_campaign_codes').length, 0)
})

test('cadeau : même jeton à chaque retour, jamais transmis à la base, jamais redonné une fois utilisé', async () => {
  reset()
  const body = { slug: CAMPAIGN.slug, email: 'lea@example.org', code: '123 456' }
  const first = await api('claim', { body })
  const again = await api('claim', { body: { ...body, email: 'LEA+autre@example.org' } })
  assert.match(first.data.url, /^\/chronosphere#resume=[A-Za-z0-9_-]{43}$/)
  assert.equal(first.data.url, again.data.url)
  const token = first.data.url.split('=')[1]
  assert.equal(called('mediumia_campaign_claim')[0].body.p_pack_token_hash, sha(token))
  assert.ok(!JSON.stringify(calls).includes(token))
  const other = await api('claim', { body: { ...body, email: 'max@example.org' } })
  assert.notEqual(other.data.url, first.data.url)
  reset({ mediumia_campaign_claim: { ok: true, outcome: 'already_used' } })
  assert.deepEqual((await api('claim', { body })).data, { outcome: 'already_used' })
})

test('lien reçu par e-mail : un lien trafiqué n’atteint pas la base', async () => {
  reset()
  const emailHash = sha('lea@example.org')
  const link = `${CAMPAIGN.slug}.${Buffer.from(emailHash, 'hex').toString('base64url')}.${'a'.repeat(32)}`
  const ok = await api('claim', { body: { link } })
  assert.equal(ok.data.outcome, 'granted')
  assert.deepEqual([called('mediumia_campaign_claim')[0].body.p_link_hash, called('mediumia_campaign_claim')[0].body.p_code_hash], [sha(link), null])
  calls = []
  for (const bad of ['x', `${link}.1`, link.slice(0, -1), link.replace('enveloppe', '../x'), { a: 1 }]) assert.equal((await api('claim', { body: { link: bad } })).data.error, 'link_expired')
  assert.equal(calls.length, 0)
})

test('compteurs : robots ignorés, origine en liste fermée, aucune donnée personnelle', async () => {
  reset({ mediumia_campaign_count: null })
  assert.equal((await api('event', { body: { slug: CAMPAIGN.slug, type: 'visit', source: 'lea@example.org' } })).status, 204)
  assert.deepEqual(called('mediumia_campaign_count')[0].body, { p_campaign_id: CAMPAIGN.id, p_metric: 'visit', p_source: 'autre' })
  reset()
  await api('event', { body: { slug: CAMPAIGN.slug, type: 'visit' }, agent: 'Googlebot/2.1' })
  await api('event', { body: { slug: CAMPAIGN.slug, type: 'gift' } })
  assert.equal(calls.length, 0)
})

test('méthodes et actions inconnues refusées', async () => {
  reset()
  assert.equal((await api('claim', { method: 'GET' })).status, 405)
  assert.equal((await api('current', { method: 'POST' })).status, 405)
  assert.equal((await api('stats', { method: 'GET' })).status, 404)
})

test('e-mail du code : clair, sans tiret long, contenu protégé', () => {
  const mail = buildGiftCodeEmail({ campaign: { ...CAMPAIGN, name: 'Fête <script>' }, code: '048213', link: 'https://mediumia.fr/enveloppe#cadeau=a.b.c' })
  assert.match(mail.subject, /048 213/)
  for (const part of [mail.html, mail.text]) { assert.match(part, /048 213/); assert.match(part, /#cadeau=a\.b\.c/); assert.doesNotMatch(part, /[—–]/) }
  assert.doesNotMatch(mail.html, /<script>|<img/)
})

test('coût IA : au jeton près, et au maximum quand le décompte manque', () => {
  assert.deepEqual(aiCost([{ model: 'claude-sonnet-5', input: 4200, output: 1800 }]), { costMicrousd: 26_400, inputTokens: 4200, outputTokens: 1800, estimated: false, models: ['claude-sonnet-5'] })
  const both = aiCost([{ model: 'claude-sonnet-5' }, { model: 'gpt-6-luna', input: 4000, output: 2000 }])
  assert.equal(both.costMicrousd, UNKNOWN_CALL_MICROUSD + 1400)
  assert.equal(both.estimated, true)
  assert.equal(aiCost([{ model: 'inconnu', input: 1, output: 1 }]).estimated, true)
  assert.equal(aiCost().costMicrousd, 0)
})

test('plafond IA : tout refus ou doute arrête l’appel, seul un cadeau de campagne est concerné', async () => {
  assert.ok(isCampaignGift({ grant_reference: 'campaign:x' }))
  for (const pack of [null, {}, { grant_reference: null }, { grant_reference: 'geste-commercial' }]) assert.equal(isCampaignGift(pack), false)
  const db = (answer) => ({ rpc: async () => answer })
  assert.equal(await reserveCampaignAi(db({ data: { ok: true, usageId: 'u1' } }), 'd'), 'u1')
  await assert.rejects(reserveCampaignAi(db({ data: { ok: false, reason: 'ai_budget_reached' } }), 'd'), /campaign_ai_paused/)
  await assert.rejects(reserveCampaignAi(db({ data: { ok: false, reason: 'too_many_attempts' } }), 'd'), /campaign_ai_attempts/)
  await assert.rejects(reserveCampaignAi(db({ error: { code: 'X' } }), 'd'), /campaign_ai_paused/)
  await assert.doesNotReject(settleCampaignAi({ rpc: async () => { throw new Error('coupure') } }, 'u1', [], true))
})

test('chiffre d’affaires : un tirage offert n’y entre jamais', () => {
  const summary = summarizeChronosphereIncome({ packs: [
    { paypal_capture_id: 'CAP', amount_cents: 990, captured_at: '2027-01-03T10:00:00Z', product_type: 'pack3' },
    { paypal_capture_id: null, amount_cents: 0, captured_at: null, product_type: 'gift1' },
  ] })
  assert.deepEqual([summary.gross_cents, summary.count], [990, 1])
})
