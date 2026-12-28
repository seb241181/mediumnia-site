import { useCallback, useEffect, useState } from 'react'

// Chèques reçus en attente de remise en banque, et impayés.
// Aucune écriture comptable n'est créée ni modifiée ici.
const money = cents => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(cents / 100)
const day = iso => iso ? new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso + 'T12:00:00Z')) : '—'
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const MESSAGES = {
  cheque_changed: 'Ce chèque a été modifié entre-temps : la liste est rechargée.',
  cheque_not_pending: 'Ce chèque n’est plus à remettre.',
  cheque_already_bounced: 'Ce chèque est déjà signalé impayé.',
  invalid_date: 'Date invalide (elle ne peut pas précéder la réception du chèque).',
  date_in_future: 'La date ne peut pas être dans le futur.',
}

export default function ChequeDepositsPanel({ practitionerId, session }) {
  const [state, setState] = useState({ loading: true, error: '', cheques: [], untracked: [], totals: null })
  const [scope, setScope] = useState('open')
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [nonce, setNonce] = useState(0)

  const headers = useCallback(() => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` }), [session?.access_token])

  useEffect(() => {
    if (!practitionerId || !session?.access_token) return
    const controller = new AbortController()
    fetch(`/api/rdv-admin?action=cheque-deposits&practitioner_id=${encodeURIComponent(practitionerId)}&scope=${scope}`, { headers: headers(), signal: controller.signal })
      .then(r => r.json().then(body => ({ ok: r.ok, body })))
      .then(({ ok, body }) => setState(ok ? { loading: false, error: '', cheques: body.cheques || [], untracked: body.untracked || [], totals: body.totals } : { loading: false, error: 'Chèques indisponibles.', cheques: [], untracked: [], totals: null }))
      .catch(err => { if (err.name !== 'AbortError') setState({ loading: false, error: 'Chèques indisponibles.', cheques: [], untracked: [], totals: null }) })
    return () => controller.abort()
  }, [practitionerId, session?.access_token, scope, nonce, headers])

  async function track(entry) {
    setBusy(entry.financial_entry_id); setMessage('')
    try {
      const response = await fetch('/api/rdv-admin?action=cheque-deposits', { method: 'POST', headers: headers(), body: JSON.stringify({ practitioner_id: practitionerId, op: 'track', financial_entry_id: entry.financial_entry_id }) })
      setMessage(response.ok ? 'Suivi du chèque créé.' : 'Suivi impossible pour le moment.')
      setNonce(n => n + 1)
    } catch { setMessage('Suivi impossible pour le moment.') } finally { setBusy('') }
  }

  async function act(row, op, extra = {}) {
    setBusy(row.id); setMessage('')
    try {
      const response = await fetch('/api/rdv-admin?action=cheque-deposits', {
        method: 'POST', headers: headers(),
        body: JSON.stringify({ practitioner_id: practitionerId, id: row.id, op, expected_updated_at: row.updated_at, ...extra }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) setMessage(MESSAGES[body.error] || 'Action impossible pour le moment.')
      else setMessage(op === 'deposit' ? 'Chèque marqué remis en banque.' : op === 'bounce' ? 'Chèque signalé impayé. Pensez à régulariser le règlement avec le client.' : op === 'plan' ? 'Date de remise enregistrée.' : 'Chèque remis « à remettre ».')
      setNonce(n => n + 1)
    } catch { setMessage('Action impossible pour le moment.') } finally { setBusy('') }
  }

  function deposit(row) {
    const date = window.prompt('Date de remise en banque (AAAA-MM-JJ) :', today())
    if (date) act(row, 'deposit', { date })
  }
  function bounce(row) {
    if (!window.confirm(`Signaler impayé le chèque de ${money(row.amount_cents)} ? L’écriture d’encaissement n’est pas modifiée automatiquement.`)) return
    act(row, 'bounce', { date: today() })
  }
  function plan(row) {
    const date = window.prompt('Remise prévue le (AAAA-MM-JJ) :', row.deposit_planned_on || today())
    if (date) act(row, 'plan', { date })
  }

  const t = state.totals
  return <section aria-label="Chèques à remettre en banque" className="mt-5 rounded-2xl border border-gold/25 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-cinzel text-base text-deep">Chèques à remettre en banque</h3>
      <select value={scope} onChange={e => setScope(e.target.value)} className="rounded-lg border border-gold/25 bg-white px-2 py-1 text-sm">
        <option value="open">À remettre et impayés</option><option value="all">Tous</option>
      </select>
    </div>
    {t && <p className="mt-1 font-georgia text-sm text-mist">{t.pending_count} à remettre ({money(t.pending_cents)}){t.due_count ? ` · ${t.due_count} à remettre maintenant` : ''}{t.bounced_count ? ` · ${t.bounced_count} impayé(s)` : ''}</p>}
    {state.loading && <p role="status">Chargement…</p>}
    {state.error && <p role="alert">{state.error}</p>}
    {!state.loading && !state.error && state.cheques.length === 0 && <p className="mt-2 font-georgia text-sm text-mist">Aucun chèque en attente.</p>}
    <ul className="mt-2 grid gap-2">
      {state.cheques.map(row => <li key={row.id} className={`rounded-xl border px-3 py-2 ${row.status === 'bounced' ? 'border-red-300 bg-red-50' : row.due ? 'border-gold/60 bg-cream' : 'border-gold/20 bg-white'}`}>
        <p className="font-georgia text-sm"><strong>{money(row.amount_cents)}</strong>{row.customer_name ? ` · ${row.customer_name}` : ''}{row.drawer_name && row.drawer_name !== row.customer_name ? ` · émetteur ${row.drawer_name}` : ''}{row.appointment_starts_at ? ` · RDV du ${day(new Date(row.appointment_starts_at).toISOString().slice(0, 10))}` : ''}{row.cheque_number ? ` · n° ${row.cheque_number}` : ''}{row.bank_name ? ` · ${row.bank_name}` : ''}</p>
        <p className="font-georgia text-xs text-mist">Reçu le {day(row.received_on)} · {row.status === 'pending' ? (row.deposit_planned_on ? `remise prévue le ${day(row.deposit_planned_on)}` : 'remise non planifiée') : row.status === 'deposited' ? `remis le ${day(row.deposited_on)}` : `impayé depuis le ${day(row.bounced_on)}`}{row.due ? ' — à remettre' : ''}</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {row.status === 'pending' && <>
            <button type="button" className="agenda-secondary-action" disabled={busy === row.id} onClick={() => deposit(row)}>Remis en banque</button>
            <button type="button" className="agenda-secondary-action" disabled={busy === row.id} onClick={() => plan(row)}>Planifier</button>
          </>}
          {row.status !== 'bounced' && <button type="button" className="agenda-secondary-action" disabled={busy === row.id} onClick={() => bounce(row)}>Impayé</button>}
          {row.status !== 'pending' && <button type="button" className="agenda-secondary-action" disabled={busy === row.id} onClick={() => act(row, 'reopen')}>Annuler (erreur de saisie)</button>}
        </div>
      </li>)}
    </ul>
    {state.untracked.length > 0 && <div className="mt-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2" role="alert">
      <p className="font-georgia text-sm"><strong>Chèques sans suivi</strong> : le règlement est enregistré mais son suivi n’a pas été créé.</p>
      <ul className="mt-1 grid gap-1">{state.untracked.map(e => <li key={e.financial_entry_id} className="flex flex-wrap items-center gap-2 font-georgia text-sm">
        {money(e.amount_cents)}{e.customer_name ? ` · ${e.customer_name}` : ''}
        <button type="button" className="agenda-secondary-action" disabled={busy === e.financial_entry_id} onClick={() => track(e)}>Créer le suivi</button>
      </li>)}</ul>
    </div>}
    {message && <p role="status" className="mt-2 font-georgia text-sm">{message}</p>}
  </section>
}
