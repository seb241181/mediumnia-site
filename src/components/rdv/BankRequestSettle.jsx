import { useState } from 'react'
import { alertBox, btn, btnMain, field, help, label } from './gestionUi.js'

const METHODS = { transfer: 'Virement', check: 'Chèque', cash: 'Espèces', card: 'Carte', paypal: 'PayPal', other: 'Autre' }
const ERRORS = {
  invalid_session_date: 'Vérifiez la date et l’heure de la séance.',
  invalid_lines: 'Vérifiez les montants et les dates.',
  settle_already_started: 'Un règlement a déjà été noté avec un autre montant ou une autre date. Reprenez les valeurs de départ, ou regardez dans Comptes.',
  request_not_pending: 'Cette demande est déjà fermée. Actualisez la liste.',
  settled_not_closed: 'Les règlements sont notés, mais la demande n’a pas pu être fermée. Touchez à nouveau « Enregistrer » : rien ne sera compté deux fois.',
}
const money = cents => (cents / 100).toFixed(2).replace('.', ',') + ' €'
const cents = value => { const n = Math.round(Number(String(value).replace(',', '.').replace(/[^\d.]/g, '')) * 100); return Number.isFinite(n) ? n : 0 }
const input = value => value > 0 ? (value / 100).toFixed(2).replace('.', ',').replace(',00', '') : ''
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
const local = iso => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).slice(0, 16).replace(' ', 'T')
const day = value => new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })

const entryText = entry => `${money(entry.gross_cents)}, ${METHODS[entry.payment_method] || entry.payment_method}, le ${day(entry.occurred_at)}${entry.other_appointment ? ` (pour son rendez-vous du ${day(entry.other_appointment)})` : ''}`

// Séance déjà faite : ce qui a été reçu par virement, puis le solde (chèque, espèces…), en une fois.
export default function BankRequestSettle({ row, token, practitionerId, busy, onClose, onDone }) {
  const [open, setOpen] = useState(false)
  const [known, setKnown] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [double, setDouble] = useState(null)
  const [session, setSession] = useState(() => local(row.starts_at))
  const [lines, setLines] = useState(() => [
    { method: 'transfer', amount: input(row.amount_cents), date: '' },
    { method: 'check', amount: input((row.price_cents || 0) - row.amount_cents), date: '' },
  ])
  const change = (i, patch) => { setDouble(null); setError(null); setLines(all => all.map((line, n) => n === i ? { ...line, ...patch } : line)) }
  const used = lines.filter(line => cents(line.amount) > 0)
  const total = used.reduce((sum, line) => sum + cents(line.amount), 0)
  const ready = used.length > 0 && session && used.every(line => line.date)

  const send = body => fetch('/api/rdv-admin?action=bank-bookings', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ practitioner_id: practitionerId, request_id: row.id, ...body }),
  })

  // À l'ouverture, on reprend ce que les Comptes connaissent déjà : seul le reste est à saisir.
  async function toggle() {
    if (open) return setOpen(false)
    setSaving(true); setError(null); setDouble(null)
    try {
      const response = await send({ op: 'settle_info' })
      const data = await response.json()
      if (!response.ok || !Array.isArray(data.entries)) throw new Error()
      const paid = data.entries.filter(entry => !entry.other_appointment).reduce((sum, entry) => sum + entry.gross_cents, 0)
      setKnown(data)
      if (paid > 0) setLines([{ method: 'check', amount: input((row.price_cents || 0) - paid), date: '' }])
      setOpen(true)
    } catch { setError('Impossible de lire vos Comptes. Réessayez dans un instant.') }
    finally { setSaving(false) }
  }

  async function save(force = false) {
    setSaving(true); setError(null)
    try {
      const response = await send({ op: 'settle', session_local: session, force, seen: known.entries.map(entry => entry.id),
        lines: used.map(line => ({ method: line.method, amount_cents: cents(line.amount), date: line.date })) })
      const data = await response.json().catch(() => ({}))
      if (response.ok) return onDone(`${money(total)} notés pour ${row.customer_name}, demande fermée.${data.cheque_tracking === 'failed' ? ' Le chèque est compté, mais ajoutez-le à la main dans « Chèques à remettre en banque ».' : ''}`)
      if (data.error === 'possible_double_payment') setDouble(data.entries || [])
      else setError(ERRORS[data.error] || 'Enregistrement impossible. Réessayez : rien ne sera compté deux fois.')
    } catch { setError('Connexion interrompue. Réessayez : rien ne sera compté deux fois.') }
    finally { setSaving(false) }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={toggle} aria-expanded={open} disabled={saving} className={btnMain}>Séance faite : noter les règlements</button>
        <button type="button" onClick={onClose} disabled={busy || saving} className={btn}>Rien à noter : fermer</button>
      </div>
      {!open && error && <p role="alert" className="font-georgia text-sm text-red-800">{error}</p>}
      {open && <div className="space-y-3 rounded-xl border border-gold/25 bg-cream/50 p-3">
        {row.service_title && <p className={help}>{row.service_title}{row.price_cents ? ` : ${money(row.price_cents)}` : ''}</p>}
        {known.entries.length > 0 && <div className={alertBox}>
          <p>Déjà dans vos Comptes, rien à ressaisir :</p>
          <ul className="mt-1 list-disc pl-5">{known.entries.map(entry => <li key={entry.id}>{entryText(entry)}</li>)}</ul>
        </div>}
        <label className={label}>Date et heure de la séance
          <input type="datetime-local" value={session} onChange={e => { setSession(e.target.value); setDouble(null) }} className={field} />
        </label>
        {lines.map((line, i) => <fieldset key={i} className="grid min-w-0 gap-2 border-t border-gold/20 pt-3 sm:grid-cols-3">
          <legend className="sr-only">Règlement {i + 1}</legend>
          <label className={label}>{i || lines.length === 1 ? 'Solde réglé par' : 'Acompte réglé par'}
            <select value={line.method} onChange={e => change(i, { method: e.target.value })} className={field}>
              {['transfer', 'check', 'cash', 'card', 'other'].map(key => <option key={key} value={key}>{METHODS[key]}</option>)}
            </select>
          </label>
          <label className={label}>Montant reçu (€)
            <input inputMode="decimal" value={line.amount} onChange={e => change(i, { amount: e.target.value })} className={field} />
          </label>
          <label className={label}>Reçu le
            <input type="date" max={today()} value={line.date} onChange={e => change(i, { date: e.target.value })} className={field} />
          </label>
        </fieldset>)}
        <p className={help}>Demande faite le {day(known.requested_at)}.{lines.length > 1 ? ' Si vous n’avez reçu qu’un seul règlement, videz l’autre montant.' : ''} Aucun e-mail ne part.</p>
        {error && <p role="alert" className="font-georgia text-sm text-red-800">{error}</p>}
        {double && <div role="alert" className={alertBox}>
          <p>Déjà noté pour cette personne depuis sa demande :</p>
          <ul className="my-1 list-disc pl-5">{double.map(entry => <li key={entry.id}>{entryText(entry)}</li>)}</ul>
          <p>Est-ce bien un autre règlement ?</p>
          <button type="button" onClick={() => save(true)} disabled={saving} className={`${btn} mt-2`}>Oui, enregistrer en plus</button>
        </div>}
        <button type="button" onClick={() => save()} disabled={!ready || saving || Boolean(double)} className={`${btnMain} w-full`}>{saving ? 'Enregistrement…' : ready ? `Enregistrer ${money(total)} et fermer` : used.length ? 'Indiquez les dates de réception' : 'Indiquez un montant'}</button>
      </div>}
    </div>
  )
}
