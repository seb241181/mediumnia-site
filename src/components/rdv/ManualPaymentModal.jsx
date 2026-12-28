import { useEffect, useMemo, useRef, useState } from 'react'
import CollectionPanel from './CollectionPanel.jsx'
import ServiceSwitch from './ServiceSwitch.jsx'
import { minutesOf } from '../../lib/serviceChange.js'
import { stableRequestId } from './collectionView.js'
import { groupPaymentBookings } from './manualPaymentBookingOptions.js'
import { canConfirmStartedSession } from '../../../lib/rdvSessionConfirmation.js'

function authHeader(session) {
  return session ? { Authorization: `Bearer ${session.access_token}` } : {}
}

function localDateTimeValue(date = new Date()) {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toIso(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

function money(cents) {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(cents || 0) / 100)
}

const PAYMENT_METHODS = [
  ['cash', 'Espèces'],
  ['check', 'Chèque'],
  ['card', 'Carte'],
  ['transfer', 'Virement'],
  ['other', 'Autre'],
]

// Raccourcis téléphone : le « #… » reste dans l'adresse tant que la fenêtre est
// ouverte (l'iPhone l'enregistre ainsi sur l'écran d'accueil) et n'est retiré
// qu'à la fermeture.
function clearShortcutHash(hash) {
  if (typeof window !== 'undefined' && window.location.hash === hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
}

export default function ManualPaymentModal({ practitionerId, session, services = [], initialBookingId = null, onClose, onSaved }) {
  const closeModal = () => { clearShortcutHash('#encaisser'); onClose?.() }
  // Fermeture ordinaire : la page « Aujourd'hui », si l'on en vient, se rouvre.
  const leave = () => { closeModal(); window.dispatchEvent(new CustomEvent('mediumia:payment-closed')) }
  const [mode, setMode] = useState('booking')
  // Ouverture directe sur un rendez-vous précis, sinon liste unifiée (ticket 347).
  const listing = mode === 'booking' && !initialBookingId
  const requestRef = useRef(null)
  const [bookingId, setBookingId] = useState(initialBookingId || '')
  const [serviceId, setServiceId] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [cheque, setCheque] = useState({ number: '', bank: '', drawer: '', deposit_planned_on: '' })
  const setChequeField = field => e => setCheque(c => ({ ...c, [field]: e.target.value }))
  const [occurredAt, setOccurredAt] = useState(() => localDateTimeValue())
  const [appointmentAt, setAppointmentAt] = useState('')
  const [note, setNote] = useState('')
  const [context, setContext] = useState(null)
  const [bookingOptions, setBookingOptions] = useState(null)
  const [loadingContext, setLoadingContext] = useState(false)
  const [saving, setSaving] = useState(false)
  const [paidBookingId, setPaidBookingId] = useState(null)
  const [confirmationOnly, setConfirmationOnly] = useState(false)
  const [savingOutcome, setSavingOutcome] = useState(false)
  const [outcomeError, setOutcomeError] = useState(null)
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState(null)

  const selectedService = useMemo(() => services.find(service => service.id === serviceId) || null, [services, serviceId])
  const bookingGroups = useMemo(() => groupPaymentBookings(bookingOptions?.bookings), [bookingOptions])
  const settledBooking = mode === 'booking' && context?.id === bookingId && Number(context.remaining_cents) <= 0
  const canConfirmSettled = settledBooking && canConfirmStartedSession(context)

  useEffect(() => {
    if (mode !== 'booking' || listing || !practitionerId || !session) return
    const controller = new AbortController()
    setBookingOptions(null)
    const params = new URLSearchParams({ action: 'collection-bookings', practitioner_id: practitionerId })
    fetch(`/api/rdv-admin?${params}`, { headers: authHeader(session), cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('collection_bookings_unavailable')
        const { bookings } = await response.json()
        if (!Array.isArray(bookings)) throw new Error('collection_bookings_unavailable')
        if (!controller.signal.aborted) setBookingOptions({ bookings })
      })
      .catch(() => {
        if (!controller.signal.aborted) setBookingOptions({ error: true })
      })
    return () => controller.abort()
  }, [mode, listing, practitionerId, session])

  useEffect(() => {
    if (mode !== 'booking' || !bookingId || !practitionerId || !session) {
      setContext(null)
      return
    }
    let cancelled = false
    setLoadingContext(true)
    setError(null)
    const params = new URLSearchParams({ action: 'finance', practitioner_id: practitionerId, booking_id: bookingId })
    fetch(`/api/rdv-admin?${params.toString()}`, { headers: authHeader(session) })
      .then(async response => {
        const body = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(body.error || 'booking_context_unavailable')
        return body
      })
      .then(body => {
        if (cancelled) return
        setContext(body.booking || null)
        if (body.booking) {
          setAmount((Number(body.booking.remaining_cents || 0) / 100).toFixed(2))
        }
        setLoadingContext(false)
      })
      .catch(err => {
        if (cancelled) return
        setError(err.message || 'booking_context_unavailable')
        setLoadingContext(false)
      })
    return () => { cancelled = true }
  }, [mode, bookingId, practitionerId, session])

  useEffect(() => {
    if (mode === 'booking') return
    if (!selectedService) return
    if (selectedService.price_cents != null) setAmount((Number(selectedService.price_cents) / 100).toFixed(2))
  }, [mode, selectedService])

  // Retour à la liste, au même endroit, pour encaisser le suivant.
  function backToList(text, append = false) {
    setPaidBookingId(null)
    setNotice(text ? { text, append } : null)
  }

  function resetExternalFields(nextMode) {
    setMode(nextMode)
    setNotice(null)
    setBookingId('')
    setContext(null)
    setError(null)
    if (nextMode !== 'booking' && services.length && !serviceId) setServiceId(services[0].id)
  }

  async function submit(event) {
    event.preventDefault()
    setError(null)
    if (mode === 'booking' && (!context || context.id !== bookingId || loadingContext)) {
      setError('Sélectionnez un rendez-vous et attendez son chargement.')
      return
    }
    if (settledBooking) return
    const grossCents = Math.round(Number(String(amount).replace(',', '.')) * 100)
    const occurredIso = toIso(occurredAt)
    if (!Number.isInteger(grossCents) || grossCents <= 0) {
      setError('Indique un montant encaissé valide.')
      return
    }
    if (!occurredIso) {
      setError("Indique la date réelle de l'encaissement.")
      return
    }
    if (mode === 'booking' && !bookingId) {
      setError('Choisis le rendez-vous à encaisser.')
      return
    }
    if (mode !== 'booking' && !serviceId) {
      setError('Choisis la prestation concernée.')
      return
    }

    setSaving(true)
    try {
      const payload = {
        practitioner_id: practitionerId,
        booking_id: mode === 'booking' ? bookingId : undefined,
        source: mode === 'reservio' ? 'reservio' : mode === 'manual' ? 'manual' : undefined,
        service_id: mode === 'booking' ? undefined : serviceId,
        customer_name: mode === 'booking' ? undefined : customerName.trim(),
        customer_email: mode === 'booking' ? undefined : customerEmail.trim(),
        gross_cents: grossCents,
        payment_method: paymentMethod,
        ...(paymentMethod === 'check' ? { cheque } : {}),
        occurred_at: occurredIso,
        appointment_starts_at: mode === 'booking' ? undefined : toIso(appointmentAt),
        note: note.trim(),
      }
      // Reprise réseau : même saisie, même identifiant, donc jamais deux recettes.
      payload.client_request_id = stableRequestId(requestRef, JSON.stringify(payload))
      const response = await fetch('/api/rdv-admin?action=finance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader(session) },
        body: JSON.stringify(payload),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok) {
        const labels = {
          preview_manual_write_disabled: "La Preview est volontairement en lecture seule pour éviter d'écrire dans la vraie comptabilité.",
          montant_superieur_au_solde: `Le montant dépasse le solde restant${body.remaining_cents != null ? ` (${money(body.remaining_cents)})` : ''}.`,
          booking_deja_regle: 'Ce rendez-vous est déjà entièrement réglé.',
          booking_non_confirmed: "Ce rendez-vous n'est plus confirmé.",
        }
        throw new Error(labels[body.error] || body.error || 'encaissement_impossible')
      }
      window.dispatchEvent(new CustomEvent('mediumia:finance-saved'))
      if (body.cheque_tracking === 'failed') window.alert('Le règlement est bien enregistré, mais le suivi du chèque n’a pas pu être créé. Il apparaît dans « Chèques à remettre en banque » → « Chèques sans suivi » pour être rattrapé.')
      const canConfirmSession = mode === 'booking' && context?.id === bookingId && canConfirmStartedSession(context)
      onSaved?.(body)
      if (canConfirmSession) { setConfirmationOnly(false); setPaidBookingId(bookingId) }
      else if (mode !== 'booking' && !initialBookingId) {
        setCustomerName(''); setCustomerEmail(''); setAmount(''); setAppointmentAt(''); setNote('')
        setCheque({ number: '', bank: '', drawer: '', deposit_planned_on: '' })
        requestRef.current = null
        resetExternalFields('booking')
        backToList(`${money(grossCents)} enregistrés${customerName.trim() ? ` pour ${customerName.trim()}` : ''}.`)
      } else leave()
    } catch (err) {
      setError(err.message || 'encaissement_impossible')
    } finally {
      setSaving(false)
    }
  }

  async function confirmCompletedSession() {
    if (!paidBookingId || savingOutcome) return
    setSavingOutcome(true)
    setOutcomeError(null)
    try {
      const params = new URLSearchParams({ action: 'finance', practitioner_id: practitionerId, booking_id: paidBookingId })
      const read = await fetch(`/api/rdv-admin?${params}`, { headers: authHeader(session), cache: 'no-store' })
      if (!read.ok) throw new Error('lecture impossible')
      const { booking } = await read.json()
      if (booking?.id !== paidBookingId || booking.source !== 'mediumia' || booking.status !== 'confirmed' || !Number.isFinite(Date.parse(booking.starts_at)) || Date.parse(booking.starts_at) > Date.now()) throw new Error('rendez-vous modifié')
      if (booking.session_outcome !== 'completed') {
        if (booking.session_outcome !== 'pending' || !Number.isFinite(Date.parse(booking.updated_at))) throw new Error('statut modifié')
        const result = await fetch('/api/rdv-admin?action=agenda', {
          method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader(session) },
          body: JSON.stringify({ op: 'session_outcome', booking_id: paidBookingId, outcome: 'completed', expected_updated_at: booking.updated_at }),
        })
        const body = await result.json().catch(() => ({}))
        if (!result.ok || !body.ok || body.outcome !== 'completed') throw new Error('confirmation impossible')
      }
      window.dispatchEvent(new CustomEvent('mediumia:finance-saved'))
      if (listing) backToList('Séance confirmée.', !confirmationOnly)
      else leave()
    } catch {
      setOutcomeError('Impossible de confirmer la séance : réessayez ou vérifiez dans l’agenda. Aucun nouveau paiement ne doit être saisi.')
    } finally { setSavingOutcome(false) }
  }

  const confirmation = paidBookingId && (
    <div data-gestion="v1" className="fixed inset-0 z-[70] flex items-center justify-center bg-deep/55 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="rdv-confirm-after-payment" className="w-full max-w-md rounded-2xl border border-gold/25 bg-cream p-6 shadow-2xl">
        <p className="text-sm font-bold text-emerald-800">{confirmationOnly ? '✓ Rendez-vous déjà réglé' : '✓ Encaissement enregistré'}</p>
        <h3 id="rdv-confirm-after-payment" className="mt-3 font-georgia text-xl text-deep">La séance a-t-elle eu lieu ?</h3>
        <p className="mt-2 text-sm leading-relaxed text-mist">Si oui, confirmez-la. Une demande d’avis pourra partir automatiquement pour une séance terminée depuis 12 heures à 4 jours. Aucun nouveau paiement ne sera enregistré.</p>
        {outcomeError && <p role="alert" className="mt-3 text-sm text-red-800">{outcomeError}</p>}
        <div className="mt-5 grid gap-2">
          <button type="button" disabled={savingOutcome} onClick={confirmCompletedSession} className="min-h-[44px] rounded-xl bg-deep px-4 py-3 font-georgia text-gold disabled:opacity-50">{savingOutcome ? 'Confirmation…' : 'Oui, séance effectuée'}</button>
          <button type="button" disabled={savingOutcome} onClick={() => { if (listing) backToList(null); else leave() }} className="min-h-[44px] rounded-xl border border-gold/35 px-4 py-3 text-sm text-deep">Pas maintenant</button>
        </div>
      </section>
    </div>
  )
  if (confirmation && !listing) return confirmation

  return (<>
    <div data-gestion="v1" className="fixed inset-0 z-[70] flex items-end justify-center overflow-x-hidden bg-deep/55 px-2 pt-6 sm:items-center sm:px-4 sm:py-6">
      <div className="w-full min-w-0 max-w-2xl max-h-[92dvh] overflow-y-auto overflow-x-hidden rounded-t-2xl border border-gold/25 bg-cream p-4 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-georgia text-[10px] uppercase tracking-[0.18em] text-gold">Comptabilité</p>
            <h3 className="mt-1 font-georgia text-xl font-medium text-deep">{listing ? 'Rendez-vous à encaisser' : 'Ajouter un encaissement'}</h3>
            {!listing && <p className="mt-1 font-georgia text-xs leading-relaxed text-mist">{mode === 'booking' ? 'Règlement de ce rendez-vous.' : 'Pour un règlement sans rendez-vous dans la liste.'}</p>}
            <button
              type="button"
              onClick={() => { closeModal(); window.dispatchEvent(new CustomEvent('mediumia:payment-closed', { detail: { stay: true } })); window.dispatchEvent(new CustomEvent('mediumia:slot-offer')) }}
              className="mt-2 font-georgia text-xs font-semibold text-deep underline decoration-gold/50 underline-offset-4"
            >
              Proposer un créneau d’urgence (lien + acompte) →
            </button>
          </div>
          <button type="button" aria-label="Fermer" onClick={leave} className="text-mist hover:text-deep">✕</button>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl border border-gold/20 bg-white/50 p-1.5">
          {[
            ['booking', 'Rendez-vous'],
            ['reservio', 'Reservio'],
            ['manual', 'Autre'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => resetExternalFields(value)}
              className={`rounded-lg px-1 py-2.5 font-georgia text-xs transition-colors sm:px-3 sm:py-2 ${mode === value ? 'bg-deep text-gold' : 'text-mist hover:bg-gold/10 hover:text-deep'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {listing ? <div className="mt-5"><CollectionPanel practitionerId={practitionerId} session={session} notice={notice} onSaved={onSaved} onConfirmSession={(id, settled) => { setConfirmationOnly(settled); setOutcomeError(null); setPaidBookingId(id) }} /></div> : <form onSubmit={submit} className="mt-5 space-y-4">
          {mode === 'booking' ? (
            <div>
              <label className="mb-1.5 block font-georgia text-xs text-mist">Rendez-vous</label>
              <select value={bookingId} onChange={e => setBookingId(e.target.value)} required className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm text-deep focus:outline-none focus:border-gold/60">
                <option value="">Choisir un rendez-vous…</option>
                {bookingId && !bookingOptions?.bookings?.some(booking => booking.id === bookingId) && (
                  <option value={bookingId}>{context?.customer_name || 'Rendez-vous sélectionné'}</option>
                )}
                {bookingGroups.recent.length > 0 && (
                  <optgroup label="Rendez-vous déjà passés · plus récents en premier">
                    {bookingGroups.recent.map(booking => (
                      <option key={booking.id} value={booking.id}>
                        {booking.customer_first_name} {booking.customer_last_name} — {new Date(booking.starts_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}{booking.confirmation_only ? ' · Réglé, séance à confirmer' : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {bookingGroups.upcoming.length > 0 && (
                  <optgroup label="Rendez-vous à venir">
                    {bookingGroups.upcoming.map(booking => (
                      <option key={booking.id} value={booking.id}>
                        {booking.customer_first_name} {booking.customer_last_name} — {new Date(booking.starts_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', hour: '2-digit' })}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {bookingOptions === null && <p role="status" className="mt-2 font-georgia text-xs text-mist">Chargement des rendez-vous…</p>}
              {bookingOptions?.error && <p role="alert" className="mt-2 font-georgia text-xs text-red-800">Liste indisponible. Ferme et rouvre la caisse pour réessayer.</p>}
              {bookingOptions?.bookings?.length === 0 && <p className="mt-2 font-georgia text-xs text-mist">Aucun rendez-vous à encaisser ou séance réglée à confirmer.</p>}
              <p className="mt-2 font-georgia text-xs text-mist">Choisis la séance : encaissement du solde ou confirmation d’une séance déjà réglée. Vérifie que le règlement a bien été reçu avant de le saisir.</p>
              {loadingContext && <p className="mt-2 font-georgia text-xs text-mist">Calcul du solde restant…</p>}
              {context && (
                <div className="mt-3 rounded-xl border border-gold/20 bg-gold/[.06] px-4 py-3">
                  <p className="font-georgia text-xs font-semibold text-deep">{context.customer_name} · {context.service_title}</p>
                  <p className="mt-1 font-georgia text-xs text-mist">Prix : {money(context.total_cents)} · déjà encaissé : {money(context.paid_cents)} · <strong className="text-deep">reste : {money(context.remaining_cents)}</strong></p>
                  <ServiceSwitch key={context.id} bookingId={context.id} updatedAt={context.updated_at} origin={context.source} current={context.service_id} minutes={minutesOf(context.starts_at, context.ends_at)} paidCents={context.paid_cents} services={services} session={session}
                    onChanged={({ total, remaining, over, ...service }) => { setContext({ ...context, ...service, total_cents: total, remaining_cents: remaining }); setAmount((remaining / 100).toFixed(2)) }} />
                </div>
              )}
            </div>
          ) : (
            <>
              <div>
                <label className="mb-1.5 block font-georgia text-xs text-mist">Prestation</label>
                <select value={serviceId} onChange={e => setServiceId(e.target.value)} required className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm text-deep focus:outline-none focus:border-gold/60">
                  <option value="">Choisir une prestation…</option>
                  {services.map(service => <option key={service.id} value={service.id}>{service.title}</option>)}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block font-georgia text-xs text-mist">Client</label>
                  <input value={customerName} onChange={e => setCustomerName(e.target.value)} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" placeholder="Prénom Nom" />
                </div>
                <div>
                  <label className="mb-1.5 block font-georgia text-xs text-mist">E-mail <span className="opacity-60">optionnel</span></label>
                  <input type="email" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" placeholder="client@email.fr" />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block font-georgia text-xs text-mist">Date du rendez-vous <span className="opacity-60">optionnelle</span></label>
                <input type="datetime-local" value={appointmentAt} onChange={e => setAppointmentAt(e.target.value)} className="block w-full min-w-0 max-w-full appearance-none rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" />
              </div>
            </>
          )}

          {settledBooking ? (
            <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Rendez-vous déjà réglé. {canConfirmSettled ? 'Confirme la séance sans enregistrer un nouveau paiement.' : 'La confirmation reste disponible après le début du rendez-vous, si la séance a bien eu lieu.'}</p>
          ) : <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block font-georgia text-xs text-mist">Montant encaissé (€)</label>
              <input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} required className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" placeholder="50.00" />
            </div>
            <div>
              <label className="mb-1.5 block font-georgia text-xs text-mist">Règlement</label>
              <select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60">
                {PAYMENT_METHODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block font-georgia text-xs text-mist">Date d'encaissement</label>
              <input type="datetime-local" value={occurredAt} onChange={e => setOccurredAt(e.target.value)} required className="block w-full min-w-0 max-w-full appearance-none rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" />
            </div>
          </div>

          {paymentMethod === 'check' && <div className="grid gap-3 rounded-xl border border-gold/25 bg-cream/60 p-3 sm:grid-cols-2" aria-label="Suivi du chèque">
            <p className="sm:col-span-2 font-georgia text-xs text-mist">Suivi du chèque : il apparaîtra dans « Chèques à remettre en banque » jusqu'à sa remise.</p>
            <div><label className="mb-1.5 block font-georgia text-xs text-mist">Remise en banque prévue le <span className="opacity-60">optionnel</span></label>
              <input type="date" value={cheque.deposit_planned_on} onChange={setChequeField('deposit_planned_on')} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" /></div>
            <div><label className="mb-1.5 block font-georgia text-xs text-mist">N° de chèque <span className="opacity-60">optionnel</span></label>
              <input maxLength={40} value={cheque.number} onChange={setChequeField('number')} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" /></div>
            <div><label className="mb-1.5 block font-georgia text-xs text-mist">Banque <span className="opacity-60">optionnel</span></label>
              <input maxLength={80} value={cheque.bank} onChange={setChequeField('bank')} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" /></div>
            <div><label className="mb-1.5 block font-georgia text-xs text-mist">Émetteur <span className="opacity-60">si différent du client</span></label>
              <input maxLength={120} value={cheque.drawer} onChange={setChequeField('drawer')} className="w-full rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" /></div>
          </div>}

          <div>
            <label className="mb-1.5 block font-georgia text-xs text-mist">Note <span className="opacity-60">optionnelle</span></label>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} className="w-full resize-none rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base sm:text-sm focus:outline-none focus:border-gold/60" placeholder="Ex. règlement du solde en espèces" />
          </div>

          </>}
          {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-xs text-red-800">{error}</div>}

          <div className="flex gap-3 pt-1">
            {settledBooking ? <button type="button" disabled={!canConfirmSettled || saving || loadingContext} onClick={() => { setConfirmationOnly(true); setOutcomeError(null); setPaidBookingId(bookingId) }} className="flex-1 rounded-xl bg-deep px-4 py-3 font-georgia text-sm text-gold disabled:opacity-50">Confirmer la séance</button> : <button type="submit" disabled={saving || loadingContext || (mode === 'booking' && context?.id !== bookingId)} className="flex-1 rounded-xl bg-deep px-4 py-3 font-georgia text-sm text-gold hover:bg-deep/90 disabled:opacity-50">
              {saving ? 'Enregistrement…' : 'Enregistrer l’encaissement'}
            </button>}
            <button type="button" onClick={leave} className="rounded-xl border border-gold/25 px-5 py-3 font-georgia text-sm text-mist hover:text-deep">Annuler</button>
          </div>
        </form>}
      </div>
    </div>
    {confirmation}
  </>)
}
