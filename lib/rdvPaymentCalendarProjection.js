// Project the authoritative payment ledger into an existing MediumIA calendar event.
// Never create an event, change its time, title, colour, guests or other metadata.
const MONEY_LINE = /^(?:Arrhes réglées|Arrhes encaissées|Déjà réglé|Total réglé|Solde restant|Solde réglé|Paiement intégral réglé)\s*:\s*-?\d+(?:[.,]\d{2})?\s*(?:EUR|€)(?:\s*\(PayPal, \d{2}\/\d{2}\/\d{4}\))?\s*$/i
const euro = n => (n / 100).toFixed(2) + ' EUR'

export function projectPaymentDescription(event, booking, entries) {
  if (!event || event.status === 'cancelled' || event.id !== booking.google_event_id || !event.etag ||
      booking.status !== 'confirmed' || !Number.isInteger(booking.booked_price_cents) || booking.booked_price_cents <= 0 ||
      !Array.isArray(entries) || !entries.length) return null
  if (event.start?.dateTime && Date.parse(event.start.dateTime) !== Date.parse(booking.starts_at)) return null
  const lines = String(event.description || '').split('\n')
  // Only modify the machine-generated prefix of an explicitly linked event.
  const markers = lines.map((line, i) => line.trim() === 'Identifiant MediumIA : ' + booking.id ? i : -1).filter(i => i >= 0)
  if (lines[0].trim() !== 'MediumIA Rendez-vous' || markers.length !== 1) return null
  const marker = markers[0]
  if (lines.slice(0, marker).some(line => /^Note de réservation\s*:/i.test(line))) return null
  let paid = 0
  for (const e of entries) {
    if (e.booking_id !== booking.id || e.currency !== 'EUR' || !Number.isInteger(e.gross_cents) || e.gross_cents < 0 ||
        !['income', 'refund'].includes(e.direction)) return null
    paid += (e.direction === 'refund' ? -1 : 1) * e.gross_cents
  }
  if (paid < 0) return null
  const prefix = lines.slice(0, marker).filter(line => !MONEY_LINE.test(line.trim()) &&
    !(paid > 0 && line.trim() === 'Paiement en ligne non abouti : à régler le jour de la séance'))
  return [...prefix, 'Déjà réglé : ' + euro(paid),
    'Solde restant : ' + euro(Math.max(0, booking.booked_price_cents - paid)), ...lines.slice(marker)].join('\n')
}

const accessFor = async (supabase, id) => (await import('./googleCalendarEvents.js')).getActiveCalendarAccessForSync(supabase, id)
const eventsFor = async args => (await import('./googleCalendarEvents.js')).listAgendaGoogleEvents(args)

async function ledger(supabase, practitionerId, ids) {
  const all = []
  let after = null
  for (;;) {
    let q = supabase.from('rdv_financial_entries').select('id,booking_id,currency,direction,gross_cents')
      .eq('practitioner_id', practitionerId).in('booking_id', ids).order('id').limit(500)
    if (after) q = q.gt('id', after)
    const { data, error } = await q
    if (error || !Array.isArray(data)) throw new Error('ledger_unavailable')
    all.push(...data)
    if (data.length < 500) return all
    after = data.at(-1).id
  }
}

async function patch({ booking, event, entries, access, fetchImpl, deadline }) {
  const description = projectPaymentDescription(event, booking, entries)
  if (description === null) return 'skipped'
  if (description === event.description) return 'unchanged'
  const remaining = deadline - Date.now()
  if (remaining <= 0) return 'retry'
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(access.calendarId) + '/events/' + encodeURIComponent(event.id))
  url.searchParams.set('sendUpdates', 'none')
  const result = await fetchImpl(url.toString(), {
    method: 'PATCH', headers: { Authorization: 'Bearer ' + access.accessToken, 'Content-Type': 'application/json', 'If-Match': event.etag },
    body: JSON.stringify({ description }), signal: AbortSignal.timeout(Math.max(1, Math.min(5000, remaining))), redirect: 'error',
  })
  return result.ok ? 'updated' : 'retry'
}

const fields = 'id,practitioner_id,google_event_id,status,booked_price_cents,starts_at'
export async function syncBookingPaymentDescription({ supabase, bookingId, fetchImpl = fetch, getAccess = accessFor, deadline = Date.now() + 8000 }) {
  try {
    const { data: booking, error } = await supabase.from('bookings').select(fields).eq('id', bookingId).maybeSingle()
    if (error) return 'retry'
    if (!booking?.google_event_id || booking.status !== 'confirmed') return 'skipped'
    const access = await getAccess(supabase, booking.practitioner_id)
    if (access.status !== 'ready') return 'retry'
    const remaining = deadline - Date.now()
    if (remaining <= 0) return 'retry'
    const url = 'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(access.calendarId) + '/events/' + encodeURIComponent(booking.google_event_id)
    const response = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + access.accessToken }, signal: AbortSignal.timeout(Math.max(1, Math.min(5000, remaining))), redirect: 'error' })
    if (!response.ok) return 'retry'
    const event = await response.json()
    const entries = await ledger(supabase, booking.practitioner_id, [booking.id])
    return await patch({ booking, event, entries, access, fetchImpl, deadline })
  } catch { return 'retry' }
}

// Daily reconciliation also covers bank payments, refunds, and older stale descriptions.
// Bounded window and deadline; an interrupted run simply re-reads on the next pass.
export async function reconcilePaymentDescriptions({ supabase, now = new Date(), deadline = Date.now() + 25000, fetchImpl = fetch, getAccess = accessFor, loadEvents = eventsFor }) {
  const counts = { updated: 0, unchanged: 0, skipped: 0, retry: 0, incomplete: false }
  const start = new Date(now.getTime() - 7 * 86400000).toISOString()
  const end = new Date(now.getTime() + 90 * 86400000).toISOString()
  const groups = new Map()
  try {
    let after = null
    for (;;) {
      if (Date.now() >= deadline) { counts.incomplete = true; return counts }
      let q = supabase.from('bookings').select(fields).eq('status', 'confirmed').not('google_event_id', 'is', null)
        .gte('starts_at', start).lt('starts_at', end).order('id').limit(500)
      if (after) q = q.gt('id', after)
      const { data, error } = await q
      if (error || !Array.isArray(data)) throw new Error('bookings_unavailable')
      for (const booking of data) {
        if (!groups.has(booking.practitioner_id)) groups.set(booking.practitioner_id, [])
        groups.get(booking.practitioner_id).push(booking)
      }
      if (data.length < 500) break
      after = data.at(-1).id
    }
    for (const [practitionerId, bookings] of groups) {
      if (Date.now() >= deadline) { counts.incomplete = true; break }
      try {
        const google = await loadEvents({ supabase, practitionerId, start, end, fetchImpl })
        const access = await getAccess(supabase, practitionerId)
        if (google.status !== 'ready' || access.status !== 'ready' || google.calendarId !== access.calendarId) {
          counts.retry += bookings.length; continue
        }
        const byId = new Map(google.events.map(e => [e.id, e]))
        bookings.sort((a,b) => a.starts_at.localeCompare(b.starts_at))
        for (let i=0; i<bookings.length; i+=100) {
          if (Date.now() >= deadline) { counts.incomplete = true; break }
          const batch = bookings.slice(i, i+100)
          const entries = await ledger(supabase, practitionerId, batch.map(b => b.id))
          for (const booking of batch) {
            if (Date.now() >= deadline) { counts.incomplete = true; break }
            const event = byId.get(booking.google_event_id)
            if (!event) { counts.retry++; continue }
            try { counts[await patch({ booking, event, entries: entries.filter(e => e.booking_id === booking.id), access, fetchImpl, deadline })]++ }
            catch { counts.retry++ }
          }
        }
      } catch { counts.incomplete = true }
    }
  } catch { counts.incomplete = true }
  return counts
}
