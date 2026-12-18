// Private aggregate counters, no customer data and no writes.
export async function getReviewRequestStats({ db, userId, method, environment = process.env.VERCEL_ENV, now = new Date() }) {
  const fail = (status, error) => ({ status, body: { error } })
  if (method !== 'GET') return fail(405, 'method_not_allowed')
  if (!userId) return fail(401, 'unauthorized')
  if (environment !== 'production') return fail(403, 'preview_only')
  try {
    const owner = await db.from('booking_practitioners').select('id').eq('owner_id', userId).eq('slug', 'sebastien-seguin').limit(1)
    if (owner.error) return fail(503, 'access_unavailable')
    const pid = owner.data?.[0]?.id
    if (!pid) return fail(403, 'forbidden')
    const ago = ms => new Date(now.getTime() - ms).toISOString()
    const day = 86400000
    const since = ago(30 * day), cutoff = ago(4 * day), ready = ago(day / 2)
    const base = () => db.from('bookings').select('id', { count: 'exact', head: true }).eq('practitioner_id', pid)
    const unsent = () => base().eq('status', 'confirmed').not('customer_email', 'is', null).neq('customer_email', '').is('review_request_sent_at', null)
    const result = await Promise.all([
      base().gte('review_request_sent_at', since).lte('review_request_sent_at', now.toISOString()).is('review_request_skip_reason', null),
      unsent().eq('session_outcome', 'pending').gte('ends_at', cutoff).lte('ends_at', ready),
      unsent().eq('session_outcome', 'completed').gte('ends_at', cutoff).lte('ends_at', ready),
      unsent().in('session_outcome', ['pending', 'completed']).gte('ends_at', since).lt('ends_at', cutoff),
      db.from('bookings').select('review_request_sent_at').eq('practitioner_id', pid).not('review_request_sent_at', 'is', null).order('review_request_sent_at', { ascending: false }).limit(1),
    ])
    if (result.some(r => r.error) || result.slice(0,4).some(r => !Number.isSafeInteger(r.count))) return fail(503, 'counts_unavailable')
    return { status: 200, body: {
      sent30: result[0].count, pending: result[1].count, eligible: result[2].count, expired30: result[3].count,
      lastRecordedAt: result[4].data?.[0]?.review_request_sent_at || null,
    } }
  } catch { return fail(503, 'counts_unavailable') }
}
