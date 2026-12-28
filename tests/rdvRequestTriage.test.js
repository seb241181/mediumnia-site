import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { archiveIfNothingExpected, believesBooked, bookingFacts, contactKeys, expectsAnswer, handleIgnoredContacts, threadSummary, wroteBack } from '../lib/rdvRequestTriage.js'
import { lumiaIntake } from '../lib/lumiaRdvIntake.js'
import { enrichSecretariatRequests, requestCategory, requestReplyState } from '../lib/rdvSecretariat.js'
import { buildSecretariat } from '../lib/rdvSecretariatToday.js'
import { requestsToHandle } from '../src/lib/secretariatWindows.js'
import { recoverApprovedOrders, handlePaymentRecovery } from '../lib/rdvPaymentRecovery.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const PID = '11111111-1111-4111-8111-111111111111'
const USER = '22222222-2222-4222-8222-222222222222'
const RID = '33333333-3333-4333-8333-333333333333'

// Petite base en mémoire : filtres, écritures et tri suffisants pour ces parcours.
function memoryDb(tables, { rpc = {} } = {}) {
  return { tables, rpc: async (name, args) => (rpc[name] ? rpc[name](args) : { data: null, error: null }), from(table) {
    let rows = () => tables[table] || (tables[table] = [])
    const tests = []; let write = null; let single = false; let dir = null
    const q = {
      select: () => q, limit: () => q, or: () => q, gte: () => q, gt: () => q,
      eq: (k, v) => { tests.push((r) => r[k] === v); return q },
      in: (k, v) => { tests.push((r) => v.includes(r[k])); return q },
      is: (k, v) => { tests.push((r) => (r[k] ?? null) === v); return q },
      not: (k, _o, v) => { tests.push((r) => (r[k] ?? null) !== v); return q },
      order: (k, o) => { dir = [k, o?.ascending === false ? -1 : 1]; return q },
      insert: (r) => { write = () => { rows().push(r); return [r] }; return q },
      update: (patch) => { write = () => rows().filter((r) => tests.every((t) => t(r))).map((r) => Object.assign(r, patch)); return q },
      upsert: (list) => { write = () => { for (const r of list) { const old = rows().find((x) => x.contact_key === r.contact_key); if (old) Object.assign(old, r); else rows().push(r) } return list }; return q },
      delete: () => { write = () => { tables[table] = rows().filter((r) => !tests.every((t) => t(r))); return [] }; return q },
      maybeSingle: () => { single = true; return q }, single: () => { single = true; return q },
      then: (ok, ko) => {
        let data = write ? write() : rows().filter((r) => tests.every((t) => t(r)))
        if (dir) data = [...data].sort((a, b) => String(a[dir[0]]).localeCompare(String(b[dir[0]])) * dir[1])
        return Promise.resolve({ data: single ? data[0] || null : data, error: null }).then(ok, ko)
      },
    }
    return q
  } }
}

test('un simple merci ou une confirmation n’attend rien ; dans le doute, le message reste à traiter', () => {
  for (const quiet of ['Merci beaucoup, à mardi pour le rdv', 'Rdv pris vendredi 13h30 bonne journée', 'C’est noté pour le rendez-vous', 'Super, à demain pour la séance 🙏']) assert.equal(expectsAnswer(quiet), false, quiet)
  for (const asks of ['Le rdv c’est bien demain à 11h ?', 'Je voudrais un rendez-vous', 'Merci de déplacer mon rendez-vous', 'Je préfère WhatsApp pour la séance', 'Je serai en retard à mon rdv', 'Je n’ai rien reçu pour mon rdv', 'Avez-vous une place pour une guidance']) assert.equal(expectsAnswer(asks), true, asks)
})

test('la personne pense avoir un rendez-vous : reconnu, sans confondre avec une envie de réserver', () => {
  for (const yes of ['Bonjour j’ai pris un rdv avec vous le 13 janvier via votre site', 'Je n’ai pas reçu de mail de confirmation', 'Pouvez-vous me confirmer notre rdv en visio', 'Je ne sais plus quand j’ai rdv', 'Puis-je recevoir une confirmation de ma prise de rdv par mail', 'Merci de nous confirmer que ce rendez-vous est bien réservé']) assert.equal(believesBooked(yes), true, yes)
  for (const no of ['Je voudrais prendre un rendez-vous', 'J’ai voulu prendre rdv mais ça n’a pas marché', 'Il y a 2 ans j’avais pris rdv', 'Avez-vous des créneaux pour un rdv ?', 'Avant de prendre rdv j’aimerais savoir si vous vous déplacez']) assert.equal(believesBooked(no), false, no)
})

const request = { id: 'r1', practitioner_id: PID, status: 'pending', intake_agent: 'lumia', source_channel: 'other', source_conversation_id: 'c1', source_message_id: 'm1',
  source_message_at: '2026-12-20T10:00:00Z', created_at: '2026-12-20T10:01:00Z', customer_phone: '+33600000001', customer_message: 'Je voudrais un rendez-vous' }
const msg = (id, at, mine, text, classification = null) => ({ source_conversation_id: 'c1', source_message_id: id, message_sent_at: at, is_from_me: mine, message_text: text, classification })
const first = msg('m1', '2026-12-20T10:00:00Z', false, 'Je voudrais un rendez-vous', 'probable')
const answer = msg('m2', '2026-12-20T11:00:00Z', true, 'Voici mes dates')

test('réponse envoyée à un téléphone RCS : reconnue comme les autres', () => {
  assert.equal(requestReplyState(request, [first, answer], '2026-12-01T00:00:00Z'), 'replied')
  assert.equal(requestReplyState({ ...request, intake_agent: 'waitlist' }, [first, answer], '2026-12-01T00:00:00Z'), 'verify')
})

test('qui a parlé en dernier : un merci ne rouvre rien, un vrai message oui', () => {
  const thanks = threadSummary(request, [first, answer, msg('m3', '2026-12-20T12:00:00Z', false, 'Merci beaucoup')])
  assert.equal(thanks.answered_at, answer.message_sent_at)
  assert.equal(wroteBack(request, thanks), false)
  const back = threadSummary(request, [first, answer, msg('m3', '2026-12-21T12:00:00Z', false, 'Le mardi me convient, on fait comment ?')])
  assert.equal(back.answered_at, null)
  assert.equal(wroteBack(request, back), true)
  assert.equal(wroteBack({ ...request, followup_at: '2026-12-22T09:00:00Z' }, back), false, 'suivi noté après son message')
  assert.equal(wroteBack(request, threadSummary(request, [first])), false, 'première demande, pas une réponse')
})

test('réservations : prise depuis, déjà à venir, ou introuvable', () => {
  const b = (created_at, starts_at, phone = '06 00 00 00 01') => ({ practitioner_id: PID, created_at, starts_at, customer_phone: phone })
  const now = Date.parse('2026-12-22T10:00:00Z')
  assert.equal(bookingFacts(request, [b('2026-12-21T10:00:00Z', '2027-01-05T10:00:00Z')], { now }).booked_since, true)
  const before = bookingFacts(request, [b('2026-12-01T10:00:00Z', '2027-01-05T10:00:00Z')], { now })
  assert.deepEqual([before.booked_since, before.upcoming_booking_at], [false, '2027-01-05T10:00:00Z'])
  const sure = { ...request, customer_message: 'J’ai pris un rdv avec vous le 13 janvier' }
  assert.equal(bookingFacts(sure, [], { now }).believes_booked, true)
  assert.equal(bookingFacts(sure, [b('2026-12-01T10:00:00Z', '2027-01-13T10:00:00Z')], { now }).believes_booked, false)
  assert.equal(bookingFacts(sure, [b('2026-12-01T10:00:00Z', '2027-01-13T10:00:00Z', '0600000099')], { now }).believes_booked, true, 'autre personne')
})

test('rubriques : réservée depuis, a réécrit, déjà répondue, pense avoir un rendez-vous', () => {
  const r = { status: 'pending', intake_agent: 'lumia', source_channel: 'sms' }
  assert.equal(requestCategory({ ...r, booked_since: true, followup_state: 'awaiting_reply' }), 'booked')
  assert.equal(requestCategory({ ...r, wrote_back: true, followup_state: 'awaiting_reply' }), 'new')
  assert.equal(requestCategory({ ...r, followup_state: 'awaiting_reply' }), 'awaiting_reply')
  assert.equal(requestCategory({ ...r, answered_at: '2026-12-20T11:00:00Z', reply_state: 'verify' }), 'replied')
  assert.equal(requestCategory({ ...r, believes_booked: true }), 'believes_booked')
  assert.equal(requestCategory({ ...r, upcoming_booking_at: '2027-01-05T10:00:00Z' }), 'has_booking')
  assert.equal(requestCategory({ ...r, status: 'handled', booked_since: true }), 'archive')
  assert.equal(requestsToHandle([{ status: 'pending', secretariat_category: 'new', followup_state: 'awaiting_reply' }, { status: 'pending', secretariat_category: 'replied' }, { status: 'pending', secretariat_category: 'booked' }], 3), 1)
})

test('lecture complète : messages, réservations et ancienne demande réunis sur la fiche', async () => {
  const db = memoryDb({ lumia_message_inbox: [first, answer].map((r) => ({ ...r, owner_id: USER })), bookings: [{ practitioner_id: PID, status: 'confirmed', created_at: '2026-12-01T10:00:00Z', starts_at: '2099-01-05T10:00:00Z', customer_phone: '0600000001' }] })
  const old = { ...request, id: 'r0', status: 'handled', created_at: '2026-11-02T10:00:00Z' }
  const [open, archived] = await enrichSecretariatRequests(db, USER, [request, old])
  assert.deepEqual([open.secretariat_category, open.answered_at, open.upcoming_booking_at, open.handled_before_at], ['replied', answer.message_sent_at, '2099-01-05T10:00:00Z', old.created_at])
  assert.equal(archived.secretariat_category, 'archive')
  assert.equal(archived.booked_since, undefined)
})

test('à faire : répondue depuis peu absente, relance après trois jours, réservée depuis absente', () => {
  const now = new Date('2026-12-22T10:00:00Z')
  const todo = buildSecretariat({ now, requests: [
    { ...request, id: 'repondue', answered_at: '2026-12-21T10:00:00Z' }, { ...request, id: 'relance', answered_at: '2026-12-18T10:00:00Z' },
    { ...request, id: 'reservee', booked_since: true }, { ...request, id: 'revient', followup_state: 'awaiting_reply', followup_at: '2026-12-20T12:00:00Z', wrote_back: true, last_received_text: 'Le mardi me va' },
    { ...request, id: 'croit', believes_booked: true }, { ...request, id: 'question', upcoming_booking_at: '2027-01-05T10:00:00Z' },
  ] })
  assert.deepEqual(todo.todo.map((t) => [t.id, t.kind]), [['croit', 'request_unbooked'], ['revient', 'request'], ['question', 'request_booked'], ['relance', 'request_followup']])
  assert.match(todo.todo[1].title, /Vous a répondu/); assert.equal(todo.todo[1].detail, 'Le mardi me va')
  assert.match(todo.todo[2].detail, /mardi 5 janvier/)
  assert.equal(todo.summary.todo_count, 3, 'les relances sont comptées à part')
})

test('à faire : paiement validé chez PayPal sans rendez-vous en tête ; date proche signalée', () => {
  const now = new Date('2026-12-22T10:00:00Z')
  const row = (id, over) => ({ id, name: id, reason: 'expired_paypal', created_at: '2026-12-01T10:00:00Z', starts_at: '2027-02-01T10:00:00Z', phone: '+33600000001', ...over })
  const out = buildSecretariat({ now, incomplete: { rows: [row('ancien'), row('proche', { starts_at: '2026-12-26T10:00:00Z' }), row('valide', { approved: true })] } })
  assert.deepEqual(out.todo.map((t) => [t.id, t.priority]), [['valide', 1], ['proche', 2]])
  assert.match(out.todo[0].title, /A validé PayPal, sans rendez-vous/)
})

// ── Personnes mises de côté ─────────────────────────────────────────────────
const base = () => memoryDb({ booking_practitioners: [{ id: PID, owner_id: USER, slug: 'sebastien-seguin' }], booking_services: [], rdv_ignored_contacts: [],
  booking_requests: [{ ...request, id: RID, customer_first_name: 'Aline' }, { ...request, id: 'autre', customer_phone: '+33600000002' }, { ...request, id: 'formulaire', source_conversation_id: null }] })

test('mettre de côté : demandes ouvertes rangées, personne d’autre touchée, retour possible', async () => {
  const db = base()
  const call = (method, body) => handleIgnoredContacts({ db, userId: USER, method, query: { practitioner_id: PID }, body: { practitioner_id: PID, ...body } })
  assert.deepEqual((await call('POST', { request_id: RID })).body, { ok: true, archived: 1, incomplete: false })
  assert.deepEqual(db.tables.booking_requests.map((r) => r.status), ['handled', 'pending', 'pending'], 'le formulaire du site reste')
  const { contacts } = (await call('GET')).body
  assert.deepEqual(contacts.map((c) => [c.contact_key, c.label]), [['600000001', 'Aline']])
  assert.equal((await call('DELETE', { contact_key: '600000001' })).status, 200)
  assert.equal((await call('GET')).body.contacts.length, 0)
  assert.equal((await call('POST', { phone: '12' })).status, 400)
  assert.equal((await handleIgnoredContacts({ db, userId: 'autre', method: 'GET', query: { practitioner_id: PID } })).status, 403)
})

const ENV = { LUMIA_INTAKE_PRACTITIONER_SLUG: 'sebastien-seguin' }
const incoming = (over) => ({ source_channel: 'sms', source_message_id: 'n1', source_conversation_id: 'c1', message_text: 'Je voudrais un rendez-vous', phone: '06 00 00 00 01', first_name: 'Aline', ...over })

test('message reçu : personne de côté jamais ajoutée, réponse acceptée par le relais du Mac', async () => {
  const db = base(); db.rpc = async () => assert.fail('aucune écriture')
  db.tables.rdv_ignored_contacts.push({ practitioner_id: PID, contact_key: '600000001' })
  const out = await lumiaIntake({ supabase: db, body: incoming(), env: ENV })
  assert.deepEqual([out.status, out.body.outcome, out.body.ignored], [200, 'duplicate', true])
  assert.match(read('tools/lumia-messages-bridge/src/sender.js'), /\['created', 'updated', 'duplicate'\]\.includes\(body\?\.outcome\)/)
})

test('message reçu : liste des personnes de côté illisible, la demande arrive quand même', async () => {
  const db = base(); const from = db.from.bind(db)
  db.from = (t) => { if (t === 'rdv_ignored_contacts') throw new Error('panne'); return from(t) }
  db.rpc = async () => ({ data: { ok: true, outcome: 'created', request_id: 'x' }, error: null })
  assert.equal((await lumiaIntake({ supabase: db, body: incoming(), env: ENV })).body.outcome, 'created')
})

test('déjà traitée : un mot de confirmation va aux archives, une vraie demande revient', async () => {
  const fresh = (text) => { const db = base(); db.tables.booking_requests[0].status = 'handled'; db.tables.booking_requests.push({ id: 'new', practitioner_id: PID, status: 'pending', created_at: 'z' }); db.tables.bookings = [{ practitioner_id: PID, status: 'confirmed', starts_at: '2099-01-01T10:00:00Z', customer_phone: '0600000001' }]; return [db, { practitionerId: PID, requestId: 'new', payload: { message_text: text, phone: '+33600000001', conversation_id: 'c1' } }] }
  const last = (db) => db.tables.booking_requests.at(-1)
  const [a, ap] = fresh('Rdv pris vendredi 13h30 bonne journée')
  assert.equal(await archiveIfNothingExpected(a, ap), true); assert.equal(last(a).status, 'handled'); assert.ok(last(a).auto_archived_at)
  const [b, bp] = fresh('Je voudrais un autre rendez-vous')
  assert.equal(await archiveIfNothingExpected(b, bp), false); assert.equal(last(b).status, 'pending')
  const [c, cp] = fresh('Rdv pris vendredi 13h30 bonne journée')
  c.tables.booking_requests[0].status = 'pending'
  assert.equal(await archiveIfNothingExpected(c, cp), false, 'jamais traitée avant : à lire')
  for (const text of ['Rdv pris vendredi 13h30 bonne journée', 'Nous avons rdv demain à 8h, j’ai réservé']) {
    const [d, dp] = fresh(text); d.tables.bookings = [{ practitioner_id: PID, status: 'confirmed', starts_at: '2099-01-01T10:00:00Z', customer_phone: '0600000099' }]
    assert.equal(await archiveIfNothingExpected(d, dp), false, 'aucun rendez-vous enregistré : à lire'); assert.equal(last(d).status, 'pending')
  }
  assert.deepEqual(contactKeys({ phone: '0033 6 00 00 00 01', email: ' A@X.fr ' }), ['600000001', 'a@x.fr'])
})

// ── Paiement validé, page perdue ────────────────────────────────────────────
function recoveryDb(rows) {
  const notes = []; const events = []
  return { notes, events, rpc: async (name, args) => {
    if (name === 'rdv_recovery_candidates') return { data: rows, error: null }
    if (name === 'rdv_recovery_note') { notes.push([args.p_order, args.p_state]); return { data: true, error: null } }
    return { data: name === 'rdv_recovery_use_tick' && args.p_id === RID, error: null }
  }, from: () => ({ insert: async (r) => { events.push(r.error_code); return { error: null } } }) }
}

test('rattrapage : seule une commande validée et sûre est terminée, avec le traitement habituel', async () => {
  const captured = []
  const states = { A: 'APPROVED', B: 'APPROVED', C: 'CREATED', D: 'APPROVED' }
  const db = recoveryDb([{ order_id: 'A', capturable: true }, { order_id: 'B', capturable: false }, { order_id: 'C', capturable: true }, { order_id: 'D', capturable: true }, { order_id: 'E', capturable: true }, { order_id: 'F', capturable: false }])
  const counts = await recoverApprovedOrders(db, {
    getOrder: async (id) => { if (id === 'E') throw new Error('réseau'); if (id === 'F') throw Object.assign(new Error('x'), { status: 404 }); return { data: { status: states[id] } } },
    capture: async (req, res) => { captured.push(req.body.orderId); return req.body.orderId === 'A' ? res.status(200).json({ status: 'COMPLETED' }) : res.status(409).json({ error: 'slot_unavailable' }) },
  })
  assert.deepEqual(captured, ['A', 'D'])
  assert.deepEqual(counts, { recovered: 1, approved: 1, created: 1, not_recovered: 1, unreachable: 1, not_found: 1 })
  assert.deepEqual(db.notes, [['A', 'APPROVED'], ['B', 'APPROVED'], ['C', 'CREATED'], ['D', 'APPROVED'], ['F', 'NOT_FOUND']])
  assert.deepEqual(db.events, ['recovered_after_approval'])
})

test('rattrapage : jamais sans le jeton de la base', async () => {
  const call = async (req) => { const out = {}; const res = { status(c) { out.status = c; return res }, json(b) { out.body = b; return res } }; await handlePaymentRecovery(req, res, recoveryDb([]), { getOrder: assert.fail, capture: assert.fail }); return out }
  assert.equal((await call({ method: 'GET' })).status, 405)
  assert.equal((await call({ method: 'POST', body: {} })).status, 401)
  assert.equal((await call({ method: 'POST', body: { tick: USER } })).status, 401)
  assert.deepEqual((await call({ method: 'POST', body: { tick: RID } })), { status: 200, body: { ok: true, counts: {} } })
})

test('branchement : actions protégées, boutons présents, rien d’activé d’office', () => {
  assert.match(read('api/rdv-admin.js'), /case 'ignored-contacts'/)
  const ui = read('src/components/rdv/RdvDashboard.jsx')
  assert.match(ui, /Mettre de côté/); assert.match(ui, /Tout ranger dans les archives/); assert.match(ui, /<IgnoredContacts /)
  const sql = read('supabase/migrations/20261228230000_rdv_ignored_contacts_payment_recovery.sql')
  assert.match(sql, /insert into public\.rdv_payment_recovery_settings default values/)
  assert.doesNotMatch(sql, /enabled_at\s*=\s*now/)
})
