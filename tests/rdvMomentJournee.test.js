import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { fetchNextSlots, startsLate } from '../src/lib/rdvNextSlots.js'
import { joinSiteWaitlist } from '../lib/rdvSecretariat.js'

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const live = (next) => new Response(JSON.stringify({ mode: 'live', days: {}, next }), { status: 200 })

test('moment choisi : transmis à l’agenda, et trois places suffisent pour répondre', async () => {
  const urls = []
  const day = (n) => ({ date: `2027-01-${n}`, time: '16:30' })
  const fetchImpl = async (url) => { urls.push(new URL(url, 'https://x.test').searchParams); return live([day(14), day(19), day(21), day(26)]) }
  const base = { practitionerSlug: 'p', serviceSlug: 's', horizonDays: 365, today: new Date(2026, 11, 28), fetchImpl, most: 6 }
  assert.equal((await fetchNextSlots({ ...base, moment: 'late' })).length, 4)
  assert.equal(urls.length, 1)
  assert.equal(urls[0].get('moment'), 'late')
  assert.equal(urls[0].get('next'), '6')
  await fetchNextSlots(base)
  assert.equal(urls[1].has('moment'), false)
})

test('« Vous cherchez plus tôt ? » : seulement si la semaine n’offre pas trois places', () => {
  const today = new Date(2026, 11, 28)
  const on = (...dates) => dates.map((date) => ({ date, time: '09:30' }))
  assert.equal(startsLate(on('2026-12-29', '2026-12-30', '2027-01-04'), today), false)
  assert.equal(startsLate(on('2027-01-05', '2027-01-14', '2027-01-14'), today), true)
  assert.equal(startsLate(on('2026-12-29'), today), true)
  assert.equal(startsLate([], today), true)
})

test('« Prévenez-moi » : la préférence « dès 16 h » arrive au secrétariat', async () => {
  const rows = []
  const query = { select: () => query, eq: () => query, limit: async () => ({ data: [], error: null }), insert: async (row) => { rows.push(row); return { error: null } } }
  const body = { idempotency_key: '11111111-1111-4111-8111-111111111111', first_name: 'Marie', phone: '0612345678', period: 'late' }
  const result = await joinSiteWaitlist({ from: () => query }, { practitionerId: 'p1', service: { id: 's', modality: ['video'] }, body })
  assert.equal(result.status, 200)
  assert.equal(rows[0].preferred_period, 'Plutôt dès 16 h')
})

test('page de réservation : une heure touchée mène aux coordonnées, le Gardien ne couvre plus les horaires', () => {
  const page = read('src/components/rdv/RdvPublic.jsx')
  assert.match(page, /function pickDayTime\(t\) \{\s*selectTime\(t\)\s*setStep\(2\)/)
  assert.match(page, /onSelect=\{pickDayTime\}/)
  assert.match(page, /data-gardien=\{step === 0 \? undefined : 'haut'\}/)
  assert.match(read('src/styles/site-nav.css'), /@media \(max-width: 760px\) \{\s*body:has\(\[data-gardien="haut"\]\) \.guardian-fab \{ position: absolute;/)
  assert.ok(read('lib/mediumiaAnalytics.js').includes("'rdv_moment_chosen'"))
  assert.ok(read('src/components/rdv/PilotageDashboard.jsx').includes('rdv_moment_chosen:'))
})
