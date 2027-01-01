/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Brevo, lien magique et comptes vérifiés : fonctions SQL réelles, connexions simultanées.
// Base PostgreSQL jetable, aucune base distante. Le modèle est celui d'AVANT la migration
// des e-mails : elle est appliquée ici, sur une campagne déjà ouverte avec des cadeaux donnés.
//   CAMPAIGNS_PG_BEFORE=<base modèle>  PGHOST=…  PGPORT=…  PGUSER=…  node --test tests/integration/campaignsEmails.postgres.test.js
const template = process.env.CAMPAIGNS_PG_BEFORE
const db = `campagnes_mails_${process.pid}`
const MIGRATION = fileURLToPath(new URL('../../supabase/migrations/20270101120000_emails_brevo_lien_magique.sql', import.meta.url))
const h = (value) => createHash('sha256').update(String(value)).digest('hex')

function psql(sql, base = db) {
  const r = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', base, ...(Array.isArray(sql) ? sql : ['-c', sql])], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}
const psqlAsync = (sql) => new Promise((resolve, reject) => {
  const child = spawn('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', sql])
  let out = ''; let err = ''
  child.stdout.on('data', (d) => { out += d })
  child.stderr.on('data', (d) => { err += d })
  child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err))))
})
const json = (text) => JSON.parse(text.split('\n').filter(Boolean).pop())
const count = (sql) => Number(psql(`select count(*) from ${sql}`))
const newCampaign = ({ quota = 50, mails = 1000, provider = null, to = "now()+interval '3 days'", status = 'active' } = {}) =>
  psql(`insert into mediumia_campaigns(slug,name,gift_title,gift_description,message,starts_at,ends_at,quota,status,daily_email_limit${provider ? ',email_provider' : ''})
        values('t-${randomUUID().slice(0, 8)}','Test','Cadeau','Un cadeau','Un message de test',now()-interval '1 day',${to},${quota},'${status}',${mails}${provider ? `,'${provider}'` : ''}) returning id`)
const link = (id, who) => h(`${id}-lien-${who}`)
// Sans p_brevo : la demande telle que l'envoie le site en ligne avant ce changement.
const askSql = (id, who, brevo = null) => `select mediumia_campaign_request_code(p_campaign_id=>'${id}',p_email_hash=>'${h(who)}',p_contact_hash=>'${h(who)}',p_code_hash=>'${h('123456')}',p_link_hash=>'${link(id, who)}',p_source=>'direct',p_optin_email=>null${brevo === null ? '' : `,p_brevo=>${brevo}`})`
const openSql = (id, who) => `select mediumia_campaign_claim('${id}','${h(who)}',null,'${link(id, who)}','${h(`jeton${id}${who}`)}','courtesy-2026-v1')`
const codeSql = (id, who) => `select mediumia_campaign_claim('${id}','${h(who)}','${h('123456')}',null,'${h(`jeton${id}${who}`)}','courtesy-2026-v1')`
const accountSql = (id, who, n = '') => `select mediumia_campaign_claim_account('${id}','${h(who)}','${h(who)}','${h(`hasard${Math.random()}`)}','${h(`compte${who}${n}${Math.random()}`)}','direct','${h(`jeton${id}${who}`)}','courtesy-2026-v1')`
const current = (id) => json(psql(`select mediumia_campaign_current((select slug from mediumia_campaigns where id='${id}'))`))

test('e-mails de campagne : base réelle', { skip: !template }, async (t) => {
  psql(`create database "${db}" template "${template}"`, 'postgres')
  t.after(() => psql(`drop database if exists "${db}"`, 'postgres'))

  // Une campagne déjà ouverte : un cadeau utilisé, un cadeau pas encore utilisé, un lien pas encore ouvert.
  const live = newCampaign({ quota: 300, mails: 30 })
  psql([askSql(live, 'servie'), openSql(live, 'servie'), askSql(live, 'en-reserve'), openSql(live, 'en-reserve'), askSql(live, 'pas-encore')].join(';'))
  const drawn = json(psql(`select consume_chronosphere_pack_credit('${h(`jeton${live}servie`)}','${h('tirage')}')`))
  psql(`select complete_chronosphere_pack_draw('${drawn.draw_id}','{"x":1}','${drawn.claim_id}')`)
  const photo = () => psql(`select md5(string_agg(to_jsonb(k)::text,'' order by k.id)) from mediumia_campaign_claims k`) + psql(`select md5(string_agg(to_jsonb(p)::text,'' order by p.id)) from chronosphere_credit_packs p`)
    + psql(`select md5(string_agg((to_jsonb(c)-'channel')::text,'' order by c.id)) from mediumia_campaign_codes c`) + psql(`select md5(string_agg((to_jsonb(c)-'email_provider')::text,'' order by c.id)) from mediumia_campaigns c`)
  const before = photo()
  psql(['-1', '-f', MIGRATION])

  await t.test('la migration ne touche ni aux cadeaux, ni aux liens envoyés, ni aux réglages', () => {
    assert.equal(photo(), before)
    assert.equal(psql(`select email_provider,daily_email_limit,ai_budget_microusd from mediumia_campaigns where slug='enveloppe-des-possibles'`), 'resend|30|15000000')
    assert.equal(json(psql(openSql(live, 'servie'))).outcome, 'already_used')
    assert.equal(json(psql(openSql(live, 'en-reserve'))).outcome, 'already_granted')
    assert.equal(json(psql(openSql(live, 'pas-encore'))).outcome, 'granted')
    assert.equal(psql(`select granted_count from mediumia_campaigns where id='${live}'`), '3')
  })

  await t.test('le site d’avant continue de fonctionner : demande sans p_brevo, par code ou par lien', () => {
    const id = newCampaign()
    assert.equal(json(psql(askSql(id, 'ancien'))).ok, true)
    assert.equal(json(psql(codeSql(id, 'ancien'))).outcome, 'granted')
    assert.equal(psql(`select channel from mediumia_campaign_codes where campaign_id='${id}'`), 'resend')
  })

  await t.test('Brevo seulement si la campagne le demande ET si le site sait s’en servir', () => {
    assert.equal(json(psql(askSql(newCampaign(), 'a', true))).provider, 'resend')
    const id = newCampaign({ provider: 'brevo' })
    assert.equal(json(psql(askSql(id, 'a', true))).provider, 'brevo')
    assert.equal(json(psql(askSql(id, 'b', false))).provider, 'resend')
    assert.equal(psql(`select string_agg(channel,',' order by created_at) from mediumia_campaign_codes where campaign_id='${id}'`), 'brevo,resend')
    assert.throws(() => psql(`update mediumia_campaigns set email_provider='autre' where id='${id}'`), /violates check/)
  })

  await t.test('retour arrière ou clé Brevo absente : Resend est protégé à 30, malgré une limite de 250', async () => {
    const id = newCampaign({ provider: 'brevo', mails: 250, quota: 300 })
    const results = (await Promise.all(Array.from({ length: 50 }, (_, i) => psqlAsync(askSql(id, `r${i}`))))).map(json)
    assert.deepEqual([results.filter((r) => r.ok).length, results.filter((r) => r.reason === 'daily_limit').length], [30, 20])
    assert.equal(json(psql(askSql(id, 'suite', true))).provider, 'brevo')
  })

  await t.test('compte vérifié : un cadeau, tout de suite, le même à chaque retour', async () => {
    const id = newCampaign()
    const results = (await Promise.all(Array.from({ length: 30 }, (_, i) => psqlAsync(accountSql(id, 'lea', i))))).map(json)
    assert.deepEqual([results.filter((r) => r.outcome === 'granted').length, results.filter((r) => r.outcome === 'already_granted').length], [1, 29])
    assert.equal(count(`chronosphere_credit_packs where grant_reference like 'campaign:${id}:%'`), 1)
    assert.equal(psql(`select channel,count(*) from mediumia_campaign_codes where campaign_id='${id}' group by 1`), 'account|1')
    assert.equal(psql(`select grant_kind,product_type,amount_cents from chronosphere_credit_packs where grant_reference like 'campaign:${id}:%'`), 'courtesy|gift1|0')
  })

  await t.test('compte et e-mail : la même adresse ne reçoit jamais deux cadeaux', async () => {
    const id = newCampaign()
    psql(askSql(id, 'double'))
    const results = (await Promise.all([openSql(id, 'double'), accountSql(id, 'double'), openSql(id, 'double'), accountSql(id, 'double')].map(psqlAsync))).map(json)
    assert.equal(results.filter((r) => r.outcome === 'granted').length, 1)
    assert.ok(results.every((r) => r.ok))
    assert.equal(count(`mediumia_campaign_claims where campaign_id='${id}'`), 1)
  })

  await t.test('compte : dates, suspension, arrêt d’urgence et quota total tiennent aussi', async () => {
    assert.equal(json(psql(accountSql(newCampaign({ to: "now()-interval '1 second'" }), 'a'))).reason, 'ended')
    assert.equal(json(psql(accountSql(newCampaign({ status: 'suspended' }), 'a'))).reason, 'paused')
    assert.equal(json(psql(accountSql(newCampaign({ status: 'draft' }), 'a'))).reason, 'draft')
    const stop = newCampaign()
    psql(`update mediumia_campaigns set emergency_stop=true where id='${stop}'`)
    assert.equal(json(psql(accountSql(stop, 'a'))).reason, 'paused')
    const id = newCampaign({ quota: 8 })
    const people = Array.from({ length: 40 }, (_, i) => `q${i}`)
    psql(people.filter((_, i) => i % 2).map((p) => askSql(id, p)).join(';'))
    const results = (await Promise.all(people.map((p, i) => psqlAsync(i % 2 ? openSql(id, p) : accountSql(id, p))))).map(json)
    assert.deepEqual([results.filter((r) => r.outcome === 'granted').length, results.filter((r) => r.reason === 'full').length], [8, 32])
  })

  await t.test('quota du jour commun aux e-mails et aux comptes, même en rafale', async () => {
    const id = newCampaign({ mails: 12, quota: 200 })
    const results = (await Promise.all(Array.from({ length: 60 }, (_, i) => psqlAsync(i % 2 ? askSql(id, `j${i}`, true) : accountSql(id, `j${i}`))))).map(json)
    assert.equal(results.filter((r) => r.ok).length, 12)
    assert.equal(results.filter((r) => r.reason === 'daily_limit').length, 48)
    // Une personne déjà servie retrouve son cadeau même quand la journée est complète.
    const served = results.findIndex((r) => r.outcome === 'granted')
    assert.equal(json(psql(accountSql(id, `j${served}`))).outcome, 'already_granted')
    assert.equal(count(`mediumia_campaign_codes where campaign_id='${id}'`), 12)
  })

  await t.test('journée complète : annoncée avec l’heure de reprise, sauf le dernier jour', () => {
    const id = newCampaign({ mails: 1 })
    assert.deepEqual([current(id).todayFull, current(id).reopensAt], [false, null])
    psql(askSql(id, 'seule'))
    const full = current(id)
    assert.equal(full.state, 'open')
    assert.equal(full.todayFull, true)
    assert.equal(new Date(full.reopensAt).toISOString(), new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 + 86_400_000).toISOString())
    psql(`update mediumia_campaigns set ends_at=now()+interval '1 second' where id='${id}'`)
    assert.deepEqual([current(id).todayFull, current(id).reopensAt], [true, null])
    // Hier ne compte plus.
    psql(`update mediumia_campaigns set ends_at=now()+interval '3 days' where id='${id}'; update mediumia_campaign_codes set created_at=mediumia_utc_day(now())-interval '1 second' where campaign_id='${id}'`)
    assert.equal(current(id).todayFull, false)
  })

  await t.test('plafond IA : il s’applique aussi aux cadeaux pris par un compte', async () => {
    const id = newCampaign()
    psql(`update mediumia_campaigns set ai_budget_microusd=300000 where id='${id}'`)
    const people = Array.from({ length: 8 }, (_, i) => `ia${i}`)
    psql(people.map((p) => accountSql(id, p)).join(';'))
    const draws = people.map((p) => json(psql(`select consume_chronosphere_pack_credit('${h(`jeton${id}${p}`)}','${h(p)}')`)).draw_id)
    const results = (await Promise.all(draws.map((d) => psqlAsync(`select mediumia_campaign_ai_reserve('${d}')`)))).map(json)
    assert.deepEqual([results.filter((r) => r.ok).length, results.filter((r) => r.reason === 'ai_budget_reached').length], [3, 5])
  })

  await t.test('nouvelles : limite et messagerie réglables, 50 par Resend au plus sans Brevo', () => {
    psql(`insert into mediumia_marketing_subscriptions(email,status,confirmed_at,consent_text_version,consent_text_sha256,unsubscribe_token_hash) select 'a'||i||'@exemple.fr','subscribed',now(),'v','${h('v')}',encode(sha256(convert_to('u'||i,'UTF8')),'hex') from generate_series(1,120) i`)
    const letter = randomUUID()
    assert.equal(psql(`select mediumia_newsletter_start('${letter}','Sujet','Un message assez long','Voir','/ateliers',gen_random_uuid())`), 'started')
    const take = (args) => psql(`select count(*), coalesce(min(provider),'') from mediumia_newsletter_claim('${letter}',500${args})`)
    // Le site d'avant appelle sans p_brevo : 50 au plus, comme aujourd'hui.
    assert.equal(take(''), '50|resend')
    assert.equal(take(''), '0|')
    psql("update mediumia_email_settings set newsletter_provider='brevo', newsletter_daily_limit=100")
    assert.equal(take(''), '0|')
    assert.equal(take(',true'), '50|brevo')
    assert.equal(take(',true'), '0|')
    psql('update mediumia_email_settings set newsletter_daily_limit=250')
    assert.equal(take(',true'), '20|brevo')
    assert.equal(count(`mediumia_newsletter_sends where newsletter_id='${letter}' and attempts=1`), 120)
    // Messagerie au bout de sa journée : la personne reste à servir, sans essai perdu.
    const one = psql(`select email from mediumia_newsletter_sends where newsletter_id='${letter}' and status='sending' limit 1`)
    assert.equal(psql(`select mediumia_newsletter_finish('${letter}','${one}','release')`), 't')
    assert.equal(psql(`select status||'|'||attempts||'|'||coalesce(claimed_at::text,'-') from mediumia_newsletter_sends where newsletter_id='${letter}' and email='${one}'`), 'queued|0|-')
    assert.equal(psql(`select mediumia_newsletter_finish('${letter}','${one}','release')`), 'f')
    assert.equal(psql(`select mediumia_newsletter_finish('${letter}','${one}','autre')`), 'f')
  })

  await t.test('le public n’a accès à rien de nouveau', () => {
    for (const role of ['anon', 'authenticated']) {
      for (const call of ['select * from mediumia_email_settings', "select mediumia_campaign_claim_account(gen_random_uuid(),'a','a','a','a','a','a','a')", "select mediumia_campaign_request_code(gen_random_uuid(),'a','a','a','a','a',null,true)", 'select * from mediumia_newsletter_claim(gen_random_uuid(),1,true)', "select mediumia_newsletter_finish(gen_random_uuid(),'a','release')", 'select mediumia_campaign_today(gen_random_uuid(),now())', 'select mediumia_utc_day(now())']) {
        assert.throws(() => psql(`set role ${role}; ${call}`), /permission denied/, `${role} ${call}`)
      }
    }
    assert.equal(psql("select relrowsecurity from pg_class where relname='mediumia_email_settings'"), 't')
    assert.equal(psql('set role service_role; select newsletter_provider from mediumia_email_settings'), 'brevo')
  })
})
