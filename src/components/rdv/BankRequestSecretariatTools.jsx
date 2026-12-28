import { useState } from 'react'

const ERRORS = {
  google_busy: 'Un événement de votre agenda Google occupe ce créneau.',
  booking_busy: 'Un rendez-vous confirmé occupe déjà ce créneau.',
  payment_busy: 'Une autre demande de paiement occupe déjà ce créneau.',
  slot_offered: 'Ce créneau a été proposé à une autre personne.',
  slot_in_past: 'Ce créneau est déjà passé.',
  invalid_paris_local_time: 'Heure invalide (changement d’heure ?).',
  request_not_pending: 'Cette demande n’est plus en attente.',
  possible_double_payment: 'Un encaissement existe déjà pour ce client sur ce créneau : régularisation bloquée pour éviter un double encaissement.',
  booking_already_exists: 'Un rendez-vous confirmé existe déjà pour ce client sur ce créneau.',
  google_event_already_linked: 'Cet événement Google est déjà rattaché à un autre rendez-vous.',
  invalid_google_event_id: 'Identifiant d’événement Google invalide (l’événement jaune provisoire ne peut pas être rattaché).',
  invalid_received_at: 'Date de réception impossible (avant la demande ou dans le futur).',
  idempotency_conflict: 'Une autre action a déjà utilisé cette opération. Rechargez la page.',
}
const errorText = code => ERRORS[code] || 'Opération impossible. Vérifiez le dossier puis réessayez.'
const newKey = prefix => prefix + ':' + (globalThis.crypto?.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2))
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())

export default function BankRequestSecretariatTools({ row, token, practitionerId, onDone }) {
  const [mode, setMode] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null)
  const [moveAt, setMoveAt] = useState('')
  const [moveNote, setMoveNote] = useState('')
  const [moveKey, setMoveKey] = useState(() => newKey('bank-move'))
  const [forceable, setForceable] = useState(false)
  const [receivedDate, setReceivedDate] = useState(today())
  const [googleId, setGoogleId] = useState('')
  const [sendConfirmation, setSendConfirmation] = useState(false)
  const [regNote, setRegNote] = useState('')
  const [regKey] = useState(() => newKey('bank-regularize'))

  async function send(body) {
    const response = await fetch('/api/rdv-admin?action=bank-bookings', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ practitioner_id: practitionerId, request_id: row.id, ...body }),
    })
    const data = await response.json().catch(() => ({}))
    return { ok: response.ok, data }
  }

  async function move(force = false) {
    if (!moveAt) return
    setBusy(true); setMessage(null)
    try {
      const { ok, data } = await send({ op: 'move', starts_at_local: moveAt, note: moveNote || undefined, idempotency_key: moveKey, force })
      if (!ok) {
        setForceable(data.forceable === true)
        setMessage({ type: 'error', text: errorText(data.error) })
        return
      }
      setForceable(false); setMoveKey(newKey('bank-move')); setMode(null)
      setMessage({ type: 'ok', text: 'Créneau déplacé.' + (['retry', 'failed'].includes(data.google_sync) ? ' Google Agenda sera mis à jour automatiquement.' : '') })
      onDone?.()
    } finally { setBusy(false) }
  }

  async function regularize() {
    const amount = (Number(row.amount_cents) / 100).toFixed(2).replace('.', ',') + ' €'
    if (!window.confirm('Confirmer la réception du virement de ' + amount + ' (réf. ' + row.reference + ') le ' + receivedDate.split('-').reverse().join('/') + ' ? Cette action crée l’écriture comptable.')) return
    setBusy(true); setMessage(null)
    try {
      const { ok, data } = await send({
        op: 'regularize', received_date: receivedDate, google_event_id: googleId.trim() || undefined,
        send_confirmation: sendConfirmation, note: regNote || undefined, idempotency_key: regKey,
      })
      if (!ok) { setMessage({ type: 'error', text: errorText(data.error) }); return }
      setMode(null)
      setMessage({ type: 'ok', text: 'Virement régularisé, rendez-vous confirmé'
        + (data.attached_google_event_id ? ' et rattaché à l’événement Google existant.' : '.')
        + (data.googleSync === 'attached_cleanup_pending' ? ' L’événement jaune sera retiré automatiquement.' : '') })
      onDone?.()
    } finally { setBusy(false) }
  }

  const field = 'mt-1 w-full rounded-lg border border-gold/30 bg-white px-3 py-2 text-sm'
  return (
    <div className="mt-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setMode(mode === 'move' ? null : 'move')} disabled={busy}
          className="rounded-lg border border-gold/30 px-3 py-2 text-sm text-deep">Déplacer le créneau</button>
        <button type="button" onClick={() => setMode(mode === 'regularize' ? null : 'regularize')} disabled={busy}
          className="rounded-lg border border-gold/30 px-3 py-2 text-sm text-deep">Régulariser un virement reçu</button>
      </div>
      {message && <p role={message.type === 'error' ? 'alert' : 'status'}
        className={'mt-2 text-sm ' + (message.type === 'error' ? 'text-red-800' : 'text-emerald-800')}>{message.text}</p>}
      {mode === 'move' && <div className="mt-3 rounded-lg border border-gold/20 bg-cream/40 p-3">
        <label className="block text-sm">Nouveau créneau (heure de Paris)
          <input type="datetime-local" value={moveAt} onChange={e => { setMoveAt(e.target.value); setForceable(false) }} className={field} />
        </label>
        <label className="mt-2 block text-sm">Note interne (facultatif)
          <input value={moveNote} maxLength={500} onChange={e => setMoveNote(e.target.value)} className={field} />
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => move(false)} disabled={busy || !moveAt}
            className="rounded-lg bg-deep px-3 py-2 text-sm font-semibold text-gold disabled:opacity-50">Déplacer</button>
          {forceable && <button type="button" onClick={() => move(true)} disabled={busy}
            className="rounded-lg border border-amber-400 px-3 py-2 text-sm text-amber-900">Déplacer quand même</button>}
        </div>
        <p className="mt-2 text-xs text-mist">Aucun e-mail n’est envoyé à la cliente. Pensez à la prévenir.</p>
      </div>}
      {mode === 'regularize' && <div className="mt-3 rounded-lg border border-gold/20 bg-cream/40 p-3">
        <label className="block text-sm">Date de réception sur le relevé bancaire
          <input type="date" value={receivedDate} max={today()} onChange={e => setReceivedDate(e.target.value)} className={field} />
        </label>
        <label className="mt-2 block text-sm">Événement Google déjà créé à la main (facultatif)
          <input value={googleId} onChange={e => setGoogleId(e.target.value)} placeholder="Identifiant de l’événement" className={field} />
        </label>
        <p className="mt-1 text-xs text-mist">Renseigné : cet événement devient celui du rendez-vous, sans être modifié, et l’événement jaune est retiré.</p>
        <label className="mt-2 block text-sm">Note interne (facultatif)
          <input value={regNote} maxLength={500} onChange={e => setRegNote(e.target.value)} className={field} />
        </label>
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={sendConfirmation} onChange={e => setSendConfirmation(e.target.checked)} />
          Envoyer l’e-mail de confirmation à la cliente
        </label>
        <button type="button" onClick={regularize} disabled={busy || !receivedDate}
          className="mt-3 rounded-lg bg-deep px-3 py-2 text-sm font-semibold text-gold disabled:opacity-50">Régulariser</button>
      </div>}
    </div>
  )
}
