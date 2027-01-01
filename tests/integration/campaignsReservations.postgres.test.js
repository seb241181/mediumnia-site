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
const reserve = (id, hash) => `select mediumia_campaign_wait_reserve('${id}','${randomUUID()}','${hash}','${hash}','${h('x')}','${h(`${id}-r-${hash}`)}','direct',true)`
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
    psql(done(id, 'max', 'served'))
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

  await t.test('e-mail refusé au premier envoi : cadeau et place libérés, inscription gardée', async () => {
    const id = campaign({ quota: 1 })
    list(id, ['un', 'deux'])
    await take(id)
    assert.equal((await take(id)).reason, 'full')
    psql(done(id, 'deux', 'retry'))
    assert.equal(json(done(id, 'un', 'later')), true)
    assert.equal(one(`mediumia_campaign_taken('${id}',0,now())`), '0')
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '0')
    assert.equal(one(`count(*) from mediumia_campaign_waitlist where campaign_id='${id}'`), '2')
    assert.equal((await take(id)).emailHash, h('deux'), 'la suivante passe')
  })

  const age = (id, by) => psql(`update mediumia_campaign_waitlist set sending_at=sending_at-interval '${by}' where campaign_id='${id}' and sending_at is not null`)
  const pending = (id) => json(`select mediumia_campaign_wait_pending('${id}')`)
  const figures = (id) => json(`select mediumia_campaign_waiting('${id}')`)

  await t.test('coupure longue : même réservation et même lien à la relance, une seule relance, premier lien toujours bon', async () => {
    const id = campaign({ quota: 1 })
    list(id, ['doute'])
    const sent = await take(id)
    age(id, '40 minutes')
    assert.deepEqual(pending(id), [], 'moins d’une heure : on n’y touche pas')
    age(id, '20 hours')
    psql('select mediumia_campaign_cleanup()')
    assert.deepEqual(pending(id).map((r) => [r.emailHash, r.codeId]), [[h('doute'), sent.id]])
    assert.equal(await take(id), null, 'pas de second e-mail tant que le doute dure')
    psql(`update mediumia_campaign_codes set created_at=created_at-interval '1 day' where campaign_id='${id}'; update mediumia_campaign_reservations set expires_at=expires_at-interval '1 day' where campaign_id='${id}'`)
    const both = await Promise.all([psqlAsync(done(id, 'doute', 'retry', sent.id)), psqlAsync(done(id, 'doute', 'retry', sent.id))])
    assert.deepEqual(both.sort(), [false, true])
    const again = (await Promise.all([take(id), take(id), take(id)])).filter(Boolean)
    assert.equal(again.length, 1)
    assert.deepEqual([again[0].ok, again[0].id, again[0].linkHash, again[0].resumed], [true, sent.id, sent.linkHash, true])
    assert.ok(Date.parse(again[0].reservedUntil) - Date.now() >= 47.99 * 3_600_000, 'échéance repoussée, jamais raccourcie')
    assert.equal(one(`count(*) from mediumia_campaign_codes where campaign_id='${id}'`), '1')
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '1', 'la relance compte dans le jour où elle part')
    assert.equal(json(claim(id, 'doute')).outcome, 'granted', 'lien du premier e-mail')
    age(id, '20 hours')
    assert.deepEqual(pending(id), [], 'cadeau ouvert : plus de doute')
    assert.equal(one(`count(*) from mediumia_campaign_waitlist where campaign_id='${id}'`), '0')
  })

  await t.test('doute persistant : cadeau gardé même après l’échéance, signalé, puis rendu une fois le doute levé', async () => {
    const id = campaign({ quota: 1 })
    psql(ask(id, 'autre')); list(id, ['doute'])
    const sent = await take(id)
    assert.equal(figures(id).uncertain, 0, 'envoi en cours : pas une anomalie')
    age(id, '3 days')
    psql(`update mediumia_campaign_reservations set expires_at=now()-interval '1 day' where campaign_id='${id}'`)
    psql('select mediumia_campaign_cleanup()')
    assert.equal(json(claim(id, 'autre')).reason, 'full')
    const seen = figures(id)
    assert.deepEqual([seen.reserved, seen.expired, seen.waiting, seen.uncertain], [1, 0, 0, 1])
    assert.ok(Date.parse(seen.uncertainSince) < Date.now() - 2 * 86_400_000)
    assert.equal(json(done(id, 'doute', 'served', sent.id)), true)
    assert.deepEqual([figures(id).reserved, figures(id).expired, figures(id).uncertain], [0, 1, 0])
    assert.equal(json(claim(id, 'autre')).outcome, 'granted', 'restitution automatique')
    assert.equal(json(claim(id, 'doute')).reason, 'full')
    assert.equal(granted(id), 1)
  })

  await t.test('changement de journée : compteur remis à zéro à minuit UTC, rien compté deux fois, total intact', async () => {
    const id = campaign({ quota: 4, day: 2 })
    list(id, names('m', 5))
    const first = [await take(id), await take(id), await take(id)]
    assert.deepEqual(first.map((r) => r.ok || r.reason), [true, true, 'daily_limit'])
    psql(done(id, 'm2', 'retry')); psql(done(id, 'm0', 'served')); psql(done(id, 'm1', 'retry'))
    // m1 : relancée le même jour, sa place du jour est déjà comptée.
    const same = await take(id)
    assert.deepEqual([same.ok, same.id], [true, first[1].id])
    psql(done(id, 'm1', 'retry'))
    // La veille à 23 h 59 min 59 s, puis minuit pile : deux journées différentes.
    psql(`update mediumia_campaign_codes set created_at=mediumia_utc_day(now())-interval '1 second' where campaign_id='${id}'`)
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '0')
    assert.equal(one(`mediumia_campaign_today('${id}',mediumia_utc_day(now())-interval '1 second')`), '2')
    const next = await Promise.all(names('x', 4).map(() => take(id)))
    assert.equal(next.filter((r) => r?.ok).length, 2)
    assert.ok(next.some((r) => r?.id === first[1].id), 'la relance passe en premier')
    assert.equal(one(`mediumia_campaign_today('${id}',now())`), '2')
    assert.equal(one(`mediumia_campaign_taken('${id}',granted_count,now()) from mediumia_campaigns where id='${id}'`), '3')
    psql(`update mediumia_campaign_waitlist set sending_at=null where campaign_id='${id}' and code_id is null; update mediumia_campaign_codes set created_at=created_at-interval '1 day' where campaign_id='${id}'`)
    const last = await Promise.all([take(id), take(id)])
    assert.deepEqual(last.filter(Boolean).map((r) => r.ok || r.reason).sort(), ['full', true], 'nouveau jour, mais le total de 4 tient')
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
      assert.equal(one(`has_table_privilege('${role}','mediumia_campaign_reservations','select') or has_function_privilege('${role}','mediumia_campaign_wait_reserve(uuid,uuid,text,text,text,text,text,boolean)','execute') or has_function_privilege('${role}','mediumia_campaign_wait_done(uuid,text,text,uuid)','execute') or has_function_privilege('${role}','mediumia_campaign_wait_pending(uuid)','execute') or has_function_privilege('${role}','mediumia_campaign_claim(uuid,text,text,text,text,text)','execute')`), 'f')
    }
  })
})
