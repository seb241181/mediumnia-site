// Paiement non terminé : la personne enregistre quand même son rendez-vous, depuis
// l'e-mail reçu, sans rien ressaisir. Le règlement suit par virement avant la séance.
// Le lien porte l'identifiant (imprévisible) de cet e-mail ; l'ouvrir ne fait rien,
// seul le bouton enregistre.
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { announceBankRequest, announceOnSite, bankReady, requestFromOrder } from './rdvBankBooking.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STATES = { slot_unavailable: 'taken', daily_limit_reached: 'taken', outside_horizon: 'taken', bank_too_close: 'too_close', payment_in_progress: 'paying' }

// Réservée autrement depuis son essai (site, secrétariat ou autre virement) ?
async function bookedSince(db, row, practitionerId) {
  const same = (value) => String(value || '').trim().toLowerCase() === row.email
  const [bookings, transfers] = await Promise.all([
    db.from('bookings').select('customer_email').eq('practitioner_id', practitionerId).eq('status', 'confirmed').gte('created_at', row.first_try_at).limit(1000),
    db.from('rdv_bank_booking_requests').select('client_checkout_id, hold:rdv_booking_holds!inner(customer_email)').eq('status', 'pending').gte('created_at', row.first_try_at).limit(1000),
  ])
  if (bookings.error || transfers.error) throw new Error('lookup_failed')
  return (bookings.data || []).some((b) => same(b.customer_email))
    || (transfers.data || []).some((t) => t.client_checkout_id !== row.id && same(t.hold?.customer_email))
}

export async function keepBooking(db, ref, { confirm = false, open = requestFromOrder, announce = announceBankRequest, onSite = announceOnSite } = {}) {
  if (!UUID_RE.test(String(ref || ''))) return { status: 404, body: { error: 'not_found' } }
  const { data: row, error } = await db.from('payment_help').select('id, order_id, email, amount_cents, starts_at, label, reference, first_try_at')
    .eq('id', ref).eq('source', 'rdv').maybeSingle()
  if (error) throw new Error('lookup_failed')
  if (!row) return { status: 404, body: { error: 'not_found' } }
  const args = { supabase: db, orderId: row.order_id, checkoutId: row.id, amountCents: row.amount_cents, allowOnSite: true }
  const about = { title: row.label, startsAt: row.starts_at, amountCents: row.amount_cents }
  const say = (state) => ({ status: 200, body: { state, ...about } })

  const seen = await open({ ...args, dryRun: true })
  Object.assign(about, { onSite: Boolean(seen.onSite), priceCents: seen.service?.price_cents ?? null })
  if (seen.prior === 'confirmed' || (seen.prior === 'on_site' && !confirm)) return say('confirmed')
  if (!seen.prior) {
    if (seen.error) return say(STATES[seen.error] || 'closed')
    if (await bookedSince(db, row, seen.hold.practitioner_id)) return say('already')
    if (!confirm) return say('free')
  }
  const made = seen.prior && !seen.onSite ? seen : await open(args)
  if (made.error) return say(STATES[made.error] || 'closed')
  if (made.onSite) return { status: 200, body: { state: 'kept', ...about, ...await onSite(db, { result: made.result }) } }
  const result = { ...made.result }
  // Même motif que dans l'e-mail déjà reçu : un seul à recopier, un seul à retrouver.
  if (!made.prior && !result.existing) {
    const renamed = await db.from('rdv_bank_booking_requests').update({ transfer_reference: row.reference }).eq('id', result.request_id).eq('status', 'pending').select('transfer_reference')
    if (!renamed.error && renamed.data?.length) result.reference = row.reference
  }
  const details = await announce(db, { result, service: made.service, startsAt: new Date(made.hold.starts_at), firstName: made.hold.customer_first_name, email: made.hold.customer_email, afterFailure: true })
  return { status: 200, body: { state: 'kept', ...about, ...details } }
}

export async function handleKeepBooking(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'method_not_allowed' })
  if (!isSupabaseConfigured() || !bankReady()) return res.status(503).json({ error: 'keep_unavailable' })
  try {
    const confirm = req.method === 'POST'
    const out = await keepBooking(getSupabaseAdmin(), confirm ? req.body?.ref : req.query?.ref, { confirm })
    return res.status(out.status).json(out.body)
  } catch (error) {
    console.error('[rdv-keep] failed:', error?.message || 'unknown')
    return res.status(503).json({ error: 'keep_unavailable' })
  }
}
