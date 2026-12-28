import { useState } from 'react'
import { SERVICE_CHANGE_ERRORS, afterChange, serviceChoices } from '../../lib/serviceChange.js'
import { titreSansTiret } from '../../lib/titreSansTiret.js'
import { money } from './collectionView.js'

// « Ce n'était pas cette séance ? » : on la change avant d'encaisser, le reste
// à payer suit. Aucun message n'est envoyé au client.
export default function ServiceSwitch({ bookingId, updatedAt, origin, current, minutes, paidCents, services, session, onChanged }) {
  const [open, setOpen] = useState(false)
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const choices = serviceChoices({ services, current, minutes, origin })
  if (!choices.length || !updatedAt) return null

  const target = choices.find(service => service.id === next)
  const result = target && afterChange(target.price_cents, paidCents)

  async function change() {
    if (!target || busy) return
    setBusy(true); setError(null)
    try {
      const response = await fetch('/api/rdv-admin?action=agenda', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ op: 'change_service', booking_id: bookingId, service_id: target.id, expected_updated_at: updatedAt }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.ok) {
        setError(data.error === 'booking_changed' ? 'Ce rendez-vous vient d’être modifié. Revenez à la liste puis réessayez.'
          : SERVICE_CHANGE_ERRORS[data.error] || 'La séance n’a pas été changée. Réessayez.')
        return
      }
      setOpen(false); setNext('')
      setDone(`Séance changée : ${titreSansTiret(data.service_title)}, ${money(data.price_cents)}.${['manual', 'failed', 'not_connected'].includes(data.google_title) ? ' Le titre dans Google Agenda est à corriger à la main.' : ''}`)
      window.dispatchEvent(new CustomEvent('mediumia:finance-saved'))
      onChanged({ service_id: target.id, service_title: data.service_title, updated_at: data.updated_at, ...afterChange(data.price_cents, paidCents) })
    } catch {
      setError('Connexion coupée. Revenez à la liste pour vérifier la séance avant de réessayer.')
    } finally { setBusy(false) }
  }

  return (
    <div className="mt-2">
      {done && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 font-georgia text-sm text-emerald-900">{done}</p>}
      {!open && <button type="button" onClick={() => { setOpen(true); setDone(null) }} className="min-h-[44px] text-left font-georgia text-sm font-semibold text-deep underline decoration-gold/60 underline-offset-4">Ce n’était pas cette séance ? La changer</button>}
      {open && (
        <div className="mt-1 space-y-3 rounded-xl border border-gold/30 bg-cream p-3">
          <label className="block font-georgia text-sm text-mist">Séance réellement faite
            <select value={next} onChange={event => { setNext(event.target.value); setError(null) }} className="mt-1 block min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-gold/25 bg-white px-3 py-2.5 font-georgia text-base text-deep">
              <option value="">Choisir…</option>
              {choices.map(service => <option key={service.id} value={service.id}>{titreSansTiret(service.title)} · {money(service.price_cents)}</option>)}
            </select>
          </label>
          {result && <p role="status" className="font-georgia text-sm text-deep">
            {money(result.total)}, moins {money(paidCents)} déjà réglés : <strong>{result.over ? `${money(result.over)} réglés en trop` : result.remaining ? `reste ${money(result.remaining)}` : 'tout est réglé'}</strong>.
          </p>}
          {error && <p role="alert" className="font-georgia text-sm text-red-800">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!target || busy} onClick={change} className="min-h-[44px] flex-1 rounded-xl bg-deep px-4 py-2.5 font-georgia text-sm text-gold disabled:opacity-50">{busy ? 'Un instant…' : 'Changer la séance'}</button>
            <button type="button" disabled={busy} onClick={() => { setOpen(false); setNext(''); setError(null) }} className="min-h-[44px] rounded-xl border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep">Annuler</button>
          </div>
        </div>
      )}
    </div>
  )
}
