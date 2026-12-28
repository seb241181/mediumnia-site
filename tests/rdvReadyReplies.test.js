import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { READY_REPLIES, readyReply, replyLink, safeFirstName, smsWithText, whatsappWithText } from '../src/lib/rdvReadyReplies.js'
import { nextSlotRanges, parseSession } from '../src/lib/rdvNextSlots.js'
import { bookedSince, buildSecretariat } from '../lib/rdvSecretariatToday.js'
import { FOLLOWUP_STATES } from '../lib/rdvSecretariatTools.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const slots = [{ date: '2027-01-05', time: '09:30' }, { date: '2027-01-12', time: '08:00' }]
const now = new Date('2026-12-27T10:00:00Z')

const held = (n = 2) => ({ slots: slots.slice(0, n), url: 'https://mediumia.fr/rdv/sebastien-seguin?src=secretariat#choix=jeton', expires_at: '2026-12-30T09:18:00Z' })

test('réponse prête : prénom, dates gardées, limite, arrhes, un seul lien, signature d’Aurélie', () => {
  const text = readyReply({ kind: 'places', firstName: 'Sophie', held: held(), serviceSlug: 'guidance-visio', depositLabel: '20 €' })
  assert.match(text, /^Bonjour Sophie, merci pour votre message\./)
  assert.match(text, /Je vous garde ces dates[^•]*• mardi 5 janvier à 9 h 30\n• mardi 12 janvier à 8 h\n/)
  assert.match(text, /20 € d’arrhes/)
  assert.match(text, /réservées jusqu’au mercredi 30 décembre à 10 h\./)
  assert.deepEqual(text.match(/https:\S+/g), [held().url])
  assert.match(text, /Aurélie\nSecrétariat de Sébastien/)
  assert.match(readyReply({ kind: 'places', held: held(1) }), /cette date[\s\S]*la confirmer[\s\S]*Elle vous est réservée[\s\S]*Si elle ne vous convient pas/)
})

test('sans date gardée, aucune date annoncée et lien vers la séance ; jamais de tiret long', () => {
  const none = readyReply({ kind: 'places', serviceSlug: 'guidance-visio' })
  assert.doesNotMatch(none, /•|garde|réservée/)
  assert.match(none, /sebastien-seguin\?src=secretariat#seance=guidance-visio\n/)
  for (const { id, next } of READY_REPLIES) {
    assert.ok(FOLLOWUP_STATES.includes(next), id)
    for (const h of [null, held(1), held()]) {
      const text = readyReply({ kind: id, firstName: 'client', held: h })
      assert.match(text, /^Bonjour, /)
      assert.doesNotMatch(text, /[—–]|undefined|null/, id)
    }
  }
})

test('la suite après une séance : signée Sébastien, sans question sur la séance', () => {
  for (const h of [null, held(1), held()]) {
    const text = readyReply({ kind: 'suite', firstName: 'Hélène', held: h, serviceSlug: 'guidance-visio', depositLabel: '20 €' })
    assert.match(text, /^Bonjour Hélène, merci pour notre séance\./)
    assert.match(text, /Sébastien 😇$/)
    assert.doesNotMatch(text, /[—–]|undefined|null|Aurélie|\?(?!src)|comment allez|depuis notre/i)
    assert.equal(text.match(/https:\S+/g).length, 1)
  }
  assert.match(readyReply({ kind: 'suite' }), /\?src=suite\n/)
  assert.equal(nextSlotRanges(new Date(2026, 11, 28), 365, 30)[0].from, '2027-01-27')
  assert.match(read('lib/mediumiaAnalytics.js'), /\|suite\|/)
  assert.match(read('src/components/rdv/SessionsToConfirm.jsx'), /booking_id: row\.id/)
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
  assert.deepEqual(out.todo.map((t) => [t.id, t.kind]), [['neuf', 'request'], ['relance', 'request_followup']], 'déjà réservée : plus rien à faire')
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
  // Les seuls appels gardent ou libèrent des dates, ou notent le suivi.
  assert.deepEqual([...ui.matchAll(/call\('(\w+)', '([\w-]+)'/g)].map((m) => m.slice(1).join(' ')), ['POST slot-offers', 'POST slot-offers'])
  assert.match(ui, /touchez le texte pour le modifier/)
  assert.match(ui, /Remettre le texte proposé/)
  assert.match(ui, /Rien n’est envoyé sans vous/)
  assert.match(read('src/components/rdv/SecretariatToday.jsx'), /<ReadyReply /)
  assert.match(read('src/components/rdv/RdvDashboard.jsx'), /<ReadyReply /)
  assert.match(read('src/components/rdv/RdvPublic.jsx'), /'secretariat'/)
  assert.match(read('lib/mediumiaAnalytics.js'), /\|secretariat\|/)
})

test('à faire : dates gardées rappelées sur la demande, une seule ligne par lien resté sans réponse', () => {
  const offer = (id, extra) => ({ id, starts_at: `2027-01-0${id}T08:00:00Z`, expires_at: '2026-12-26T10:00:00Z', customer_first_name: 'Sophie', customer_phone: '0600000001', ...extra })
  const offers = [offer(5, { group_id: 'g1', request_id: 'r1' }), offer(6, { group_id: 'g1', request_id: 'r1' }), offer(7, { group_id: null, request_id: null })]
  const requests = [{ id: 'r1', created_at: '2026-12-15T10:00:00Z', followup_state: 'awaiting_booking', followup_at: '2026-12-20T10:00:00Z' }]
  const shown = buildSecretariat({ now, requests, unansweredOffers: offers, heldOffers: offers })
  assert.deepEqual(shown.todo.map((t) => [t.kind, t.held?.length || 0]), [['offer_unanswered', 0], ['request_followup', 2]].sort((a, b) => shown.todo.findIndex((t) => t.kind === a[0]) - shown.todo.findIndex((t) => t.kind === b[0])))
  const archived = buildSecretariat({ now, unansweredOffers: offers, heldOffers: offers })
  assert.deepEqual(archived.todo.map((t) => [t.group_id || null, t.held?.length || 0]).sort(), [['g1', 2], [null, 0]].sort())
  assert.match(archived.todo.find((t) => t.group_id).title, /2 places gardées sans réponse : Sophie/)
})
