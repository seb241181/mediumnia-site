import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { READY_REPLIES, readyReply, replyLink, safeFirstName, smsWithText, whatsappWithText } from '../src/lib/rdvReadyReplies.js'
import { parseSession } from '../src/lib/rdvNextSlots.js'
import { bookedSince, buildSecretariat } from '../lib/rdvSecretariatToday.js'
import { FOLLOWUP_STATES } from '../lib/rdvSecretariatTools.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const slots = [{ date: '2027-01-05', time: '09:30' }, { date: '2027-01-12', time: '08:00' }]
const now = new Date('2026-12-27T10:00:00Z')

test('réponse prête : prénom, vraies places, arrhes, lien vers la séance, signature d’Aurélie', () => {
  const text = readyReply({ kind: 'places', firstName: 'Sophie', slots, serviceSlug: 'guidance-visio', depositLabel: '20 €' })
  assert.match(text, /^Bonjour Sophie, merci pour votre message\./)
  assert.match(text, /• mardi 5 janvier à 9 h 30\n• mardi 12 janvier à 8 h\n/)
  assert.match(text, /20 € d’arrhes/)
  assert.match(text, /https:\/\/mediumia\.fr\/rdv\/sebastien-seguin\?src=secretariat#seance=guidance-visio\n/)
  assert.match(text, /Aurélie\nSecrétariat de Sébastien/)
})

test('sans place lue, aucune date inventée ; jamais de tiret long ni de double paiement suggéré', () => {
  assert.doesNotMatch(readyReply({ kind: 'places', slots: [] }), /•|prochaine/)
  for (const { id, next } of READY_REPLIES) {
    assert.ok(FOLLOWUP_STATES.includes(next), id)
    for (const s of [[], slots.slice(0, 1), slots]) {
      const text = readyReply({ kind: id, firstName: 'client', slots: s })
      assert.match(text, /^Bonjour, /)
      assert.doesNotMatch(text, /[—–]|undefined|null/, id)
    }
  }
})

test('le prénom douteux n’est pas repris ; le lien n’accepte qu’une séance valide', () => {
  assert.deepEqual(['Sophie', 'Jean-Marc', 'client', '+33 6', 'maman', 'Mme Durand'].map(safeFirstName), ['Sophie', 'Jean-Marc', '', '', '', ''])
  assert.equal(replyLink('<b>'), 'https://mediumia.fr/rdv/sebastien-seguin?src=secretariat')
  assert.match(read('src/App.jsx'), /p === '\/rdv' \? 'rdv-dashboard'/, '/rdv seul est la connexion pro : jamais dans un message')
  assert.equal(parseSession('#seance=guidance-visio'), 'guidance-visio')
  for (const bad of ['', '#seance=', '#seance=<b>', '#reprise=x,2027-01-19,09:30', null]) assert.equal(parseSession(bad), null)
})

test('Messages et WhatsApp : numéro français ou étranger, rien si le numéro est inutilisable', () => {
  assert.equal(smsWithText('06 00 00 00 01', 'a & b'), 'sms:0600000001?&body=a%20%26%20b')
  assert.equal(whatsappWithText('06 00 00 00 01', 'a'), 'https://wa.me/33600000001?text=a')
  assert.equal(whatsappWithText('+32 470 00 00 00', 'a'), 'https://wa.me/32470000000?text=a')
  assert.equal(smsWithText('inconnu', 'a'), null)
  assert.equal(whatsappWithText('', 'a'), null)
})

test('à faire : relance après trois jours, déjà réservé repéré, liste d’attente laissée à part', () => {
  const base = { created_at: '2026-12-15T10:00:00Z', intake_agent: 'lumia' }
  const out = buildSecretariat({ now, practitionerSlug: 'p', requests: [
    { ...base, id: 'neuf', customer_first_name: 'Neuf' },
    { ...base, id: 'attend', followup_state: 'awaiting_reply', followup_at: '2026-12-25T11:00:00Z' },
    { ...base, id: 'relance', followup_state: 'awaiting_booking', followup_at: '2026-12-20T10:00:00Z' },
    { ...base, id: 'liste', followup_state: 'waitlist', followup_at: '2026-12-15T10:00:00Z' },
    { ...base, id: 'reserve', customer_phone: '06 00 00 00 01' },
  ], recentBookings: [{ created_at: '2026-12-16T10:00:00Z', customer_phone: '+33600000001' }] })
  assert.deepEqual(out.todo.map((t) => [t.id, t.kind]), [['neuf', 'request'], ['relance', 'request_followup'], ['reserve', 'request_booked']])
  assert.match(out.todo[1].title, /depuis 7 jours/)
  assert.equal(out.practitioner_slug, 'p')
})

test('déjà réservé : ni un rendez-vous plus ancien, ni deux coordonnées vides', () => {
  const request = { created_at: '2026-12-15T10:00:00Z', customer_phone: '0600000001', customer_email: null }
  assert.equal(bookedSince(request, [{ created_at: '2026-12-01T10:00:00Z', customer_phone: '0600000001' }]), false)
  assert.equal(bookedSince({ ...request, customer_phone: null }, [{ created_at: '2026-12-16T10:00:00Z', customer_phone: null, customer_email: null }]), false)
  assert.equal(bookedSince({ ...request, customer_email: 'A@x.fr ' }, [{ created_at: '2026-12-16T10:00:00Z', customer_email: 'a@x.fr' }]), true)
})

test('branchement : aucun envoi automatique, source mesurée, réponse visible aux deux endroits', () => {
  const ui = read('src/components/rdv/ReadyReply.jsx')
  assert.doesNotMatch(ui, /method: 'POST'/)
  assert.match(ui, /Rien n’est envoyé sans vous/)
  assert.match(read('src/components/rdv/SecretariatToday.jsx'), /<ReadyReply /)
  assert.match(read('src/components/rdv/RdvDashboard.jsx'), /<ReadyReply /)
  assert.match(read('src/components/rdv/RdvPublic.jsx'), /'secretariat'/)
  assert.match(read('lib/mediumiaAnalytics.js'), /\|secretariat\|/)
})
