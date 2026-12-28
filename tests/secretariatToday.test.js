import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSecretariat, BUSINESS_PAYMENT_CODES, getSecretariatToday } from '../lib/rdvSecretariatToday.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

// Jeudi 10 décembre 2026, 13 h à Paris.
const NOW = new Date('2026-12-10T12:00:00Z')
const at = (iso) => new Date(iso).toISOString()

const services = [{ id: 's1', title: 'Guidance', price_cents: 8000, duration_min: 60, modality: 'in-person' }]
const bookings = [
  { id: 'b1', service_id: 's1', status: 'confirmed', customer_first_name: 'Claire', customer_last_name: 'M.', customer_phone: '+33600000001', starts_at: at('2026-12-10T08:00:00Z'), ends_at: at('2026-12-10T09:00:00Z'), session_outcome: 'pending' },
  { id: 'b2', service_id: 's1', status: 'confirmed', customer_first_name: 'Nadia', customer_last_name: 'L.', starts_at: at('2026-12-10T13:00:00Z'), ends_at: at('2026-12-10T14:00:00Z') },
  { id: 'b3', service_id: 's1', status: 'confirmed', customer_first_name: 'Paul', starts_at: at('2026-12-14T09:00:00Z'), ends_at: at('2026-12-14T10:00:00Z') },
  { id: 'b4', service_id: 's1', status: 'pending_payment', customer_first_name: 'Hors', starts_at: at('2026-12-10T15:00:00Z'), ends_at: at('2026-12-10T16:00:00Z') },
]
const entries = [
  { booking_id: 'b1', payment_method: 'paypal', direction: 'payment', gross_cents: 8000 },
  { booking_id: 'b2', payment_method: 'paypal', direction: 'payment', gross_cents: 2000 },
]

function build(extra = {}) {
  return buildSecretariat({
    now: NOW, maxPerDay: 2, bookings, services, entries,
    rules: [0, 1, 2, 3, 4].map((day_of_week) => ({ day_of_week })),
    exceptions: [{ exception_date: '2026-12-11', exception_type: 'closed' }],
    ...extra,
  })
}

test('aujourd’hui : rendez-vous confirmés du jour, dans l’ordre, avec ce qui reste à payer (mêmes écritures que la caisse)', () => {
  const out = build()
  assert.equal(out.today, '2026-12-10')
  assert.deepEqual(out.today_bookings.map((r) => r.name), ['Claire M.', 'Nadia L.'])
  const [claire, nadia] = out.today_bookings
  assert.deepEqual([claire.paid_cents, claire.remaining_cents, claire.past, claire.session_outcome], [8000, 0, true, 'pending'])
  assert.deepEqual([nadia.paid_cents, nadia.remaining_cents, nadia.past], [2000, 6000, false])
  assert.equal(out.summary.today_count, 2)
  assert.equal(out.summary.next_at, nadia.starts_at)
  assert.equal(out.money.to_collect_today_cents, 6000)
  assert.equal(out.money.to_collect_week_cents, 6000 + 8000, 'Paul (14/12) n’a rien payé')
})

test('7 prochains jours : jours fermés, complets et places restantes', () => {
  const week = build().week
  assert.equal(week.length, 7)
  assert.deepEqual(week[0], { day: '2026-12-10', count: 2, open: true, max: 2, places_left: 0, full: true })
  assert.equal(week[1].open, false, 'fermeture exceptionnelle du 11')
  assert.equal(week[2].open, false, 'samedi sans plage horaire')
  assert.deepEqual([week[4].day, week[4].count, week[4].places_left], ['2026-12-14', 1, 1])
})

test('à faire : le plus urgent d’abord ; la liste d’attente n’est pas une demande à traiter', () => {
  const out = build({
    requests: [
      { id: 'r1', created_at: at('2026-12-09T20:14:00Z'), customer_first_name: 'Sophie', customer_last_name: 'D.', preferred_period: 'mardi après-midi' },
      { id: 'r2', created_at: at('2026-12-09T10:00:00Z'), customer_first_name: 'Liste', intake_agent: 'waitlist' },
    ],
    incomplete: { rows: [
      { id: 'h1', reason: 'expired_paypal', name: 'Marc V.', phone: '+33600000006', created_at: at('2026-12-09T17:12:00Z'), starts_at: at('2026-12-14T09:00:00Z'), attempts: 2 },
      { id: 'h2', reason: 'expired_paypal', name: 'Ancien', created_at: at('2026-11-20T10:00:00Z') },
      { id: 'h3', reason: 'payment_review', name: 'À vérifier', created_at: at('2026-12-08T10:00:00Z') },
    ] },
    emailPending: 1, emailOldestDueAt: at('2026-12-12T17:00:00Z'), reviewsPending: 2, deliveryIssues: 1,
  })
  assert.deepEqual(out.todo.map((t) => t.kind), ['payment_review', 'request', 'email_question', 'email_delivery', 'unfinished_payment', 'review'])
  assert.ok(!out.todo.some((t) => t.title.includes('Liste')), 'liste d’attente exclue')
  assert.ok(!out.todo.some((t) => t.title.includes('Ancien')), 'paiement non terminé de plus de 7 jours exclu')
  assert.match(out.todo.find((t) => t.kind === 'unfinished_payment').detail, /aucun encaissement confirmé dans MediumIA/)
  assert.equal(out.summary.todo_count, 6)
})

test('virement d’une séance proche : en tête de « À faire », les autres gardent leur place', () => {
  const row = (id, starts) => ({ id, reason: 'bank_review', name: id, reference: 'MDIA-1', created_at: at('2026-12-09T10:00:00Z'), starts_at: starts })
  const out = build({ incomplete: { rows: [row('loin', at('2026-12-30T09:00:00Z')), row('proche', at('2026-12-12T09:00:00Z'))] } })
  const bank = out.todo.filter((t) => t.kind === 'bank_review')
  assert.deepEqual(bank.map((t) => [t.id, t.priority]), [['proche', 1], ['loin', 3]])
  assert.match(bank[0].detail, /moins de 4 jours/); assert.equal(bank[1].detail, 'Référence MDIA-1')
})

test('caisse du mois : encaissé et remboursé, sans compter les cartes cadeaux utilisées', () => {
  const out = build({ monthEntries: [
    { payment_method: 'paypal', direction: 'payment', gross_cents: 8000 },
    { payment_method: 'cash', direction: 'payment', gross_cents: 6000 },
    { payment_method: 'gift_card', direction: 'payment', gross_cents: 5000 },
    { payment_method: 'paypal', direction: 'refund', gross_cents: 2000 },
  ] })
  assert.deepEqual([out.money.collected_cents, out.money.refunded_cents, out.money.month], [14000, 2000, '2026-12'])
})

test('paiements en ligne : seules les vraies pannes déclenchent l’alerte, pas les abandons ni les cartes refusées', () => {
  const calm = build({
    payments: [{ status: 'captured' }, { status: 'captured' }, { status: 'order_pending' }, { status: 'expired', last_error_code: 'superseded_by_retry' }, { status: 'expired', last_error_code: 'switched_to_bank' }],
    checkoutEvents: [{ error_code: 'paypal_cancelled' }, { error_code: 'paypal_instrument_declined' }, { error_code: 'slot_held' }, { error_code: 'daily_limit_reached' }],
  }).online_payments
  assert.deepEqual([calm.paid, calm.left_without_paying, calm.card_declined, calm.technical_errors, calm.status], [2, 1, 1, 0, 'ok'])
  const broken = build({ checkoutEvents: [{ error_code: 'paypal_onerror', created_at: at('2026-12-09T10:00:00Z') }, { error_code: 'capture_network_error', created_at: at('2026-12-10T09:00:00Z') }] }).online_payments
  assert.deepEqual([broken.technical_errors, broken.status, broken.last_technical_error_at], [2, 'check', at('2026-12-10T09:00:00Z')])
  assert.ok(BUSINESS_PAYMENT_CODES.has('paypal_cancelled') && !BUSINESS_PAYMENT_CODES.has('paypal_onerror'))
})

test('le site cette semaine : prestations vues, créneaux choisis, réservations', () => {
  const site = build({ funnel: [
    { event_name: 'rdv_funnel_service', event_count: 100 }, { event_name: 'rdv_funnel_service', event_count: 62 },
    { event_name: 'rdv_funnel_slot', event_count: 41 }, { event_name: 'rdv_funnel_confirmed', event_count: 16 },
  ] }).site
  assert.deepEqual(site, { viewed_service: 162, chose_slot: 41, booked: 16 })
})

test('accès réservé au propriétaire du praticien', async () => {
  const db = { from: () => ({ select() { return this }, eq() { return this }, maybeSingle: async () => ({ data: null, error: null }) }) }
  assert.equal((await getSecretariatToday({ supabase: db, userId: 'u', practitionerId: '00000000-0000-0000-0000-000000000001' })).status, 403)
  assert.equal((await getSecretariatToday({ supabase: db, userId: 'u', practitionerId: 'pas-un-uuid' })).status, 400)
})

test('branchement : action serveur, onglet « Aujourd’hui » par défaut, statistiques conservées et repliées', () => {
  assert.match(read('api/rdv-admin.js'), /case 'secretariat-today':[\s\S]*getSecretariatToday\(/)
  const script = read('scripts/apply-secretariat-today.mjs')
  assert.match(script, /Aujourd’hui/)
  assert.match(script, /Rendez-vous & réglages/)
  assert.match(script, /Statistiques détaillées du site/)
  assert.match(script, /<PilotageDashboard session=\{session\} \/>/, 'les statistiques actuelles restent')
  assert.match(script, /mediumia:manual-payment/, '« Encaisser » ouvre la caisse sur le bon rendez-vous')
  const pkg = JSON.parse(read('package.json'))
  for (const name of ['predev', 'pretest', 'prebuild']) assert.match(pkg.scripts[name], /apply-pilotage-essential\.mjs && node scripts\/apply-secretariat-today\.mjs/, name)
  assert.match(pkg.scripts.prebuild, /apply-secretariat-today\.mjs && node scripts\/apply-secretariat-windows\.mjs && node --import \.\/tests\/setup\.mjs --test/, 'les tests vérifient la page finale')
  const page = read('src/components/rdv/SecretariatToday.jsx')
  assert.match(page, /action: 'secretariat-today'/)
  assert.doesNotMatch(page, /Date\.now\(\)/)
})

test('« Régularisé » retire le paiement de la liste, jamais un virement à confirmer', async () => {
  const row = (id, reason, state) => ({ id, reason, state, name: id, reference: 'MDIA-1', created_at: at('2026-12-09T10:00:00Z'), starts_at: at('2026-12-12T09:00:00Z') })
  const out = build({ incomplete: { rows: [row('p1', 'payment_review', 'resolved'), row('p2', 'payment_review', 'waiting'), row('b1', 'bank_review', 'resolved')] } })
  assert.deepEqual(out.todo.filter((t) => /_review$/.test(t.kind)).map((t) => t.id), ['p2', 'b1'])
  assert.match(out.todo.find((t) => t.id === 'b1').detail, /pas confirmé/)
  const { readFileSync } = await import('node:fs')
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
  assert.match(read('src/components/rdv/SecretariatToday.jsx'), /onGo\('virements'\)/)
  assert.match(read('scripts/apply-secretariat-today.mjs'), /secretariat-virements/)
  assert.match(read('src/components/rdv/BankTransferAdminPanel.jsx'), /id="secretariat-virements"/)
})
