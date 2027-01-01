import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { handleNewsletterAdmin, publicWorkshop, saveWorkshopInterest } from '../lib/newsletter.js'
import { FIRST_NEWSLETTER, buildNewsletterEmail, cleanNewsletter, cleanWorkshop } from '../lib/newsletterMessage.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ID = '3b0c1f5e-7a52-4c1b-9d5e-1f2a3b4c5d6e'
const ENV = { VERCEL_ENV: 'production', BOOKING_NOTIFICATION_EMAIL: 'proprietaire@exemple.fr' }
const hash = (value) => createHash('sha256').update(value).digest('hex')
const tokenFor = (email) => `jeton-${email}`

function fakeDb({ queue = [], start = 'started', provider = 'resend' } = {}) {
  const status = new Map(queue.map((email) => [email, 'queued']))
  const calls = []
  return {
    calls, status,
    async rpc(name, args) {
      calls.push([name, args])
      if (name === 'mediumia_newsletter_start') return { data: start }
      if (name === 'mediumia_newsletter_claim') {
        const picked = [...status].filter(([, s]) => s === 'queued').slice(0, args.p_limit).map(([email]) => email)
        picked.forEach((email) => status.set(email, 'sending'))
        return { data: picked.map((email) => ({ email, unsubscribe_hash: hash(email === 'autre-cle@exemple.fr' ? 'x' : tokenFor(email)), provider })) }
      }
      status.set(args.p_email, ['retry', 'release'].includes(args.p_status) ? 'queued' : args.p_status)
      return { data: true }
    },
    from(table) {
      if (table === 'mediumia_email_settings') return {
        select: () => ({ maybeSingle: async () => ({ data: { newsletter_provider: provider, newsletter_daily_limit: 50 } }) }),
        upsert: async (row) => { calls.push(['settings', row]); return {} },
      }
      if (table === 'mediumia_newsletters') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { subject: 'Une nouvelle', message: 'Un message assez long', button_label: 'Oui', button_path: '/ateliers' } }) }) }) }
      return { select: () => ({ eq: async () => ({ data: [...status.values()].map((s) => ({ status: s })) }) }) }
    },
  }
}
const admin = (db, input, sent, env = ENV) => handleNewsletterAdmin({ db, userId: 'u', method: 'POST', input }, {
  env, tokenFor, pause: async () => {}, send: async (mail) => { sent.push(mail); return mail.to.startsWith('coupure') ? { status: 'error', uncertain: true } : mail.to.startsWith('refus') ? { status: 'error' } : { status: 'sent' } },
})

test('une nouvelle part une seule fois à chaque abonné, avec son lien de désinscription', async () => {
  const db = fakeDb({ queue: ['a@exemple.fr', 'coupure@exemple.fr', 'refus@exemple.fr', 'autre-cle@exemple.fr'] }), sent = []
  const result = await admin(db, { op: 'start', id: ID, ...FIRST_NEWSLETTER }, sent)
  assert.equal(result.status, 200)
  assert.deepEqual(sent.map((m) => m.to), ['a@exemple.fr', 'coupure@exemple.fr', 'refus@exemple.fr'])
  assert.match(sent[0].html, /#desinscription=jeton-a@exemple\.fr/)
  assert.deepEqual([...db.status.values()], ['sent', 'review', 'queued', 'skipped'])
  assert.equal(new Set(sent.map((m) => m.idempotencyKey)).size, 3)
  assert.ok(sent.every((m) => !m.idempotencyKey.includes('@')))
})

test('aucun envoi depuis un site de test, ni si la base refuse', async () => {
  for (const env of [{ VERCEL_ENV: 'preview' }, { ...ENV, MEDIUMIA_ISOLATED_TEST: 'true' }]) {
    const sent = [], db = fakeDb({ queue: ['a@exemple.fr'] })
    for (const op of ['test', 'start', 'continue']) assert.equal((await admin(db, { op, id: ID, ...FIRST_NEWSLETTER }, sent, env)).status, 409)
    assert.deepEqual([sent.length, db.calls.length], [0, 0])
  }
  const sent = []
  assert.equal((await admin(fakeDb({ queue: ['a@exemple.fr'], start: 'too_soon' }), { op: 'start', id: ID, ...FIRST_NEWSLETTER }, sent)).body.error, 'too_soon')
  assert.equal(sent.length, 0)
})

test('l’essai part uniquement chez Sébastien', async () => {
  const sent = [], db = fakeDb({ queue: ['a@exemple.fr'] })
  assert.equal((await admin(db, { op: 'test', ...FIRST_NEWSLETTER }, sent)).status, 200)
  assert.deepEqual(sent.map((m) => m.to), ['proprietaire@exemple.fr'])
  assert.match(sent[0].subject, /^\[Essai\]/)
  assert.equal(db.calls.length, 0)
})

test('messagerie des nouvelles : celle choisie par la base, arrêt net quand son quota est atteint', async () => {
  const db = fakeDb({ queue: ['a@exemple.fr', 'b@exemple.fr', 'c@exemple.fr'], provider: 'brevo' }), used = []
  const result = await handleNewsletterAdmin({ db, userId: 'u', method: 'POST', input: { op: 'continue', id: ID } }, {
    env: ENV, tokenFor, pause: async () => {},
    send: async (mail, provider) => { used.push([mail.to, provider]); return used.length === 2 ? { status: 'error', quotaReached: true } : { status: 'sent' } },
  })
  assert.deepEqual(used, [['a@exemple.fr', 'brevo'], ['b@exemple.fr', 'brevo']])
  assert.equal(result.body.paused, true)
  assert.deepEqual([...db.status.values()], ['sent', 'queued', 'queued'])
  assert.deepEqual(db.calls.filter(([name]) => name === 'mediumia_newsletter_finish').map(([, args]) => args.p_status), ['sent', 'release', 'release'])
})

test('réglages d’envoi : valeurs fermées, Brevo refusé sans sa clé', async () => {
  const db = fakeDb(), sent = []
  const env = { ...ENV, BREVO_API_KEY: '', BREVO_FROM_EMAIL: '' }
  for (const [input, error] of [[{ provider: 'autre', dailyLimit: 10 }, 'provider_invalid'], [{ provider: 'resend', dailyLimit: -1 }, 'daily_limit_invalid'], [{ provider: 'resend', dailyLimit: '1e3' }, 'daily_limit_invalid'], [{ provider: 'brevo', dailyLimit: 100 }, 'brevo_not_configured']]) {
    assert.equal((await admin(db, { op: 'settings', ...input }, sent, env)).body.error, error)
  }
  assert.equal(db.calls.length, 0)
  const ready = { ...env, BREVO_API_KEY: 'cle-fictive', BREVO_FROM_EMAIL: 'MediumIA <bonjour@exemple.fr>' }
  assert.deepEqual((await admin(db, { op: 'settings', provider: 'brevo', dailyLimit: '200' }, sent, ready)).body.settings, { provider: 'brevo', dailyLimit: 200 })
  assert.deepEqual([db.calls[0][1].newsletter_provider, db.calls[0][1].newsletter_daily_limit], ['brevo', 200])
})

test('le message est échappé et le bouton reste sur le site', () => {
  const mail = buildNewsletterEmail({ ...FIRST_NEWSLETTER, message: 'Bonjour <script>x</script>\n\nSuite' }, 'https://x/#d')
  assert.doesNotMatch(mail.html, /<script>/)
  assert.match(mail.html, /https:\/\/mediumia\.fr\/ateliers\?src=nouvelles/)
  assert.equal(cleanNewsletter({ ...FIRST_NEWSLETTER, buttonPath: 'https://ailleurs.example' }).error, 'button_invalid')
  assert.ok(cleanNewsletter(FIRST_NEWSLETTER).news)
  assert.doesNotMatch(JSON.stringify(FIRST_NEWSLETTER) + read('src/components/AteliersPage.jsx'), /—|–/)
})

test('intérêt pour les ateliers : saisie vérifiée, une ligne par adresse', async () => {
  const rows = []
  const db = { from: () => ({ select: () => ({ maybeSingle: async () => ({ data: { themes: ['Cartes', 'Voix'], places: 12, address: null } }) }), upsert: async (row, options) => { rows.push([row, options]); return {} } }) }
  assert.equal((await saveWorkshopInterest(db, { first_name: '', email: 'a@b.fr' })).body.error, 'first_name_required')
  assert.equal((await saveWorkshopInterest(db, { first_name: 'A', email: 'non' })).body.error, 'invalid_email')
  assert.equal((await saveWorkshopInterest(db, { first_name: 'A', email: 'a@b.fr', postal_code: '59' })).body.error, 'invalid_postal_code')
  assert.equal((await saveWorkshopInterest(db, { first_name: ' Claire ', email: ' A@B.fr ', themes: ['Cartes', 'inconnu'], moment: 'jamais', source: 'x', postal_code: '59 140' })).status, 200)
  const [row, options] = rows[0]
  assert.deepEqual([row.email, row.first_name, row.themes, row.moment, row.source, row.postal_code, options.onConflict], ['a@b.fr', 'Claire', ['Cartes'], 'any', 'direct', '59140', 'email'])
  assert.equal(rows.length, 1)
})

test('réglages de l’atelier : intitulés, places et lieu vérifiés, puis publiés', async () => {
  assert.equal(cleanWorkshop({ themes: ['  '] }).error, 'themes_invalid')
  for (const places of [0, 501, 2.5, 'x']) assert.equal(cleanWorkshop({ themes: ['A'], places }).error, 'places_invalid')
  let row = null
  const db = { from: () => ({ select: () => ({ maybeSingle: async () => ({ data: row }) }), upsert: async (next) => { row = next; return {} } }) }
  assert.equal((await publicWorkshop(db)).body.themes.length, 4)
  const sent = []
  const saved = await admin(db, { op: 'workshop', themes: [' Voix  douce ', 'Voix douce', 'Cartes', ''], places: '12', address: ' Salle des fêtes, 59140 Dunkerque ' }, sent)
  assert.equal(saved.status, 200)
  assert.deepEqual((await publicWorkshop(db)).body, { themes: ['Voix douce', 'Cartes'], places: 12, address: 'Salle des fêtes, 59140 Dunkerque' })
  await admin(db, { op: 'workshop', themes: ['Cartes'], places: '', address: '' }, sent)
  assert.deepEqual((await publicWorkshop(db)).body, { themes: ['Cartes'], places: null, address: '' })
  assert.equal(sent.length, 0)
})

test('administration seulement, tables fermées au public, page servie', () => {
  const adminApi = read('api/rdv-admin.js')
  const block = adminApi.slice(adminApi.indexOf("case 'nouvelles'"), adminApi.indexOf("case 'pro-members'"))
  assert.ok(block.indexOf('isProPlatformAdmin') < block.indexOf('handleNewsletterAdmin('))
  const sql = read('supabase/migrations/20261227200000_nouvelles_ateliers.sql')
  assert.equal((sql.match(/enable row level security/g) || []).length, 4)
  assert.doesNotMatch(sql, /(update|delete from|alter table|insert into) public\.(bookings|mediumia_marketing)/)
  assert.ok(JSON.parse(read('vercel.json')).rewrites.some((r) => r.source === '/ateliers'))
})
