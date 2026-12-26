// Garde la trace d'un refus certain de PayPal, pour proposer ensuite le virement.
// Ne fait jamais échouer ni attendre une erreur : le paiement passe avant l'aide.
const EMAIL_RE = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/

export async function notePaymentDecline(db, { source, orderId, env, email, firstName = null, amountCents, label }) {
  const to = String(email || '').trim().toLowerCase()
  if (!EMAIL_RE.test(to) || !orderId || !Number.isInteger(amountCents) || amountCents <= 0) return false
  try {
    const { error } = await db.rpc('payment_help_note', {
      p_source: source, p_order: orderId, p_env: env, p_email: to,
      p_first_name: String(firstName || '').trim().slice(0, 80) || null, p_label: label, p_amount: amountCents,
    })
    if (error) console.error('[payment-help] note_failed', error.code || 'unknown')
    return !error
  } catch {
    console.error('[payment-help] note_failed')
    return false
  }
}
