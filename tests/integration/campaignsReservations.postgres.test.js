/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Liste d'attente : un e-mail envoyé = une enveloppe garantie. Fonctions SQL réelles et
// connexions simultanées, base PostgreSQL jetable (même modèle que campaignsEmails).
//   CAMPAIGNS_PG_BEFORE=<base modèle>  PGHOST=…  PGPORT=…  PGUSER=…  node --test tests/integration/campaignsReservations.postgres.test.js
const template = process.env.CAMPAIGNS_PG_BEFORE
const db = `campagnes_reserve_${process.pid}`
const MIGRATIONS = ['20270101120000_emails_brevo_lien_magique', '20270101160000_mediumia_campaign_waitlist', '20270101180000_mediumia_campaign_reservations']
  .map((name) => fileURLToPath(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url)))
const h = (value) => createHash('sha256').update(String(value)).digest('hex')
const psql = (sql, base = db) => {
  const r = spawnSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', base, ...(Array.isArray(sql) ? sql : ['-c', sql])], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr)
  return r.stdout.trim()
}
const psqlAsync = (sql) => new Promise((resolve, reject) => {
  const child = spawn('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', db, '-c', sql])
  let out = ''; let err = ''
  child.stdout.on('data', (d) => { out += d }); child.stderr.on('data', (d) => { err += d })
  child.on('close', (code) => (code === 0 ? resolve(JSON.parse(out.trim().split('\n').pop())) : reject(new Error(err))))
})
const json = (sql) => JSON.parse(psql(sql).split('\n').pop())
const one = (sql) => psql(`select ${sql}`)
const campaign = ({ quota = 50, day = 1000, to = "now()+interval '5 days'", budget = 15000000 } = {}) =>
  psql(`insert into mediumia_campaigns(slug,name,gift_title,gift_description,message,starts_at,ends_at,quota,status,daily_email_limit,email_provider,ai_budget_microusd)
        values('t-${randomUUID().slice(0, 8)}','Test','Cadeau','Un cadeau','Un message de test',now()-interval '1 day',${to},${quota},'active',${day},'brevo',${budget}) returning id`)
const list = (id, names) => psql(`insert into mediumia_campaign_waitlist(campaign_id,email_hash,email,created_at) values ${names.map((n, i) => `('${id}','${h(n)}','${n}@exemple.fr',now()-interval '1 day'+interval '${i} seconds')`).join(',')}`)
const next = (id) => `select coalesce(mediumia_campaign_wait_next('${id}'),'{}'::jsonb)`
const reserve = (id, hash) => `select mediumia_campaign_wait_reserve('${id}','${hash}','${hash}','${h('x')}','${h(`${id}-r-${hash}`)}','direct',true)`
const ask = (id, who) => `select mediumia_campaign_request_code('${id}','${h(who)}','${h(who)}','${h('x')}','${h(`${id}-r-${h(who)}`)}','direct',null,true)`
const claim = (id, who) => `select mediumia_campaign_claim('${id}','${h(who)}',null,'${h(`${id}-r-${h(who)}`)}','${h(`jeton${id}${who}`)}','courtesy-2026-v1')`
const account = (id, who) => `select mediumia_campaign_claim_account('${id}','${h(who)}','${h(who)}','${h('x')}','${h(randomUUID())}','direct','${h(`jeton${id}${who}`)}','courtesy-2026-v1')`
const done = (id, who, result, code = null) => `select to_jsonb(mediumia_campaign_wait_done('${id}','${h(who)}','${result}'${code ? `,'${code}'` : ''}))`
const take = async (id) => { const n = await psqlAsync(next(id)); return n.emailHash ? { ...n, ...await psqlAsync(reserve(id, n.emailHash)) } : null }
const granted = (id) => Number(one(`granted_count from mediumia_campaigns where id='${id}'`))
const names = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i}`)

test('liste d’attente : enveloppe garantie, base réelle', { skip: !template }, async (t) => {
  psql(`create database "${db}" template "${template}"`, 'postgres')
  t.after(() => psql(`drop database if exists "${db}"`, 'postgres'))
  for (const file of MIGRATIONS) psql(['-1', '-f', file])

  await t.test('40 concurrents en même temps que 12 réservations : chaque réservé a son cadeau, jamais plus que le total', async () => {
    const id = campaign({ quota: 20 })
    const rivals = names('rival', 40); const waiting = names('attend', 12)
    psql(rivals.map((w) => ask(id, w)).join(';'))
    list(id, waiting)
    const [reserved, open] = await Promise.all([Promise.all(waiting.map(() => take(id))), Promise.all(rivals.map((w) => psqlAsync(claim(id, w))))])
    const held = reserved.filter((r) => r?.ok)
    const won = open.filter((r) => r.ok).length
    assert.equal(new Set(reserved.filter(Boolean).map((r) => r.emailHash)).size, 12, 'chacun pris une seule fois')
    assert.equal(held.length + won, 20)
    assert.ok(open.filter((r) => !r.ok).every((r) => r.reason === 'full'))
    // Les perdants insistent pendant la réservation : rien.
    assert.ok((await Promise.all(rivals.map((w) => psqlAsync(claim(id, w))))).filter((r) => r.outcome === 'granted').length === 0)
    const served = waiting.filter((w) => held.some((r) => r.emailHash === h(w)))
    const opened = await Promise.all([...served, ...served].map((w) => psqlAsync(claim(id, w))))
    assert.equal(opened.filter((r) => r.outcome === 'granted').length, held.length, 'tous servis, même en double clic')
    assert.ok(opened.every((r) => r.ok))
    assert.equal(granted(id), 20)
  })

  await t.test('tout est réservé : fermé pour les autres, ouvert pour son bénéficiaire, puis libéré à l’échéance', async () => {
    const id = campaign({ quota: 2 })
    psql(ask(id, 'autre')); list(id, ['lea', 'max'])
    const [a] = [await take(id), await take(id)]
    assert.ok(Date.parse(a.reservedUntil) - Date.now() >= 47.99 * 3_600_000)
    assert.ok(Date.parse(a.reservedUntil) - Date.now() <= 49.01 * 3_600_000)
    assert.equal(new Date(a.reservedUntil).getUTCMinutes(), 0)
    assert.equal(json(claim(id, 'autre')).reason, 'full')
    assert.equal(json(ask(id, 'nouvelle')).reason, 'full')
    assert.equal(json(account(id, 'nouvelle')).reason, 'full')
    assert.equal(json(`select mediumia_campaign_current((select slug from mediumia_campaigns where id='${id}'))`).state, 'full')
    assert.equal(json(claim(id, 'lea')).outcome, 'granted')
    assert.equal(json(claim(id, 'lea')).outcome, 'already_granted')
    assert.equal(json(claim(id, 'autre')).reason, 'full', 'celui de Max reste à Max')
    psql(`update mediumia_campaign_reservations set expires_at=now()-interval '1 second' where campaign_id='${id}'`)
    assert.equal(json(claim(id, 'autre')).outcome, 'granted')
    assert.equal(json(claim(id, 'max')).reason, 'full')
    assert.equal(granted(id), 2)
  })

  await t.test('quota du jour : réservations et demandes ordinaires partagent la même limite, en rafale', async () => {
    const id = campaign({ quota: 300, day: 10 })
    list(id, names('j', 15))
    const all = await Promise.all([...names('j', 15).map(() => take(id)), ...names('o', 15).map((w) => psqlAsync(ask(id, w)))])
    assert.equal(all.filter((r) => r?.ok).length, 10)
    assert.ok(all.filter((r) => r && !r.ok).every((r) => r.reason === 'daily_limit'))
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '10')
  })

  await t.test('compte connecté : la réservation sert, même journée pleine, sans compter deux fois', async () => {
    const id = campaign({ quota: 5, day: 1 })
    list(id, ['compte'])
    assert.ok((await take(id)).ok)
    assert.equal(json(account(id, 'inconnu')).reason, 'daily_limit')
    assert.equal(json(account(id, 'compte')).outcome, 'granted')
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '1')
  })

  await t.test('e-mail refusé : cadeau et place libérés, inscription gardée à son rang', async () => {
    const id = campaign({ quota: 1 })
    list(id, ['un', 'deux'])
    const first = await take(id)
    assert.equal((await take(id)).reason, 'full')
    psql(done(id, 'deux', 'keep'))
    assert.equal(json(done(id, 'un', 'keep')), true)
    assert.equal(one(`mediumia_campaign_taken('${id}',0,now())`), '0')
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '0')
    assert.equal(one(`count(*) from mediumia_campaign_waitlist where campaign_id='${id}'`), '2')
    assert.equal((await take(id)).emailHash, first.emailHash, 'toujours la première')
  })

  await t.test('envoi incertain : toujours réservé et inscrit, une seule relance même vérifié deux fois', async () => {
    const id = campaign()
    list(id, ['doute'])
    const sent = await take(id)
    assert.deepEqual(json(`select mediumia_campaign_wait_pending('${id}')`), [], 'envoi en cours : on n’y touche pas')
    psql(`update mediumia_campaign_waitlist set sending_at=now()-interval '1 hour' where campaign_id='${id}'`)
    psql('select mediumia_campaign_cleanup()')
    assert.deepEqual(json(`select mediumia_campaign_wait_pending('${id}')`), [{ emailHash: h('doute'), codeId: sent.id }])
    assert.equal(one(`mediumia_campaign_taken('${id}',0,now())`), '1')
    assert.equal(await take(id), null, 'pas de second e-mail tant que le doute dure')
    const both = await Promise.all([psqlAsync(done(id, 'doute', 'keep', sent.id)), psqlAsync(done(id, 'doute', 'keep', sent.id))])
    assert.deepEqual(both.sort(), [false, true])
    const again = await take(id)
    assert.ok(again.ok)
    assert.equal(json(done(id, 'doute', 'keep', sent.id)), false, 'une vérification en retard n’annule pas le nouvel envoi')
    psql(done(id, 'doute', 'served', again.id))
    assert.equal(one(`count(*) from mediumia_campaign_waitlist where campaign_id='${id}'`), '0')
    assert.equal(json(claim(id, 'doute')).outcome, 'granted')
  })

  await t.test('plafond IA : pas de promesse sans de quoi payer la lecture ; baisse du total refusée sous les réservations', async () => {
    const id = campaign({ budget: 100000 })
    list(id, ['a', 'b', 'c'])
    assert.ok((await take(id)).ok); assert.ok((await take(id)).ok)
    assert.equal((await take(id)).reason, 'ai_budget_reached')
    assert.throws(() => psql(`update mediumia_campaigns set quota=1 where id='${id}'`), /quota_below_reserved/)
    psql(`update mediumia_campaigns set quota=2 where id='${id}'`)
  })

  await t.test('fin de campagne : échéance jamais au-delà ; arrêt d’urgence : rien n’est réservé', async () => {
    const id = campaign({ to: "now()+interval '5 hours'" })
    list(id, ['tard', 'apres'])
    const r = await take(id)
    assert.equal(Date.parse(r.reservedUntil), Date.parse(one(`to_json(ends_at)#>>'{}' from mediumia_campaigns where id='${id}'`)))
    psql(`update mediumia_campaigns set emergency_stop=true where id='${id}'`)
    assert.equal((await take(id)).reason, 'paused')
  })

  await t.test('rien n’est accessible au public', () => {
    for (const role of ['anon', 'authenticated']) {
      assert.equal(one(`has_table_privilege('${role}','mediumia_campaign_reservations','select') or has_function_privilege('${role}','mediumia_campaign_wait_reserve(uuid,text,text,text,text,text,boolean)','execute') or has_function_privilege('${role}','mediumia_campaign_wait_done(uuid,text,text,uuid)','execute') or has_function_privilege('${role}','mediumia_campaign_wait_pending(uuid)','execute') or has_function_privilege('${role}','mediumia_campaign_claim(uuid,text,text,text,text,text)','execute')`), 'f')
    }
  })
})
