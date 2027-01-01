import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { syncBrevoUnsubscribes } from '../lib/brevoUnsubscribes.js'
import { handleNewsletterAdmin } from '../lib/newsletter.js'

const ENV = { BREVO_API_KEY: 'cle', BREVO_FROM_EMAIL: 'MediumIA <a@exemple.fr>', VERCEL_ENV: 'production', BOOKING_NOTIFICATION_EMAIL: 'p@exemple.fr' }
const contact = (email, code, blockedAt = '2027-01-03T10:00:00Z') => ({ email, blockedAt, reason: { code } })
const pages = (contacts, seen = []) => async (url, init) => {
  seen.push([url, init]); const q = new URL(url).searchParams
  return Response.json({ contacts: contacts.slice(Number(q.get('offset')), Number(q.get('offset')) + Number(q.get('limit'))) })
}
function fakeDb(rows) {
  const calls = []
  return {
    calls,
    from: () => ({ select: () => ({ in: (_, emails) => ({ in: async (_c, status) => ({ data: rows.filter((r) => emails.includes(r.email) && status.includes(r.status || 'subscribed')) }) }) }) }),
    rpc: async (name, args) => { calls.push([name, args]); return { data: { ok: true } } },
  }
}

test('désinscription et signalement retirent l’abonné ; adresse en erreur, inconnue ou réabonnée : inchangée', async () => {
  const filler = Array.from({ length: 100 }, (_, i) => contact(`autre${i}@exemple.fr`, 'hardBounce'))
  const seen = [], db = fakeDb([
    { email: 'mail@exemple.fr', confirmed_at: '2027-01-01T10:00:00Z' }, { email: 'spam@exemple.fr', confirmed_at: '2027-01-01T10:00:00Z' },
    { email: 'rebond@exemple.fr' }, { email: 'retour@exemple.fr', confirmed_at: '2027-01-04T10:00:00Z' }, { email: 'deja@exemple.fr', status: 'unsubscribed' },
  ])
  const result = await syncBrevoUnsubscribes(db, { env: ENV, fetcher: pages([...filler, contact('Mail@Exemple.fr', 'unsubscribedViaEmail'), contact('spam@exemple.fr', 'contactFlaggedAsSpam'), contact('rebond@exemple.fr', 'hardBounce'), contact('retour@exemple.fr', 'unsubscribedViaEmail'), contact('deja@exemple.fr', 'unsubscribedViaEmail'), contact('inconnu@exemple.fr', 'unsubscribedViaEmail')], seen) })
  assert.deepEqual(result, { ok: true, withdrawn: 2 })
  assert.equal(seen.length, 2)
  assert.equal(seen[0][1].headers['api-key'], 'cle')
  assert.deepEqual(db.calls.map(([name, a]) => [name, a.p_email, a.p_event, a.p_source]), ['mail', 'spam'].map((n) => ['record_mediumia_marketing_consent', `${n}@exemple.fr`, 'withdrawn', 'provider']))
})

test('sans Brevo rien n’est lu ; lecture impossible : aucune nouvelle ne part', async () => {
  const never = async () => assert.fail('aucun appel attendu')
  assert.equal((await syncBrevoUnsubscribes(fakeDb([]), { env: {}, fetcher: never })).ok, true)
  for (const fetcher of [async () => new Response('{}', { status: 403 }), async () => { throw new Error('coupure') }]) {
    const db = fakeDb([])
    const sync = (base, options) => syncBrevoUnsubscribes(base, { ...options, fetcher })
    assert.equal((await sync(db, { env: ENV })).ok, false)
    const result = await handleNewsletterAdmin({ db, userId: 'u', method: 'POST', input: { op: 'continue', id: '3b0c1f5e-7a52-4c1b-9d5e-1f2a3b4c5d6e' } }, { env: ENV, sync, send: never })
    assert.deepEqual([result.status, result.body.error, db.calls.length], [503, 'unsubscribes_unavailable', 0])
  }
})

test('rendez-vous, paiements et commandes : Resend seul. Brevo ne sert qu’aux cadeaux et aux nouvelles', () => {
  const users = ['lib', 'api'].flatMap((dir) => readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).map((file) => `${dir}/${file}`))
    .filter((file) => /\.m?js$/.test(file) && /sendPromotion|sendBrevoEmail|api\.brevo\.com/.test(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')))
  assert.deepEqual(users.sort(), ['lib/brevoEmail.js', 'lib/brevoUnsubscribes.js', 'lib/campaigns.js', 'lib/essaiBrevo.js', 'lib/newsletter.js'])
})
