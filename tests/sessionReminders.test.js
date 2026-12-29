import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSessionReminders, eventPerson, eventPhone, eventPlace, getSessionReminders, setSessionReminder } from '../lib/rdvReminderList.js'
import { reminderHour, sessionReminder } from '../src/lib/rdvSessionReminder.js'

const PRACT = '11111111-1111-4111-8111-111111111111'
const OWNER = '22222222-2222-4222-8222-222222222222'
const id = (n) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const NOW = new Date('2026-12-08T08:00:00Z') // mardi
const services = [{ id: 's1', title: 'Guidance de chemin de vie — Visio', modality: ['video'], price_cents: 7000 }, { id: 's2', title: 'Libération — En présence', modality: ['in-person'], price_cents: 8000 }]
const booking = (n, starts, extra = {}) => ({ id: id(n), practitioner_id: PRACT, service_id: 's1', status: 'confirmed', booking_source: 'mediumia', created_at: '2026-11-01T09:00:00Z', customer_first_name: 'Camille', customer_last_name: 'Exemple', customer_phone: '06 00 00 00 01', customer_email: `c${n}@exemple.test`, starts_at: starts, google_event_id: null, ...extra })
const event = (eid, starts, summary, description = '', extra = {}) => ({ id: eid, status: 'confirmed', summary, description, start: { dateTime: starts }, end: { dateTime: new Date(Date.parse(starts) + 3_600_000).toISOString() }, ...extra })
const rowsOf = (out) => out.days.flatMap((d) => d.rows)

test('ceux que le site ne prévient pas passent avant ceux qui ont eu leur e-mail', () => {
  const out = buildSessionReminders({ now: NOW, services, practitionerSlug: 'sebastien-seguin', bookings: [
    booking(1, '2026-12-09T08:30:00Z', { appointment_reminder_sent_at: '2026-12-06T07:00:00Z' }),
    booking(2, '2026-12-09T10:00:00Z', { balance_reminder_sent_at: '2026-12-06T07:00:00Z' }),
    booking(3, '2026-12-09T12:30:00Z', { created_at: '2026-12-07T18:00:00Z' }),
    booking(4, '2026-12-09T14:00:00Z', { booking_source: 'manual', created_at: '2026-12-07T18:00:00Z' }),
    booking(5, '2026-12-09T15:30:00Z'),
    booking(6, '2026-12-09T07:00:00Z', { status: 'cancelled' }),
    booking(7, '2026-12-09T16:30:00Z', { appointment_reminder_sent_at: '2026-12-06T07:00:00Z' }),
  ], refused: new Set(['c7@exemple.test']), events: [event('gevent01', '2026-12-09T17:30:00Z', 'Lou Modèle — Libération en visio WhatsApp', 'Téléphone : 06 00 00 00 02.')] })
  assert.equal(out.days.length, 1)
  assert.equal(out.days[0].tomorrow, true)
  assert.deepEqual(rowsOf(out).filter((r) => r.emailed).map((r) => r.ref), [`booking:${id(1)}`, `booking:${id(2)}`, `booking:${id(3)}`])
  assert.deepEqual(rowsOf(out).filter((r) => !r.emailed).map((r) => r.ref), [`booking:${id(4)}`, `booking:${id(5)}`, `booking:${id(7)}`, 'google:gevent01'])
  const google = rowsOf(out).at(-1)
  assert.deepEqual([google.name, google.first_name, google.phone, google.modality, google.video_channel], ['Lou Modèle', 'Lou', '0600000002', 'video', 'whatsapp'])
  assert.ok(rowsOf(out).every((r) => !('customer_email' in r) && !('email' in r)), 'aucune adresse e-mail renvoyée')
})

test('une séance n’apparaît jamais deux fois', () => {
  const linked = booking(1, '2026-12-09T08:30:00Z', { google_event_id: 'glinked1' })
  const out = buildSessionReminders({ now: NOW, services, bookings: [linked], linkedIds: new Set(['glinked1', 'gmoved01']), knownBookingIds: new Set([id(1), id(9)]), holdEventIds: ['ghold001'], events: [
    event('glinked1', '2026-12-09T08:30:00Z', 'Guidance — Camille Exemple'),
    event('gmoved01', '2026-12-09T10:00:00Z', 'Guidance — Ancienne heure'),
    event('gtext001', '2026-12-09T11:00:00Z', 'Guidance — Autre', `Identifiant MediumIA : ${id(9)}`),
    event('gdouble1', '2026-12-09T08:30:00Z', 'Camille Exemple — Libération en visio', 'Réservation à rapprocher'),
    event('ghold001', '2026-12-09T12:00:00Z', 'Guidance — Virement'),
    event('mdiabk0011', '2026-12-09T13:00:00Z', '[Virement en attente] Alex Modèle'),
  ] })
  assert.deepEqual(rowsOf(out).map((r) => r.ref), [`booking:${id(1)}`])
})

test('indisponibilités, cercles et séances écartées à la main ne sont pas des rappels', () => {
  const out = buildSessionReminders({ now: NOW, services, events: [
    event('gurgence', '2026-12-09T07:00:00Z', 'Urgence'), event('gindispo', '2026-12-09T12:30:00Z', 'Indisponible — Personnel'),
    event('gcercle1', '2026-12-09T09:00:00Z', 'MediumIA — Visio de suivi 1/5 — Premiers apprentissages', 'Cercle 1 sur 5'),
    event('gpasclie', '2026-12-09T14:00:00Z', 'Lou Modèle'), event('gclient1', '2026-12-09T15:00:00Z', 'Noa Modèle'),
  ], items: [{ event_ref: 'google-calendar:gpasclie', decision: 'not_appointment' }] })
  assert.deepEqual(rowsOf(out).map((r) => r.name), ['Noa Modèle'])
})

test('le vendredi prépare le lundi, et une séance déplacée redemande un rappel', () => {
  const friday = new Date('2026-12-11T09:00:00Z')
  const bookings = [booking(1, '2026-12-14T08:30:00Z'), booking(2, '2026-12-12T09:00:00Z'), booking(3, '2026-12-15T09:00:00Z')]
  const out = buildSessionReminders({ now: friday, services, bookings, done: [{ ref: `booking:${id(1)}`, starts_at: '2026-12-14T08:30:00+00:00' }, { ref: `booking:${id(2)}`, starts_at: '2026-12-12T10:00:00Z' }] })
  assert.deepEqual(out.days.map((d) => [d.day, d.tomorrow]), [['2026-12-12', true], ['2026-12-14', false]])
  assert.equal(out.days[1].rows[0].done, true)
  assert.equal(out.days[0].rows[0].done, false, 'même personne, autre heure')
  assert.deepEqual(buildSessionReminders({ now: NOW, services }).days, [])
})

test('numéro lu dans Google : étiquette d’abord, jamais un choix au hasard', () => {
  assert.equal(eventPhone({ description: '‪+33 6 00 00 00 03‬' }).phone, '+33600000003')
  assert.equal(eventPhone({ description: 'Lou, lou@exemple.test, 0032470000000\nhttps://app.reservio.com/#/calendar/1803904200000/0/0/1' }).phone, '0032470000000')
  assert.equal(eventPhone({ description: 'Téléphone : 06 00 00 00 04. Sa fille : 06 00 00 00 05' }).phone, '0600000004')
  assert.deepEqual(eventPhone({ description: '06 00 00 00 04 ou 06 00 00 00 05' }), { phone: null, several: true })
  assert.deepEqual(eventPhone({ description: '06 00 00 00 04, +33 6 00 00 00 04' }), { phone: '0600000004', several: false })
  assert.deepEqual(eventPhone({ description: 'Référence MDIA-0A2F50B847CF, 59143 Lederzeele' }), { phone: null, several: false })
})

test('« Bonjour » ne reprend jamais un mot qui n’est pas un prénom', () => {
  const first = (title) => eventPerson({ title }).first_name
  assert.equal(first('PROVISOIRE — Lou Modèle — Visio — virement à valider'), 'Lou')
  assert.equal(first('À domicile — Noa — Ville'), 'Noa')
  assert.equal(first('LOU MODELE'), 'Lou')
  assert.deepEqual(eventPerson({ title: 'À domicile — M. Modèle et son fils — Boulangerie' }), { name: 'M. Modèle et son fils', first_name: null })
  for (const title of ['Maman de Lou', 'Fille — Doublon', 'RDV', 'Report réservé']) assert.equal(first(title), null, title)
})

test('le lieu n’est annoncé que s’il est certain', () => {
  assert.deepEqual(eventPlace({ summary: 'Libération en visio FaceTime' }), { modality: 'video', video_channel: 'facetime' })
  assert.equal(eventPlace({ summary: 'Déplacement à domicile' }).modality, 'home')
  assert.equal(eventPlace({ summary: 'Lou', description: 'visio ou présentiel, à décider' }).modality, null)
  const row = { starts_at: '2026-12-09T08:30:00Z', first_name: 'Lou', modality: 'video', video_channel: 'whatsapp' }
  assert.match(sessionReminder(row), /^Bonjour Lou, petit rappel de votre rendez-vous avec Sébastien demain, mercredi 9 décembre, à 9 h 30, en visio sur WhatsApp\.\n/)
  assert.match(sessionReminder({ ...row, modality: 'in-person' }, { tomorrow: false, practitionerSlug: 'sebastien-seguin' }), /Sébastien mercredi 9 décembre, à 9 h 30, au cabinet, 1, chemin des Capucines à Lederzeele\./)
  const plain = sessionReminder({ ...row, first_name: null, modality: null })
  assert.match(plain, /^Bonjour, petit rappel .* à 9 h 30\.\n/)
  assert.doesNotMatch(plain, /—|–|undefined|null/)
  assert.equal(reminderHour('2026-12-09T10:00:00Z'), '11 h')
})

// Base simulée : filtres réellement appliqués.
function db(tables, writes = []) {
  return { from(name) {
    let rows = [...(tables[name] || [])]
    let op = null
    const keep = (f) => { rows = rows.filter(f); return q }
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { if (op) op.where[k] = v; return keep((r) => r[k] === v) }, is: (k, v) => keep((r) => (r[k] ?? null) === v), in: (k, v) => keep((r) => v.includes(r[k])),
      gte: (k, v) => keep((r) => Date.parse(r[k]) >= Date.parse(v)), lt: (k, v) => keep((r) => Date.parse(r[k]) < Date.parse(v)),
      upsert: (value) => { writes.push({ op: 'upsert', name, value }); return Promise.resolve({ error: tables.fail ? { code: 'x' } : null }) },
      delete: () => { op = { op: 'delete', name, where: {} }; writes.push(op); return q },
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (ok, ko) => Promise.resolve({ data: rows, error: null }).then(ok, ko),
    }
    return q
  } }
}
const tables = () => ({
  booking_practitioners: [{ id: PRACT, slug: 'sebastien-seguin', owner_id: OWNER }],
  bookings: [booking(1, '2026-12-09T08:30:00Z'), booking(8, '2026-12-30T08:30:00Z', { google_event_id: 'gmoved01' }), booking(9, '2026-12-09T09:30:00Z', { practitioner_id: 'autre' })],
  booking_services: services.map((s) => ({ ...s, practitioner_id: PRACT })),
})

test('lecture : propriétaire seulement, Google en panne ne masque pas les réservations', async () => {
  const args = { supabase: db(tables()), userId: OWNER, practitionerId: PRACT, now: NOW }
  const loadGoogle = async () => ({ status: 'ready', events: [event('gmoved01', '2026-12-09T14:00:00Z', 'Guidance — déplacée'), event('gseul001', '2026-12-09T15:00:00Z', 'Lou Modèle')] })
  const ok = await getSessionReminders({ ...args, loadGoogle })
  assert.deepEqual(rowsOf(ok.body).map((r) => r.ref), [`booking:${id(1)}`, 'google:gseul001'])
  const down = await getSessionReminders({ ...args, loadGoogle: async () => { throw new Error('panne') } })
  assert.equal(down.status, 200)
  assert.equal(down.body.google, 'unavailable')
  assert.equal(rowsOf(down.body).length, 1)
  let read = false
  const other = await getSessionReminders({ ...args, userId: 'x', loadGoogle: async () => { read = true } })
  assert.equal(other.status, 403)
  assert.equal(read, false, 'Google n’est pas lu pour un autre compte')
})

test('« Fait » et « Annuler » : une seule note, sans donnée personnelle', async () => {
  const writes = []
  const base = { supabase: db(tables(), writes), userId: OWNER, now: NOW }
  const input = { practitioner_id: PRACT, ref: 'google:gseul001', starts_at: '2026-12-09T15:00:00Z', done: true, name: 'ignoré' }
  assert.equal((await setSessionReminder({ ...base, input })).status, 200)
  assert.deepEqual(Object.keys(writes[0].value).sort(), ['done_at', 'done_by', 'practitioner_id', 'ref', 'starts_at'])
  assert.equal((await setSessionReminder({ ...base, input: { ...input, done: false } })).status, 200)
  assert.deepEqual(writes[1].where, { practitioner_id: PRACT, ref: 'google:gseul001', starts_at: '2026-12-09T15:00:00.000Z' })
  assert.equal((await setSessionReminder({ ...base, userId: 'x', input })).status, 403)
  for (const bad of [{ ref: 'autre:1' }, { starts_at: 'x' }, { done: 'oui' }]) assert.equal((await setSessionReminder({ ...base, input: { ...input, ...bad } })).status, 400)
  assert.equal((await setSessionReminder({ ...base, input: { ...input, starts_at: '2027-06-01T09:00:00Z' } })).status, 422)
  assert.equal(writes.length, 2)
})

test('rien n’est envoyé ni écrit ailleurs', () => {
  const lib = readFileSync(new URL('../lib/rdvReminderList.js', import.meta.url), 'utf8')
  assert.doesNotMatch(lib, /sendEmail|smsProvider|\.insert\(|\.update\(|\.rpc\(|syncBooking|moveBooking|deleteBooking/)
  assert.equal([...lib.matchAll(/from\('([a-z_]+)'\)\.(?:upsert|delete)/g)].every((m) => m[1] === 'rdv_session_reminders'), true)
  const sql = readFileSync(new URL('../supabase/migrations/20261229100000_rdv_session_reminders.sql', import.meta.url), 'utf8')
  assert.match(sql, /enable row level security/)
  assert.match(sql, /revoke all on public\.rdv_session_reminders from public, anon, authenticated/)
})
