import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sendReviewRequests } from '../lib/rdvReviewRequests.js'

const now = new Date('2026-12-18T10:00:00Z')
const ends = new Date(now.getTime() - 24 * 3_600_000).toISOString()
const starts = new Date(now.getTime() - 25 * 3_600_000).toISOString()

// Base simulée : bookings éligibles, puis une recherche « déjà demandé à ce client ».
function db({ bookings, sentEmails }) {
  const updates = []
  return {
    updates,
    from(table) {
      const q = { f: {}, ilikeValue: null, upd: null }
      const api = {
        select() { return api }, eq(k, v) { q.f[k] = v; return api }, is() { return api }, lte() { return api }, gte() { return api },
        in() { return api }, neq() { return api }, not() { return api }, limit() { return api },
        ilike(k, v) { q.ilikeValue = v; return api },
        update(v) { q.upd = v; updates.push({ id: q.f.id, v }); return api },
        maybeSingle() {
          if (q.ilikeValue !== null) return Promise.resolve({ data: sentEmails.has(q.ilikeValue.toLowerCase()) ? { id: 'older' } : null, error: null })
          if (q.upd?.review_request_sent_at && !q.upd.review_request_skip_reason) {
            const b = bookings.find(x => x.id === q.f.id); sentEmails.add(b.customer_email.toLowerCase())
          }
          return Promise.resolve({ data: { id: q.f.id }, error: null })
        },
        then(resolve) {
          if (table === 'bookings') return resolve({ data: q.upd ? null : bookings, error: null })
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
  const supabase = db({ bookings: [b('b1', 'Claire@Example.fr'), b('b2', 'claire@example.fr'), b('b3', 'autre@example.fr')], sentEmails: new Set() })
  const r = await sendReviewRequests(supabase, now, async (m) => { sent.push(m.to); return { status: 'sent' } })
  assert.deepEqual(sent, ['Claire@Example.fr', 'autre@example.fr'])
  assert.equal(r.skipped, 1)
  const skips = supabase.updates.filter(u => u.v.review_request_skip_reason)
  assert.equal(skips.length, 1)
  assert.equal(skips[0].v.review_request_skip_reason, 'recent_request_same_client')
})

test('déjà demandé lors d’une séance précédente : aucun e-mail', async () => {
  const sent = []
  const r = await sendReviewRequests(db({ bookings: [b('b1', 'claire@example.fr')], sentEmails: new Set(['claire@example.fr']) }), now, async (m) => { sent.push(m.to); return { status: 'sent' } })
  assert.equal(sent.length, 0); assert.equal(r.skipped, 1)
})

test('base : colonne de traçabilité et confirmation des RDV manuels ; stats sans les doublons évités', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261219120000_session_confirmation_reviews.sql', import.meta.url), 'utf8')
  assert.match(sql, /review_request_skip_reason/)
  assert.match(sql, /NOT IN \('mediumia', 'manual'\)/)
  const stats = readFileSync(new URL('../lib/rdvReviewRequestStats.js', import.meta.url), 'utf8')
  assert.match(stats, /is\('review_request_skip_reason', null\)/)
})
