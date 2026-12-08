import { createHash, randomBytes } from 'node:crypto'
import { balancePaymentUrl } from './rdvBalanceEmail.js'
import { runtimeRdvBalancePayPalConfig } from './rdvBalancePayPal.js'

export function postSessionLinkSandboxEnabled(env = process.env) {
  return env.VERCEL_ENV === 'preview' && env.SUPABASE_URL === 'https://wnbwhnqiulsdjcvkuwos.supabase.co'
}
export async function issuePostSessionLink({ supabase, userId, input, enabled = postSessionLinkSandboxEnabled() }) {
  const fail = (status, error) => ({ status, body: { error } })
  if (!enabled || runtimeRdvBalancePayPalConfig().env !== 'sandbox') return fail(403, 'test_only')
  const bookingId = String(input?.booking_id || '')
  const operation = input?.op
  const expected = input?.expected_updated_at
  const due = input?.expected_due_cents
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)
      || !['issue','revoke'].includes(operation) || !Number.isFinite(Date.parse(expected))
      || (operation === 'issue' && (!Number.isInteger(due) || due <= 0))) return fail(400, 'invalid_request')
  const token = operation === 'issue' ? randomBytes(32).toString('base64url') : null
  const hash = token ? createHash('sha256').update(token).digest('hex') : null
  const { data, error } = await supabase.rpc('issue_rdv_post_session_balance_link', {
    p_actor: userId, p_booking_id: bookingId, p_expected_updated_at: expected,
    p_expected_due_cents: due || 0, p_token_hash: hash, p_operation: operation,
  })
  if (error) return fail(503, 'link_unavailable')
  if (!data?.ok) return fail(data?.error === 'booking_not_found' ? 404 : 409, data?.error || 'link_unavailable')
  return { status: 200, body: { ...data, ...(token ? { url: balancePaymentUrl(token) } : {}), sandbox: true } }
}
