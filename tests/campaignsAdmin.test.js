import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { campaignState, campaignWindow, handleCampaignsAdmin } from '../lib/campaignsAdmin.js'
import { DECORS } from '../src/enveloppe/palette.js'
import { DEFAULT_APPEARANCE, LINK_SOURCES, PALETTES, SEALS, campaignLink, cleanAppearance, cleanCampaign, cleanSource, slugFor, sourceFrom, sourceLabel, withoutTracking } from '../lib/campaignOptions.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const ID = '11111111-1111-4111-8111-111111111111'
const FORM = { name: 'L’Enveloppe des Possibles', giftTitle: 'Un tirage offert', giftDescription: 'Trois cartes', message: 'Bonjour,\r\n\r\n\r\n\r\nbonne année', appearance: DEFAULT_APPEARANCE, startDay: '2027-01-01', endDay: '2027-01-07', quota: '300', dailyEmailLimit: '30', aiBudgetUsd: '30' }
const ROW = { id: ID, slug: 's', name: 'N', gift_title: 'G', gift_description: 'D', message: 'M', appearance: {}, starts_at: '2026-12-31T23:00:00Z', ends_at: '2027-01-07T23:00:00Z', quota: 300, granted_count: 12, status: 'active', emergency_stop: false, ai_budget_microusd: '30000000', daily_email_limit: 30 }

function fakeDb({ result = { data: { id: ID }, error: null }, rows = [ROW] } = {}) {
  const log = []
  const answers = Array.isArray(result) ? [...result] : null
  const api = { select: () => api, order: () => api, limit: async () => ({ data: rows, error: null }), eq: (k, v) => { log.push(['eq', k, v]); return api }, insert: (row) => { log.push(['insert', row]); return api }, update: (row) => { log.push(['update', row]); return api }, maybeSingle: async () => (answers ? answers.shift() : result) }
  return { log, from: () => api, rpc: async (name, args) => { log.push([name, args]); return { data: { visits: 1, sources: [] }, error: null } } }
}
const post = (db, input, options) => handleCampaignsAdmin({ db, userId: 'u1', method: 'POST', input }, options)

test('dates de Paris : du 1er au 7 janvier 2027 inclus, et passage à l’heure d’été', () => {
  assert.deepEqual(campaignWindow('2027-01-01', '2027-01-07'), { starts_at: '2026-12-31T23:00:00.000Z', ends_at: '2027-01-07T23:00:00.000Z' })
  assert.deepEqual(campaignWindow('2027-03-27', '2027-03-28'), { starts_at: '2027-03-26T23:00:00.000Z', ends_at: '2027-03-28T22:00:00.000Z' })
  assert.equal(campaignState(ROW, Date.parse('2026-12-31T22:59:59Z')), 'upcoming')
  assert.equal(campaignState(ROW, Date.parse('2026-12-31T23:00:00Z')), 'open')
  assert.equal(campaignState(ROW, Date.parse('2027-01-07T22:59:59Z')), 'open')
  assert.equal(campaignState(ROW, Date.parse('2027-01-07T23:00:00Z')), 'ended')
  assert.equal(campaignState({ ...ROW, granted_count: 300 }, Date.parse('2027-01-02T00:00:00Z')), 'full')
  assert.equal(campaignState({ ...ROW, emergency_stop: true }, Date.parse('2027-01-02T00:00:00Z')), 'paused')
})

test('réglages : chaque champ est vérifié par le serveur', async () => {
  const { campaign } = cleanCampaign(FORM)
  assert.equal(campaign.message, 'Bonjour,\n\nbonne année')
  assert.deepEqual([campaign.quota, campaign.dailyEmailLimit, campaign.aiBudgetUsd], [300, 30, 30])
  for (const [patch, error] of [
    [{ name: 'x' }, 'name_invalid'], [{ message: '' }, 'message_invalid'], [{ message: 'a'.repeat(2001) }, 'message_invalid'], [{ quota: 0 }, 'quota_invalid'], [{ quota: '-5' }, 'quota_invalid'], [{ quota: '1e9' }, 'quota_invalid'],
    [{ startDay: '2027-02-30' }, 'dates_invalid'], [{ endDay: '2026-12-31' }, 'dates_invalid'], [{ startDay: 'demain' }, 'dates_invalid'], [{ aiBudgetUsd: 1001 }, 'ai_budget_invalid'], [{ dailyEmailLimit: '' }, 'daily_email_invalid'],
    [{ appearance: { ...DEFAULT_APPEARANCE, intro: '' } }, 'intro_invalid'],
  ]) {
    const db = fakeDb()
    assert.deepEqual(await post(db, { op: 'save', ...FORM, ...patch }), { status: 400, body: { error } })
    assert.equal(db.log.length, 0)
  }
  // Une apparence inconnue revient aux valeurs sûres : jamais de couleur ou d'adresse libre.
  assert.deepEqual(cleanAppearance({ palette: 'url(x)', seal: '__proto__', particles: 'constructor' }), DEFAULT_APPEARANCE)
})

test('création en brouillon, modification sans toucher à l’activation', async () => {
  const db = fakeDb({ result: [{ data: null, error: { code: '23505' } }, { data: { id: ID }, error: null }] })
  assert.equal((await post(db, { op: 'save', ...FORM, status: 'active', granted_count: 0 })).status, 200)
  const inserts = db.log.filter(([name]) => name === 'insert').map(([, row]) => row)
  assert.deepEqual(inserts.map((r) => r.slug), ['l-enveloppe-des-possibles', 'l-enveloppe-des-possibles-2027-01'])
  assert.ok(inserts.every((r) => r.status === 'draft' && !('granted_count' in r)))
  const edit = fakeDb()
  await post(edit, { op: 'save', id: ID, ...FORM, status: 'active', emergency_stop: false, granted_count: 0 })
  const [, row] = edit.log.find(([name]) => name === 'update')
  assert.ok(!('status' in row) && !('emergency_stop' in row) && !('granted_count' in row) && !('slug' in row))
  assert.deepEqual(await post(fakeDb({ result: { data: null, error: { code: '23514' } } }), { op: 'save', id: ID, ...FORM }), { status: 409, body: { error: 'quota_below_granted' } })
})

test('activation, suspension, arrêt d’urgence', async () => {
  for (const [input, expected] of [[{ op: 'status', status: 'active' }, { status: 'active' }], [{ op: 'status', status: 'suspended' }, { status: 'suspended' }], [{ op: 'emergency', stop: true }, { emergency_stop: true }], [{ op: 'emergency', stop: false }, { emergency_stop: false }]]) {
    const db = fakeDb()
    assert.equal((await post(db, { id: ID, ...input })).status, 200)
    const [, row] = db.log.find(([name]) => name === 'update')
    for (const [key, value] of Object.entries(expected)) assert.equal(row[key], value)
    assert.equal(Object.keys(row).length, 3)
    assert.equal(row.updated_by, 'u1')
  }
  for (const input of [{ op: 'status', status: 'draft', id: ID }, { op: 'emergency', stop: 'oui', id: ID }, { op: 'delete', id: ID }, { op: 'status', status: 'active', id: '1 or 1=1' }]) assert.equal((await post(fakeDb(), input)).status, 400)
})

test('chiffres : paiements d’essai comptés seulement hors production', async () => {
  for (const [env, sandbox] of [['production', false], ['preview', true]]) {
    const db = fakeDb()
    const { body } = await handleCampaignsAdmin({ db, userId: 'u1', method: 'GET' }, { env: { VERCEL_ENV: env }, now: Date.parse('2027-01-02T00:00:00Z') })
    assert.equal(db.log.find(([name]) => name === 'mediumia_campaign_stats')[1].p_include_sandbox, sandbox)
    const [campaign] = body.campaigns
    assert.deepEqual([campaign.startDay, campaign.endDay, campaign.state, campaign.aiBudgetUsd], ['2027-01-01', '2027-01-07', 'open', 30])
  }
})

test('liens : réseau et campagne, rien d’autre ; identifiants publicitaires effacés de l’adresse', () => {
  for (const source of LINK_SOURCES) {
    const url = new URL(campaignLink('enveloppe', source))
    assert.deepEqual([...url.searchParams.keys()], ['utm_source', 'utm_medium', 'utm_campaign'])
    // Le lien donné revient bien sous la même origine dans les chiffres.
    assert.equal(sourceFrom(url.searchParams.get('utm_source'), url.searchParams.get('utm_medium')), source)
  }
  assert.equal(new Set(LINK_SOURCES.map(sourceLabel)).size, LINK_SOURCES.length)
  assert.equal(withoutTracking('?utm_source=facebook&fbclid=1&ttclid=2&gclid=3&igsh=4&etat=full'), '?etat=full')
  assert.equal(withoutTracking('?fbclid=1'), '')
  assert.deepEqual([sourceFrom('ig', ''), sourceFrom('Facebook', 'cpc'), sourceFrom('jean@x.fr', ''), sourceFrom('', '')], ['instagram', 'facebook-pub', 'autre', 'direct'])
  assert.deepEqual([cleanSource('tiktok-pub'), cleanSource('email-pub'), cleanSource('constructor'), cleanSource('<b>')], ['tiktok-pub', 'autre', 'autre', 'autre'])
  assert.equal(slugFor('L’Été à 2 !'), 'l-ete-a-2')
})

test('administration : réservée au compte MediumIA, avant tout traitement', () => {
  const admin = read('api/rdv-admin.js')
  const block = admin.slice(admin.indexOf("case 'campaigns'"), admin.indexOf("case 'pro-members'"))
  assert.ok(block.indexOf('pilotage_forbidden') > 0 && block.indexOf('pilotage_forbidden') < block.indexOf('handleCampaignsAdmin('))
  assert.match(read('scripts/apply-secretariat-windows.mjs'), /canSeePilotage \? \[\] : \['aujourdhui', 'campagnes'\]/)
})

test('page de l’enveloppe : seule, légère, sans traceur, calme si les animations sont réduites', () => {
  const html = read('enveloppe.html')
  assert.match(read('vite.config.js'), /'enveloppe\.html'/)
  const { rewrites } = JSON.parse(read('vercel.json'))
  assert.ok(rewrites.some((r) => r.source === '/enveloppe' && r.destination === '/enveloppe.html'))
  const shared = html.match(/og:image" content="https:\/\/mediumia\.fr\/([^"]+)"/)[1]
  assert.ok(existsSync(new URL(`../public/${shared}`, import.meta.url)))
  // Les images préchargées et chaque choix de l'administration existent vraiment.
  const images = [...html.matchAll(/\/(src\/enveloppe\/images\/[\w-]+\.webp)/g)].map((m) => m[1])
  assert.ok(images.length >= 5)
  for (const path of [...images, ...Object.keys(SEALS).map((s) => `src/enveloppe/images/sceau-${s}.webp`)]) assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path)
  assert.deepEqual(Object.keys(DECORS), Object.keys(PALETTES))
  const files = ['main.jsx', 'EnveloppePage.jsx', 'Enveloppe.jsx', 'Foret.jsx', 'api.js', 'demo.js'].map((f) => read(`src/enveloppe/${f}`)).join('\n')
  // Aucun pixel ni script publicitaire ; aucun service appelé en dehors du site.
  assert.doesNotMatch(html + files, /fbq|connect\.facebook|analytics\.tiktok|googletagmanager|gtag\(/)
  assert.doesNotMatch(files, /https?:\/\/(?!mediumia\.fr)/)
  assert.doesNotMatch(files, /process\.env|SERVICE_ROLE|localStorage/)
  assert.match(files, /useState\(false\)[\s\S]*checked=\{optIn\}/)
  // Compte déjà connecté : la session est seulement lue, et la bibliothèque n'est chargée
  // que si elle existe. Rien n'est écrit sur l'appareil.
  const session = read('src/lib/accountSession.js')
  assert.doesNotMatch(session, /setItem|removeItem|document\.cookie|https?:/)
  assert.match(session, /if \(!stored\) return null\n\s*const \{ supabase \} = await import\('\.\/supabase\.js'\)/)
  assert.doesNotMatch(files, /from '\.\.\/lib\/supabase\.js'/)
  assert.match(files, /hostname\.endsWith\('\.vercel\.app'\)/)
  const css = read('src/enveloppe/enveloppe.css')
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/)
  for (const [, block] of css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n?\}\n/g)) assert.doesNotMatch(block, /\b(width|height|top|left|margin)\s*:/)
})

test('page de l’enveloppe : l’ouverture se joue à chaque visite, sauf pour qui vient chercher son cadeau', () => {
  const page = read('src/enveloppe/EnveloppePage.jsx')
  assert.match(page, /useState\(\(\) => \(arrival\.link \|\| awaitsLink\(\) \? 'open' : 'sealed'\)\)/)
  assert.doesNotMatch(page, /opened/)
  assert.match(page, /if \(stage === 'opening'\) reveal\(\)/)
  // Animations réduites : une ouverture aussi, en fondus seulement.
  const css = read('src/enveloppe/enveloppe.css')
  const calm = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  for (const [, name] of calm.matchAll(/animation: (env-[\w-]+)/g)) {
    const frames = css.match(new RegExp(`@keyframes ${name} \\{(.*)\\}`))[1]
    assert.doesNotMatch(frames, /transform/, name)
  }
  assert.match(calm, /env-lumiere-opening \{ animation/)
})

test('accueil : l’invitation reste après la prise de rendez-vous, sans fenêtre ni bandeau', () => {
  const invitation = read('src/components/CampaignInvitation.jsx')
  assert.doesNotMatch(invitation, /position: ?fixed|className="[^"]*\bfixed\b|role="dialog"|aria-modal/)
  assert.match(invitation, /if \(!campaign\) return null/)
  const home = read('src/components/HomeGrowthPath.jsx')
  assert.ok(home.indexOf('<CampaignInvitation />') > home.indexOf('export function QuizInvite('))
  assert.doesNotMatch(read('src/components/rdv/RdvDashboard.jsx') + read('src/components/FormationPage.jsx'), /CampaignInvitation/)
})

test('accueil : les petites enveloppes flottent sans rien couvrir, et seulement pendant une campagne', () => {
  const small = read('src/components/PetitesEnveloppes.jsx')
  assert.match(small, /if \(!campaign\) return null/)
  assert.equal(small.match(/<a /g).length, 1)
  assert.match(small, /href="\/enveloppe\?utm_source=site"/)
  assert.match(small, /aria-label=\{`\$\{campaign\.intro\}/)
  const hero = read('src/components/CosmicLibraryHero.jsx')
  assert.ok(hero.indexOf('<PetitesEnveloppes />') > hero.indexOf('href="/rdv/sebastien-seguin?src=home-hero"'))
  const css = read('src/styles/petites-enveloppes.css')
  assert.doesNotMatch(css, /position: fixed/)
  assert.match(css, /\.petites-enveloppes \{ position: absolute;[^}]*pointer-events: none/)
  assert.match(css, /prefers-reduced-motion: reduce\) \{\n[^}]*animation: none/)
  // Une seule demande au serveur pour les deux annonces, et jamais de démonstration sur mediumia.fr.
  const banner = read('src/lib/campaignBanner.js')
  assert.equal(banner.match(/fetch\(/g).length, 1)
  assert.match(banner, /data\.configured === false && window\.location\.hostname\.endsWith\('\.vercel\.app'\)/)
  assert.doesNotMatch(small + read('src/components/CampaignInvitation.jsx'), /fetch\(/)
})

test('ChronoSphère : un tirage offert ne fait pas oublier un pack payé', () => {
  const page = read('src/components/ChronospherePage.jsx')
  assert.match(page, /if \(offered && previousPack && previousPack !== packToken\) setPackAside\(previousPack\)/)
  assert.match(page, /if \(aside\) localStorage\.setItem\(PACK_TOKEN_KEY, aside\)/)
  assert.equal(page.match(/forgetPack\(\)/g).length, 3)
})

test('confidentialité : la page l’explique', () => {
  assert.match(read('src/components/LegalPages.jsx'), /campagnes et tirages offerts[\s\S]*empreinte illisible[\s\S]*ne transmettons aucune donnée personnelle à ces réseaux/)
})
