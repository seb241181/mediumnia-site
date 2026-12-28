import { createManualPayment } from './rdvManualPaymentsAdmin.js'
import { parseParisWallTime } from './rdvAgendaOperations.js'

// Séance déjà faite alors que la demande de virement est restée ouverte :
// on note ce qui a été reçu (virement, chèque, espèces…), puis on ferme la demande.
// Aucun rendez-vous n'est créé et aucun e-mail n'est envoyé.
const METHODS = ['transfer', 'check', 'cash', 'card', 'other']
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const fail = (status, error) => ({ status, body: { error } })

const SELECT = 'id,status,created_at,transfer_reference,hold:rdv_booking_holds!inner(id,practitioner_id,service_id,starts_at,customer_first_name,customer_last_name,customer_email,practitioner:booking_practitioners!inner(owner_id))'

async function ownedRequest(supabase, userId, requestId) {
  const { data: row, error } = await supabase.from('rdv_bank_booking_requests').select(SELECT).eq('id', requestId).maybeSingle()
  if (error) return { failure: fail(503, 'bank_request_unavailable') }
  if (!row || row.hold.practitioner?.owner_id !== userId) return { failure: fail(403, 'forbidden') }
  return { row }
}

// Règlements de cette personne depuis sa demande : même e-mail ou même nom.
async function knownPayments(supabase, row, prefix) {
  const entries = () => supabase.from('rdv_financial_entries')
    .select('id,external_payment_ref,occurred_at,gross_cents,payment_method,customer_name,booking_id,appointment_starts_at')
    .eq('practitioner_id', row.hold.practitioner_id).eq('direction', 'income')
  const like = value => String(value || '').trim().replace(/[\\%_]/g, '\\$&')
  const since = new Date(Date.parse(row.created_at) - 86400000).toISOString()
  const reads = await Promise.all([
    entries().like('external_payment_ref', 'manual:' + prefix + '%'),
    row.hold.customer_email ? entries().ilike('customer_email', like(row.hold.customer_email)).gte('occurred_at', since) : { data: [] },
    String(row.hold.customer_last_name || '').trim().length > 2 ? entries().ilike('customer_name', '%' + like(row.hold.customer_last_name) + '%').gte('occurred_at', since) : { data: [] },
  ])
  if (reads.some(read => read.error || !Array.isArray(read.data))) return null
  return { started: reads[0].data, others: [...new Map([...reads[1].data, ...reads[2].data].map(entry => [entry.id, entry])).values()].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at)) }
}

// Un règlement rattaché à un autre rendez-vous est montré, mais jamais déduit de celui-ci.
const summary = (row, entry) => ({ id: entry.id, occurred_at: entry.occurred_at, gross_cents: entry.gross_cents, payment_method: entry.payment_method,
  other_appointment: entry.appointment_starts_at && Date.parse(entry.appointment_starts_at) !== Date.parse(row.hold.starts_at) ? entry.appointment_starts_at : null })

// À l'ouverture du formulaire : ce que la comptabilité connaît déjà, pour ne rien ressaisir.
export async function bankSettleInfo({ supabase, userId, input }) {
  const { row, failure } = await ownedRequest(supabase, userId, input.request_id)
  if (failure) return failure
  const known = await knownPayments(supabase, row, `bank-settle:${row.id}:`)
  if (!known) return fail(503, 'bank_request_unavailable')
  return { status: 200, body: { ok: true, requested_at: row.created_at, entries: known.others.map(entry => summary(row, entry)) } }
}

export async function settlePastBankRequest({ supabase, userId, input, toInstant, close, pay = createManualPayment, now = new Date() }) {
  const lines = Array.isArray(input.lines) ? input.lines : []
  const session = parseParisWallTime(String(input.session_local || ''))
  const sessionAt = session?.toJSDate()
  if (!sessionAt || sessionAt > now) return fail(400, 'invalid_session_date')
  // Tout est contrôlé avant la première écriture.
  if (!lines.length || lines.length > 4) return fail(400, 'invalid_lines')
  const checked = []
  for (const line of lines) {
    const amount = Number(line?.amount_cents)
    const receivedAt = DAY_RE.test(String(line?.date || '')) ? toInstant(line.date, now) : null
    if (!METHODS.includes(line?.method) || !Number.isInteger(amount) || amount <= 0 || amount > 1000000 || !receivedAt) return fail(400, 'invalid_lines')
    checked.push({ method: line.method, amount, day: line.date, receivedAt, cheque: line.cheque })
  }

  const { row, failure } = await ownedRequest(supabase, userId, input.request_id)
  if (failure) return failure
  if (new Date(row.hold.starts_at) > now) return fail(409, 'session_not_past')

  // Identifiants fixes : une reprise après coupure ne crée jamais une deuxième recette.
  const prefix = `bank-settle:${row.id}:`
  checked.forEach((line, i) => { line.id = `${prefix}${i}:${line.method}:${line.amount}:${line.day}` })
  const known = await knownPayments(supabase, row, prefix)
  if (!known) return fail(503, 'bank_request_unavailable')
  const ours = new Set(checked.map(line => 'manual:' + line.id))
  const started = known.started
  if (started.some(entry => !ours.has(entry.external_payment_ref))) return fail(409, 'settle_already_started')
  if (row.status !== 'pending') {
    return started.length === checked.length ? { status: 200, body: { ok: true, idempotent: true } } : fail(409, 'request_not_pending')
  }

  // Un règlement déjà noté pour cette personne : on le montre avant d'en ajouter un autre.
  // `seen` : ceux que le formulaire affichait déjà.
  const seen = new Set(Array.isArray(input.seen) ? input.seen : [])
  const others = known.others.filter(entry => !ours.has(entry.external_payment_ref))
  if (others.some(entry => !seen.has(entry.id)) && input.force !== true) return { status: 409, body: { error: 'possible_double_payment', forceable: true, entries: others.map(entry => summary(row, entry)) } }

  let chequeTracking = null
  for (const line of checked) {
    const saved = await pay({ supabase, userId, body: {
      practitioner_id: row.hold.practitioner_id, source: 'manual', service_id: row.hold.service_id,
      customer_name: [row.hold.customer_first_name, row.hold.customer_last_name].filter(Boolean).join(' '),
      customer_email: row.hold.customer_email, client_request_id: line.id, gross_cents: line.amount,
      payment_method: line.method, occurred_at: line.receivedAt, appointment_starts_at: sessionAt.toISOString(),
      note: `Demande de virement ${row.transfer_reference}, séance déjà faite`,
      ...(line.method === 'check' ? { cheque: line.cheque || {} } : {}),
    } })
    if (![200, 201].includes(saved.status)) return saved
    if (line.method === 'check') chequeTracking = saved.body.cheque_tracking
  }
  const closed = await close()
  if (closed.status !== 200) return fail(503, 'settled_not_closed')
  return { status: 200, body: { ok: true, recorded: checked.length, cheque_tracking: chequeTracking } }
}
