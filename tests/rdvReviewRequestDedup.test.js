import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sendReviewRequests } from '../lib/rdvReviewRequests.js'

const now = new Date('2026-12-18T10:00:00Z')
const ends = new Date(now.getTime() - 24 * 3_600_000).toISOString()
const starts = new Date(now.getTime() - 25 * 3_600_000).toISOString()

// Simulation de rdv_claim_review_request (verrou + doublon client en base).
function db({ bookings, alreadyAsked = new Set() }) {
  const calls = []
  return {
    calls,
    rpc: async (name, args) => {
      calls.push([name, args])
      const b = bookings.find(x => x.id === args.p_booking_id)
      const email = b.customer_email.trim().toLowerCase()
      if (alreadyAsked.has(email)) return { data: 'skipped', error: null }
      alreadyAsked.add(email)
      return { data: 'claimed', error: null }
    },
    from(table) {
      const api = {
        select() { return api }, eq() { return api }, is() { return api }, lte() { return api }, gte() { return api }, in() { return api }, limit() { return api },
        then(resolve) {
          if (table === 'bookings') return resolve({ data: bookings, error: null })
          if (table === 'booking_practitioners') return resolve({ data: [{ id: 'p1', slug: 'sebastien-seguin' }], error: null })
          return resolve({ data: [], error: null })
        },
      }
      return api
    },
  }
}

const b = (id, email) => ({ id, practitioner_id: 'p1', service_id: null, customer_first_name: 'A', customer_email: email, starts_at: starts, ends_at: ends, timezone: 'Europe/Paris' })

test('un client avec deux séances ne reçoit qu’une seule demande d’avis', async () => {
  const sent = []
  const r = await sendReviewRequests(db({ bookings: [b('b1', 'Claire@Example.fr'), b('b2', 'claire@example.fr'), b('b3', 'autre@example.fr')] }), now, async (m) => { sent.push(m.to); return { status: 'sent' } })
  assert.deepEqual(sent, ['Claire@Example.fr', 'autre@example.fr'])
  assert.equal(r.skipped, 1)
})

test('déjà demandé lors d’une séance précédente : aucun e-mail', async () => {
  const sent = []
  const r = await sendReviewRequests(db({ bookings: [b('b1', 'claire@example.fr')], alreadyAsked: new Set(['claire@example.fr']) }), now, async (m) => { sent.push(m.to); return { status: 'sent' } })
  assert.equal(sent.length, 0); assert.equal(r.skipped, 1)
})

test('réservation en panne : aucun e-mail envoyé', async () => {
  const sent = []
  const base = db({ bookings: [b('b1', 'x@example.fr')] })
  base.rpc = async () => ({ data: null, error: { code: 'XX000' } })
  const r = await sendReviewRequests(base, now, async (m) => { sent.push(m.to); return { status: 'sent' } })
  assert.equal(sent.length, 0); assert.equal(r.failed, 1)
})

test('base : réservation atomique sous verrou client, mêmes conditions que la réservation normale', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261219120000_session_confirmation_reviews.sql', import.meta.url), 'utf8')
  assert.match(sql, /review_request_skip_reason/)
  assert.match(sql, /NOT IN \('mediumia', 'manual'\)/)
  assert.match(sql, /pg_advisory_xact_lock\(hashtext\('rdv-review:'/)
  assert.match(sql, /ends_at is distinct from p_ends_at/)
  assert.match(sql, /create table if not exists public\.rdv_review_request_log/)
  assert.match(sql, /from public\.rdv_review_request_log l/)
  assert.match(sql, /insert into public\.rdv_review_request_log \(practitioner_id, customer_email_norm, booking_id, sent_at\)\n    values/)
  assert.match(sql, /review_request_sent_at = p_now, review_request_skip_reason = null/)
  assert.match(sql, /to service_role;/)
  const stats = readFileSync(new URL('../lib/rdvReviewRequestStats.js', import.meta.url), 'utf8')
  assert.match(stats, /is\('review_request_skip_reason', null\)/)
})
