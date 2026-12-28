import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matchCatalogue, notedPayment, readCollectionEvent, statedPrice } from '../lib/rdvCollectionEvents.js'
import { buildCollection, decideCollectionItems, getCollectionList, groupCollection, ledgerStart, payCollectionItem, readGoogleRange } from '../lib/rdvCollectionList.js'
import { amountLabel, checkForm, filterRows, firstTab, initialForm, noteLines, paymentLines, stableRequestId, toCents } from '../src/components/rdv/collectionView.js'

// Toutes les données de ce fichier sont fictives.
const P = '11111111-1111-4111-8111-111111111111'
const OWNER = '22222222-2222-4222-8222-222222222222'
const NOW = new Date('2026-12-28T12:00:00Z')
const services = [
  { id: 'aaaaaaa1-1111-4111-8111-111111111111', title: 'Dégagement d’un lieu', price_cents: 12000, is_active: true },
  { id: 'aaaaaaa2-1111-4111-8111-111111111111', title: 'Libération en visio', price_cents: 8000, is_active: true },
  { id: 'aaaaaaa3-1111-4111-8111-111111111111', title: 'Guidance de chemin de vie en présence', price_cents: 7000, is_active: true },
]
const ev = (id, start, summary, extra = {}) => ({ id, summary, status: 'confirmed', start: { dateTime: start }, end: { dateTime: new Date(Date.parse(start) + 3600_000).toISOString() }, ...extra })
const booking = (id, extra = {}) => ({ id, service_id: services[2].id, status: 'confirmed', booked_price_cents: 7000, starts_at: '2026-12-10T09:00:00Z', ends_at: '2026-12-10T10:00:00Z', booking_source: 'mediumia', customer_first_name: 'Ada', customer_last_name: 'Fictive', google_event_id: null, ...extra })
const entry = (id, extra = {}) => ({ id, booking_id: null, source: 'manual', entry_kind: 'full_payment', direction: 'income', payment_method: 'cash', occurred_at: '2026-12-21T16:00:00Z', gross_cents: 7000, ...extra })
const build = (over = {}) => {
  const input = { bookings: [], services, entries: [], items: [], cheques: [], google: { status: 'ready', events: [] }, now: NOW, ledgerSince: '2026-09-01T00:00:00Z', ...over }
  const built = buildCollection(input)
  return { ...built, ...groupCollection(built.rows, NOW) }
}
const only = result => { assert.equal(result.rows.length, 1); return result.rows[0] }

test('cas de référence : dégagement réglé 140 € par chèque, ni dû ni dupliqué', () => {
  const event = ev('reffictif347', '2026-12-21T16:30:00+01:00', 'Dégagement d’un lieu, Client Fictif', { description: 'Tarif : 140 € (dont 20 € de déplacement)' })
  const paid = entry('e1', { payment_method: 'check', gross_cents: 14000, external_booking_ref: 'google-calendar:reffictif347' })
  const result = build({ google: { status: 'ready', events: [event] }, entries: [paid], cheques: [{ financial_entry_id: 'e1', status: 'pending', deposit_planned_on: '2027-01-04' }] })
  const row = only(result)
  assert.equal(row.status, 'settled')
  assert.equal(row.remaining_cents, 0)
  assert.equal(result.known_remaining_cents, 0)
  assert.deepEqual([result.counts.due, result.counts.partial, result.counts.verify, result.counts.history], [0, 0, 0, 1])
  assert.match(paymentLines(row)[0], /à remettre en banque le 4 janvier 2027/)
})

test('un événement Google sans règlement est visible, sans montant inventé', () => {
  const result = build({ google: { status: 'ready', events: [
    ev('evt00001', '2026-12-20T10:00:00Z', 'Dégagement d’un lieu, Client Fictif', { description: 'Tarif : 140 €' }),
    ev('evt00002', '2026-12-19T10:00:00Z', 'Libération visio, Autre Fictif'),
    ev('evt00003', '2026-12-18T10:00:00Z', 'Prénom Seul'),
  ] } })
  const [stated, usual] = result.due
  assert.equal(stated.remaining_cents, 14000)
  assert.equal(usual.remaining_cents, null)
  assert.equal(usual.usual_cents, 8000)
  assert.equal(amountLabel(usual), 'Montant à préciser')
  assert.equal(result.known_remaining_cents, 14000)
  assert.equal(result.unknown_count, 1)
  assert.equal(stated.customer_name, 'Client Fictif')
  assert.equal(result.verify[0].notes.includes('unclear_event'), true)
})

test('arrhes et règlements partiels : seul le reste est dû', () => {
  const event = ev('evt00001', '2026-12-20T10:00:00Z', 'Dégagement d’un lieu, Client Fictif', { description: 'Tarif : 140 €' })
  const part = entry('e1', { entry_kind: 'adjustment', gross_cents: 5000, external_booking_ref: 'google-calendar:evt00001' })
  const row = only(build({ google: { status: 'ready', events: [event] }, entries: [part] }))
  assert.equal(row.status, 'partial'); assert.equal(row.remaining_cents, 9000)
  const b = booking('b1')
  const online = only(build({ bookings: [b], entries: [entry('e2', { booking_id: 'b1', source: 'mediumia', entry_kind: 'arrhes', payment_method: 'paypal', gross_cents: 2000 })] }))
  assert.equal(online.status, 'partial'); assert.equal(online.remaining_cents, 5000)
  const unknown = only(build({ google: { status: 'ready', events: [ev('evt00001', '2026-12-20T10:00:00Z', 'Libération, Client Fictif')] }, entries: [part] }))
  assert.equal(unknown.status, 'partial'); assert.equal(unknown.remaining_cents, null)
})

test('une réservation déjà liée, même annulée, ne crée jamais une deuxième ligne', () => {
  const uuid = '44444444-4444-4444-8444-444444444444'
  const events = [
    ev('lien0001', '2026-12-10T09:00:00Z', 'Guidance Ada Fictive'),
    ev('annule01', '2026-12-11T09:00:00Z', 'Guidance Bob Fictif'),
    ev(uuid.replace(/-/g, ''), '2026-12-12T09:00:00Z', 'Guidance Eve Fictive'),
    ev('texte001', '2026-12-13T09:00:00Z', 'Guidance Zoé Fictive', { description: `Identifiant MediumIA : ${uuid}` }),
    ev('copie001', '2026-12-10T09:00:00Z', 'Ada'),
  ]
  const result = build({ google: { status: 'ready', events }, bookings: [
    booking('b1', { google_event_id: 'lien0001' }), booking('b2', { google_event_id: 'annule01', status: 'cancelled' }), booking(uuid, { starts_at: '2026-12-12T09:00:00Z' }),
  ] })
  assert.deepEqual(result.rows.map(row => row.key).sort(), ['booking:b1', `booking:${uuid}`].sort())
})

test('personnel, bloqué, annulé et provisoire : écartés avec un motif, jamais en silence', () => {
  const events = [
    ev('evt00001', '2026-12-10T09:00:00Z', 'Vétérinaire'), ev('evt00002', '2026-12-11T07:00:00Z', 'Urgence'),
    ev('evt00003', '2026-12-10T11:00:00Z', 'Indisponible'), ev('evt00004', '2026-12-10T13:00:00Z', 'Guidance ANNULÉ Client Fictif'),
    ev('evt00005', '2026-12-10T14:00:00Z', '[Virement en attente] Client Fictif'), ev('evt00006', '2026-12-10T15:00:00Z', ''),
  ]
  const result = build({ google: { status: 'ready', events } })
  assert.equal(result.rows.length, 0)
  assert.deepEqual(result.ignored.map(row => row.reason), ['personal', 'unavailable', 'unavailable', 'cancelled', 'provisional', 'untitled'])
  // « C'est un client » le ramène dans la liste.
  const back = build({ google: { status: 'ready', events: [events[0]] }, items: [{ id: 'i1', event_ref: 'google-calendar:evt00001', decision: 'appointment' }] })
  assert.equal(back.due.length, 1)
  // Un événement écarté qui porte un règlement reste visible.
  const paid = build({ google: { status: 'ready', events: [events[0]] }, entries: [entry('e1', { external_booking_ref: 'google-calendar:evt00001' })] })
  assert.equal(paid.history.length, 1)
})

test('règlement libre : rapproché seulement si l’heure et le nom sont sans ambiguïté', () => {
  const event = ev('evt00001', '2026-11-02T10:00:00Z', 'Libération visio, Marcel Fictif')
  const exact = entry('e1', { source: 'reservio', gross_cents: 8000, appointment_starts_at: '2026-11-02T10:00:00Z', customer_name: 'FICTIF Marcel' })
  assert.equal(only(build({ google: { status: 'ready', events: [event] }, entries: [exact] })).status, 'settled')
  const other = only(build({ google: { status: 'ready', events: [event] }, entries: [{ ...exact, customer_name: null }] }))
  assert.equal(other.status, 'verify'); assert.equal(other.paid_cents, 0); assert.equal(other.possible_entries[0].id, 'e1')
  // Deux événements réclament la même écriture : aucun ne la prend.
  const twin = ev('evt00002', '2026-11-02T10:00:00Z', 'Marcel')
  const both = build({ google: { status: 'ready', events: [event, twin] }, entries: [exact] })
  assert.ok(both.rows.every(row => row.status === 'verify' && row.paid_cents === 0))
  const linked = build({ google: { status: 'ready', events: [event, twin] }, entries: [exact], items: [{ id: 'i1', event_ref: 'google-calendar:evt00001', decision: 'appointment', linked_entry_id: 'e1' }] })
  assert.equal(linked.rows.find(row => row.event_id === 'evt00001').status, 'settled')
  assert.equal(linked.rows.find(row => row.event_id === 'evt00002').paid_cents, 0)
})

test('paiement noté dans le titre : proposé, jamais compté comme encaissé', () => {
  const row = only(build({ google: { status: 'ready', events: [ev('evt00001', '2026-10-09T08:00:00Z', 'Agathe 20€ chèque 50€ espèce')] } }))
  assert.equal(row.status, 'verify'); assert.equal(row.paid_cents, 0)
  assert.match(noteLines(row)[0], /20,00.*chèque \+ 50,00.*espèces.*Absent du registre/)
  assert.deepEqual([initialForm(row).total, initialForm(row).amount, initialForm(row).method], ['70,00', '20,00', 'check'])
})

test('décisions : offerte, non effectuée, ailleurs → historique ; chèque impayé reste à vérifier', () => {
  const event = ev('evt00001', '2026-12-20T10:00:00Z', 'Libération, Client Fictif')
  for (const decision of ['offered', 'not_done', 'settled_elsewhere', 'not_appointment']) {
    const result = build({ google: { status: 'ready', events: [event] }, items: [{ id: 'i1', event_ref: 'google-calendar:evt00001', decision }] })
    assert.equal(result.history[0].status, 'closed'); assert.equal(result.counts.due, 0)
  }
  const cheque = build({ bookings: [booking('b1')], entries: [entry('e1', { booking_id: 'b1', payment_method: 'check' })], cheques: [{ financial_entry_id: 'e1', status: 'bounced' }] })
  assert.equal(cheque.verify.length, 1)
  assert.match(noteLines(cheque.verify[0])[0], /Chèque impayé/)
})

test('PayPal en cours : à vérifier, pas à encaisser une deuxième fois', () => {
  const result = build({ bookings: [booking('b1')], balancePayments: [{ booking_id: 'b1', status: 'capture_in_progress' }] })
  assert.equal(result.verify[0].notes.includes('online_payment_running'), true)
})

test('ancienneté : réservation MediumIA ancienne due, événement antérieur au registre à vérifier', () => {
  const old = build({ bookings: [booking('b1', { starts_at: '2024-02-01T10:00:00Z' })], ledgerSince: '2024-02-01T00:00:00Z' })
  assert.equal(old.due.length, 1)
  const before = build({ google: { status: 'ready', events: [ev('evt00001', '2025-05-01T10:00:00Z', 'Libération, Client Fictif')] } })
  assert.equal(before.verify[0].notes.includes('before_ledger'), true)
  assert.equal(before.known_remaining_cents, 0)
  assert.equal(ledgerStart([{ starts_at: '2026-09-28T08:00:00Z' }], [{ occurred_at: '2026-09-11T08:00:00Z' }], NOW), '2026-09-01T00:00:00.000Z')
})

test('solde partiel dont l’événement a disparu de Google : toujours visible', () => {
  const items = [{ id: 'i1', event_ref: 'google-calendar:evt00001', decision: 'appointment', agreed_total_cents: 14000, starts_at: '2026-12-01T10:00:00Z', customer_name: 'Client Fictif' }]
  const entries = [entry('e1', { entry_kind: 'adjustment', gross_cents: 5000, external_booking_ref: 'google-calendar:evt00001' })]
  const result = build({ items, entries })
  assert.equal(result.verify[0].notes.includes('event_missing'), true)
  assert.equal(result.verify[0].remaining_cents, 9000)
  assert.equal(build({ items, entries, google: { status: 'unavailable', events: [] } }).rows.length, 0)
})

test('rendez-vous à venir : hors des dettes', () => {
  const result = build({ bookings: [booking('b1', { starts_at: '2027-01-10T10:00:00Z' })] })
  assert.equal(result.counts.due, 0); assert.equal(result.upcoming.length, 1)
})

test('lecture des titres : montants, tarif contradictoire, prestation ambiguë', () => {
  assert.deepEqual(notedPayment('chèque 70€'), { parts: [{ cents: 7000, method: 'check' }], total_cents: 7000 })
  assert.equal(notedPayment('Client (virement en attente) 80€ virement'), null)
  assert.equal(statedPrice('', 'Tarif : 140 €\nTotal : 120 €'), null)
  assert.equal(statedPrice('', 'Tarif : 140\u00a0€'), 14000)
  assert.equal(matchCatalogue('Guidance ou libération', services).usual_cents, null)
  assert.equal(readCollectionEvent(ev('evt00001', '2026-12-01T10:00:00Z', 'Client', { description: 'guidance au cabinet\nClient Fictif, a@exemple.test, 0600000000\nhttps://app.reservio.com/x' }), services).origin, 'reservio')
})

const agenda = events => async ({ start, end }) => ({ status: 'ready', events: events.filter(event => event.start.dateTime >= start && event.start.dateTime < end) })
test('une seule tranche Google en échec rend la source indisponible', async () => {
  let calls = 0
  const args = { supabase: {}, practitionerId: P, start: '2025-01-01T00:00:00Z', end: '2026-12-28T00:00:00Z' }
  const ok = await readGoogleRange({ ...args, loadGoogle: async () => { calls += 1; return { status: 'ready', events: [] } } })
  assert.equal(ok.status, 'ready'); assert.ok(calls >= 8)
  let n = 0
  for (const bad of [{ status: 'failed' }, { status: 'limit_exceeded' }, undefined]) {
    n = 0
    const r = await readGoogleRange({ ...args, loadGoogle: async () => (++n === 5 ? bad : { status: 'ready', events: [ev('evt00001', '2026-01-01T10:00:00Z', 'x')] }) })
    assert.deepEqual(r, { status: 'unavailable', events: [] })
  }
  assert.equal((await readGoogleRange({ ...args, loadGoogle: async () => { throw new Error('réseau') } })).status, 'unavailable')
})

function fakeDb(tables = {}, { fails = [], rpc } = {}) {
  const calls = []
  return { calls,
    rpc: async (name, args) => { calls.push([name, args]); return rpc ? rpc(name, args) : { data: { ok: true, entry: { id: 'n1', payment_method: args.p_payment_method }, remaining_cents: 0 } } },
    from(table) {
      const filters = []; let max = Infinity; let single = false
      const q = {
        select: () => q, order: () => q, not: () => q,
        eq: (k, v) => { filters.push(r => r[k] === undefined || r[k] === v); return q },
        in: (k, v) => { filters.push(r => v.includes(r[k])); return q },
        gt: (k, v) => { filters.push(r => r[k] > v); return q },
        limit: n => { max = n; return q }, maybeSingle: () => { single = true; return q },
        then: resolve => {
          if (fails.includes(table)) return Promise.resolve(resolve({ data: null, error: { code: 'x' } }))
          const data = (tables[table] || []).filter(r => filters.every(f => f(r))).sort((a, b) => String(a.id).localeCompare(String(b.id))).slice(0, max)
          return Promise.resolve(resolve({ data: single ? data[0] || null : data, error: null }))
        },
      }
      return q
    } }
}
const base = { booking_practitioners: [{ id: P, owner_id: OWNER }], booking_services: services, bookings: [booking('b1')], rdv_financial_entries: [entry('e9', { booking_id: 'zz', source: 'mediumia' })] }
const query = { practitioner_id: P }

test('panne Google : liste incomplète annoncée ; panne du registre : erreur, jamais une liste vide', async () => {
  const down = await getCollectionList({ supabase: fakeDb(base), userId: OWNER, query, now: NOW, loadGoogle: async () => ({ status: 'failed', events: [] }) })
  assert.equal(down.status, 200); assert.equal(down.body.complete, false); assert.equal(down.body.sources.google, 'unavailable'); assert.equal(down.body.due.length, 1)
  for (const table of ['bookings', 'rdv_financial_entries', 'rdv_collection_items', 'rdv_balance_payments', 'booking_practitioners']) {
    const r = await getCollectionList({ supabase: fakeDb(base, { fails: [table] }), userId: OWNER, query, now: NOW, loadGoogle: agenda([]) })
    assert.equal(r.status, 503, table)
  }
  const cheques = await getCollectionList({ supabase: fakeDb(base, { fails: ['rdv_cheque_deposits'] }), userId: OWNER, query, now: NOW, loadGoogle: agenda([]) })
  assert.equal(cheques.body.complete, false)
  assert.equal((await getCollectionList({ supabase: fakeDb(base), userId: P, query, now: NOW, loadGoogle: agenda([]) })).status, 403)
})

test('« trois mois plus anciens » : seulement des événements de la période, erreur si Google tombe', async () => {
  const older_than = '2026-09-01T00:00:00.000Z'
  const events = [ev('evt00001', '2026-07-01T10:00:00.000Z', 'Libération, Client Fictif')]
  const r = await getCollectionList({ supabase: fakeDb(base), userId: OWNER, query: { ...query, older_than }, now: NOW, loadGoogle: agenda(events) })
  assert.deepEqual(r.body.verify.map(row => row.event_id), ['evt00001']); assert.equal(r.body.due.length, 0)
  assert.ok(r.body.google_since < older_than)
  assert.equal((await getCollectionList({ supabase: fakeDb(base), userId: OWNER, query: { ...query, older_than }, now: NOW, loadGoogle: async () => ({ status: 'failed' }) })).status, 503)
})

const env = { VERCEL_ENV: 'preview', SUPABASE_URL: 'https://wnbwhnqiulsdjcvkuwos.supabase.co' }
const pay = { practitioner_id: P, event_id: 'evt00001', client_request_id: '0123456789abcdef0', gross_cents: 14000, total_cents: 14000, travel_cents: 2000, expected_paid_cents: 0, payment_method: 'cash', occurred_at: '2026-12-28T10:00:00Z', service_id: services[0].id }
test('encaissement : passe par le verrou en base, avec la référence Google', async () => {
  const db = fakeDb(base)
  const r = await payCollectionItem({ supabase: db, userId: OWNER, input: pay, now: NOW, env })
  assert.equal(r.status, 201)
  const [name, args] = db.calls[0]
  assert.equal(name, 'rdv_collection_pay')
  assert.equal(args.p_event_ref, 'google-calendar:evt00001'); assert.equal(args.p_payment_ref, 'manual:0123456789abcdef0'); assert.equal(args.p_travel_cents, 2000)
  const replay = await payCollectionItem({ supabase: fakeDb(base, { rpc: async () => ({ data: { ok: true, already_recorded: true, entry: { id: 'n1' } } }) }), userId: OWNER, input: pay, now: NOW, env })
  assert.equal(replay.status, 200); assert.equal(replay.body.already_recorded, true)
})
test('encaissement refusé : saisie invalide, aperçu relié à la vraie base, migration absente', async () => {
  const db = fakeDb(base)
  for (const bad of [{ gross_cents: 0 }, { gross_cents: 10.5 }, { payment_method: 'paypal' }, { occurred_at: 'x' }, { event_id: 'a b' }, { booking_id: P }, { service_id: null }, { client_request_id: 'court' }, { total_cents: -1 }, { travel_cents: -5 }]) {
    assert.equal((await payCollectionItem({ supabase: db, userId: OWNER, input: { ...pay, ...bad }, now: NOW, env })).status, 400, JSON.stringify(bad))
  }
  assert.equal((await payCollectionItem({ supabase: db, userId: OWNER, input: pay, now: NOW, env: { VERCEL_ENV: 'preview', SUPABASE_URL: 'https://autre.supabase.co' } })).status, 403)
  assert.equal((await payCollectionItem({ supabase: db, userId: P, input: pay, now: NOW, env })).status, 403)
  assert.equal(db.calls.length, 0)
  const missing = await payCollectionItem({ supabase: fakeDb(base, { rpc: async () => ({ error: { code: 'PGRST202' } }) }), userId: OWNER, input: pay, now: NOW, env })
  assert.deepEqual([missing.status, missing.body.error], [503, 'migration_pending'])
  const changed = await payCollectionItem({ supabase: fakeDb(base, { rpc: async () => ({ data: { ok: false, error: 'solde_modifie', paid_cents: 5000 } }) }), userId: OWNER, input: pay, now: NOW, env })
  assert.deepEqual([changed.status, changed.body.paid_cents], [409, 5000])
})
test('décisions groupées : résultat par ligne, refus conservé', async () => {
  const db = fakeDb(base, { rpc: async (_, args) => ({ data: args.p_event_ref.endsWith('2') ? { ok: false, error: 'deja_un_reglement' } : { ok: true } }) })
  const r = await decideCollectionItems({ supabase: db, userId: OWNER, env, input: { practitioner_id: P, decision: 'settled_elsewhere', items: [{ event_id: 'evt00001' }, { event_id: 'evt00002' }] } })
  assert.equal(r.body.saved, 1); assert.deepEqual(r.body.failed, [{ key: 'google:evt00002', error: 'deja_un_reglement' }])
  assert.equal((await decideCollectionItems({ supabase: db, userId: OWNER, env, input: { practitioner_id: P, decision: 'supprimer', items: [{ event_id: 'evt00001' }] } })).status, 400)
})

test('formulaire : tarif personnalisé, déplacement, reste et garde-fous', () => {
  const row = { event_id: 'evt00001', paid_cents: 5000, total_cents: 14000 }
  const form = { service_id: 's', total: '140', travel: '20', amount: '40,50' }
  assert.equal(checkForm(form, row).left, 4950)
  assert.match(checkForm({ ...form, amount: '90.01' }, row).error, /dépasse/)
  assert.match(checkForm({ ...form, total: '' }, row).error, /tarif total/)
  assert.match(checkForm({ ...form, total: '40' }, row).error, /inférieur/)
  assert.match(checkForm({ ...form, travel: '150' }, row).error, /déplacement/)
  assert.equal(toCents('12,345'), null); assert.equal(toCents('1e3'), null)
  // Tarif habituel : jamais rempli d'office.
  assert.equal(initialForm({ paid_cents: 0, total_cents: null, usual_cents: 8000 }).total, '')
})
test('reprise réseau : même saisie, même identifiant', () => {
  const ref = { current: null }; let n = 0; const create = () => `id-${++n}`
  assert.equal(stableRequestId(ref, 'a', create), 'id-1'); assert.equal(stableRequestId(ref, 'a', create), 'id-1'); assert.equal(stableRequestId(ref, 'b', create), 'id-2')
})
test('écran : ouverture sur la rubrique utile et recherche sans accents', () => {
  assert.equal(firstTab({ due: 0, partial: 0, verify: 3 }), 'verify'); assert.equal(firstTab({}), 'due')
  assert.equal(filterRows([{ customer_name: 'Zoé Fictive' }], 'zoe').length, 1)
})
test('migration : additive, verrouillée, fermée au public', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261228180000_rdv_collection_follow_up.sql', import.meta.url), 'utf8')
  assert.doesNotMatch(sql, /\bdrop\b|\bdelete from\b|truncate|update public\.rdv_financial_entries/i)
  assert.doesNotMatch(sql, /\{\d+,\d{4,}\}/) // Postgres refuse les répétitions > 255
  assert.equal(sql.match(/pg_advisory_xact_lock/g).length, 2)
  assert.match(sql, /enable row level security/)
})
