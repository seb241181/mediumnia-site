import { titreSansTiret } from '../../lib/titreSansTiret.js'
import RdvMessageHistory from './RdvMessageHistory.jsx'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { phoneActionHref } from '../../lib/rdvPhoneActions.js'

// Rendez-vous d'urgence : le praticien propose un créneau précis à une
// personne. Le lien personnel mène directement à ce créneau, avec paiement de
// l'acompte comme sur la page publique. Raccourci : mediumia.fr/rdv#proposer

const VALIDITY = [
  [2, '2 heures'],
  [6, '6 heures'],
  [24, '24 heures'],
  [48, '48 heures'],
  [72, '3 jours'],
]

const ERRORS = {
  invalid_offer: 'Choisissez la prestation, le jour et l’heure.',
  service_without_deposit: 'Cette prestation ne se règle pas par acompte en ligne.',
  service_not_bookable: 'Cette prestation ne se réserve pas en ligne.',
  slot_in_past: 'Ce créneau est déjà passé ou commence dans moins de 30 minutes.',
  forbidden: 'Action réservée au praticien.',
  slot_busy: 'Ce créneau est déjà occupé dans votre Google Agenda (un événement dont le titre ne commence pas par « Urgence »).',
  slot_booked: 'Un rendez-vous est déjà pris sur ce créneau.',
  daily_limit_reached: 'Cette journée est déjà complète (maximum de rendez-vous par jour atteint) : le client ne pourrait pas payer. Choisissez un autre jour, ou augmentez le maximum par jour dans les réglages.',
  slot_check_failed: 'Impossible de vérifier les rendez-vous de cette journée. Réessayez dans un instant.',
  google_calendar_unavailable: 'Google Agenda ne répond pas : impossible de vérifier le créneau. Réessayez dans un instant.',
  offer_payment_in_progress: 'Cette personne est en train de payer avec son lien actuel. Vérifiez votre agenda dans quelques minutes.',
  invalid_contact_phone: 'Ce numéro de téléphone ne semble pas valide.',
  invalid_contact_email: 'Cette adresse e-mail ne semble pas valide.',
  offer_contact_update_failed: 'Impossible d’enregistrer les coordonnées. Réessayez.',
}

const STATUS = { open: 'En attente', used: 'Réservé ✓', cancelled: 'Refusé ou annulé', expired: 'Expiré' }

function todayParis() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
}

function when(iso) {
  return new Date(iso).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
}

export function offerMessage({ firstName, serviceTitle, startsAt, url }) {
  const hello = firstName ? `Bonjour ${firstName},` : 'Bonjour,'
  return `${hello} je vous propose un rendez-vous « ${titreSansTiret(serviceTitle)} » le ${when(startsAt)}. Pour le réserver et régler l’acompte, c’est ici : ${url}\nSébastien · MediumIA`
}

// Raccourcis téléphone : le « #… » reste dans l'adresse tant que la fenêtre est
// ouverte (l'iPhone l'enregistre ainsi sur l'écran d'accueil) et n'est retiré
// qu'à la fermeture.
function clearShortcutHash(hash) {
  if (typeof window !== 'undefined' && window.location.hash === hash) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }
}

export default function SlotOfferModal({ practitionerId, session, onClose, prefill = null }) {
  const closeModal = () => { clearShortcutHash('#proposer'); onClose?.() }
  const [services, setServices] = useState([])
  const [offers, setOffers] = useState([])
  const [serviceId, setServiceId] = useState('')
  const [date, setDate] = useState(todayParis())
  const [time, setTime] = useState('')
  const [firstName, setFirstName] = useState(prefill?.firstName || '')
  const [newPhone, setNewPhone] = useState(prefill?.phone || '')
  const [newEmail, setNewEmail] = useState(prefill?.email || '')
  const [expandedOfferId, setExpandedOfferId] = useState(null)
  const [contactDraft, setContactDraft] = useState({ customer_phone: '', customer_email: '' })
  const [contactError, setContactError] = useState('')
  const [savingContact, setSavingContact] = useState(false)
  const [contactSaved, setContactSaved] = useState(false)
  const [validity, setValidity] = useState(24)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState(null)
  const [copied, setCopied] = useState(false)

  const headers = useMemo(() => ({ Authorization: `Bearer ${session?.access_token}` }), [session?.access_token])

  const loadOffers = useCallback(async () => {
    const res = await fetch(`/api/rdv-admin?action=slot-offers&practitioner_id=${encodeURIComponent(practitionerId)}`, { headers, cache: 'no-store' })
    const body = await res.json().catch(() => ({}))
    if (res.ok) setOffers(body.offers || [])
  }, [headers, practitionerId])

  useEffect(() => {
    fetch(`/api/rdv-admin?action=services&practitioner_id=${encodeURIComponent(practitionerId)}`, { headers, cache: 'no-store' })
      .then(r => r.json())
      .then(body => {
        const list = (body.services || []).filter(s => s.is_active !== false && s.booking_mode === 'instant'
          && s.reservation_payment_kind === 'arrhes' && Number(s.reservation_payment_cents) > 0)
        setServices(list)
        if (list.length === 1) setServiceId(list[0].id)
        else if (list.some(s => s.id === prefill?.serviceId)) setServiceId(prefill.serviceId)
      })
      .catch(() => {})
    loadOffers().catch(() => {})
  }, [headers, practitionerId, loadOffers, prefill?.serviceId])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/rdv-admin?action=slot-offers', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'create', practitioner_id: practitionerId, service_id: serviceId, date, time, customer_first_name: firstName.trim(), customer_phone: newPhone.trim(), customer_email: newEmail.trim(), validity_hours: validity }),
      })
      const body = await res.json().catch(() => ({}))
      if (body.error === 'slot_already_offered') {
        setError(`Ce créneau est déjà proposé${body.offered_to ? ` à ${body.offered_to}` : ' à une autre personne'} (${when(body.starts_at)}). Tant que cette personne n’a pas dit non, il ne peut pas être proposé à quelqu’un d’autre. Si elle refuse, touchez « A dit non » dans les liens récents.`)
        loadOffers().catch(() => {})
        return
      }
      if (!res.ok) throw new Error(body.error || 'offer_create_failed')
      setCreated(body)
      setCopied(false)
      loadOffers().catch(() => {})
    } catch (e) {
      setError(ERRORS[e.message] || 'Le lien n’a pas pu être créé. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  async function cancel(offer) {
    if (!window.confirm(`Noter que ${offer.customer_first_name || 'la personne'} a dit non ? Son lien ne marchera plus et la place redeviendra libre.`)) return
    const res = await fetch('/api/rdv-admin?action=slot-offers', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'cancel', practitioner_id: practitionerId, id: offer.id }),
    }).catch(() => null)
    const body = res ? await res.json().catch(() => ({})) : {}
    if (body.error === 'offer_payment_in_progress') window.alert('La personne est en train de payer : le lien ne peut plus être annulé. Vérifiez votre agenda dans quelques minutes.')
    loadOffers().catch(() => {})
  }

  function toggleOffer(offer) {
    setExpandedOfferId(current => current === offer.id ? null : offer.id)
    setContactDraft({ customer_phone: offer.customer_phone || '', customer_email: offer.customer_email || '' })
    setContactError('')
    setContactSaved(false)
  }

  async function saveOfferContact(offer) {
    if (savingContact) return
    setSavingContact(true)
    setContactError('')
    setContactSaved(false)
    try {
      const res = await fetch('/api/rdv-admin?action=slot-offers', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          op: 'contact', practitioner_id: practitionerId, id: offer.id,
          customer_phone: contactDraft.customer_phone, customer_email: contactDraft.customer_email,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || 'offer_contact_update_failed')
      setOffers(current => current.map(o => o.id === offer.id ? { ...o, ...body.offer } : o))
      setContactSaved(true)
    } catch (e) {
      setContactError(ERRORS[e.message] || 'Impossible de sauvegarder les coordonnées.')
    } finally {
      setSavingContact(false)
    }
  }

  const message = created ? offerMessage({
    firstName: created.offer.customer_first_name,
    serviceTitle: created.offer.service_title,
    startsAt: created.offer.starts_at,
    url: created.url,
  }) : ''

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const titleOf = (id) => services.find(s => s.id === id)?.title || 'Prestation'
  const createdSms = created?.offer?.customer_phone ? phoneActionHref(created.offer.customer_phone, 'sms') : null
  const createdEmail = created?.offer?.customer_email || ''
  const field = 'w-full min-w-0 rounded-xl border border-gold/25 bg-white/80 px-3 py-2.5 font-georgia text-base text-deep focus:border-gold/60 focus:outline-none '
  const action = 'flex min-h-11 items-center justify-center rounded-xl px-4 py-2.5 font-georgia text-base font-semibold'

  return (
    <div data-gestion="v1" className="fixed inset-0 z-[70] flex items-end justify-center overflow-x-hidden bg-deep/55 px-2 pt-6 sm:items-center sm:px-4 sm:py-6">
      <div className="w-full min-w-0 max-w-xl max-h-[92dvh] overflow-y-auto rounded-t-2xl border border-gold/25 bg-cream p-4 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-georgia text-base uppercase tracking-[0.18em] text-gold">Rendez-vous d’urgence</p>
            <h3 className="mt-1 font-georgia text-xl font-medium text-deep">Proposer un créneau</h3>
            <p className="mt-1 font-georgia text-base leading-relaxed text-deep">La personne reçoit un lien personnel : elle réserve ce créneau et règle l’acompte en ligne. Vos événements Google Agenda dont le titre commence par « Urgence » ne bloquent pas ce lien ; tout autre événement, si. La place lui est gardée tant que vous n’avez pas noté « A dit non ».</p>
          </div>
          <button type="button" onClick={closeModal} className="text-deep hover:text-deep" aria-label="Fermer">✕</button>
        </div>

        {created ? (
          <div className="mt-5 space-y-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
              <p className="font-georgia text-base font-semibold text-deep">Lien prêt ✓</p>
              <p className="mt-1 font-georgia text-base text-deep">{created.offer.service_title} · {when(created.offer.starts_at)} · valable jusqu’au {when(created.offer.expires_at)}</p>
            </div>
            <p className="whitespace-pre-line break-words rounded-xl border border-gold/20 bg-white/80 px-4 py-3 font-georgia text-base text-deep">{message}</p>
            <div className="grid grid-cols-2 gap-2">
              <a href={`${createdSms || 'sms:'}?&body=${encodeURIComponent(message)}`} className={`${action} bg-deep text-gold`}>SMS</a>
              <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className={`${action} bg-deep text-gold`}>WhatsApp</a>
              <a href={`mailto:${createdEmail}?subject=${encodeURIComponent('Votre rendez-vous avec Sébastien')}&body=${encodeURIComponent(message)}`} className={`${action} border border-gold/35 text-deep`}>E-mail</a>
              <button type="button" onClick={copy} className={`${action} border border-gold/35 text-deep`}>{copied ? 'Copié ✓' : 'Copier le message'}</button>
            </div>
            <button type="button" onClick={() => { setCreated(null); setTime(''); setFirstName(''); setNewPhone(''); setNewEmail('') }} className="w-full pt-1 font-georgia text-base text-deep underline decoration-gold/40 underline-offset-4">Proposer un autre créneau</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block font-georgia text-base text-deep" htmlFor="offer-service">Prestation</label>
              <select id="offer-service" value={serviceId} onChange={e => setServiceId(e.target.value)} required className={field}>
                <option value="">Choisir une prestation…</option>
                {services.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="mb-1.5 block font-georgia text-base text-deep" htmlFor="offer-date">Jour</label>
                <input id="offer-date" type="date" value={date} min={todayParis()} onChange={e => setDate(e.target.value)} required className={`${field} block max-w-full appearance-none`} />
              </div>
              <div className="min-w-0">
                <label className="mb-1.5 block font-georgia text-base text-deep" htmlFor="offer-time">Heure</label>
                <input id="offer-time" type="time" step="300" value={time} onChange={e => setTime(e.target.value)} required className={`${field} block max-w-full appearance-none`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="mb-1.5 block font-georgia text-base text-deep" htmlFor="offer-name">Prénom <span className="opacity-60">optionnel</span></label>
                <input id="offer-name" value={firstName} maxLength={80} onChange={e => setFirstName(e.target.value)} placeholder="Marie" className={field} />
              </div>
              <div className="min-w-0">
                <label className="mb-1.5 block font-georgia text-base text-deep" htmlFor="offer-validity">Lien valable</label>
                <select id="offer-validity" value={validity} onChange={e => setValidity(Number(e.target.value))} className={field}>
                  {VALIDITY.map(([hours, label]) => <option key={hours} value={hours}>{label}</option>)}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="offer-phone" className="mb-1.5 block font-georgia text-base text-deep">Téléphone <span className="opacity-60">optionnel</span></label>
                <input id="offer-phone" type="tel" autoComplete="tel" value={newPhone} onChange={e => setNewPhone(e.target.value)}
                  placeholder="06 00 00 00 00" maxLength={32} className={field} />
              </div>
              <div className="min-w-0">
                <label htmlFor="offer-email" className="mb-1.5 block font-georgia text-base text-deep">E-mail <span className="opacity-60">optionnel</span></label>
                <input id="offer-email" type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)}
                  placeholder="client@exemple.fr" maxLength={254} className={field} />
              </div>
            </div>
            <p className="font-georgia text-base text-deep">Ces coordonnées servent à retrouver et relancer la personne depuis ce lien. Aucun SMS ni e-mail n’est envoyé automatiquement.</p>
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 font-georgia text-base text-red-800">{error}</p>}
            <button type="submit" disabled={busy} className="w-full rounded-xl bg-deep px-4 py-3 font-georgia text-base font-bold text-gold disabled:opacity-50">
              {busy ? 'Création du lien…' : 'Créer le lien personnel'}
            </button>
          </form>
        )}

        {offers.length > 0 && (
          <div className="mt-6 border-t border-gold/15 pt-4">
            <p className="font-georgia text-base uppercase tracking-[0.16em] text-deep">Liens récents</p>
            <ul className="mt-2 divide-y divide-gold/10">
              {offers.map(o => (
                <li key={o.id} className="py-3">
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <button type="button" onClick={() => toggleOffer(o)} aria-expanded={expandedOfferId === o.id}
                      className="min-w-0 flex-1 text-left" aria-label={`Voir les coordonnées de ${o.customer_first_name || 'ce lien'}`}>
                      <p className="font-georgia text-base text-deep [overflow-wrap:anywhere]">{when(o.starts_at)}{o.customer_first_name ? ` · ${o.customer_first_name}` : ''}</p>
                      <p className="font-georgia text-base text-deep">{titleOf(o.service_id)} · {o.blocking && o.status === 'expired' ? 'Sans réponse, place toujours gardée' : STATUS[o.status] || o.status}</p>
                      <p className="mt-1 font-georgia text-base font-semibold text-deep underline underline-offset-2">{expandedOfferId === o.id ? 'Masquer les détails ▲' : 'Coordonnées / Relancer ▼'}</p>
                    </button>
                    {o.blocking && (
                      <button type="button" onClick={() => cancel(o)} className="shrink-0 rounded-lg border border-gold/30 px-3 py-1.5 font-georgia text-base text-deep">A dit non</button>
                    )}
                  </div>
                  {expandedOfferId === o.id && (
                    <div className="mt-3 space-y-3 rounded-xl border border-gold/20 bg-white/60 px-3 py-3">
                      <p className="font-georgia text-base text-deep">Lien créé le {when(o.created_at)} · valable jusqu’au {when(o.expires_at)}.</p>
                      {o.customer_phone
                        ? <div className="flex flex-wrap items-center gap-3 font-georgia text-base">
                            <span className="text-deep">Téléphone : {o.customer_phone}</span>
                            <a className="font-semibold text-deep underline underline-offset-2" href={phoneActionHref(o.customer_phone, 'sms') || undefined}>Messages</a>
                            <a className="text-deep underline underline-offset-2" href={phoneActionHref(o.customer_phone, 'tel') || undefined}>Appeler</a>
                          </div>
                        : <p className="font-georgia text-base text-amber-800">Aucun numéro enregistré pour ce lien. Les anciens liens ne conservaient que le prénom.</p>}
                      {o.customer_email && <p className="font-georgia text-base text-deep">E-mail : <a href={`mailto:${o.customer_email}`} className="underline underline-offset-2">{o.customer_email}</a></p>}
                      <RdvMessageHistory key={o.id} kind="offer" dossierId={o.id} practitionerId={practitionerId} session={session} phone={o.customer_phone} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="font-georgia text-base text-deep">Téléphone
                          <input type="tel" value={contactDraft.customer_phone} maxLength={32}
                            onChange={e => { setContactDraft(d => ({ ...d, customer_phone: e.target.value })); setContactSaved(false) }}
                            placeholder="Numéro à renseigner" className={`${field} mt-1`} />
                        </label>
                        <label className="font-georgia text-base text-deep">E-mail
                          <input type="email" value={contactDraft.customer_email} maxLength={254}
                            onChange={e => { setContactDraft(d => ({ ...d, customer_email: e.target.value })); setContactSaved(false) }}
                            placeholder="Adresse facultative" className={`${field} mt-1`} />
                        </label>
                      </div>
                      <button type="button" onClick={() => saveOfferContact(o)} disabled={savingContact}
                        className="min-h-11 rounded-xl border border-gold/35 bg-deep px-4 py-2 font-georgia text-base font-semibold text-gold disabled:opacity-40">
                        {savingContact ? 'Enregistrement…' : 'Enregistrer les coordonnées'}
                      </button>
                      {contactSaved && <p role="status" className="font-georgia text-base text-emerald-800">Coordonnées enregistrées.</p>}
                      {contactError && <p role="alert" className="font-georgia text-base text-red-800">{contactError}</p>}
                      {o.status === 'open' && <p className="font-georgia text-base text-deep">Pour renvoyer le lien de réservation, reprends le message original : le lien personnel complet n’est pas conservé dans l’historique pour des raisons de sécurité.</p>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
