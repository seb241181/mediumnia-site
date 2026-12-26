/* global process */
// Secrétariat : « Virement reçu » pour les personnes à qui le RIB a été envoyé. La commande
// s'ouvre par le même chemin qu'un paiement PayPal, avec la référence du virement.
import { emailQuestionEnv, openQuestionByTransfer, paypalAccessToken, paypalRequest } from './emailQuestions.js'
import { openChronosphereByTransfer } from './chronospherePayPal.js'
import { openGiftByTransfer } from './giftCards.js'
import { openFormationByTransfer } from './paypalSandbox.js'
import { openUnlockByTransfer } from './formationPath.js'
import { openRdvByTransfer } from './rdvBankBooking.js'
import { oracleTax } from './oracleSettlement.js'
import { orderOutcome } from './paymentHelp.js'
import { isPlatformAdmin } from './proWorkspace.js'
import { titreSansTiret } from './sansTiretsLongs.js'
import { escapeHtml, sendEmail } from './transactionalEmail.js'
import { transferRef } from './transferRef.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const answer = (status, body) => ({ status, body })

export function oracleShipping(input = {}) {
  const line = (value) => String(value || '').trim().replace(/\s+/g, ' ').slice(0, 120)
  const [name, street, extra, postal, city, phone] = ['name', 'street', 'extra', 'postal', 'city', 'phone'].map((key) => line(input?.[key]))
  if (name.length < 3 || street.length < 3 || !city || !/^(?:0[1-9]|[1-8][0-9]|9[0-5])\d{3}$/.test(postal)) return null
  return { name, address: { country_code: 'FR', postal_code: postal, admin_area_2: city, address_line_1: street, ...(extra ? { address_line_2: extra } : {}) }, ...(phone ? { phone } : {}), review: false }
}

async function openOracle(db, { orderId, ref, row, shipping, send = sendEmail }) {
  const { data, error } = await db.rpc('payment_help_open_oracle', { p_order: orderId, p_ref: ref, p_shipping: shipping, p_vat: oracleTax(process.env) })
  if (error) throw new Error('oracle_open_failed')
  if (!['paid', 'paid_review'].includes(data)) return { error: { closed: 'oracle_closed', already_paid: 'already_paid', duplicate: 'oracle_duplicate' }[data] || 'order_unavailable' }
  const text = ['Bonjour,', 'Votre virement est bien reçu, merci. Votre coffret Oracle Au-delà de l’Âme est en préparation et part à l’adresse que vous nous avez donnée.',
    'L’accès à Lumïa est ouvert pour l’adresse e-mail choisie lors de la commande : https://mediumia.fr/lumia', 'Sébastien · MediumIA']
  const sent = await send({ to: row.email, subject: 'Votre virement est bien reçu : votre coffret est en préparation', text: text.join('\n\n'),
    html: `<div style="font-family:Georgia,serif;color:#1A1535;max-width:620px;line-height:1.55">${text.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>`,
    idempotencyKey: `transfer-oracle/${ref}` }).catch(() => ({ status: 'error' }))
  return { ok: true, email: sent.status, ...(data === 'paid_review' ? { review: true } : {}) }
}

const OPENERS = {
  question: (db, c) => openQuestionByTransfer(db, c),
  gift: (db, c) => openGiftByTransfer(db, c),
  chronosphere: (db, c) => openChronosphereByTransfer(db, { ...c, email: c.row.email, firstName: c.row.first_name }),
  formation: (db, c) => openFormationByTransfer(db, { ...c, email: c.row.email, name: c.row.first_name }),
  parcours: (db, c) => openUnlockByTransfer(db, c),
  rdv: (db, c) => openRdvByTransfer({ supabase: db, userId: c.userId, orderId: c.orderId, checkoutId: c.row.id, amountCents: c.row.amount_cents }),
  oracle: (db, c) => openOracle(db, c),
}

async function paypalLookup(orderId) {
  const env = emailQuestionEnv()
  return paypalRequest(env, await paypalAccessToken(env), 'GET', `/v2/checkout/orders/${encodeURIComponent(orderId)}`)
}

export async function handlePaymentTransferAdmin({ supabase, userId, method, input = {}, lookup = paypalLookup, openers = OPENERS }) {
  const admin = await isPlatformAdmin(supabase, userId)
  if (admin.error) return answer(503, { error: 'transfers_unavailable' })
  if (!admin.allowed) return answer(403, { error: 'forbidden' })

  if (method === 'GET') {
    const { data, error } = await supabase.rpc('payment_help_waiting')
    // Avant la migration, la liste est simplement vide.
    if (error) return ['PGRST202', '42883'].includes(error.code) ? answer(200, { transfers: [] }) : answer(503, { error: 'transfers_unavailable' })
    return answer(200, { transfers: (data || []).map((r) => ({ id: r.id, source: r.source, label: titreSansTiret(r.label), name: r.first_name, email: r.email,
      amount_cents: r.amount_cents, reference: r.reference, starts_at: r.starts_at, status: r.status, sent_at: r.sent_at, received_at: r.received_at })) })
  }
  if (method !== 'POST') return answer(405, { error: 'method_not_allowed' })
  if (!UUID_RE.test(input.id || '')) return answer(400, { error: 'invalid_request' })

  const { data: row, error } = await supabase.from('payment_help').select('*').eq('id', input.id).maybeSingle()
  if (error) return answer(503, { error: 'transfers_unavailable' })
  if (!row || !openers[row.source]) return answer(404, { error: 'order_unavailable' })
  if (row.status === 'received') return answer(200, { ok: true, already: true })
  const shipping = row.source === 'oracle' ? oracleShipping(input.shipping) : null
  if (row.source === 'oracle' && !shipping) return answer(400, { error: 'address_required' })

  // PayPal d'abord : si la carte est finalement passée, la personne aurait payé deux fois.
  const outcome = orderOutcome(await Promise.resolve(lookup(row.order_id)).catch(() => ({ ok: false, status: 0 })))
  if (outcome === 'unknown') return answer(503, { error: 'paypal_unavailable' })
  if (outcome === 'paid') return answer(409, { error: 'already_paid' })

  const claim = await supabase.rpc('payment_help_receive', { p_id: row.id, p_actor: userId })
  if (claim.error) return answer(503, { error: 'transfers_unavailable' })
  if (claim.data === 'received') return answer(200, { ok: true, already: true })
  if (claim.data !== 'opening') return answer(409, { error: { paid: 'already_paid', busy: 'busy' }[claim.data] || 'order_unavailable' })

  const finish = (result) => supabase.rpc('payment_help_received', { p_id: row.id, p_result: result })
  try {
    const opened = await openers[row.source](supabase, { orderId: row.order_id, ref: transferRef(row.reference), row, userId, shipping })
    if (opened.error) { await finish('waiting'); return answer(409, { error: opened.error }) }
    const saved = await finish('received')
    if (saved.error) throw new Error('finish_failed')
    return answer(200, { ok: true, source: row.source, email: opened.email || null, review: opened.review || false, google: opened.google || null })
  } catch (failure) {
    console.error('[payment-transfer] open failed:', row.source, failure?.message || 'unknown')
    await finish('retry')
    return answer(503, { error: 'open_interrupted' })
  }
}
