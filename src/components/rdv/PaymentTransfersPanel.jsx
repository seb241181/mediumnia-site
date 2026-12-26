import { useCallback, useEffect, useState } from 'react'
import { transferError, transferNotice } from '../../lib/paymentTransferMessages.js'

const money = (cents) => (Number(cents) / 100).toFixed(2).replace('.', ',') + ' €'
const day = (iso) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeZone: 'Europe/Paris' }).format(new Date(iso))
const moment = (iso) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso))
const ADDRESS = [['name', 'Nom et prénom', true], ['street', 'Adresse', true], ['extra', 'Complément', false], ['postal', 'Code postal', true], ['city', 'Ville', true], ['phone', 'Téléphone', false]]

export default function PaymentTransfersPanel({ session, onChanged }) {
  const token = session?.access_token
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState(null)
  const [address, setAddress] = useState({})

  const call = useCallback(async (body) => {
    const res = await fetch('/api/rdv-admin?action=payment-transfers', {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw Object.assign(new Error(data.error || 'transfers_unavailable'), { status: res.status })
    return data
  }, [token])

  const load = useCallback(async () => {
    if (!token) return
    try { setRows((await call()).transfers || []) } catch (error) {
      if (error.status !== 403) setMessage({ error: true, text: 'Impossible de charger les virements attendus. Rechargez la page.' })
    }
  }, [call, token])
  useEffect(() => { void load() }, [load])

  async function receive(row) {
    if (!window.confirm(`Le virement de ${money(row.amount_cents)}, motif ${row.reference}, est bien arrivé sur votre compte ? La commande sera ouverte pour ${row.email}.`)) return
    setBusy(row.id); setMessage(null)
    try {
      const data = await call({ id: row.id, ...(row.source === 'oracle' ? { shipping: address[row.id] || {} } : {}) })
      setMessage({ id: row.id, text: transferNotice(row.source, data) })
      onChanged?.()
      window.dispatchEvent(new Event('mediumia:finance-saved'))
    } catch (error) {
      setMessage({ id: row.id, error: true, text: transferError(error.message) })
    } finally {
      setBusy(null)
      await load()
    }
  }

  const waiting = rows.filter((r) => r.status !== 'received')
  const received = rows.filter((r) => r.status === 'received')
  if (!rows.length && !message) return null
  const inline = message && waiting.some((r) => r.id === message.id)
  const note = message && <p role={message.error ? 'alert' : 'status'} className={`mt-3 rounded-lg border px-3 py-2 text-sm ${message.error ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}>{message.text}</p>

  return (
    <section className="rounded-2xl border border-gold/25 bg-white p-4 sm:p-6">
      <h2 className="font-georgia text-lg font-medium text-deep">Virements attendus</h2>
      <p className="mt-1 font-georgia text-sm text-mist">Ces personnes ont reçu votre RIB après un règlement refusé. Cliquez seulement quand le virement est sur votre compte.</p>
      {message && !inline && note}
      {!waiting.length && <p className="mt-3 text-sm text-mist">Aucun virement attendu.</p>}
      <div className="mt-4 space-y-3">
        {waiting.map((row) => {
          const form = address[row.id] || {}
          const ready = row.source !== 'oracle' || ADDRESS.every(([key, , required]) => !required || String(form[key] || '').trim())
          return (
            <article key={row.id} className="rounded-xl border border-gold/25 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-georgia font-semibold text-deep">{row.label}</p>
                  {row.starts_at && <p className="text-sm text-deep">{moment(row.starts_at)}</p>}
                  <p className="break-all text-sm text-mist">{row.name ? `${row.name}, ` : ''}{row.email}</p>
                  {row.sent_at && <p className="text-xs text-mist">RIB envoyé le {day(row.sent_at)}</p>}
                </div>
                <div className="sm:text-right">
                  <p className="font-georgia text-lg font-semibold text-deep">{money(row.amount_cents)}</p>
                  <p className="text-sm text-mist">Motif {row.reference}</p>
                </div>
              </div>
              {row.source === 'oracle' && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <p className="text-sm text-deep sm:col-span-2">Adresse de livraison en France métropolitaine</p>
                  {ADDRESS.map(([key, label, required]) => (
                    <input key={key} aria-label={label} placeholder={required ? label : `${label} (facultatif)`} value={form[key] || ''}
                      onChange={(e) => setAddress((all) => ({ ...all, [row.id]: { ...all[row.id], [key]: e.target.value } }))}
                      className="min-h-11 w-full rounded-lg border border-gold/30 bg-white px-3 text-base text-deep" />
                  ))}
                </div>
              )}
              <button type="button" onClick={() => receive(row)} disabled={busy !== null || !ready}
                className="mt-3 min-h-11 w-full rounded-lg bg-deep px-4 text-sm font-semibold text-gold disabled:opacity-50 sm:w-auto">
                {busy === row.id ? 'Ouverture en cours…' : row.status === 'opening' ? 'Reprendre l’ouverture' : 'Virement reçu'}
              </button>
              {inline && message.id === row.id && note}
            </article>
          )
        })}
      </div>
      {received.length > 0 && (
        <details className="mt-4">
          <summary className="min-h-11 cursor-pointer py-2 text-sm text-deep">Virements reçus ces 30 derniers jours ({received.length})</summary>
          <ul className="space-y-1 text-sm text-mist">
            {received.map((row) => <li key={row.id}>{day(row.received_at)} : {row.label}, {money(row.amount_cents)}, {row.name || row.email}, motif {row.reference}</li>)}
          </ul>
        </details>
      )}
    </section>
  )
}
