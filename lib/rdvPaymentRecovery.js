// Paiement validé chez PayPal, mais page du client perdue (téléphone, application
// TikTok ou Instagram…) : personne ne demandait l'encaissement, donc pas de
// rendez-vous. Le site relit la commande et termine lui-même la réservation, avec
// exactement le même traitement que la page. Les règles (délai, créneau, autre
// démarche de la personne) sont dans rdv_recovery_candidates().
import { recordCheckoutEvent } from './rdvCheckoutEvents.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Réponse HTTP minimale : la capture serveur suit le même chemin que celle du client.
export async function runCapture(capture, supabase, orderId) {
  const out = { statusCode: 0, body: null }
  const res = { setHeader() {}, status(code) { out.statusCode = code; return res }, json(body) { out.body = body; return res } }
  await capture({ method: 'POST', body: { orderId }, headers: {}, query: {} }, res, supabase)
  return out
}

export async function recoverApprovedOrders(supabase, { getOrder, capture }) {
  const { data, error } = await supabase.rpc('rdv_recovery_candidates')
  if (error) throw new Error('recovery_lookup_failed')
  const counts = {}
  const count = (key) => { counts[key] = (counts[key] || 0) + 1 }
  for (const row of data || []) {
    let state
    try {
      state = (await getOrder(row.order_id)).data.status
    } catch (failure) {
      // Commande effacée par PayPal : noté une fois. PayPal muet : on relira.
      if (failure?.status !== 404) { count('unreachable'); continue }
      state = 'NOT_FOUND'
    }
    const known = /^[A-Z_]{3,40}$/.test(state) ? state : null
    const noted = await supabase.rpc('rdv_recovery_note', { p_order: row.order_id, p_state: known })
    if (noted.error) { count('note_failed'); continue }
    if (state !== 'APPROVED' || !row.capturable) { count(String(state).toLowerCase()); continue }
    const result = await runCapture(capture, supabase, row.order_id)
    const recovered = result.statusCode === 200 && result.body?.status === 'COMPLETED'
    count(recovered ? 'recovered' : 'not_recovered')
    if (recovered) await recordCheckoutEvent(supabase, { action: 'recover', code: 'recovered_after_approval', status: 200 })
  }
  return counts
}

export async function handlePaymentRecovery(req, res, supabase, deps) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
  const tick = String(req.body?.tick || '')
  if (!UUID_RE.test(tick)) return res.status(401).json({ error: 'unauthorized' })
  try {
    const used = await supabase.rpc('rdv_recovery_use_tick', { p_id: tick })
    if (used.error || used.data !== true) return res.status(401).json({ error: 'unauthorized' })
    return res.status(200).json({ ok: true, counts: await recoverApprovedOrders(supabase, deps) })
  } catch (error) {
    console.error('[rdv-recovery] failed:', error?.message || 'unknown')
    return res.status(503).json({ error: 'recovery_unavailable' })
  }
}
