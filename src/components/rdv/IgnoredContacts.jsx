import { useCallback, useEffect, useState } from 'react'
import Fold from './Fold.jsx'
import { alertBox, btn, btnMain, field, help, label } from './gestionUi.js'

// Personnes mises de côté : leurs messages n'arrivent plus dans les demandes.
// Rien n'est supprimé, et chacune peut revenir d'un clic.
export default function IgnoredContacts({ practitionerId, session, version = 0, demo = null }) {
  const [contacts, setContacts] = useState(demo || [])
  const [form, setForm] = useState({ label: '', phone: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const token = session?.access_token

  const call = useCallback(async (method, body) => {
    const query = method === 'GET' ? `&practitioner_id=${encodeURIComponent(practitionerId)}` : ''
    const response = await fetch(`/api/rdv-admin?action=ignored-contacts${query}`, {
      method, cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      ...(body ? { body: JSON.stringify({ practitioner_id: practitionerId, ...body }) } : {}),
    })
    if (!response.ok) throw new Error('unavailable')
    return response.json()
  }, [practitionerId, token])

  useEffect(() => {
    if (demo || !token || !practitionerId) return undefined
    let active = true
    call('GET').then((data) => { if (active) { setContacts(data.contacts || []); setError('') } })
      .catch(() => { if (active) setError('La liste ne s’affiche pas pour le moment.') })
    return () => { active = false }
  }, [call, demo, token, practitionerId, version])

  async function change(method, body) {
    setBusy(true)
    setError('')
    try {
      await call(method, body)
      setContacts((await call('GET')).contacts || [])
      setForm({ label: '', phone: '' })
    } catch { setError('Le changement n’est pas enregistré. Vérifiez le numéro, puis réessayez.') }
    finally { setBusy(false) }
  }

  return (
    <Fold title="Personnes mises de côté" count={contacts.length} id="secretariat-mises-de-cote">
      <p className={help}>Équipe, amis, famille : leurs messages n’arrivent plus dans les demandes. Rien n’est supprimé.</p>
      {error && <p role="alert" className={alertBox}>{error}</p>}
      {contacts.length > 0 && (
        <ul>
          {contacts.map((c) => (
            <li key={c.contact_key} className="flex flex-wrap items-center justify-between gap-3 border-t border-gold/20 py-3 first:border-t-0">
              <p className="min-w-0 font-georgia text-base text-deep [overflow-wrap:anywhere]">{c.label || 'Sans nom'} <span className="text-sm text-mist">{c.contact}</span></p>
              <button type="button" className={btn} disabled={busy} onClick={() => change('DELETE', { contact_key: c.contact_key })}>Remettre dans les demandes</button>
            </li>
          ))}
        </ul>
      )}
      <form className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={(event) => { event.preventDefault(); change('POST', form) }}>
        <label className={label}>Prénom
          <input required maxLength={120} value={form.label} onChange={(event) => setForm({ ...form, label: event.target.value })} className={field} />
        </label>
        <label className={label}>Téléphone
          <input required type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} className={field} />
        </label>
        <button type="submit" className={btnMain} disabled={busy}>Mettre de côté</button>
      </form>
    </Fold>
  )
}
