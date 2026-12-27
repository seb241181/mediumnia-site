// Confirme (ou annule la confirmation d') une séance passée. Le rendez-vous est
// relu juste avant : s'il a bougé entre-temps, rien n'est écrit.
export async function setSessionOutcome({ row, outcome, practitionerId, token, fetchImpl = fetch, now = Date.now() }) {
  const headers = { Authorization: `Bearer ${token}` }
  const params = new URLSearchParams({ action: 'finance', practitioner_id: practitionerId, booking_id: row.id })
  const read = await fetchImpl(`/api/rdv-admin?${params}`, { headers, cache: 'no-store' })
  if (!read.ok) throw new Error('read_failed')
  const { booking } = await read.json()
  if (booking?.id !== row.id || booking.status !== 'confirmed'
    || Date.parse(booking.starts_at) !== Date.parse(row.starts_at) || !(Date.parse(booking.ends_at) <= now)
    || !Number.isFinite(Date.parse(booking.updated_at))) throw new Error('booking_changed')
  if (booking.session_outcome === outcome) return
  if (booking.session_outcome !== (outcome === 'completed' ? 'pending' : 'completed')) throw new Error('booking_changed')
  const write = await fetchImpl('/api/rdv-admin?action=agenda', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'session_outcome', booking_id: row.id, outcome, expected_updated_at: booking.updated_at }),
  })
  const body = await write.json().catch(() => ({}))
  if (!write.ok || !body.ok || body.outcome !== outcome) throw new Error('write_failed')
}
