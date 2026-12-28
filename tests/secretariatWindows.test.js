import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { handleDayNote, phoneKey, searchByPhone, setRequestFollowup } from '../lib/rdvSecretariatTools.js'
import { requestCategory, slotOfferWarning } from '../lib/rdvSecretariat.js'
import { offerAgendaEvents } from '../lib/rdvUnifiedAgenda.js'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const PID = '00000000-0000-4000-8000-000000000001'
const RID = '00000000-0000-4000-8000-000000000002'

// Faux Supabase : enregistre les écritures, renvoie les lignes demandées par table.
function fakeDb({ owner = true, rows = {}, current = null } = {}) {
  const writes = []
  return {
    writes,
    from(table) {
      const state = { table, filters: [] }
      const q = {
        select() { return q }, eq(k, v) { state.filters.push([k, v]); return q }, not() { return q },
        order() { return q }, limit() { return q }, in() { return q }, gt() { return q },
        delete() { writes.push(['delete', table]); return q },
        upsert(value) { writes.push(['upsert', table, value]); state.upsert = value; return q },
        update(value) { writes.push(['update', table, value]); state.update = value; return q },
        async maybeSingle() {
          if (table === 'booking_practitioners') return { data: owner ? { id: PID } : null, error: null }
          if (table === 'rdv_day_notes') return { data: rows.note || null, error: null }
          if (table === 'booking_requests' && state.update) return { data: { id: RID, ...current, ...state.update }, error: null }
          if (table === 'booking_requests') return { data: current, error: null }
          return { data: null, error: null }
        },
        async single() { return { data: { body: state.upsert?.body, updated_at: 'now' }, error: null } },
        then(resolve, reject) { return Promise.resolve({ data: rows[table] || [], error: null }).then(resolve, reject) },
      }
      return q
    },
  }
}

test('note du jour : réservée au propriétaire, date valide, vide = suppression', async () => {
  assert.equal((await handleDayNote({ db: fakeDb({ owner: false }), userId: 'u', method: 'GET', query: { practitioner_id: PID, date: '2026-12-10' } })).status, 403)
  assert.equal((await handleDayNote({ db: fakeDb(), userId: 'u', method: 'GET', query: { practitioner_id: PID, date: '2026-02-30' } })).status, 400)
  const saved = fakeDb()
  const res = await handleDayNote({ db: saved, userId: 'u', method: 'PUT', body: { practitioner_id: PID, date: '2026-12-10', body: '  Appeler Mme Martin  ' } })
  assert.equal(res.status, 200)
  assert.equal(saved.writes[0][2].body, 'Appeler Mme Martin')
  const cleared = fakeDb()
  await handleDayNote({ db: cleared, userId: 'u', method: 'PUT', body: { practitioner_id: PID, date: '2026-12-10', body: '' } })
  assert.equal(cleared.writes[0][0], 'delete')
  assert.equal((await handleDayNote({ db: fakeDb(), userId: 'u', method: 'PUT', body: { practitioner_id: PID, date: '2026-12-10', body: 'x'.repeat(2001) } })).status, 400)
})

test('recherche par téléphone : tous les formats du même numéro', async () => {
  assert.equal(phoneKey('06 12 34 56 78'), phoneKey('+33612345678'))
  assert.equal(phoneKey('0033 6 12 34 56 78'), '612345678')
  const db = fakeDb({ rows: {
    bookings: [
      { id: 'b1', starts_at: '2026-12-12T09:00:00Z', status: 'confirmed', customer_first_name: 'Anne', customer_phone: '+33612345678' },
      { id: 'b2', starts_at: '2026-12-13T09:00:00Z', status: 'confirmed', customer_first_name: 'Paul', customer_phone: '0699999999' },
    ],
    booking_requests: [{ id: 'r1', created_at: '2026-12-01T09:00:00Z', status: 'pending', customer_phone: '06.12.34.56.78' }],
  } })
  const res = await searchByPhone({ db, userId: 'u', query: { practitioner_id: PID, phone: '06 12 34 56 78' } })
  assert.equal(res.status, 200)
  assert.deepEqual(res.body.bookings.map(b => b.id), ['b1'])
  assert.deepEqual(res.body.requests.map(r => r.id), ['r1'])
  assert.equal((await searchByPhone({ db, userId: 'u', query: { practitioner_id: PID, phone: '12' } })).status, 400)
})

test('suivi des demandes : étiquette seule, sans rendez-vous ni message', async () => {
  const db = fakeDb({ current: { id: RID, status: 'handled', confirmed_booking_id: null } })
  const res = await setRequestFollowup({ db, userId: 'u', body: { id: RID, practitioner_id: PID, followup_state: 'awaiting_reply' } })
  assert.equal(res.status, 200)
  const update = db.writes.find(w => w[0] === 'update')[2]
  assert.equal(update.followup_state, 'awaiting_reply')
  assert.equal(update.status, 'pending', 'une demande archivée revient dans les demandes suivies')
  assert.deepEqual(db.writes.map(w => w[1]), ['booking_requests'])
  assert.equal((await setRequestFollowup({ db, userId: 'u', body: { id: RID, practitioner_id: PID, followup_state: 'inconnu' } })).status, 400)
  const closed = fakeDb({ current: { id: RID, status: 'scheduled', confirmed_booking_id: 'b' } })
  assert.equal((await setRequestFollowup({ db: closed, userId: 'u', body: { id: RID, practitioner_id: PID, followup_state: 'waitlist' } })).status, 409)
})

test('classement : liste d’attente, attente de réponse, attente de prise de rendez-vous', () => {
  assert.equal(requestCategory({ status: 'pending', followup_state: 'waitlist' }), 'waitlist')
  assert.equal(requestCategory({ status: 'pending', followup_state: 'awaiting_reply', reply_state: 'replied' }), 'awaiting_reply')
  assert.equal(requestCategory({ status: 'contacted', followup_state: 'awaiting_booking' }), 'awaiting_booking')
  assert.equal(requestCategory({ status: 'handled', followup_state: 'awaiting_reply' }), 'archive')
})

test('⚠ créneau déjà proposé : à ce client ou à cette heure', () => {
  const offers = [
    { practitioner_id: PID, starts_at: '2026-12-15T09:00:00Z', ends_at: '2026-12-15T10:00:00Z', customer_phone: '+33611111111', customer_first_name: 'Léa' },
  ]
  assert.equal(slotOfferWarning({ practitioner_id: PID, customer_phone: '06 11 11 11 11' }, offers).kind, 'customer')
  assert.equal(slotOfferWarning({ practitioner_id: PID, customer_phone: '0622222222', proposed_starts_at: '2026-12-15T09:30:00Z' }, offers).kind, 'slot')
  assert.equal(slotOfferWarning({ practitioner_id: PID, customer_phone: '0622222222', proposed_starts_at: '2026-12-15T11:00:00Z' }, offers), null)
  assert.equal(slotOfferWarning({ practitioner_id: 'autre', customer_phone: '0611111111' }, offers), null)
  const [event] = offerAgendaEvents([{ id: 'o1', starts_at: 'a', ends_at: 'b', expires_at: 'c', customer_first_name: 'Léa' }])
  assert.equal(event.source, 'offer')
  assert.match(event.title, /^⚠ Créneau proposé · Léa$/)
})

test('écrans : fenêtres, historique récent en haut, boutons de suivi, agenda déplaçable', () => {
  const script = read('scripts/apply-secretariat-windows.mjs')
  for (const label of ['demandes', 'planning', 'reglements', 'livre']) assert.match(script, new RegExp(`rdvWindow === '${label}'`))
  assert.match(script, /createPortal\(/, 'la fenêtre d’encaissement s’ouvre depuis toutes les fenêtres')
  const tabs = read('src/components/rdv/GestionNav.jsx') + read('src/lib/secretariatWindows.js')
  for (const title of ['Demandes', 'Planning', 'Règlements', 'Livre des comptes', 'E-mails', 'Réglages', 'Ouvrir dans une autre fenêtre']) assert.ok(tabs.includes(title), title)
  assert.match(read('src/components/rdv/RdvMessageHistory.jsx'), /sort\(\(a, b\) => Date\.parse\(b\.message_sent_at\) - Date\.parse\(a\.message_sent_at\)\)/)
  const dashboard = read('src/components/rdv/RdvDashboard.jsx')
  for (const text of ['Répondre par message', 'En attente de réponse', 'En attente prise de RDV', 'Mettre sur liste d’attente', 'Créneau demandé', 'Créneau déjà proposé']) assert.ok(dashboard.includes(text), text)
  const agenda = read('src/components/rdv/UnifiedAgenda.jsx')
  assert.match(agenda, /eventDrop=\{handleEventDrop\}/)
  assert.match(agenda, /Déplacer quand même/)
  assert.match(agenda, /action: 'day-note'/)
  assert.match(agenda, /action: 'phone-search'/)
  const api = read('api/rdv-admin.js')
  for (const action of ['day-note', 'phone-search', 'request-followup']) assert.match(api, new RegExp(`case '${action}'`))
})
