/* global process, Buffer */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

process.env.SUPABASE_URL = 'https://fake.supabase.test'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role'
process.env.RDV_RATE_LIMIT_SECRET = 'ab'.repeat(32)

const { CLICK_MIN_MS, START_MAX_MS, START_MIN_MS, buildGiftLinkEmail, canonicalEmail, handleCampaigns, isDisposable, reservedUntilText, sendWaitingLinks } = await import('../lib/campaigns.js')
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
  rpc = { consume_api_rate_limit: { allowed: true }, mediumia_campaign_current: CAMPAIGN, mediumia_campaign_request_code: { ok: true, id: 'demande-1', provider: 'resend' }, mediumia_campaign_claim: { ok: true, outcome: 'granted', optinEmail: null }, mediumia_campaign_claim_account: { ok: true, outcome: 'granted' }, record_mediumia_marketing_consent: { ok: true }, ...extra }
}
const called = (name) => calls.filter((c) => c.name === name)

const NOW = Date.parse('2027-01-02T10:00:00Z')
async function api(action, { method = action === 'current' || action === 'banner' ? 'GET' : 'POST', body, query = {}, now = NOW, send = async () => ({ status: 'sent' }), brevo = false, agent = 'Mozilla/5.0 (iPhone)', authorization } = {}) {
  const headers = {}
  let out = null
  const res = { statusCode: 200, setHeader: (k, v) => { headers[k] = v }, status(code) { res.statusCode = code; return res }, json(data) { out = data; return res }, end() { return res } }
  await handleCampaigns({ method, query, body, headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': agent, ...(authorization ? { authorization } : {}) } }, res, action, { now, send, brevo })
  return { status: res.statusCode, data: out, headers }
}
const start = async (at = NOW - 60_000) => (await api('current', { now: at })).data.start
// Lien reçu par e-mail : la page ouverte, puis le bouton touché.
const linkFor = (email) => `${CAMPAIGN.slug}.${Buffer.from(sha(email), 'hex').toString('base64url')}.${'a'.repeat(32)}`

test('la page reçoit la campagne, sans rien révéler de la base', async () => {
  reset({ mediumia_campaign_current: { ...CAMPAIGN, granted_count: 299, status: 'active', aiBudget: 1 } })
  const { status, data } = await api('current')
  assert.equal(status, 200)
  assert.deepEqual(Object.keys(data.campaign).sort(), ['appearance', 'endsAt', 'giftDescription', 'giftTitle', 'message', 'name', 'quota', 'reopensAt', 'slug', 'startsAt', 'state', 'todayFull', 'waitlist'])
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

test('lien : un seul e-mail, l’adresse n’est transmise qu’en empreinte', async () => {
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
  // Plus de code à recopier : l'e-mail ne porte qu'un lien, la base reçoit une valeur au hasard.
  assert.doesNotMatch(sent[0].subject + sent[0].text, /\b\d{3} ?\d{3}\b/)
  assert.match(request.body.p_code_hash, /^[0-9a-f]{64}$/)
  assert.equal(request.body.p_brevo, false)
  const link = /#cadeau=(\S+)/.exec(sent[0].text)[1]
  assert.equal(request.body.p_link_hash, sha(link))
  assert.deepEqual(Object.keys(request.body).sort(), ['p_brevo', 'p_campaign_id', 'p_code_hash', 'p_contact_hash', 'p_email_hash', 'p_link_hash', 'p_optin_email', 'p_source'])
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
  // Tirage déjà fait : le même lien reste la porte pour relire la lecture.
  reset({ mediumia_campaign_claim: { ok: true, outcome: 'already_used' } })
  assert.deepEqual((await api('claim', { body })).data, { outcome: 'already_used', url: first.data.url })
})

test('lien reçu par e-mail : un lien trafiqué n’atteint pas la base', async () => {
  reset()
  const emailHash = sha('lea@example.org')
  const link = `${CAMPAIGN.slug}.${Buffer.from(emailHash, 'hex').toString('base64url')}.${'a'.repeat(32)}`
  const ok = await api('claim', { body: { link, start: await start() } })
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

test('e-mail du lien : clair, sans tiret long, contenu protégé, une seule action', () => {
  const mail = buildGiftLinkEmail({ campaign: { ...CAMPAIGN, name: 'Fête <script>' }, link: 'https://mediumia.fr/enveloppe#cadeau=a.b.c' })
  assert.match(mail.subject, /cadeau vous attend/)
  for (const part of [mail.html, mail.text]) { assert.match(part, /#cadeau=a\.b\.c/); assert.match(part, /ne le transférez pas/); assert.match(part, /avant le 7 janvier inclus/); assert.doesNotMatch(part, /[—–]/) }
  assert.equal(mail.html.match(/<a /g).length, 1)
  assert.doesNotMatch(mail.html, /<script>|<img/)
})

test('robots des messageries : ouvrir la page ou envoyer le lien sans navigateur ne consomme rien', async () => {
  reset()
  const link = linkFor('lea@example.org')
  const page = await start()
  for (const [options, body, error] of [
    [{ agent: 'Mozilla/5.0 (compatible; SafeLinks-Scanner/1.0)' }, { link, start: page }, 'open_in_browser'],
    [{ agent: 'python-requests/2.31' }, { link, start: page }, 'open_in_browser'],
    [{ agent: '' }, { link, start: page }, 'open_in_browser'],
    [{}, { link }, 'link_stale'],
    [{}, { link, start: 'forge' }, 'link_stale'],
    [{ now: NOW + START_MAX_MS + 1 }, { link, start: page }, 'link_stale'],
    [{ now: NOW - 60_000 + CLICK_MIN_MS - 1 }, { link, start: page }, 'too_fast'],
  ]) assert.equal((await api('claim', { ...options, body })).data.error, error, error)
  assert.equal(called('mediumia_campaign_claim').length, 0)
  // Ouvrir le lien n'est qu'une lecture : rien n'est attribué sans le POST de la page.
  assert.equal((await api('claim', { method: 'GET', query: { link } })).status, 405)
  // Un vrai téléphone, même de marque « CUBOT ».
  assert.equal((await api('claim', { agent: 'Mozilla/5.0 (Linux; Android 13; CUBOT P80) Chrome/130', body: { link, start: page } })).data.outcome, 'granted')
})

test('messagerie : la base choisit, le serveur dit seulement si Brevo est prêt', async () => {
  const body = async () => ({ slug: CAMPAIGN.slug, email: 'lea@example.org', start: await start() })
  for (const [brevo, provider] of [[true, 'brevo'], [false, 'resend']]) {
    reset({ mediumia_campaign_request_code: { ok: true, id: 'demande-1', provider } })
    const used = []
    await api('code', { brevo, body: await body(), send: async (mail, via) => { used.push(via); return { status: 'sent' } } })
    assert.equal(called('mediumia_campaign_request_code')[0].body.p_brevo, brevo)
    assert.deepEqual(used, [provider])
  }
  // Quota de la messagerie atteint : message clair, demande retirée.
  reset()
  const refused = await api('code', { body: await body(), send: async () => ({ status: 'error', httpStatus: 402, quotaReached: true }) })
  assert.deepEqual([refused.status, refused.data.error], [429, 'mail_quota'])
  assert.equal(called('mediumia_campaign_codes')[0]?.method, 'DELETE')
})

test('journée complète : message réglable, heure de reprise, dernier jour sans fausse promesse', async () => {
  const ask = async (campaign, now = NOW) => {
    reset({ mediumia_campaign_current: campaign, mediumia_campaign_request_code: { ok: false, reason: 'daily_limit' } })
    return api('code', { now, body: { slug: CAMPAIGN.slug, email: 'lea@example.org', start: await start(now - 60_000) } })
  }
  const plain = await ask(CAMPAIGN)
  assert.equal(plain.data.reopensAt, '2027-01-03T00:00:00.000Z')
  assert.match(plain.data.message, /^L’Enveloppe des Possibles rencontre un très beau succès/)
  assert.match(plain.data.message, /demain à partir de 1 h/)
  assert.match(plain.data.message, /liens déjà reçus fonctionnent toujours/)
  const custom = await ask({ ...CAMPAIGN, appearance: { quotaMessage: 'Quel succès ! Revenez bientôt.' } })
  assert.match(custom.data.message, /^Quel succès ! Revenez bientôt\. De nouvelles enveloppes/)
  const last = await ask(CAMPAIGN, Date.parse('2027-01-07T15:00:00Z'))
  assert.equal(last.data.reopensAt, null)
  assert.match(last.data.message, /dernière journée/)
  assert.doesNotMatch(last.data.message, /demain/)
})

test('compte vérifié : adresse prise à la session, mêmes contrôles, aucun e-mail', async () => {
  const auth = (user) => { rpc.user = user }
  const realFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input?.url || input))
    if (url.pathname !== '/auth/v1/user') return realFetch(input, init)
    return rpc.user ? Response.json(rpc.user) : Response.json({ code: 401, msg: 'jeton refusé' }, { status: 401 })
  }
  try {
    const verified = { id: '22222222-2222-4222-8222-222222222222', email: 'Lea.Essai@gmail.com', email_confirmed_at: '2026-12-01T00:00:00Z' }
    const claim = async (options = {}, extra = {}) => api('account', { authorization: 'Bearer jeton', ...options, body: { slug: CAMPAIGN.slug, source: 'facebook', start: await start(), email: 'pirate@example.org', ...extra } })
    const never = async () => assert.fail('aucun e-mail')

    reset(); auth(verified)
    const granted = await claim({ send: never })
    assert.match(granted.data.url, /^\/chronosphere#resume=/)
    const [request] = called('mediumia_campaign_claim_account')
    assert.equal(request.body.p_email_hash, sha('leaessai@gmail.com'))
    assert.equal(request.body.p_contact_hash, sha('lea.essai@gmail.com'))
    assert.doesNotMatch(JSON.stringify(calls), /pirate|gmail|jeton"/)
    // Le même jeton que par e-mail : une personne, un seul cadeau.
    const byLink = await api('claim', { body: { link: linkFor('leaessai@gmail.com'), start: await start() } })
    assert.equal(byLink.data.url, granted.data.url)
    assert.equal(called('record_mediumia_marketing_consent').length, 0)
    reset(); auth(verified)
    await claim({}, { optIn: true })
    assert.equal(called('record_mediumia_marketing_consent')[0].body.p_email, 'lea.essai@gmail.com')

    for (const [user, error] of [[null, 'account_required'], [{ ...verified, email_confirmed_at: null }, 'account_required'], [{ ...verified, email: 'x@yopmail.com' }, 'disposable_email']]) {
      reset(); auth(user)
      assert.equal((await claim()).data.error, error)
      assert.equal(called('mediumia_campaign_claim_account').length, 0)
    }
    reset(); auth(verified)
    assert.equal((await claim({ authorization: undefined })).data.error, 'account_required')
    assert.equal((await claim({ agent: 'Googlebot/2.1' })).data.error, 'open_in_browser')
    assert.equal((await claim({}, { start: 'forge' })).data.error, 'session_expired')
    rpc.consume_api_rate_limit = { allowed: false }
    assert.equal((await claim()).data.error, 'rate_limited')
    assert.equal(called('mediumia_campaign_claim_account').length, 0)
    for (const reason of ['paused', 'full', 'ended', 'daily_limit']) {
      reset({ mediumia_campaign_claim_account: { ok: false, reason } }); auth(verified)
      assert.equal((await claim()).data.error, reason)
    }
  } finally { globalThis.fetch = realFetch }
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

test('par Brevo, le lien secret est écrit en clair : aucun <a> que Brevo ferait passer par son serveur', () => {
  const link = 'https://mediumia.fr/enveloppe#cadeau=a.b.c'
  const brevo = buildGiftLinkEmail({ campaign: CAMPAIGN, link, plainLink: true })
  assert.doesNotMatch(brevo.html, /<a[\s>]|href=/)
  assert.ok(brevo.html.includes(`>${link}<`) && brevo.text.includes(link))
  assert.match(buildGiftLinkEmail({ campaign: CAMPAIGN, link }).html, /<a href="https:\/\/mediumia\.fr\/enveloppe#cadeau=a\.b\.c"/)
})

test('me prévenir : inscription volontaire, mêmes protections que la demande de lien, aucun e-mail immédiat', async () => {
  const never = async () => assert.fail('aucun envoi attendu')
  const ask = async (body) => api('wait', { body: { slug: CAMPAIGN.slug, email: ' Lea+x@Gmail.com ', source: 'facebook-pub', start: await start(), ...body }, send: never })
  reset({ mediumia_campaign_wait: { ok: true } })
  assert.deepEqual((await ask({})).data, { ok: true })
  assert.deepEqual(called('mediumia_campaign_wait')[0].body, { p_campaign_id: CAMPAIGN.id, p_email_hash: sha('lea@gmail.com'), p_email: 'lea+x@gmail.com', p_source: 'facebook-pub', p_brevo: false })
  assert.equal(called('record_mediumia_marketing_consent').length, 0)
  assert.equal(called('consume_api_rate_limit').at(-1).body.p_endpoint, 'campaign_wait')
  reset()
  assert.equal((await ask({ website: 'x' })).status, 200)
  assert.equal((await ask({ email: 'a@yopmail.com' })).data.error, 'disposable_email')
  assert.equal((await ask({ start: 'faux' })).data.error, 'session_expired')
  assert.equal(called('mediumia_campaign_wait').length, 0)
  for (const reason of ['available', 'last_day', 'wait_full', 'full', 'ended', 'paused']) {
    reset({ mediumia_campaign_wait: { ok: false, reason } })
    const refused = await ask({})
    assert.deepEqual([refused.status, refused.data.error], [409, reason])
    assert.ok(refused.data.message)
  }
  reset({ consume_api_rate_limit: { allowed: false } })
  assert.equal((await ask({})).status, 429)
})

test('liste d’attente : cadeau réservé AVANT l’e-mail, même lien à chaque relance, aucun renvoi dans le doute', async () => {
  const { getSupabaseAdmin } = await import('../lib/supabaseAdmin.js')
  const until = '2027-01-04T08:00:00+00:00'
  const fresh = (body) => ({ ok: true, id: body.p_code_id, linkHash: body.p_link_hash, provider: 'brevo', reservedUntil: until, resumed: false })
  const none = async () => () => null
  const run = async (names, { reserve = fresh, pending = [], readLog = none, send, state = 'open' }) => {
    const queue = names.map((n) => ({ email: `${n}@exemple.fr`, emailHash: sha(`${n}@exemple.fr`), source: 'facebook' }))
    reset({ mediumia_campaign_current: { ...CAMPAIGN, state }, mediumia_campaigns: [{ slug: CAMPAIGN.slug }], mediumia_campaign_wait_pending: pending, mediumia_campaign_wait_next: () => queue.shift() ?? null, mediumia_campaign_wait_done: true, mediumia_campaign_wait_reserve: reserve })
    const counts = await sendWaitingLinks(getSupabaseAdmin(), { send, readLog, brevo: true, parallel: 1 })
    assert.equal(called('mediumia_campaign_request_code').length, 0)
    return { counts, done: called('mediumia_campaign_wait_done').map((c) => c.body.p_result), left: queue.length }
  }
  const sent = []
  const keep = async (mail, provider) => { assert.equal(calls.at(-1).name, 'mediumia_campaign_wait_reserve', 'réservé juste avant'); sent.push([mail, provider]); return { status: 'sent' } }
  const good = await run(['a', 'b'], { send: keep })
  assert.deepEqual([good.counts, good.done], [{ sent: 2, failed: 0, checked: 0, uncertain: 0 }, ['served', 'served']])
  const ids = called('mediumia_campaign_wait_reserve').map((c) => c.body.p_code_id)
  assert.match(ids[0], /^[0-9a-f-]{36}$/)
  assert.deepEqual(sent.map(([m, p]) => [m.to, p, m.trackingTag, m.uniqueId]), [['a@exemple.fr', 'brevo', `lien-${ids[0]}`, ids[0]], ['b@exemple.fr', 'brevo', `lien-${ids[1]}`, ids[1]]])
  assert.match(sent[0][0].subject, /vous est réservée/)
  for (const part of [sent[0][0].html, sent[0][0].text]) {
    assert.match(part, /Elle vous attend jusqu’au lundi 4 janvier à 9 h \(heure de Paris\)\. D’ici là, personne d’autre ne peut la prendre\./)
    assert.doesNotMatch(part, /limite des cadeaux|48 heures|7 janvier inclus/)
  }
  // Relance : la base rend l'ancienne réservation, l'e-mail porte exactement le même lien.
  const linkOf = (mail) => /#cadeau=([\w.-]+)/.exec(mail.text)[1]
  const firstHash = called('mediumia_campaign_wait_reserve')[0].body.p_link_hash
  assert.equal(sha(linkOf(sent[0][0])), firstHash)
  await run(['a'], { reserve: { ok: true, id: ids[0], linkHash: firstHash, provider: 'brevo', reservedUntil: until, resumed: true }, send: keep })
  assert.equal(linkOf(sent[2][0]), linkOf(sent[0][0]))
  assert.equal(sent[2][0].uniqueId, ids[0])
  // Lien impossible à refaire à l'identique : on n'envoie rien plutôt qu'un second lien.
  const other = await run(['a'], { reserve: { ok: true, id: ids[0], linkHash: sha('autre'), provider: 'brevo', reservedUntil: until, resumed: true }, send: async () => assert.fail('aucun envoi') })
  assert.deepEqual([other.done, other.counts.uncertain], [[], 1])

  // Pas de réservation : pas d'e-mail. Le rang est gardé.
  let asked = 0
  const full = await run(['a', 'b', 'c'], { reserve: (body) => (++asked > 1 ? { ok: false, reason: 'daily_limit' } : fresh(body)), send: async () => ({ status: 'sent' }) })
  assert.deepEqual([full.counts.sent, full.done, full.left], [1, ['served', 'retry'], 1])
  for (const reason of ['full', 'ai_budget_reached', 'paused']) {
    const stopped = await run(['a', 'b'], { reserve: { ok: false, reason }, send: async () => assert.fail('aucun envoi sans réservation') })
    assert.deepEqual([stopped.done, stopped.left], [['retry'], 1], reason)
  }
  // Refusé : inscription gardée en fin de liste. Incertain : on ne touche à rien, et c'est compté.
  const mixed = await run(['refus', 'doute', 'c'], { send: async (mail) => (mail.to.startsWith('refus') ? { status: 'error' } : mail.to.startsWith('doute') ? { status: 'error', uncertain: true } : { status: 'sent' }) })
  assert.deepEqual([mixed.counts, mixed.done], [{ sent: 1, failed: 2, checked: 0, uncertain: 1 }, ['served', 'later']])
  // Refusé lors d'une relance : la réservation et le lien restent les mêmes pour la suite.
  const again = await run(['a'], { reserve: (body) => ({ ...fresh(body), resumed: true }), send: async () => ({ status: 'error' }) })
  assert.deepEqual(again.done, ['retry'])
  // Réponse perdue, mais Brevo montre l'e-mail : réglé dans la foulée.
  const proven = await run(['a'], { readLog: async ({ pages }) => { assert.equal(pages, 1); return () => true }, send: async () => ({ status: 'error', uncertain: true }) })
  assert.deepEqual([proven.done, proven.counts.sent, proven.counts.uncertain], [['served'], 1, 0])
  const quota = await run(['a', 'b'], { send: async () => ({ status: 'error', quotaReached: true }) })
  assert.deepEqual([quota.done, quota.left], [['later'], 1])
  const lost = await run(['a'], { reserve: new Error('panne'), send: async () => assert.fail('aucun envoi') })
  assert.deepEqual([lost.done, lost.counts.uncertain], [[], 1])

  // Le lendemain, le journal de Brevo tranche ; muet, en panne ou incomplet : rien ne bouge.
  const pending = ['parti', 'perdu', 'muet', 'panne'].map((n) => ({ emailHash: sha(n), codeId: n, sentAt: '2027-01-02T07:00:00Z' }))
  let reads = 0
  const checked = await run([], { state: 'full', pending, readLog: async ({ since }) => { reads += 1; assert.equal(since, '2027-01-02T07:00:00Z'); return (tag, sentAt) => { assert.equal(sentAt, since); return { 'lien-parti': true, 'lien-perdu': false }[tag] ?? null } } })
  assert.equal(reads, 1, 'une seule lecture du journal pour tous')
  assert.deepEqual(called('mediumia_campaign_wait_done').map((c) => [c.body.p_code_id, c.body.p_result]), [['parti', 'served'], ['perdu', 'retry']])
  assert.deepEqual([checked.counts.checked, checked.counts.uncertain], [2, 2])
  const down = await run([], { pending, readLog: async () => { throw new Error('panne') } })
  assert.deepEqual([down.done, down.counts.uncertain], [[], 4])
  await run(['a'], { state: 'paused', send: async () => assert.fail('pause') })
  assert.equal(called('mediumia_campaign_wait_next').length, 0)
})

test('réservation : échéance lisible, à l’heure de Paris', () => {
  assert.equal(reservedUntilText('2027-01-03T08:00:00Z'), 'dimanche 3 janvier à 9 h (heure de Paris)')
  assert.equal(reservedUntilText('2027-01-07T23:00:00Z'), 'jeudi 7 janvier à 23 h 59 (heure de Paris)')
})
