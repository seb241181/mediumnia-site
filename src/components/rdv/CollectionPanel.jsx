// Ticket 347 : tous les rendez-vous à encaisser au même endroit (MediumIA,
// Google Agenda, Reservio). Conçu d'abord pour l'iPhone.
import { useCallback, useEffect, useRef, useState } from 'react'
import ServiceSwitch from './ServiceSwitch.jsx'
import { minutesOf } from '../../lib/serviceChange.js'
import { ACTION_LABELS, IGNORED_LABELS, ORIGIN_LABELS, TABS, METHOD_LABELS, amountLabel, checkForm, dateTime, day, errorLabel, filterRows, firstTab, initialForm, money, noteLines, paymentLines, stableRequestId } from './collectionView.js'

const PAGE = 25
const field = 'block w-full min-w-0 max-w-full appearance-none rounded-xl border border-gold/25 bg-white px-3 py-2.5 font-georgia text-base text-deep focus:border-gold/60 focus:outline-none'
const main = 'min-h-[44px] rounded-xl bg-deep px-4 py-2.5 font-georgia text-sm text-gold disabled:opacity-50'
const soft = 'min-h-[44px] rounded-xl border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep disabled:opacity-50'
const tone = { due: 'border-l-red-600', partial: 'border-l-orange-500', verify: 'border-l-amber-400', settled: 'border-l-emerald-600', closed: 'border-l-stone-300' }
const localValue = date => {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}
const headers = session => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` })

async function call(url, options) {
  let response
  try { response = await fetch(url, { cache: 'no-store', ...options }) } catch { throw Object.assign(new Error('network'), { code: 'network' }) }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error('request'), { code: body.error, body })
  return body
}

function PayForm({ row, services, session, practitionerId, onBack, onPaid, onChanged }) {
  const [form, setForm] = useState(() => initialForm(row))
  const [occurredAt, setOccurredAt] = useState(() => localValue(new Date()))
  const [cheque, setCheque] = useState({ number: '', bank: '', drawer: '', deposit_planned_on: '' })
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const request = useRef(null)
  const start = useRef(null)
  useEffect(() => { start.current?.scrollIntoView({ block: 'start' }) }, [])
  const set = name => event => setForm(current => ({ ...current, [name]: event.target.value }))
  const setTotal = value => setForm(current => {
    const cents = Number(String(value).replace(',', '.'))
    return { ...current, total: value, amount: Number.isFinite(cents) && value !== '' ? Math.max(0, cents - row.paid_cents / 100).toFixed(2).replace('.', ',') : '' }
  })
  const check = checkForm(form, row)
  const upcoming = row.starts_at && Date.parse(row.starts_at) > Date.now()

  // Séance corrigée : tarif et reste à payer suivent, le moyen de paiement choisi reste.
  function changed({ total, remaining, over, ...service }) {
    const next = { ...row, ...service, total_cents: total, remaining_cents: remaining, travel_cents: 0 }
    const { total: price, amount } = initialForm(next)
    setForm(current => ({ ...current, service_id: service.service_id, total: price, travel: '', amount }))
    setError(null)
    onChanged(next, over)
  }

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    if (check.error) { setError(check.error); return }
    const occurred = new Date(occurredAt)
    if (!Number.isFinite(occurred.getTime())) { setError('Indique la date réelle du règlement.'); return }
    const payload = {
      op: 'pay', practitioner_id: practitionerId, booking_id: row.booking_id || undefined, event_id: row.event_id || undefined,
      origin: row.origin, service_id: form.service_id || undefined, customer_name: form.customer_name.trim(), customer_email: row.customer_email || undefined,
      starts_at: row.starts_at, total_cents: check.total, travel_cents: check.travel, expected_paid_cents: row.paid_cents,
      gross_cents: check.amount, payment_method: form.method, occurred_at: occurred.toISOString(), note: note.trim(),
      ...(form.method === 'check' ? { cheque } : {}),
    }
    setSaving(true); setError(null)
    try {
      const body = await call('/api/rdv-admin?action=collection-list', {
        method: 'POST', headers: headers(session),
        body: JSON.stringify({ ...payload, client_request_id: stableRequestId(request, JSON.stringify(payload)) }),
      })
      request.current = null
      if (body.cheque_tracking === 'failed') window.alert('Le règlement est bien enregistré, mais le suivi du chèque n’a pas pu être créé. Il apparaît dans « Chèques sans suivi ».')
      onPaid(row, { ...check, method: form.method })
    } catch (failure) {
      setError(failure.code === 'network' ? 'Connexion coupée. Réessaie sans rien changer : le règlement ne sera pas compté deux fois.' : errorLabel(failure.code))
      setSaving(false)
    }
  }

  return (
    <form ref={start} onSubmit={submit} className="space-y-4 scroll-mt-4">
      <button type="button" onClick={onBack} className="min-h-[44px] font-georgia text-sm text-deep underline decoration-gold/50 underline-offset-4">← Retour à la liste</button>
      <div className="rounded-xl border border-gold/25 bg-white p-4">
        <p className="font-georgia text-lg text-deep [overflow-wrap:anywhere]">{row.customer_name || row.title}</p>
        <p className="font-georgia text-sm text-mist">{dateTime(row.starts_at)} · {ORIGIN_LABELS[row.origin]}</p>
        {row.service_title && <p className="font-georgia text-sm text-mist">{row.service_title}</p>}
        {row.booking_id && <ServiceSwitch bookingId={row.booking_id} updatedAt={row.updated_at} origin={row.origin} current={row.service_id} minutes={minutesOf(row.starts_at, row.ends_at)} paidCents={row.paid_cents} services={services} session={session} onChanged={changed} />}
        {noteLines(row).map(line => <p key={line} className="mt-2 font-georgia text-sm text-deep">{line}</p>)}
        {paymentLines(row).map((line, index) => <p key={index} className="mt-1 font-georgia text-sm text-emerald-800">{line}</p>)}
      </div>
      {row.event_id && <>
        <label className="block font-georgia text-sm text-mist">Client<input value={form.customer_name} onChange={set('customer_name')} maxLength={180} className={`mt-1 ${field}`} /></label>
        <label className="block font-georgia text-sm text-mist">Prestation
          <select value={form.service_id} onChange={set('service_id')} required className={`mt-1 ${field}`}>
            <option value="">Choisir…</option>
            {services.map(service => <option key={service.id} value={service.id}>{service.title}</option>)}
          </select>
        </label>
      </>}
      <div className="grid grid-cols-2 gap-3">
        <label className="block min-w-0 font-georgia text-sm text-mist">Tarif total (€)
          <input inputMode="decimal" value={form.total} onChange={event => setTotal(event.target.value)} disabled={Boolean(row.booking_id && upcoming)} required className={`mt-1 ${field} disabled:bg-cream`} placeholder="ex. 140" />
        </label>
        <label className="block min-w-0 font-georgia text-sm text-mist">dont déplacement
          <input inputMode="decimal" value={form.travel} onChange={set('travel')} className={`mt-1 ${field}`} placeholder="facultatif" />
        </label>
      </div>
      {row.usual_cents && !form.total && <button type="button" onClick={() => setTotal((row.usual_cents / 100).toFixed(2).replace('.', ','))} className={soft}>Utiliser le tarif habituel : {money(row.usual_cents)}</button>}
      <label className="block font-georgia text-sm text-mist">Montant reçu maintenant (€)
        <input inputMode="decimal" value={form.amount} onChange={set('amount')} required className={`mt-1 ${field} text-xl`} />
      </label>
      <fieldset>
        <legend className="mb-1 font-georgia text-sm text-mist">Moyen de paiement</legend>
        <div className="grid grid-cols-3 gap-2">
          {['cash', 'check', 'card', 'transfer', 'other'].map(value => (
            <button key={value} type="button" aria-pressed={form.method === value} onClick={() => setForm(current => ({ ...current, method: value }))}
              className={`min-h-[44px] rounded-xl border px-2 font-georgia text-sm capitalize ${form.method === value ? 'border-deep bg-deep text-gold' : 'border-gold/35 bg-white text-deep'}`}>{METHOD_LABELS[value]}</button>
          ))}
        </div>
      </fieldset>
      {form.method === 'check' && <details className="rounded-xl border border-gold/25 bg-white p-3">
        <summary className="cursor-pointer font-georgia text-sm text-deep">Chèque reçu : il sera suivi jusqu’à sa remise en banque</summary>
        <div className="mt-3 grid gap-3">
          <label className="block font-georgia text-sm text-mist">Remise prévue le<input type="date" value={cheque.deposit_planned_on} onChange={event => setCheque({ ...cheque, deposit_planned_on: event.target.value })} className={`mt-1 ${field}`} /></label>
          <label className="block font-georgia text-sm text-mist">Numéro<input value={cheque.number} maxLength={40} onChange={event => setCheque({ ...cheque, number: event.target.value })} className={`mt-1 ${field}`} /></label>
          <label className="block font-georgia text-sm text-mist">Banque<input value={cheque.bank} maxLength={80} onChange={event => setCheque({ ...cheque, bank: event.target.value })} className={`mt-1 ${field}`} /></label>
          <label className="block font-georgia text-sm text-mist">Émetteur, si différent<input value={cheque.drawer} maxLength={120} onChange={event => setCheque({ ...cheque, drawer: event.target.value })} className={`mt-1 ${field}`} /></label>
        </div>
      </details>}
      <div>
        <label className="block font-georgia text-sm text-mist">Date réelle du règlement
          <input type="datetime-local" value={occurredAt} onChange={event => setOccurredAt(event.target.value)} required className={`mt-1 ${field}`} />
        </label>
        {row.starts_at && !upcoming && <button type="button" onClick={() => setOccurredAt(localValue(new Date(row.starts_at)))} className="mt-1 min-h-[44px] font-georgia text-sm text-deep underline decoration-gold/50 underline-offset-4">Reçu le jour du rendez-vous</button>}
      </div>
      <label className="block font-georgia text-sm text-mist">Note<input value={note} maxLength={500} onChange={event => setNote(event.target.value)} className={`mt-1 ${field}`} placeholder="facultatif" /></label>
      {!check.error && <p role="status" className="rounded-xl bg-cream px-4 py-3 font-georgia text-sm text-deep">{check.left > 0 ? `Il restera ${money(check.left)} à encaisser.` : 'Le rendez-vous sera entièrement réglé.'}</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-sm text-red-800">{error}</p>}
      <button type="submit" disabled={saving} className={`${main} w-full text-base`}>{saving ? 'Enregistrement…' : check.amount ? `Encaisser ${money(check.amount)}` : 'Encaisser'}</button>
    </form>
  )
}

function Card({ row, busy, selecting, selected, onSelect, onPay, onDecide, onConfirmSession }) {
  const open = !['settled', 'closed'].includes(row.status)
  const blocked = (row.notes || []).some(note => ['online_payment_running', 'cheque_bounced'].includes(note))
  const past = row.starts_at && Date.parse(row.starts_at) <= Date.now()
  const actions = row.booking_id ? ['offered', 'not_done', 'settled_elsewhere'] : ['offered', 'not_done', 'settled_elsewhere', ...(row.paid_cents ? [] : ['not_appointment'])]
  return (
    <li className={`rounded-xl border border-l-4 border-gold/20 bg-white p-3 ${tone[row.status]}`}>
      <div className="flex items-start gap-3">
        {selecting && <input type="checkbox" aria-label={`Sélectionner ${row.customer_name || row.title}`} checked={selected} onChange={() => onSelect(row.key)} className="mt-1 h-6 w-6 shrink-0 accent-[#1d2a3a]" />}
        <div className="min-w-0 flex-1">
          <p className="font-georgia text-base text-deep [overflow-wrap:anywhere]">{row.customer_name || row.title}</p>
          <p className="font-georgia text-sm text-mist">{dateTime(row.starts_at)}</p>
          <p className="font-georgia text-sm text-mist [overflow-wrap:anywhere]">{row.service_title || (row.title !== row.customer_name ? row.title : null) || 'Prestation à préciser'} · {ORIGIN_LABELS[row.origin]}</p>
        </div>
        <p className={`shrink-0 text-right font-georgia ${row.remaining_cents === null || row.status === 'closed' ? 'max-w-[6.5rem] text-sm text-mist' : 'text-lg text-deep'}`}>
          {amountLabel(row)}
          {row.status === 'partial' && row.total_cents !== null && <span className="block text-xs text-mist">sur {money(row.total_cents)}</span>}
        </p>
      </div>
      {row.travel_cents > 0 && <p className="mt-1 font-georgia text-sm text-mist">dont {money(row.travel_cents)} de déplacement</p>}
      {paymentLines(row).map((line, index) => <p key={index} className="mt-1 font-georgia text-sm text-emerald-800">{line}</p>)}
      {noteLines(row).map(line => <p key={line} className="mt-1 font-georgia text-sm leading-relaxed text-deep">{line}</p>)}
      {row.possible_entries?.map(entry => (
        <button key={entry.id} type="button" disabled={busy} onClick={() => onDecide([row], 'link', entry.id)} className={`${soft} mt-2 w-full text-left`}>
          C’est ce règlement : {money(entry.gross_cents)} {METHOD_LABELS[entry.payment_method]}, {day(entry.occurred_at)}{entry.customer_name ? `, ${entry.customer_name}` : ''}
        </button>
      ))}
      {open && !selecting && <div className="mt-3 flex flex-wrap gap-2">
        {!blocked && <button type="button" disabled={busy} onClick={() => onPay(row)} className={`${main} flex-1`}>Encaisser</button>}
        {past && <details className="min-w-0 flex-1 open:basis-full">
          <summary className={`${soft} flex cursor-pointer list-none items-center justify-center`}>Autre cas</summary>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {actions.map(action => <button key={action} type="button" disabled={busy} onClick={() => onDecide([row], action)} className={soft}>{ACTION_LABELS[action]}</button>)}
          </div>
        </details>}
      </div>}
      {row.confirmation_only && onConfirmSession && <button type="button" onClick={() => onConfirmSession(row.booking_id)} className={`${soft} mt-3 w-full`}>Confirmer que la séance a eu lieu</button>}
      {row.status === 'closed' && <button type="button" disabled={busy} onClick={() => onDecide([row], 'open')} className={`${soft} mt-3`}>Rouvrir</button>}
      {row.linked_entry_id && row.status !== 'closed' && <button type="button" disabled={busy} onClick={() => onDecide([row], 'unlink')} className={`${soft} mt-3`}>Détacher ce règlement</button>}
    </li>
  )
}

export default function CollectionPanel({ practitionerId, session, notice = null, onSaved, onConfirmSession }) {
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [tab, setTab] = useState(null)
  const [paying, setPaying] = useState(null)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState(() => new Set())
  const [older, setOlder] = useState({ verify: [], ignored: [], since: null, state: 'idle' })
  const top = useRef(null)
  const reading = useRef(0)

  const load = useCallback(async signal => {
    // Deux lectures en même temps : seule la dernière demandée s'affiche.
    const turn = ++reading.current
    try {
      const body = await call(`/api/rdv-admin?${new URLSearchParams({ action: 'collection-list', practitioner_id: practitionerId })}`, { headers: headers(session), signal })
      if (signal?.aborted || turn !== reading.current) return
      setData(body); setFailed(false)
      setTab(current => current || firstTab(body.counts))
    } catch { if (!signal?.aborted && turn === reading.current) setFailed(true) }
  }, [practitionerId, session])
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])

  // Séance confirmée ou règlement saisi à côté : la liste se met à jour sans bouger.
  useEffect(() => {
    if (!notice) return
    setMessage(current => ({ ok: true, text: notice.append && current?.ok ? `${current.text} ${notice.text}` : notice.text }))
    load()
  }, [notice, load])

  const reload = () => { setFailed(false); return load() }
  const show = id => { setTab(id); setMessage(null); setLimit(PAGE); setSelecting(false); setSelected(new Set()) }
  const toTop = () => top.current?.scrollIntoView({ block: 'start' })

  async function loadOlder() {
    setOlder(current => ({ ...current, state: 'loading' }))
    try {
      const before = older.since || data.google_since
      const body = await call(`/api/rdv-admin?${new URLSearchParams({ action: 'collection-list', practitioner_id: practitionerId, older_than: before })}`, { headers: headers(session) })
      setOlder(current => ({ verify: [...current.verify, ...body.due, ...body.partial, ...body.verify], ignored: [...current.ignored, ...body.ignored], since: body.google_since, state: 'idle' }))
    } catch { setOlder(current => ({ ...current, state: 'error' })) }
  }

  async function decide(rows, decision, entryId) {
    if (busy) return
    setBusy(true); setMessage(null)
    try {
      const body = await call('/api/rdv-admin?action=collection-list', { method: 'POST', headers: headers(session), body: JSON.stringify({
        op: 'decide', practitioner_id: practitionerId, decision, entry_id: entryId,
        items: rows.map(row => ({ booking_id: row.booking_id || undefined, event_id: row.event_id || undefined, customer_name: row.customer_name, starts_at: row.starts_at })),
      }) })
      const keys = new Set(rows.map(row => row.key))
      setOlder(current => ({ ...current, verify: current.verify.filter(row => !keys.has(row.key)), ignored: current.ignored.filter(row => !keys.has(row.key)) }))
      setSelecting(false); setSelected(new Set())
      setMessage({ ok: true, text: decision === 'open' ? 'Rouvert.' : decision === 'link' ? 'Règlement rattaché, sans nouvelle recette.' : decision === 'unlink' ? 'Règlement détaché.' : decision === 'appointment' ? 'Ajouté aux rendez-vous à encaisser.' : `${ACTION_LABELS[decision]} : ${body.saved} rendez-vous classé${body.saved > 1 ? 's' : ''}.${body.failed.length ? ` ${body.failed.length} à revoir.` : ''}`,
        undo: rows.length === 1 && ACTION_LABELS[decision] ? rows : null })
      await load()
    } catch (failure) {
      setMessage({ ok: false, text: failure.code === 'network' ? 'Connexion coupée. Rien n’est perdu : réessaie.' : errorLabel(failure.code) })
      if (failure.code === 'collection_partially_saved') await load()
    } finally { setBusy(false) }
  }

  // Plus rien à encaisser après le changement : retour à la liste, avec l'explication.
  function serviceChanged(row, over) {
    if (row.remaining_cents > 0) { setPaying(row); return }
    setPaying(null)
    setMessage({ ok: true, text: `Séance changée pour ${row.customer_name || 'ce rendez-vous'} : ${over ? `${money(over)} ont été réglés en trop, à voir avec le client.` : 'tout est déjà réglé.'}` })
    load()
  }

  async function paid(row, result) {
    window.dispatchEvent(new CustomEvent('mediumia:finance-saved'))
    onSaved?.()
    setPaying(null)
    setMessage({ ok: true, text: `${money(result.amount)} en ${METHOD_LABELS[result.method]} enregistrés pour ${row.customer_name || 'ce rendez-vous'}.${result.left > 0 ? ` Reste ${money(result.left)}.` : ''}` })
    setOlder(current => ({ ...current, verify: current.verify.filter(item => item.key !== row.key) }))
    if (row.can_confirm_session && result.left === 0) onConfirmSession(row.booking_id, false)
    await load(); toTop()
  }

  if (!data) return failed
    ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 font-georgia text-sm text-red-900"><p>La liste n’a pas pu être chargée. Cela ne veut pas dire qu’il n’y a rien à encaisser.</p><button type="button" onClick={reload} className={`${soft} mt-3`}>Réessayer</button></div>
    : <p role="status" className="py-8 text-center font-georgia text-sm text-mist">Lecture des rendez-vous, de Google Agenda et du registre…</p>

  if (paying) return <PayForm key={paying.key} row={paying} services={data.services} session={session} practitionerId={practitionerId} onBack={() => { setPaying(null); load() }} onPaid={paid} onChanged={serviceChanged} />

  const googleDown = data.sources.google !== 'ready'
  const rows = tab === 'verify' ? [...data.verify, ...older.verify] : data[tab] || []
  const visible = filterRows(rows, search)
  const chosen = rows.filter(row => selected.has(row.key))
  const ignored = [...data.ignored, ...older.ignored]
  const cardProps = { busy, onPay: row => { setMessage(null); setPaying(row) }, onDecide: decide, onConfirmSession: id => onConfirmSession(id, true) }

  return (
    <div ref={top} className="space-y-4 scroll-mt-4">
      {googleDown && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 font-georgia text-sm leading-relaxed text-red-900">
        <strong>Liste incomplète.</strong> {data.sources.google === 'not_connected' ? 'Google Agenda n’est pas connecté.' : 'Google Agenda ne répond pas.'} Seuls les rendez-vous MediumIA sont affichés : d’autres peuvent rester à encaisser.
        <button type="button" onClick={reload} className={`${soft} mt-3 block`}>Réessayer</button>
      </div>}
      {data.sources.cheques !== 'ready' && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-georgia text-sm text-amber-900">Le suivi des chèques est indisponible : l’état des remises en banque n’est pas affiché.</p>}
      {failed && <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 font-georgia text-sm text-amber-900">Actualisation impossible : la liste affichée peut dater.</p>}
      {message && <div role={message.ok ? 'status' : 'alert'} className={`sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl p-3 shadow-sm font-georgia text-sm ${message.ok ? 'bg-emerald-50 text-emerald-900' : 'border border-red-200 bg-red-50 text-red-800'}`}>
        <span className="min-w-0 flex-1">{message.text}</span>
        {message.undo && <button type="button" disabled={busy} onClick={() => decide(message.undo, 'open')} className="min-h-[44px] px-2 underline underline-offset-4">Annuler</button>}
      </div>}
      <div className="rounded-xl bg-white px-4 py-3">
        <p className="font-georgia text-2xl text-deep">{money(data.known_remaining_cents)}{googleDown && <span className="text-sm text-mist"> au moins</span>}</p>
        <p className="font-georgia text-sm text-mist">restent à encaisser{data.unknown_count > 0 ? `, plus ${data.unknown_count} rendez-vous au montant à préciser` : ''}</p>
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="État du règlement">
        {TABS.map(item => (
          <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => show(item.id)}
            className={`flex min-h-[48px] items-center justify-between gap-1 rounded-xl border px-3 py-2 text-left font-georgia text-sm ${tab === item.id ? 'border-deep bg-deep text-gold' : 'border-gold/25 bg-white text-deep'}`}>
            <span><span aria-hidden="true">{item.icon}</span> {item.label}</span><strong>{data.counts[item.id] + (item.id === 'verify' ? older.verify.length : 0)}</strong>
          </button>
        ))}
      </div>
      {rows.length > 8 && <input type="search" value={search} onChange={event => { setSearch(event.target.value); setLimit(PAGE) }} aria-label="Chercher un client" placeholder="Chercher un client" className={field} />}
      {['due', 'verify'].includes(tab) && rows.length > 1 && <button type="button" onClick={() => { setSelecting(!selecting); setSelected(new Set()) }} className={`${soft} w-full`}>{selecting ? 'Terminer la sélection' : 'En classer plusieurs d’un coup'}</button>}
      {visible.length === 0
        ? <p className="rounded-xl border border-dashed border-gold/30 p-5 text-center font-georgia text-sm text-mist">{search ? 'Aucun rendez-vous à ce nom ici.' : googleDown ? 'Rien côté MediumIA. Google Agenda reste à vérifier.' : 'Rien dans cette rubrique.'}</p>
        : <ul className="space-y-3">{visible.slice(0, limit).map(row => <Card key={row.key} row={row} {...cardProps} selecting={selecting} selected={selected.has(row.key)} onSelect={key => setSelected(current => { const next = new Set(current); if (!next.delete(key) && next.size < 60) next.add(key); return next })} />)}</ul>}
      {visible.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE)} className={`${soft} w-full`}>Afficher la suite ({visible.length - limit})</button>}
      {selecting && <div className="sticky bottom-0 grid grid-cols-2 gap-2 rounded-xl border border-gold/30 bg-cream p-3 shadow-lg">
        <p className="col-span-2 font-georgia text-sm text-deep">{chosen.length} sélectionné{chosen.length > 1 ? 's' : ''}</p>
        <button type="button" disabled={busy || !chosen.length} onClick={() => decide(chosen, 'settled_elsewhere')} className={main}>{ACTION_LABELS.settled_elsewhere}</button>
        <button type="button" disabled={busy || !chosen.length || chosen.some(row => row.booking_id || row.paid_cents)} onClick={() => decide(chosen, 'not_appointment')} className={soft}>{ACTION_LABELS.not_appointment}</button>
      </div>}
      {tab === 'verify' && !googleDown && <div className="space-y-2">
        <p className="font-georgia text-sm text-mist">Google Agenda lu depuis le {day(older.since || data.google_since)}.{!older.since && ' Avant cette date, le registre n’existait pas.'}</p>
        <button type="button" disabled={older.state === 'loading'} onClick={loadOlder} className={`${soft} w-full`}>{older.state === 'loading' ? 'Lecture…' : 'Voir trois mois plus anciens'}</button>
        {older.state === 'error' && <p role="alert" className="font-georgia text-sm text-red-800">Google Agenda n’a pas répondu. Réessaie.</p>}
        {ignored.length > 0 && <details className="rounded-xl border border-gold/25 bg-white p-3">
          <summary className="cursor-pointer font-georgia text-sm text-deep">Écartés automatiquement ({ignored.length})</summary>
          <ul className="mt-2 divide-y divide-gold/15">{ignored.slice(0, 200).map(row => <li key={row.key} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 font-georgia text-sm text-mist [overflow-wrap:anywhere]"><span className="text-deep">{row.title}</span> · {row.starts_at ? day(row.starts_at) : 'journée'} · {IGNORED_LABELS[row.reason]}</span>
            {row.starts_at && <button type="button" disabled={busy} onClick={() => decide([row], 'appointment')} className={`${soft} shrink-0`}>C’est un client</button>}
          </li>)}</ul>
        </details>}
      </div>}
      {tab === 'history' && data.counts.history > data.history.length && <p className="font-georgia text-sm text-mist">Les {data.history.length} plus récents. L’historique complet est dans le Livre des comptes.</p>}
      {data.to_confirm.length > 0 && tab !== 'history' && <details className="rounded-xl border border-gold/25 bg-white p-3">
        <summary className="cursor-pointer font-georgia text-sm text-deep">Réglés, séance à confirmer ({data.to_confirm.length})</summary>
        <ul className="mt-3 space-y-3">{data.to_confirm.map(row => <Card key={row.key} row={row} {...cardProps} />)}</ul>
      </details>}
      {data.upcoming.length > 0 && tab !== 'history' && <details className="rounded-xl border border-gold/25 bg-white p-3">
        <summary className="cursor-pointer font-georgia text-sm text-deep">Rendez-vous à venir ({data.upcoming.length})</summary>
        <ul className="mt-3 space-y-3">{data.upcoming.slice(0, 60).map(row => <Card key={row.key} row={row} {...cardProps} />)}</ul>
      </details>}
    </div>
  )
}
