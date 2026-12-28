import { useState } from 'react'

// Rattacher un événement Google existant (créé à la main) à ce rendez-vous.
// L'événement Google n'est jamais modifié ; aucun message n'est envoyé.
const MESSAGES = {
  google_time_mismatch: 'Les horaires de l’événement Google ne correspondent pas exactement au rendez-vous.',
  google_event_not_overlapping: 'Cet événement ne chevauche pas le rendez-vous.',
  google_event_all_day: 'Un événement « journée entière » ne peut pas être rattaché.',
  google_event_not_found: 'Événement Google introuvable (supprimé ?).',
  google_event_already_linked: 'Cet événement est déjà rattaché à un autre rendez-vous.',
  google_event_has_payment: 'Un règlement est déjà enregistré pour cet événement : il doit rester séparé.',
  booking_already_linked: 'Ce rendez-vous a déjà un événement Google.',
  booking_changed: 'Le rendez-vous a changé entre-temps : rechargez l’agenda.',
  google_sync_pending: 'Une synchronisation Google est en cours sur ce rendez-vous.',
  provisional_event_not_attachable: 'Un événement provisoire de virement ne peut pas être rattaché.',
  google_calendar_unavailable: 'Google Agenda est indisponible : réessayez dans un instant.',
}
const message = code => MESSAGES[code] || 'Rattachement impossible pour le moment.'
const hour = iso => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

export default function GoogleEventAttach({ record, session, onAttached }) {
  const [candidates, setCandidates] = useState(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState(null)

  async function call(body) {
    const response = await fetch('/api/rdv-admin?action=agenda', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    })
    return { ok: response.ok, data: await response.json().catch(() => ({})) }
  }

  async function search() {
    setBusy(true); setStatus(''); setPending(null)
    try {
      const { ok, data } = await call({ op: 'google_candidates', booking_id: record.booking_id })
      if (!ok) { setStatus(message(data.error)); return }
      setCandidates(data.candidates || [])
      if (!data.candidates?.length) setStatus('Aucun événement Google non rattaché sur ce créneau.')
    } catch { setStatus(message()) } finally { setBusy(false) }
  }

  async function attach(candidate, force = false, key = '') {
    if (!force && !window.confirm(`Rattacher « ${candidate.title} » à ce rendez-vous ? L’événement Google ne sera pas modifié.`)) return
    const idempotencyKey = key || `agenda.attach:${crypto.randomUUID()}`
    setBusy(true); setStatus('')
    try {
      const { ok, data } = await call({ op: 'attach_google', booking_id: record.booking_id, expected_updated_at: record.updated_at, google_event_id: candidate.id, idempotency_key: idempotencyKey, ...(force ? { force: true } : {}) })
      if (!ok) {
        setStatus(message(data.error))
        setPending(data.forceable ? { candidate, key: idempotencyKey } : null)
        return
      }
      setPending(null); setCandidates(null)
      setStatus('Événement Google rattaché. Aucun doublon ne sera créé.')
      onAttached?.(data)
    } catch { setStatus(message()) } finally { setBusy(false) }
  }

  return <section aria-label="Rattacher un événement Google" className="mt-3 rounded-lg border border-gold/25 bg-white/70 px-3 py-2">
    <p><strong>Pas d’événement Google lié.</strong> S’il existe déjà dans votre agenda, rattachez-le pour éviter un doublon.</p>
    {!candidates && <button type="button" className="agenda-secondary-action" disabled={busy} onClick={search}>{busy ? 'Recherche…' : 'Chercher dans Google Agenda'}</button>}
    {candidates?.length > 0 && <ul className="grid gap-1">
      {candidates.map(c => <li key={c.id}>
        <button type="button" className="agenda-secondary-action" disabled={busy} onClick={() => attach(c)}>
          {c.title} — {hour(c.start)}{c.exact ? ' ✓ même horaire' : ' (horaire différent)'}
        </button>
      </li>)}
    </ul>}
    {pending && <button type="button" className="agenda-secondary-action" disabled={busy} onClick={() => { if (window.confirm('Rattacher malgré la différence d’horaire ? L’événement Google ne sera pas déplacé.')) attach(pending.candidate, true, pending.key) }}>Rattacher quand même</button>}
    {status && <p role="status">{status}</p>}
  </section>
}
