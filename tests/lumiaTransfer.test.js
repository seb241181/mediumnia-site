import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TRANSFER_REFUSALS, buyerTransfer, hasGivenAway, ownerTransfer } from '../lib/lumiaTransfer.js'
import { normalizeLumiaEmail as normalize } from '../lib/lumiaOracle.js'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const hash = v => 'h:' + v
const db = (data, error = null) => { const calls = []; return { calls, async rpc(name, args) { calls.push([name, args]); return { data, error } } } }
const body = { from: ' Achat@example.invalid ', to: 'Recoit@example.invalid' }

test('vérifier ne demande jamais d’écriture, transférer exige le numéro vérifié et l’accord', async () => {
  const d = db({ state: 'ready', serial: 7 })
  assert.equal((await ownerTransfer({ db: d, actor: 'o', body: { ...body, serial: 7, confirmed: true }, normalize, hash, commit: false })).state, 'ready')
  assert.equal(d.calls[0][1].p_serial, null)
  assert.deepEqual([d.calls[0][1].p_from_hash, d.calls[0][1].p_to_email], ['h:achat@example.invalid', 'recoit@example.invalid'])
  for (const extra of [{}, { serial: 7 }, { confirmed: true }, { serial: '0', confirmed: true }, { serial: 7, confirmed: 'oui' }])
    assert.equal((await ownerTransfer({ db: d, actor: 'o', body: { ...body, ...extra }, normalize, hash, commit: true })).http, 400)
  assert.equal(d.calls.length, 1)
  await ownerTransfer({ db: d, actor: 'o', body: { ...body, serial: 7, confirmed: true }, normalize, hash, commit: true })
  assert.equal(d.calls[1][1].p_serial, 7)
})

test('chaque refus de la base a une explication, sans faux succès', async () => {
  const sql = read('supabase/migrations/20261228210000_lumia_access_transfer.sql')
  const states = new Set([...sql.matchAll(/'state','([a-z_]+)'/g)].map(m => m[1]))
  for (const state of ['ready', 'done']) states.delete(state)
  assert.deepEqual([...states].sort(), Object.keys(TRANSFER_REFUSALS).sort())
  for (const state of states) {
    const r = await ownerTransfer({ db: db({ state }), actor: 'o', body, normalize, hash, commit: false })
    assert.deepEqual([r.http, r.error], [409, TRANSFER_REFUSALS[state]])
  }
  await assert.rejects(ownerTransfer({ db: db(null, { code: 'PGRST202' }), actor: 'o', body, normalize, hash, commit: false }))
})

test('l’acheteur ne transmet que son propre accès, adresse écrite deux fois', async () => {
  const d = db({ state: 'done', serial: 3 }), user = { id: 'moi' }
  const go = b => buyerTransfer({ db: d, user, serial: 3, body: b, normalize, hash })
  assert.equal((await go({ to: 'a@b.fr', again: 'a@b.fe', confirmed: true })).http, 400)
  assert.equal((await go({ to: 'a@b.fr', again: 'a@b.fr' })).http, 400)
  assert.equal(d.calls.length, 0)
  assert.deepEqual(await go({ to: 'a@b.fr', again: 'A@b.fr', confirmed: true, from: 'autre@b.fr', serial: 99 }), { http: 200, state: 'done' })
  assert.deepEqual([d.calls[0][1].p_actor, d.calls[0][1].p_from_hash, d.calls[0][1].p_serial, d.calls[0][1].p_channel], ['moi', null, 3, 'buyer'])
  // Ne dit pas à l'acheteur si l'autre personne a déjà un compte ou un accès.
  const refus = await buyerTransfer({ db: db({ state: 'already', account: true }), user, serial: 3, body: { to: 'a@b.fr', again: 'a@b.fr', confirmed: true }, normalize, hash })
  assert.equal(refus.http, 409); assert.equal(refus.state, undefined); assert.doesNotMatch(refus.error, /déjà un/)
})

test('une adresse qui a donné son accès ne reçoit pas un second droit par erreur', async () => {
  const table = rows => ({ from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: rows, error: rows ? null : {} }) }) }) }) })
  assert.equal(await hasGivenAway(table([{ id: 1 }]), 'h'), true)
  assert.equal(await hasGivenAway(table([]), 'h'), false)
  await assert.rejects(hasGivenAway(table(null), 'h'))
  assert.match(read('lib/lumiaOracle.js'), /'transferCheck','transferCommit'\]\.includes\(action\)\) \{\n\s+const owner=await requireLumiaOwner/)
})

test('le transfert ne touche ni aux conversations, ni aux commandes, ni au nombre d’accès', () => {
  const sql = read('supabase/migrations/20261228210000_lumia_access_transfer.sql').replace(/--.*$/gm, '')
  const writes = [...sql.matchAll(/\b(?:update|insert into|delete from)\s+(public\.\w+)/g)].map(m => m[1])
  assert.deepEqual([...new Set(writes)].sort(), ['public.lumia_access_log', 'public.lumia_access_notifications', 'public.lumia_access_transfers', 'public.lumia_collector_access'])
  assert.doesNotMatch(sql, /insert into public\.lumia_collector_access|issued_at=/)
  for (const file of ['src/components/LumiaGive.jsx', 'src/components/rdv/OracleTransfer.jsx', 'lib/lumiaTransfer.js']) assert.ok(!read(file).includes('—'), file)
})
