import { createHash } from 'node:crypto'

// Carte refusée au moment de l'encaissement (guidance, cartes cadeaux, ChronoSphère).
// On ne parle de refus que si PayPal l'a dit (422 et motif connu) ET si la commande
// relue ne porte aucun encaissement. Tout le reste demeure « incertain ».
const RESTARTABLE = new Set(['INSTRUMENT_DECLINED', 'PAYER_ACTION_REQUIRED', 'PAYER_CANNOT_PAY'])
const REFUSED = new Set(['TRANSACTION_REFUSED', 'CARD_EXPIRED'])
const UNPAID_ORDER = new Set(['CREATED', 'SAVED', 'APPROVED', 'PAYER_ACTION_REQUIRED'])

export function paypalDecline({ captureStatus, captureData, orderOk, orderData }) {
  if (captureStatus !== 422 || !orderOk) return null
  const issues = (Array.isArray(captureData?.details) ? captureData.details : []).map((entry) => entry?.issue)
  const restartable = issues.some((issue) => RESTARTABLE.has(issue))
  if (!restartable && !issues.some((issue) => REFUSED.has(issue))) return null
  const units = orderData?.purchase_units
  if (!UNPAID_ORDER.has(orderData?.status) || !Array.isArray(units) || !units.length) return null
  if (units.some((unit) => unit?.payments?.captures != null && !(Array.isArray(unit.payments.captures) && unit.payments.captures.length === 0))) return null
  return { restartable }
}

// Ce que la commande refusée dit de l'acheteur, pour l'aide au règlement seulement.
export function declinedBuyer(order) {
  const value = Number(order?.purchase_units?.[0]?.amount?.value)
  return {
    email: order?.payer?.email_address || null,
    firstName: order?.payer?.name?.given_name || null,
    amountCents: Number.isFinite(value) ? Math.round(value * 100) : null,
  }
}

export class PayPalDeclinedError extends Error {
  constructor(restartable, order = null) {
    super('paypal_instrument_declined')
    this.restartable = restartable
    this.buyer = declinedBuyer(order)
  }
}

// Clé d'encaissement liée à l'approbation en cours. Même approbation : même clé,
// PayPal rejoue la même réponse. Nouvelle carte choisie après un refus : la date de
// la commande change, donc la clé aussi. Commande illisible : clé d'origine.
export function captureKey(prefix, orderId, order) {
  const approval = order?.id === orderId ? String(order.update_time || '') : ''
  const suffix = approval ? `-${createHash('sha256').update(`${orderId}:${approval}`).digest('hex').slice(0, 16)}` : ''
  return `${prefix}-${orderId}${suffix}`.slice(0, 108)
}

// Encaissement d'une commande : relue avant (déjà payée ? on n'encaisse pas deux fois)
// et après (elle fait foi). Renvoie la commande payée, sinon lève un refus ou un doute.
export async function captureOnce({ base, accessToken, orderId, keyPrefix, fetchImpl = fetch }) {
  const url = `${base}/v2/checkout/orders/${encodeURIComponent(orderId)}`
  const read = async () => {
    try {
      const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` } })
      return { ok: response.ok, data: await response.json().catch(() => ({})) }
    } catch { return { ok: false, data: {} } }
  }
  const before = await read()
  if (before.ok && before.data.status === 'COMPLETED') return before.data

  let status = null
  let data = {}
  try {
    const response = await fetchImpl(`${url}/capture`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': captureKey(keyPrefix, orderId, before.ok ? before.data : null) },
    })
    status = response.status
    data = await response.json().catch(() => ({}))
    if (response.ok && data.status === 'COMPLETED') return data
  } catch { /* réponse perdue : la relecture tranche */ }

  const after = await read()
  if (after.ok && after.data.status === 'COMPLETED') return after.data
  const declined = paypalDecline({ captureStatus: status, captureData: data, orderOk: after.ok, orderData: after.data })
  if (declined) throw new PayPalDeclinedError(declined.restartable, after.data)
  throw new Error('paypal_capture_failed')
}
