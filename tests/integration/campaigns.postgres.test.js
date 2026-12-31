/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'

// Fonctions SQL réelles des campagnes : quota, doublons, dates, arrêt d'urgence, budget IA,
// avec de vraies connexions simultanées. Base PostgreSQL jetable, aucune base distante.
//   CAMPAIGNS_PG_TEMPLATE=<base modèle>  PGHOST=…  PGPORT=…  PGUSER=…  node --test tests/integration/campaigns.postgres.test.js
const template = process.env.CAMPAIGNS_PG_TEMPLATE
const db = `campagnes_it_${process.pid}`
const h = (value) => createHash('sha256').update(String(value)).digest('hex')

function psql(sql, base = db) {
  const r = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', base, '-c', sql], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}
function psqlAsync(sql) {
  return new Promise((resolve, reject) => {
    const child = spawn('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', sql])
    let out = ''; let err = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { err += d })
    child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err))))
  })
}
const json = (text) => JSON.parse(text.split('\n').filter(Boolean).pop())
const newCampaign = ({ quota = 5, status = 'active', from = "now()-interval '1 day'", to = "now()+interval '1 day'", mails = 1000, budget = 30000000 } = {}) =>
  psql(`insert into mediumia_campaigns(slug,name,gift_title,gift_description,message,starts_at,ends_at,quota,status,daily_email_limit,ai_budget_microusd)
        values('t-${randomUUID().slice(0, 8)}','Test','Cadeau','Un cadeau','Un message de test',${from},${to},${quota},'${status}',${mails},${budget}) returning id`)
const codeSql = (id, who, code = '123456', source = 'direct', optin = null) =>
  `select mediumia_campaign_request_code('${id}','${h(who)}','${h(who)}','${h(code)}','${h(`${id}lien${who}${Math.random()}`)}','${source}',${optin ? `'${optin}'` : 'null'})`
const claimSql = (id, who, code = '123456') => `select mediumia_campaign_claim('${id}','${h(who)}','${h(code)}',null,'${h(`jeton${id}${who}`)}','courtesy-2026-v1')`
const count = (sql) => Number(psql(`select count(*) from ${sql}`))
// Une demande de tirage comme le fait la page ChronoSphère.
const drawFor = (id, who) => json(psql(`select consume_chronosphere_pack_credit('${h(`jeton${id}${who}`)}','${h(`demande${who}`)}')`))

test('campagnes : fonctions SQL réelles', { skip: !template }, async (t) => {
  psql(`create database "${db}" template "${template}"`, 'postgres')
  t.after(() => psql(`drop database if exists "${db}"`, 'postgres'))

  await t.test('60 personnes au même instant pour 10 cadeaux : exactement 10 attributions', async () => {
    const id = newCampaign({ quota: 10 })
    const people = Array.from({ length: 60 }, (_, i) => `p${i}`)
    psql(people.map((p) => codeSql(id, p)).join(';'))
    const results = (await Promise.all(people.map((p) => psqlAsync(claimSql(id, p))))).map(json)
    assert.equal(results.filter((r) => r.outcome === 'granted').length, 10)
    assert.equal(results.filter((r) => r.reason === 'full').length, 50)
    assert.equal(count(`mediumia_campaign_claims where campaign_id='${id}'`), 10)
    assert.equal(count(`chronosphere_credit_packs where grant_reference like 'campaign:${id}:%'`), 10)
    assert.equal(psql(`select granted_count from mediumia_campaigns where id='${id}'`), '10')
  })

  await t.test('40 clics simultanés de la même personne : un seul cadeau, toujours le même', async () => {
    const id = newCampaign({ quota: 10 })
    psql(codeSql(id, 'double'))
    const results = (await Promise.all(Array.from({ length: 40 }, () => psqlAsync(claimSql(id, 'double'))))).map(json)
    assert.equal(results.filter((r) => r.outcome === 'granted').length, 1)
    assert.equal(results.filter((r) => r.outcome === 'already_granted').length, 39)
    assert.equal(count(`chronosphere_credit_packs where grant_reference like 'campaign:${id}:%'`), 1)
  })

  await t.test('le dernier cadeau, demandé deux fois par la même personne, reste acquis une fois le quota atteint', () => {
    const id = newCampaign({ quota: 1 })
    psql(codeSql(id, 'dernier'))
    assert.equal(json(psql(claimSql(id, 'dernier'))).outcome, 'granted')
    assert.equal(json(psql(claimSql(id, 'dernier'))).outcome, 'already_granted')
    assert.equal(json(psql(codeSql(id, 'trop-tard'))).reason, 'full')
  })

  await t.test('sans code vérifié, avec un mauvais code ou celui d’un autre : rien', () => {
    const id = newCampaign()
    assert.equal(json(psql(claimSql(id, 'inconnu'))).reason, 'code_expired')
    psql(codeSql(id, 'lea', '111111'))
    for (let i = 0; i < 4; i += 1) assert.equal(json(psql(claimSql(id, 'lea', '999999'))).reason, 'code_invalid')
    assert.equal(json(psql(claimSql(id, 'lea', '999999'))).reason, 'code_locked')
    // Même le bon code est refusé après cinq erreurs.
    assert.equal(json(psql(claimSql(id, 'lea', '111111'))).reason, 'code_locked')
    assert.equal(count(`mediumia_campaign_claims where campaign_id='${id}'`), 0)
    psql(`update mediumia_campaign_codes set attempts=0, expires_at=now()-interval '1 second' where campaign_id='${id}'`)
    assert.equal(json(psql(claimSql(id, 'lea', '111111'))).reason, 'code_expired')
  })

  await t.test('essais de codes en rafale : cinq essais au total, pas un de plus', async () => {
    const id = newCampaign()
    psql(codeSql(id, 'force', '424242'))
    const results = (await Promise.all(Array.from({ length: 30 }, (_, i) => psqlAsync(claimSql(id, 'force', String(100000 + i)))))).map(json)
    assert.ok(results.every((r) => r.ok === false))
    assert.equal(psql(`select attempts from mediumia_campaign_codes where campaign_id='${id}'`), '5')
  })

  await t.test('les dates sont tenues par la base, à la seconde', () => {
    const early = newCampaign({ from: "now()+interval '1 hour'" })
    assert.equal(json(psql(codeSql(early, 'a'))).reason, 'upcoming')
    const late = newCampaign({ from: "now()-interval '2 days'", to: "now()-interval '1 second'" })
    assert.equal(json(psql(codeSql(late, 'a'))).reason, 'ended')
    const state = (at) => psql(`select mediumia_campaign_state('active',false,starts_at,ends_at,0,300,'${at}') from mediumia_campaigns where slug='enveloppe-des-possibles'`)
    assert.equal(state('2026-12-31 23:59:59 Europe/Paris'), 'upcoming')
    assert.equal(state('2027-01-01 00:00:00 Europe/Paris'), 'open')
    assert.equal(state('2027-01-07 23:59:59 Europe/Paris'), 'open')
    assert.equal(state('2027-01-08 00:00:00 Europe/Paris'), 'ended')
    // Code demandé avant la fin, utilisé après : refusé.
    const closing = newCampaign()
    psql(codeSql(closing, 'b'))
    psql(`update mediumia_campaigns set ends_at=now()-interval '1 second' where id='${closing}'`)
    assert.equal(json(psql(claimSql(closing, 'b'))).reason, 'ended')
  })

  await t.test('brouillon, suspension et arrêt d’urgence ferment la porte', () => {
    const draft = newCampaign({ status: 'draft' })
    assert.equal(json(psql(codeSql(draft, 'a'))).reason, 'draft')
    const id = newCampaign()
    psql(codeSql(id, 'a'))
    psql(`update mediumia_campaigns set status='suspended' where id='${id}'`)
    assert.equal(json(psql(claimSql(id, 'a'))).reason, 'paused')
    psql(`update mediumia_campaigns set status='active', emergency_stop=true where id='${id}'`)
    assert.equal(json(psql(claimSql(id, 'a'))).reason, 'paused')
    psql(`update mediumia_campaigns set emergency_stop=false where id='${id}'`)
    assert.equal(json(psql(claimSql(id, 'a'))).outcome, 'granted')
  })

  await t.test('la part d’e-mails du jour tient, même en rafale', async () => {
    const id = newCampaign({ mails: 7, quota: 100 })
    const results = (await Promise.all(Array.from({ length: 40 }, (_, i) => psqlAsync(codeSql(id, `m${i}`))))).map(json)
    assert.equal(results.filter((r) => r.ok).length, 7)
    assert.equal(results.filter((r) => r.reason === 'daily_limit').length, 33)
    const other = newCampaign()
    assert.equal(json(psql(codeSql(other, 'x'))).ok, true)
    assert.equal(json(psql(codeSql(other, 'x'))).reason, 'too_soon')
  })

  await t.test('le cadeau est un crédit offert, à zéro euro, sans aucune trace de paiement', () => {
    const id = newCampaign()
    psql(codeSql(id, 'zero')); psql(claimSql(id, 'zero'))
    assert.equal(psql(`select grant_kind,product_type,amount_cents,credits_total,credits_remaining,paypal_order_id is null,paypal_capture_id is null,paypal_env is null,captured_at is null from chronosphere_credit_packs where grant_reference like 'campaign:${id}:%'`), 'courtesy|gift1|0|1|1|t|t|t|t')
    assert.equal(count('rdv_financial_entries'), 0)
  })

  await t.test('l’accord aux actualités est rendu une seule fois, puis l’adresse disparaît', () => {
    const id = newCampaign()
    psql(codeSql(id, 'optin', '123456', 'facebook', 'optin@example.org'))
    assert.equal(json(psql(claimSql(id, 'optin'))).optinEmail, 'optin@example.org')
    assert.equal(json(psql(claimSql(id, 'optin'))).optinEmail, null)
    assert.equal(count("mediumia_campaign_codes where optin_email is not null"), 0)
  })

  await t.test('plafond IA : les tirages lancés ensemble ne le dépassent jamais, les packs achetés passent toujours', async () => {
    const id = newCampaign({ quota: 30, budget: 500000 }) // 5 réservations de 0,10 $
    const people = Array.from({ length: 20 }, (_, i) => `ia${i}`)
    psql([...people.map((p) => codeSql(id, p)), ...people.map((p) => claimSql(id, p))].join(';'))
    const draws = people.map((p) => drawFor(id, p).draw_id)
    const results = (await Promise.all(draws.map((d) => psqlAsync(`select mediumia_campaign_ai_reserve('${d}')`)))).map(json)
    const ok = results.filter((r) => r.ok)
    assert.equal(ok.length, 5)
    assert.equal(results.filter((r) => r.reason === 'ai_budget_reached').length, 15)
    // Coût réel plus bas que la réservation : la différence est rendue au budget.
    for (const r of ok) assert.equal(psql(`select mediumia_campaign_ai_settle('${r.usageId}',30000,4000,2500,'m',false,true)`), 't')
    assert.equal(psql(`select mediumia_campaign_ai_settle('${ok[0].usageId}',1,1,1,'m',false,true)`), 'f')
    const refused = draws[results.findIndex((r) => !r.ok)]
    assert.equal(json(psql(`select mediumia_campaign_ai_reserve('${refused}')`)).ok, true)
    const stats = json(psql(`select mediumia_campaign_stats('${id}')`))
    assert.equal(stats.ai.costMicrousd, 150000)
    assert.equal(stats.ai.reservedMicrousd, 100000)

    psql(`update mediumia_campaigns set emergency_stop=true where id='${id}'`)
    assert.equal(json(psql(`select mediumia_campaign_ai_reserve('${refused}')`)).reason, 'emergency_stop')
    // Un client qui a payé n'est jamais concerné par la campagne.
    psql(`insert into chronosphere_credit_packs(pack_token_hash,paypal_order_id,paypal_capture_id,paypal_env,amount_cents,credits_remaining,status,consent_version,consent_accepted_at,captured_at) values('${h('payant')}','O1','C1','live',990,3,'active','v',now(),now())`)
    const paid = json(psql(`select consume_chronosphere_pack_credit('${h('payant')}','${h('d')}')`))
    assert.deepEqual(json(psql(`select mediumia_campaign_ai_reserve('${paid.draw_id}')`)), { ok: true })
  })

  await t.test('un tirage relancé en boucle s’arrête à six appels, même lancés ensemble', async () => {
    const id = newCampaign()
    psql([codeSql(id, 'boucle'), claimSql(id, 'boucle')].join(';'))
    const draw = drawFor(id, 'boucle').draw_id
    const results = (await Promise.all(Array.from({ length: 12 }, () => psqlAsync(`select mediumia_campaign_ai_reserve('${draw}')`)))).map(json)
    assert.equal(results.filter((r) => r.ok).length, 6)
    assert.equal(results.filter((r) => r.reason === 'too_many_attempts').length, 6)
  })

  await t.test('statistiques : sources, tirages faits, achats postérieurs au cadeau seulement', () => {
    const id = newCampaign()
    psql([`select mediumia_campaign_count('${id}','visit','facebook')`, `select mediumia_campaign_count('${id}','visit','facebook')`, `select mediumia_campaign_count('${id}','open','facebook')`, `select mediumia_campaign_count('${id}','visit','tiktok')`].join(';'))
    psql([codeSql(id, 'cliente@example.org', '123456', 'facebook'), claimSql(id, 'cliente@example.org'), codeSql(id, 'ancien@example.org', '123456', 'tiktok'), claimSql(id, 'ancien@example.org')].join(';'))
    const draw = drawFor(id, 'cliente@example.org')
    psql(`select complete_chronosphere_pack_draw('${draw.draw_id}','{"x":1}','${draw.claim_id}')`)
    const entry = (mail, when) => `insert into rdv_financial_entries(practitioner_id,booking_id,source,entry_kind,direction,payment_method,occurred_at,gross_cents,net_cents,vat_cents,vat_rate_bps,customer_email) values(gen_random_uuid(),gen_random_uuid(),'mediumia','arrhes','income','paypal',${when},3000,3000,0,0,'${mail}')`
    psql([entry(' Cliente@Example.org ', "now()+interval '1 minute'"), entry('ancien@example.org', "now()-interval '3 days'")].join(';'))
    const s = json(psql(`select mediumia_campaign_stats('${id}')`))
    assert.deepEqual([s.visits, s.opens, s.gifts, s.draws, s.buyers, s.purchases, s.purchasesCents], [3, 1, 2, 1, 1, 1, 3000])
    assert.deepEqual(s.sources.find((x) => x.source === 'facebook'), { source: 'facebook', visits: 2, opens: 1, gifts: 1, draws: 1, buyers: 1 })
  })

  await t.test('message invisible avant l’ouverture, brouillon jamais montré', () => {
    psql("update mediumia_campaigns set status='draft'")
    assert.equal(psql('select mediumia_campaign_current(null)'), '')
    const id = newCampaign({ from: "now()+interval '1 hour'" })
    const upcoming = json(psql('select mediumia_campaign_current(null)'))
    assert.deepEqual([upcoming.id, upcoming.state, upcoming.message], [id, 'upcoming', null])
    psql(`update mediumia_campaigns set starts_at=now()-interval '1 minute' where id='${id}'`)
    assert.equal(json(psql('select mediumia_campaign_current(null)')).message, 'Un message de test')
  })

  await t.test('le public n’a accès à rien : ni tables, ni fonctions', () => {
    const tables = ['mediumia_campaigns', 'mediumia_campaign_claims', 'mediumia_campaign_codes', 'mediumia_campaign_daily', 'mediumia_campaign_ai_usage']
    for (const role of ['anon', 'authenticated']) {
      for (const table of tables) assert.throws(() => psql(`set role ${role}; select * from ${table}`), /permission denied/)
      for (const call of ["mediumia_campaign_current(null)", "mediumia_campaign_stats(gen_random_uuid())", "mediumia_campaign_claim(gen_random_uuid(),'a','b',null,'c','d')", "mediumia_campaign_request_code(gen_random_uuid(),'a','a','a','a','a')", 'mediumia_campaign_ai_reserve(gen_random_uuid())', "mediumia_campaign_ai_settle(gen_random_uuid(),0,0,0,'',false,true)", "mediumia_campaign_count(gen_random_uuid(),'visit','x')", 'mediumia_campaign_cleanup()']) {
        assert.throws(() => psql(`set role ${role}; select ${call}`), /permission denied/, `${role} ${call}`)
      }
    }
    assert.equal(psql(`select count(*) from pg_class where relname = any('{${tables.join(',')}}') and relrowsecurity`), '5')
    assert.equal(psql("set role service_role; select count(*) from mediumia_campaigns").length > 0, true)
  })

  await t.test('dernier rempart : la base refuse un quota dépassé et un doublon écrits à la main', () => {
    const id = newCampaign({ quota: 1 })
    psql([codeSql(id, 'seul'), claimSql(id, 'seul')].join(';'))
    assert.throws(() => psql(`update mediumia_campaigns set granted_count=2 where id='${id}'`), /mediumia_campaigns_quota/)
    assert.throws(() => psql(`update mediumia_campaigns set quota=0 where id='${id}'`), /violates check/)
    assert.throws(() => psql(`insert into mediumia_campaign_claims(campaign_id,email_hash,contact_hash,pack_id) select campaign_id,email_hash,contact_hash,gen_random_uuid() from mediumia_campaign_claims where campaign_id='${id}'`), /one_per_email|foreign key/)
  })
})
