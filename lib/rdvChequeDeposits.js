// Chèques à dépôt différé : suivi de la remise en banque.
// Ce module ne crée ni ne modifie aucune écriture comptable : il suit
// seulement l'état du chèque (à remettre, remis, impayé).

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const OPS = new Set(['deposit', 'bounce', 'plan', 'reopen'])

function result(status, body) { return { status, body } }
const clean = (v, max) => { const s = String(v ?? '').trim().slice(0, max); return s || null }

export function parisToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

function validDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false
  const d = new Date(value + 'T12:00:00Z')
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value
}

async function verifyOwner(supabase, userId, practitionerId) {
  if (!UUID_RE.test(String(practitionerId || ''))) return false
  const { data } = await supabase.from('booking_practitioners').select('id')
    .eq('id', practitionerId).eq('owner_id', userId).maybeSingle()
  return !!data
}

// Appelé après l'écriture d'un encaissement par chèque (ou son rejeu).
// Idempotent : un seul suivi par écriture (contrainte unique en base).
export async function recordChequeForEntry({ supabase, practitionerId, entry, cheque = {}, now = new Date() }) {
  if (!entry?.id || entry.payment_method !== 'check') return { status: 'skipped' }
  const receivedOn = parisToday(new Date(entry.occurred_at || now))
  const planned = validDate(cheque.deposit_planned_on) && cheque.deposit_planned_on >= receivedOn ? cheque.deposit_planned_on : null
  const { error } = await supabase.from('rdv_cheque_deposits').upsert({
    practitioner_id: practitionerId,
    financial_entry_id: entry.id,
    booking_id: entry.booking_id || null,
    amount_cents: entry.gross_cents,
    cheque_number: clean(cheque.number, 40),
    bank_name: clean(cheque.bank, 80),
    drawer_name: clean(cheque.drawer, 120),
    received_on: receivedOn,
    deposit_planned_on: planned,
  }, { onConflict: 'financial_entry_id', ignoreDuplicates: true })
  return error ? { status: 'failed' } : { status: 'recorded' }
}

const PAGE = 1000
const MAX_ROWS = 20000
// Date de mise en service du suivi : les chèques plus anciens ne sont pas
// réclamés comme « sans suivi » (pas de rattrapage rétroactif automatique).
export const CHEQUE_TRACKING_SINCE = '2026-12-19T00:00:00Z'

async function readAllPages(build) {
  const rows = []
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) return { error }
    rows.push(...(data || []))
    if (!data || data.length < PAGE) return { data: rows }
  }
  return { error: { code: 'too_many_rows' } }
}

export async function listChequeDeposits({ supabase, userId, query = {}, now = new Date() }) {
  const practitionerId = String(query.practitioner_id || '')
  if (!await verifyOwner(supabase, userId, practitionerId)) return result(403, { error: 'forbidden' })
  const scope = query.scope === 'all' ? 'all' : 'open'
  const { data, error } = await readAllPages(() => {
    let q = supabase.from('rdv_cheque_deposits')
      .select('id, financial_entry_id, booking_id, amount_cents, cheque_number, bank_name, drawer_name, received_on, deposit_planned_on, status, deposited_on, bounced_on, note, updated_at, entry:rdv_financial_entries(customer_name, appointment_starts_at)')
      .eq('practitioner_id', practitionerId)
    if (scope === 'open') q = q.in('status', ['pending', 'bounced'])
    return q.order('deposit_planned_on', { ascending: true, nullsFirst: false }).order('received_on', { ascending: true }).order('id', { ascending: true })
  })
  if (error) return result(503, { error: 'cheques_unavailable' })
  // Encaissements par chèque sans suivi (échec lors de la saisie) : signalés
  // pour être rattrapés à la main, jamais ignorés en silence.
  const [entries, tracked] = await Promise.all([
    readAllPages(() => supabase.from('rdv_financial_entries').select('id, gross_cents, occurred_at, customer_name')
      .eq('practitioner_id', practitionerId).eq('payment_method', 'check').eq('direction', 'income')
      .gte('created_at', CHEQUE_TRACKING_SINCE).order('id', { ascending: true })),
    readAllPages(() => supabase.from('rdv_cheque_deposits').select('financial_entry_id')
      .eq('practitioner_id', practitionerId).order('id', { ascending: true })),
  ])
  if (entries.error || tracked.error) return result(503, { error: 'cheques_unavailable' })
  const trackedIds = new Set(tracked.data.map(r => r.financial_entry_id))
  const untracked = entries.data.filter(e => !trackedIds.has(e.id))
    .map(e => ({ financial_entry_id: e.id, amount_cents: e.gross_cents, occurred_at: e.occurred_at, customer_name: e.customer_name || null }))
  const today = parisToday(now)
  const rows = data.map(({ entry, ...row }) => ({ ...row, customer_name: entry?.customer_name || null, appointment_starts_at: entry?.appointment_starts_at || null, due: row.status === 'pending' && (!row.deposit_planned_on || row.deposit_planned_on <= today) }))
  const pending = rows.filter(r => r.status === 'pending')
  return result(200, {
    cheques: rows,
    untracked,
    totals: {
      pending_count: pending.length,
      pending_cents: pending.reduce((s, r) => s + r.amount_cents, 0),
      due_count: rows.filter(r => r.due).length,
      bounced_count: rows.filter(r => r.status === 'bounced').length,
      untracked_count: untracked.length,
    },
  })
}

// Rattrapage manuel d'un chèque dont le suivi n'a pas pu être créé.
export async function trackChequeEntry({ supabase, userId, input = {} }) {
  const practitionerId = String(input.practitioner_id || '')
  const entryId = String(input.financial_entry_id || '')
  if (!UUID_RE.test(entryId)) return result(400, { error: 'invalid_request' })
  if (!await verifyOwner(supabase, userId, practitionerId)) return result(403, { error: 'forbidden' })
  const { data: entry, error } = await supabase.from('rdv_financial_entries')
    .select('id, booking_id, payment_method, gross_cents, occurred_at, direction')
    .eq('id', entryId).eq('practitioner_id', practitionerId).maybeSingle()
  if (error) return result(503, { error: 'cheques_unavailable' })
  if (!entry || entry.payment_method !== 'check' || entry.direction !== 'income') return result(404, { error: 'cheque_entry_not_found' })
  const recorded = await recordChequeForEntry({ supabase, practitionerId, entry, cheque: input.cheque || {} })
  return recorded.status === 'recorded' ? result(200, { ok: true }) : result(503, { error: 'cheque_tracking_failed' })
}

export async function updateChequeDeposit({ supabase, userId, input = {}, now = new Date() }) {
  const practitionerId = String(input.practitioner_id || '')
  const id = String(input.id || '')
  const op = String(input.op || '')
  if (!UUID_RE.test(id) || !OPS.has(op) || typeof input.expected_updated_at !== 'string') return result(400, { error: 'invalid_request' })
  if (!await verifyOwner(supabase, userId, practitionerId)) return result(403, { error: 'forbidden' })
  const { data: row, error } = await supabase.from('rdv_cheque_deposits')
    .select('id, status, received_on, updated_at').eq('id', id).eq('practitioner_id', practitionerId).maybeSingle()
  if (error) return result(503, { error: 'cheques_unavailable' })
  if (!row) return result(404, { error: 'cheque_not_found' })
  if (row.updated_at !== input.expected_updated_at) return result(409, { error: 'cheque_changed' })

  const today = parisToday(now)
  const date = input.date ?? (op === 'plan' ? null : today)
  if (date !== null && (!validDate(date) || date < row.received_on)) return result(400, { error: 'invalid_date' })
  if (op !== 'plan' && date > today) return result(400, { error: 'date_in_future' })

  let patch
  if (op === 'deposit') {
    if (row.status !== 'pending') return result(409, { error: 'cheque_not_pending' })
    patch = { status: 'deposited', deposited_on: date }
  } else if (op === 'bounce') {
    if (!['pending', 'deposited'].includes(row.status)) return result(409, { error: 'cheque_already_bounced' })
    patch = { status: 'bounced', bounced_on: date, deposited_on: null }
  } else if (op === 'plan') {
    if (row.status !== 'pending') return result(409, { error: 'cheque_not_pending' })
    patch = { deposit_planned_on: date }
  } else {
    // Correction d'une erreur de saisie : revenir à « à remettre ».
    if (row.status === 'pending') return result(409, { error: 'cheque_already_pending' })
    patch = { status: 'pending', deposited_on: null, bounced_on: null }
  }
  const note = clean(input.note, 500)
  const saved = await supabase.from('rdv_cheque_deposits')
    .update({ ...patch, ...(note ? { note } : {}), updated_at: now.toISOString() })
    .eq('id', id).eq('practitioner_id', practitionerId).eq('updated_at', row.updated_at)
    .select('id, status, deposit_planned_on, deposited_on, bounced_on, updated_at').maybeSingle()
  if (saved.error) return result(503, { error: 'cheque_update_unavailable' })
  if (!saved.data) return result(409, { error: 'cheque_changed' })
  return result(200, { ok: true, cheque: saved.data })
}
