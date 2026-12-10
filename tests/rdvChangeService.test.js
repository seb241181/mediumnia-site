import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { changeAgendaBookingService } from '../lib/rdvAgendaOperations.js'
import { reviewOwnerAlert } from '../lib/customerReviews.js'

const BOOKING = '00000000-0000-4000-8000-0000000000b1'
const OLD = '00000000-0000-4000-8000-0000000000a1'
const NEW = '00000000-0000-4000-8000-0000000000a2'
const PID = '00000000-0000-4000-8000-0000000000c1'

function db({ booking = {}, service = {}, balances = [] } = {}) {
  const writes = []
  const row = {
    id: BOOKING, practitioner_id: PID, service_id: OLD, status: 'confirmed', booking_source: 'mediumia',
    starts_at: '2026-12-15T09:00:00.000Z', ends_at: '2026-12-15T10:00:00.000Z', updated_at: 'v1',
    booked_price_cents: 7000, google_event_id: 'g1', service: { id: OLD, title: 'Guidance de chemin de vie — Visio' },
    practitioner: { id: PID, owner_id: 'owner' }, ...booking,
  }
  const next = { id: NEW, title: 'Libération — Visio', duration_min: 60, price_cents: 8000, is_active: true, practitioner_id: PID, ...service }
  return {
    writes,
    from(table) {
      const filters = {}
      let update = null
      const q = {
        select() { return q }, eq(k, v) { filters[k] = v; return q },
        update(value) { update = value; writes.push([table, value]); return q },
        async maybeSingle() {
          if (table === 'bookings' && update) return { data: filters.updated_at === row.updated_at ? { id: BOOKING, updated_at: 'v2' } : null, error: null }
          if (table === 'bookings') return { data: filters['practitioner.owner_id'] === 'owner' ? row : null, error: null }
          if (table === 'booking_services') return { data: filters.practitioner_id === PID ? next : null, error: null }
          return { data: null, error: null }
        },
        then(resolve, reject) { return Promise.resolve({ data: table === 'rdv_balance_payments' ? balances : [], error: null }).then(resolve, reject) },
      }
      return q
    },
  }
}

const input = { booking_id: BOOKING, service_id: NEW, expected_updated_at: 'v1' }

test('changer la prestation : nouveau prix, même horaire, titre Google renommé', async () => {
  const supabase = db()
  const renames = []
  const res = await changeAgendaBookingService({ supabase, userId: 'owner', input, renameGoogle: async args => { renames.push(args); return { status: 'updated' } } })
  assert.equal(res.status, 200)
  assert.deepEqual(supabase.writes, [['bookings', { service_id: NEW, booked_price_cents: 8000 }]], 'seuls la prestation et le prix changent')
  assert.equal(res.body.price_cents, 8000)
  assert.equal(res.body.previous_price_cents, 7000)
  assert.equal(renames[0].previousTitle, 'Guidance de chemin de vie — Visio')
  assert.equal(renames[0].nextTitle, 'Libération — Visio')
  assert.equal(res.body.google_title, 'updated')
})

test('changer la prestation : refus sûrs', async () => {
  const run = (options, extra = {}) => changeAgendaBookingService({ supabase: db(options), userId: 'owner', input: { ...input, ...extra }, renameGoogle: async () => ({ status: 'updated' }) })
  assert.equal((await run({ service: { duration_min: 90 } })).body.error, 'service_duration_mismatch')
  assert.equal((await run({ balances: [{ status: 'order_pending' }] })).body.error, 'payment_busy')
  assert.equal((await run({ booking: { status: 'cancelled' } })).body.error, 'booking_not_movable')
  assert.equal((await run({}, { expected_updated_at: 'old' })).body.error, 'booking_changed')
  assert.equal((await run({ service: { is_active: false } })).body.error, 'service_not_available')
  assert.equal((await run({}, { service_id: OLD })).body.error, 'same_service')
  assert.equal((await changeAgendaBookingService({ supabase: db(), userId: 'intrus', input, renameGoogle: async () => ({}) })).body.error, 'booking_not_movable')
})

test('Google : seul un titre écrit par MediumIA est renommé, sans notification', () => {
  const source = readFileSync(new URL('../lib/googleCalendarEvents.js', import.meta.url), 'utf8')
  const fn = source.slice(source.indexOf('export async function renameBookingGoogleEvent'), source.indexOf('/**\n * Visio de Sébastien'))
  assert.match(fn, /summary\.startsWith\(`\$\{previousTitle\} — `\)/)
  assert.match(fn, /sendUpdates', 'none'/)
  assert.match(fn, /'If-Match': current\.etag/)
  assert.doesNotMatch(fn, /start:|end:/, 'l’horaire Google n’est pas touché')
})

test('nouvel avis : e-mail au propriétaire avec lien de validation, contenu échappé', () => {
  const mail = reviewOwnerAlert({ display_name: '<b>Anne</b>', rating: 4, offering: 'consultation', body: 'Très belle séance <script>x</script>, merci beaucoup pour tout.' })
  assert.match(mail.subject, /Nouvel avis à valider — <b>Anne<\/b> \(4\/5\)/)
  assert.match(mail.html, /https:\/\/mediumia\.fr\/avis\/moderation/)
  assert.doesNotMatch(mail.html, /<script>/)
  assert.match(mail.html, /&lt;b&gt;Anne&lt;\/b&gt;/)
  assert.match(mail.text, /★★★★☆/)
  const reviews = readFileSync(new URL('../lib/customerReviews.js', import.meta.url), 'utf8')
  assert.match(reviews, /await notifyOwnerOfReview\(/)
  assert.doesNotMatch(reviewOwnerAlert({ display_name: 'A', rating: 5, offering: 'oracle', body: 'x'.repeat(40) }).html, /@/, 'l’adresse e-mail du client n’est pas recopiée')
})
