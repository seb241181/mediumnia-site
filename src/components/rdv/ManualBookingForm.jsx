import { useState } from 'react'

// Secrétariat : saisie d'un rendez-vous pris au téléphone ou au cabinet.
// Aucun e-mail n'est envoyé au client. Les protections (chevauchement,
// paiement en cours, créneau proposé, doublon) sont vérifiées côté serveur.
const MESSAGES = {
  booking_busy: 'Un autre rendez-vous occupe déjà ce créneau (marges comprises).',
  payment_busy: 'Un paiement est en cours sur ce créneau (PayPal ou virement en attente).',
  slot_offered: 'Ce créneau est déjà proposé à un autre client.',
  offer_busy: 'Ce créneau est proposé à un client qui n’a pas dit non. Notez d’abord sa réponse dans « Proposer un créneau ».',
  duplicate_booking: 'Ce client a déjà un rendez-vous à cette heure.',
  outside_availability: 'Ce créneau est hors de vos horaires.',
  exception_closed: 'Cette journée est fermée dans votre planning.',
  max_per_day: 'Le nombre maximum de rendez-vous de la journée est atteint.',
  min_advance: 'Le délai minimum avant rendez-vous n’est pas respecté.',
  outside_horizon: 'Ce créneau est au-delà de la période de réservation.',
  google_busy: 'Un événement Google Agenda occupe ce créneau.',
  invalid_target_time: 'Choisissez une date future (moins d’un an).',
  invalid_paris_local_time: 'Date ou heure invalide.',
  invalid_customer_name: 'Indiquez le prénom et le nom du client.',
  invalid_customer_email: 'Adresse e-mail du client invalide.',
  invalid_customer_phone: 'Numéro de téléphone trop long.',
  invalid_service_duration: 'La séance dépasserait minuit.',
  service_not_found: 'Prestation introuvable.',
  google_calendar_unavailable: 'Google Agenda est indisponible : réessayez dans un instant.',
  idempotency_conflict: 'Cette saisie a déjà servi pour un autre rendez-vous. Rechargez la page.',
  forbidden: 'Accès refusé.',
}
const message = code => MESSAGES[code] || 'Création impossible pour le moment. Réessayez.'
const EMPTY = { service_id: '', starts_at_local: '', first_name: '', last_name: '', email: '', phone: '', modality: '', video_channel: '', message: '', note: '' }

export default function ManualBookingForm({ practitionerId, session, services = [], onCreated }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [forceable, setForceable] = useState(false)
  const set = (field) => (e) => { setForm(f => ({ ...f, [field]: e.target.value, ...(field === 'modality' && e.target.value !== 'video' ? { video_channel: '' } : {}) })); setKey(''); setForceable(false) }

  async function submit(force = false) {
    if (busy || !session?.access_token) return
    const idempotencyKey = key || `manual.create:${crypto.randomUUID()}`
    setKey(idempotencyKey); setBusy(true); setStatus('')
    try {
      const response = await fetch('/api/rdv-admin?action=agenda', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ op: 'create_manual', practitioner_id: practitionerId, ...form, idempotency_key: idempotencyKey, ...(force ? { force: true } : {}) }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setForceable(Boolean(data.forceable))
        if (!data.forceable) setKey('')
        setStatus(message(data.error))
        return
      }
      setForm(EMPTY); setKey(''); setForceable(false)
      setStatus(data.google_sync === 'synced'
        ? 'Rendez-vous créé et ajouté à Google Agenda. Aucun e-mail n’a été envoyé au client.'
        : 'Rendez-vous créé. Google Agenda n’a pas pu être mis à jour : ajoutez l’événement à la main. Aucun e-mail envoyé.')
      onCreated?.(data)
    } catch {
      setStatus(message('network'))
    } finally { setBusy(false) }
  }

  if (!open) return <button type="button" className="agenda-secondary-action" onClick={() => { setOpen(true); setStatus('') }}>+ Nouveau rendez-vous</button>

  return <section aria-label="Nouveau rendez-vous" className="mt-3 rounded-lg border border-gold/40 bg-cream px-3 py-3">
    <h4>Nouveau rendez-vous</h4>
    <form onSubmit={e => { e.preventDefault(); submit(false) }} className="grid gap-2">
      <label>Prestation<select required value={form.service_id} onChange={set('service_id')}>
        <option value="">Choisir…</option>
        {services.map(s => <option key={s.id} value={s.id}>{s.title} ({s.duration_min} min)</option>)}
      </select></label>
      <label>Date et heure (Paris)<input required type="datetime-local" step="300" value={form.starts_at_local} onChange={set('starts_at_local')} /></label>
      <label>Prénom<input required maxLength={80} value={form.first_name} onChange={set('first_name')} autoComplete="off" /></label>
      <label>Nom<input required maxLength={80} value={form.last_name} onChange={set('last_name')} autoComplete="off" /></label>
      <label>E-mail<input required type="email" maxLength={254} value={form.email} onChange={set('email')} autoComplete="off" /></label>
      <label>Téléphone<input type="tel" maxLength={40} value={form.phone} onChange={set('phone')} autoComplete="off" /></label>
      <label>Modalité<select value={form.modality} onChange={set('modality')}>
        <option value="">Non précisée</option><option value="in-person">Au cabinet</option><option value="video">En visio</option>
      </select></label>
      {form.modality === 'video' && <label>Canal visio<select value={form.video_channel} onChange={set('video_channel')}>
        <option value="">À préciser</option><option value="whatsapp">WhatsApp</option><option value="facetime">FaceTime</option>
      </select></label>}
      <label>Message du client (facultatif)<textarea maxLength={2000} rows={2} value={form.message} onChange={set('message')} /></label>
      <label>Note interne (facultatif)<input maxLength={500} value={form.note} onChange={set('note')} /></label>
      <p><small>Aucun e-mail ni SMS ne sera envoyé au client. Pensez à le prévenir.</small></p>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="agenda-secondary-action" disabled={busy}>{busy ? 'Création…' : 'Créer le rendez-vous'}</button>
        {forceable && <button type="button" className="agenda-secondary-action" disabled={busy} onClick={() => { if (window.confirm('Créer ce rendez-vous malgré cette règle du planning ?')) submit(true) }}>Créer quand même</button>}
        <button type="button" className="agenda-secondary-action" disabled={busy} onClick={() => { setOpen(false); setForm(EMPTY); setKey(''); setForceable(false); setStatus('') }}>Fermer</button>
      </div>
    </form>
    {status && <p role="status">{status}</p>}
  </section>
}
