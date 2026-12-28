import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import luxonPlugin from '@fullcalendar/luxon3'
import interactionPlugin from '@fullcalendar/interaction'
import frLocale from '@fullcalendar/core/locales/fr'
import { rescheduleErrorMessage } from '../../lib/rdvAgendaMessages.js'
import GoogleEventAttach from './GoogleEventAttach.jsx'
import ManualBookingForm from './ManualBookingForm.jsx'
import './UnifiedAgenda.css'

const phoneDigits = value => String(value || '').replace(/\D/g, '')
const parisDateValue = iso => parisInputValue(iso).slice(0, 10)
const longDate = iso => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' }).format(new Date(iso))

const money = value => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(value / 100)
const statusLabel = { confirmed: 'Confirmé', cancelled: 'Annulé', completed: 'Terminé', pending: 'En attente', no_show: 'Pas venu' }
const outcomeLabel = { pending: 'Non vérifiée', completed: 'Effectuée', to_reschedule: 'À reporter' }
const modalityLabel = { video: 'En visio', 'in-person': 'En présence', phone: 'Par téléphone' }
const modalityShort = { video: 'Visio', 'in-person': 'Cabinet', phone: 'Téléphone' }
function paymentCategory(payment) {
  if (!payment) return 'unknown'
  if (payment.paid_cents > payment.total_cents || payment.paid_cents < 0) return 'review'
  return payment.paid_cents < payment.total_cents ? 'due' : 'settled'
}

function parisInputValue(iso) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const value = type => parts.find(part => part.type === type)?.value || ''
  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`
}

function cancellationDraft(iso) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const value = type => parts.find(part => part.type === type)?.value || ''
  return `Annule le rendez-vous du ${value('day')}/${value('month')}/${value('year')} à ${value('hour')}h${value('minute') === '00' ? '' : value('minute')}`
}

export default function UnifiedAgenda({ practitionerId, session, onOpenLumia }) {
  const [initialView] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 700px)').matches
    ? 'timeGridDay'
    : 'timeGridWeek')
  const [calendarView, setCalendarView] = useState(initialView)
  const [calendarTitle, setCalendarTitle] = useState('')
  const [range, setRange] = useState(null)
  const [snapshot, setSnapshot] = useState({ events: [], sources: {}, loading: true, error: '' })
  const [origin, setOrigin] = useState('all')
  const [status, setStatus] = useState('all')
  const [payment, setPayment] = useState('all')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [contactCopyMessage, setContactCopyMessage] = useState('')
  const detailRef = useRef(null)
  const contactPhone = (selected?.customer_phone || '').replace(/[\s().-]/g, '')
  const validContactPhone = /^\+?\d{6,15}$/.test(contactPhone)
  useEffect(() => {
    setContactCopyMessage('')
    if (selected?.id && window.matchMedia('(max-width: 700px)').matches) detailRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [selected?.id])
  const [newStart, setNewStart] = useState('')
  const [moveIdempotencyKey, setMoveIdempotencyKey] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [actionMessage, setActionMessage] = useState('')
  const [history, setHistory] = useState([])
  const [historyError, setHistoryError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const refreshAgenda = useCallback(() => setRefreshKey(key => key + 1), [])
  const [forcePrompt, setForcePrompt] = useState(null)
  const [nextServiceId, setNextServiceId] = useState('')
  const [serviceMessage, setServiceMessage] = useState('')
  const [phoneQuery, setPhoneQuery] = useState('')
  const [phoneResults, setPhoneResults] = useState(null)
  const [noteState, setNoteState] = useState({ body: '', saved: '', loading: true, saving: false, message: '' })
  const [today] = useState(() => parisDateValue(new Date().toISOString()))
  const [noteOpen, setNoteOpen] = useState(false)
  useEffect(() => {
    window.addEventListener('mediumia:finance-saved', refreshAgenda)
    window.addEventListener('focus', refreshAgenda)
    return () => {
      window.removeEventListener('mediumia:finance-saved', refreshAgenda)
      window.removeEventListener('focus', refreshAgenda)
    }
  }, [refreshAgenda])
  const calendarRef = useRef(null)
  const selectedRef = useRef(null)
  const datesSet = useCallback(info => {
    const next = { from: info.start.toISOString(), to: info.end.toISOString() }
    setRange(previous => previous?.from === next.from && previous?.to === next.to ? previous : next)
    selectedRef.current = null
    setSelected(null)
  }, [])
  const handleDatesSet = useCallback(info => {
    setCalendarView(info.view.type)
    setCalendarTitle(info.view.title)
    datesSet(info)
  }, [datesSet])

  useEffect(() => {
    if (!range || !session?.access_token) return
    const controller = new AbortController()
    const params = new URLSearchParams({ action: 'agenda', practitioner_id: practitionerId, ...range })
    fetch(`/api/rdv-admin?${params}`, {
      headers: { Authorization: `Bearer ${session.access_token}` }, signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('agenda_unavailable')
      const data = await response.json()
      if (!Array.isArray(data.events)) throw new Error('invalid_agenda')
      if (!controller.signal.aborted) {
        setSnapshot({ ...data, loading: false, error: '' })
        const currentSelection = selectedRef.current
        const refreshed = currentSelection ? data.events.find(event => event.id === currentSelection.id) : null
        if (refreshed) {
          selectedRef.current = refreshed
          setSelected(refreshed)
          setNewStart(refreshed.source === 'mediumia' ? parisInputValue(refreshed.start) : '')
          setMoveIdempotencyKey('')
        }
      }
    }).catch(() => {
      if (!controller.signal.aborted) setSnapshot({ events: [], sources: {}, loading: false, error: 'L’agenda est indisponible. Réessayez en changeant de période.' })
    })
    return () => controller.abort()
  }, [practitionerId, range, session?.access_token, refreshKey])

  useEffect(() => {
    if (!selected?.booking_id || !session?.access_token) return
    const controller = new AbortController()
    const params = new URLSearchParams({ action: 'agenda-history', booking_id: selected.booking_id })
    fetch(`/api/rdv-admin?${params}`, { headers: { Authorization: `Bearer ${session.access_token}` }, signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error('history_unavailable')
        if (!controller.signal.aborted) { setHistory(data.history || []); setHistoryError('') }
      })
      .catch(() => { if (!controller.signal.aborted) { setHistory([]); setHistoryError('Historique indisponible.') } })
    return () => controller.abort()
  }, [selected?.booking_id, session?.access_token, refreshKey])

  const noteDate = !range ? today
    : calendarView === 'timeGridDay' ? parisDateValue(range.from)
      : today >= parisDateValue(range.from) && today < parisDateValue(range.to) ? today : parisDateValue(range.from)
  const noteKey = range ? `${practitionerId}:${calendarView === 'timeGridDay' ? parisDateValue(range.from) : ''}:${parisDateValue(range.from)}:${parisDateValue(range.to)}` : ''
  useEffect(() => {
    if (!noteKey || !session?.access_token) return
    const controller = new AbortController()
    const params = new URLSearchParams({ action: 'day-note', practitioner_id: practitionerId, date: noteDate })
    fetch(`/api/rdv-admin?${params}`, { headers: { Authorization: `Bearer ${session.access_token}` }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('note_unavailable')
        const data = await response.json()
        if (!controller.signal.aborted) setNoteState({ body: data.body || '', saved: data.body || '', loading: false, saving: false, message: '' })
      })
      .catch(() => { if (!controller.signal.aborted) setNoteState({ body: '', saved: '', loading: false, saving: false, message: 'Note indisponible.' }) })
    return () => controller.abort()
  }, [noteKey, noteDate, practitionerId, session?.access_token])

  const SERVICE_CHANGE_ERRORS = {
    booking_changed: 'Ce rendez-vous a été modifié entre-temps. Actualisez l’agenda puis réessayez.',
    booking_not_movable: 'Seul un rendez-vous MediumIA confirmé peut changer de prestation.',
    same_service: 'C’est déjà la prestation de ce rendez-vous.',
    service_not_available: 'Cette prestation n’est plus proposée.',
    service_duration_mismatch: 'Cette prestation n’a pas la même durée : le rendez-vous ne peut pas en changer.',
    payment_busy: 'Un paiement PayPal du solde est en cours pour ce rendez-vous. Réessayez une fois le paiement terminé.',
  }

  async function changeService(event) {
    event.preventDefault()
    if (!selected?.booking_id || !nextServiceId || actionBusy || !session?.access_token) return
    const target = (snapshot.services || []).find(service => service.id === nextServiceId)
    if (!target || !window.confirm(`Passer ce rendez-vous en « ${target.title} » (${money(target.price_cents)}) ? Les règlements déjà reçus sont conservés ; le reste à payer sera recalculé. Aucun message ne sera envoyé au client.`)) return
    setActionBusy(true); setServiceMessage('')
    try {
      const response = await fetch('/api/rdv-admin?action=agenda', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ op: 'change_service', booking_id: selected.booking_id, service_id: nextServiceId, expected_updated_at: selected.updated_at }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(SERVICE_CHANGE_ERRORS[data.error] || 'La prestation n’a pas été changée. Actualisez l’agenda puis réessayez.')
      const google = data.google_title === 'updated' ? ' Titre Google Agenda mis à jour.'
        : data.google_title === 'manual' ? ' Le titre Google Agenda a été modifié à la main : corrigez-le dans Google si besoin.'
          : data.google_title === 'failed' || data.google_title === 'not_connected' ? ' Le titre Google Agenda n’a pas pu être mis à jour : corrigez-le dans Google si besoin.' : ''
      setServiceMessage(`Prestation changée : ${data.service_title}, ${money(data.price_cents)}.${google} Prévenez le client si nécessaire.`)
      setNextServiceId('')
      setRefreshKey(value => value + 1)
    } catch (error) {
      setServiceMessage(error.message)
    } finally { setActionBusy(false) }
  }

  function selectAgendaEvent(record) {
    setNextServiceId(''); setServiceMessage('')
    selectedRef.current = record
    setSelected(record)
    setNewStart(record?.source === 'mediumia' ? parisInputValue(record.start) : '')
    setMoveIdempotencyKey('')
    setActionMessage('')
    setHistory([])
    setHistoryError('')
  }

  // Déplacement : depuis le formulaire du détail ou en glissant le rendez-vous
  // dans le calendrier. Si une règle du planning bloque (horaires, journée
  // pleine, événement Google personnel…), le propriétaire peut confirmer
  // « Déplacer quand même ». Jamais par-dessus un autre rendez-vous.
  async function performMove({ record, startLocal, force = false, key = '' }) {
    if (!record?.booking_id || !session?.access_token) return { ok: false }
    const idempotencyKey = key || `agenda.move:${crypto.randomUUID()}`
    setActionBusy(true); setActionMessage(''); setForcePrompt(null)
    try {
      const response = await fetch('/api/rdv-admin?action=agenda', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ op: 'reschedule', booking_id: record.booking_id, expected_updated_at: record.updated_at, starts_at_local: startLocal, idempotency_key: idempotencyKey, ...(force ? { force: true } : {}) }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        if (data.forceable && !force) {
          setForcePrompt({ record, startLocal, reason: data.error || data.reason })
          setActionMessage(rescheduleErrorMessage(data.error || data.reason))
          return { ok: false, forceable: true }
        }
        throw new Error(data.error || 'reschedule_unavailable')
      }
      setMoveIdempotencyKey('')
      setActionMessage((data.google_sync === 'retry' ? 'Rendez-vous déplacé. La synchronisation Google est en attente ; aucune notification client n’a été envoyée.' : data.google_sync === 'review' ? 'Rendez-vous déplacé, mais Google demande une vérification manuelle.' : 'Rendez-vous déplacé et synchronisation enregistrée. Aucun message client n’a été envoyé.') + ' Prévenez le client de la nouvelle heure.')
      setRefreshKey(value => value + 1)
      return { ok: true }
    } catch (error) {
      setActionMessage(rescheduleErrorMessage(error.message))
      return { ok: false }
    } finally { setActionBusy(false) }
  }

  async function moveBooking(event) {
    event.preventDefault()
    if (!selected?.booking_id || actionBusy) return
    if (!window.confirm(`Déplacer ce rendez-vous au ${longDate(new Date(newStart + ':00').toISOString())} ? Aucun message ne sera envoyé au client.`)) return
    const key = moveIdempotencyKey || `agenda.move:${crypto.randomUUID()}`
    setMoveIdempotencyKey(key)
    await performMove({ record: selected, startLocal: newStart, key })
  }

  async function forceMove() {
    if (!forcePrompt || actionBusy) return
    if (!window.confirm('Ce créneau sort de vos règles habituelles. Déplacer quand même ? Aucun message ne sera envoyé au client.')) return
    await performMove({ ...forcePrompt, force: true })
  }

  async function handleEventDrop(info) {
    const record = info.event.extendedProps.record
    if (!record?.booking_id || record.source !== 'mediumia' || record.status !== 'confirmed') { info.revert(); return }
    const startLocal = parisInputValue(info.event.start.toISOString())
    selectAgendaEvent(record)
    setNewStart(startLocal)
    if (!window.confirm(`Déplacer ${record.title} au ${longDate(info.event.start.toISOString())} ? Aucun message ne sera envoyé au client.`)) { info.revert(); return }
    const outcome = await performMove({ record, startLocal })
    if (!outcome.ok) info.revert()
  }

  async function saveDayNote() {
    if (!session?.access_token || noteState.saving) return
    setNoteState(state => ({ ...state, saving: true, message: '' }))
    try {
      const response = await fetch('/api/rdv-admin?action=day-note', {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ practitioner_id: practitionerId, date: noteDate, body: noteState.body }),
      })
      if (!response.ok) throw new Error('note_unavailable')
      const data = await response.json()
      setNoteState({ body: data.body, saved: data.body, saving: false, message: 'Note enregistrée.', loading: false })
    } catch {
      setNoteState(state => ({ ...state, saving: false, message: 'La note n’a pas été enregistrée. Réessayez.' }))
    }
  }

  async function runPhoneSearch(event) {
    event.preventDefault()
    if (!session?.access_token) return
    if (phoneDigits(phoneQuery).length < 6) { setPhoneResults({ error: 'Saisissez au moins 6 chiffres du numéro.' }); return }
    setPhoneResults({ loading: true })
    try {
      const params = new URLSearchParams({ action: 'phone-search', practitioner_id: practitionerId, phone: phoneQuery })
      const response = await fetch(`/api/rdv-admin?${params}`, { headers: { Authorization: `Bearer ${session.access_token}` } })
      if (!response.ok) throw new Error('search_unavailable')
      setPhoneResults(await response.json())
    } catch { setPhoneResults({ error: 'Recherche indisponible. Réessayez.' }) }
  }

  function openBookingDay(booking) {
    const api = calendarRef.current?.getApi()
    if (!api) return
    api.changeView('timeGridDay')
    api.gotoDate(parisDateValue(booking.starts_at))
  }

  async function setSessionOutcome(outcome) {
    if (!selected?.booking_id || !selected.updated_at || !session?.access_token || actionBusy) return
    const prompts = {
      completed: 'Confirmer que cette séance a réellement eu lieu ? Une demande d’avis pourra être envoyée lors du prochain traitement automatique.',
      to_reschedule: 'Marquer cette séance « À reporter » ? Aucun remerciement ne sera envoyé et le paiement sera conservé. Le créneau reste inscrit jusqu’à son déplacement.',
      pending: 'Revenir à « Non vérifiée » ? Aucun nouveau remerciement ne sera autorisé.',
    }
    if (!window.confirm(prompts[outcome])) return
    setActionBusy(true); setActionMessage('')
    try {
      const response = await fetch('/api/rdv-admin?action=agenda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          op: 'session_outcome', booking_id: selected.booking_id,
          expected_updated_at: selected.updated_at, outcome,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const messages = {
          booking_changed: 'Ce rendez-vous a été modifié. Actualisez l’agenda avant de réessayer.',
          appointment_not_finished: 'La séance doit être terminée avant de la marquer effectuée.',
          move_required: 'Déplacez d’abord le rendez-vous reporté à sa nouvelle date.',
          booking_not_markable: 'Seul un rendez-vous MediumIA confirmé peut être traité.',
          migration_pending: 'Le suivi des séances n’est pas encore activé dans MediumIA.',
        }
        throw new Error(messages[data.error] || 'Mise à jour indisponible.')
      }
      const reviewAlreadyProcessed = Boolean(selected.review_request_sent_at)
      const reviewWindowClosed = Date.now() - new Date(selected.end).getTime() > 4 * 86400000
      setActionMessage(outcome === 'completed'
        ? reviewAlreadyProcessed
          ? 'Séance confirmée comme effectuée. Une demande d’avis avait déjà été traitée ; aucun nouvel envoi autorisé.'
          : reviewWindowClosed
            ? 'Séance confirmée comme effectuée. Plus de quatre jours se sont écoulés : aucune demande d’avis tardive ne sera envoyée.'
            : 'Séance confirmée comme effectuée. Le prochain traitement pourra envoyer une demande d’avis.'
        : outcome === 'to_reschedule'
          ? 'Séance à reporter. Aucun remerciement autorisé ; paiement inchangé. Déplacez le rendez-vous une fois la nouvelle date fixée.'
          : 'Séance replacée en attente de vérification. Aucun e-mail envoyé.')
      setRefreshKey(value => value + 1)
    } catch (error) {
      setActionMessage(error.message || 'Mise à jour indisponible.')
    } finally { setActionBusy(false) }
  }

  async function markNoShow() {
    if (!selected?.booking_id || !session?.access_token || actionBusy) return
    if (!window.confirm(
      'Marquer ce rendez-vous comme « Pas venu » ? Les arrhes PayPal réellement encaissées seront conservées si aucun remboursement ni paiement complémentaire n’est en cours. Aucun montant ne sera débité, aucune nouvelle recette ou notification ne sera créée. Ce traitement doit être corrigé manuellement en cas d’erreur.'
    )) return
    setActionBusy(true); setActionMessage('')
    try {
      const response = await fetch('/api/rdv-admin?action=agenda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ op: 'no_show', booking_id: selected.booking_id, practitioner_id: practitionerId }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const messages = {
          appointment_not_finished: 'Le rendez-vous doit être terminé avant de le marquer « Pas venu ».',
          captured_deposit_not_found: 'Aucune capture d’arrhes confirmée : vérifiez le paiement avant de valider.',
          deposit_payment_review_required: 'Arrhes déjà traitées ou paiement incertain : une vérification est nécessaire.',
          deposit_refund_review_required: 'Un remboursement existe pour ce paiement : vérification nécessaire.',
          other_payment_review_required: 'Un autre règlement est enregistré : vérifiez avant de confirmer l’absence.',
          balance_payment_review_required: 'Un paiement PayPal du solde est engagé : vérifiez avant de confirmer l’absence.',
          migration_pending: 'Cette fonction n’est pas encore activée dans MediumIA.',
        }
        throw new Error(messages[data.error] || 'Impossible de marquer cette absence pour le moment.')
      }
      setActionMessage(data.already
        ? 'Cette absence est déjà enregistrée.'
        : `Absence enregistrée. Arrhes conservées : ${money(data.retained_cents)}. Aucun nouveau règlement ni e-mail envoyé.`)
      setRefreshKey(value => value + 1)
    } catch (error) {
      setActionMessage(error.message || 'Modification indisponible.')
    } finally { setActionBusy(false) }
  }

  async function retryGoogleSync() {
    if (!selected?.booking_id || !session?.access_token || actionBusy) return
    setActionBusy(true); setActionMessage('')
    try {
      const response = await fetch('/api/rdv-admin?action=agenda-sync', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ op: 'retry', booking_id: selected.booking_id }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'sync_unavailable')
      setActionMessage(data.status === 'synced' ? 'Google Agenda est synchronisé.' : 'Synchronisation toujours en attente. Réessayez plus tard ou demandez une vérification.')
      setRefreshKey(value => value + 1)
    } catch { setActionMessage('Google Agenda n’a pas encore confirmé la synchronisation.') }
    finally { setActionBusy(false) }
  }

  async function validateBankTransfer(record) {
    if (!record?.bank_request_id || actionBusy || !session?.access_token) return
    if (!window.confirm(`Avez-vous constaté le virement de ${money(record.bank_amount_cents)} sur votre relevé bancaire (référence ${record.bank_reference}) ?`)) return
    setActionBusy(true);setActionMessage('')
    try {
      const response=await fetch('/api/rdv-admin?action=bank-bookings',{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({practitioner_id:practitionerId,request_id:record.bank_request_id,op:'confirm'})})
      const data=await response.json()
      if(!response.ok||!data.ok)throw new Error(data.error||'bank_confirm_failed')
      setActionMessage(data.googleSync==='failed'?'Virement comptabilisé. Synchronisation Google à vérifier.':'Virement comptabilisé et rendez-vous confirmé.')
      refreshAgenda();window.dispatchEvent(new Event('mediumia:finance-saved'))
    } catch {setActionMessage('Validation impossible. Vérifiez le dossier dans Virements bancaires avant de réessayer.')}
    finally {setActionBusy(false)}
  }

  const current = snapshot.start === range?.from && snapshot.end === range?.to
  const events = useMemo(() => (current ? snapshot.events : []).filter(event =>
    (origin === 'all' || event.source === origin) &&
    (status === 'all' || event.status === status) &&
    (payment === 'all' || (event.source === 'bank' ? 'review' : paymentCategory(event.payment)) === payment) &&
    (event.title.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr'))
      || (phoneDigits(search).length >= 4 && phoneDigits(event.customer_phone).includes(phoneDigits(search).replace(/^0/, '')))),
  ).map(event => ({
    id: event.id, title: event.title, start: event.start, end: event.end, allDay: event.allDay,
    editable: event.source === 'mediumia' && event.status === 'confirmed',
    classNames: [event.source === 'google' ? 'agenda-google' : ['offer','bank'].includes(event.source) ? 'agenda-offer' : 'agenda-mediumia', event.status === 'cancelled' ? 'agenda-cancelled' : event.status === 'no_show' ? 'agenda-no-show' : ''],
    extendedProps: { record: event },
  })), [snapshot.events, current, origin, status, payment, search])

  // Le calendrier horaire peut être défilé jusqu'à 08h ; une liste sans
  // filtre horaire montre la totalité de la journée, y compris les RDV soldés.
  const dayRecords = useMemo(() => calendarView === 'timeGridDay'
    ? [...events].sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id))
    : [], [events, calendarView])
  const filtersActive = origin !== 'all' || status !== 'all' || payment !== 'all' || search !== ''
  const resetFilters = () => { setOrigin('all'); setStatus('all'); setPayment('all'); setSearch('') }

  return <section className="unified-agenda" aria-label="Agenda unifié">
    {snapshot.error && <p role="alert">{snapshot.error}</p>}
    {snapshot.sources?.bank==='unavailable'&&<p role="alert">Les virements en attente sont indisponibles. Consultez la rubrique Virements bancaires.</p>}
    {!current && !snapshot.error && <p role="status">Chargement de la période…</p>}
    {snapshot.sources.google && snapshot.sources.google !== 'ready' && <p role="status">{snapshot.sources.google === 'not_connected' ? 'Google Calendar non connecté.' : 'Google Calendar indisponible : événements Google incomplets.'}</p>}
    {snapshot.sources.finance === 'unavailable' && <p role="status">Paiements indisponibles : les montants restent inconnus.</p>}
    <ManualBookingForm practitionerId={practitionerId} session={session} services={snapshot.services || []} onCreated={() => setRefreshKey(value => value + 1)} />
    <div className="agenda-tools">
      <details className="agenda-fold" open={noteOpen} onToggle={event => setNoteOpen(event.currentTarget.open)}>
        <summary className="gestion-fold"><span className="agenda-fold-title">Note du {new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(noteDate + 'T12:00:00Z'))}{!noteOpen && noteState.saved && <small>{noteState.saved}</small>}</span></summary>
      <section className="agenda-day-note" aria-label="Note du jour">
        <p className="agenda-hint">Visible par vous seul.</p>
        <textarea id="agenda-day-note" aria-label="Note du jour" rows={3} maxLength={2000} value={noteState.body} disabled={noteState.loading}
          placeholder="Rappels pour la journée : appeler Mme X, matériel à préparer, absence…"
          onChange={event => setNoteState(state => ({ ...state, body: event.target.value, message: '' }))} />
        <div className="agenda-day-note-actions">
          <button type="button" disabled={noteState.saving || noteState.loading || noteState.body === noteState.saved} onClick={saveDayNote}>{noteState.saving ? 'Enregistrement…' : 'Enregistrer la note'}</button>
          {noteState.message && <span role="status">{noteState.message}</span>}
        </div>
      </section>
      </details>
      <details className="agenda-fold">
        <summary className="gestion-fold"><span className="agenda-fold-title">Rechercher un client par téléphone</span></summary>
      <form className="agenda-phone-search" onSubmit={runPhoneSearch} aria-label="Recherche par téléphone">
        <div>
          <input id="agenda-phone-search" aria-label="Numéro de téléphone du client" type="tel" inputMode="tel" value={phoneQuery} onChange={event => setPhoneQuery(event.target.value)} placeholder="06 12 34 56 78" />
          <button type="submit" disabled={phoneResults?.loading}>{phoneResults?.loading ? 'Recherche…' : 'Rechercher'}</button>
        </div>
        {phoneResults?.error && <p role="alert">{phoneResults.error}</p>}
        {phoneResults?.bookings && <div className="agenda-phone-results" role="status">
          {!phoneResults.bookings.length && !phoneResults.requests.length && <p>Aucun rendez-vous ni demande pour ce numéro.</p>}
          {phoneResults.bookings.length > 0 && <ul>{phoneResults.bookings.map(booking => <li key={booking.id}>
            <button type="button" onClick={() => openBookingDay(booking)}>
              <strong>{longDate(booking.starts_at)}</strong>
              <span>{booking.customer_name || 'Client'}{booking.service_title ? ` · ${booking.service_title}` : ''} · {statusLabel[booking.status] || booking.status}</span>
            </button>
          </li>)}</ul>}
          {phoneResults.requests.length > 0 && <p>{phoneResults.requests.length} demande{phoneResults.requests.length > 1 ? 's' : ''} à ce numéro dans « Demandes » : {phoneResults.requests.map(r => r.customer_name || 'sans nom').join(', ')}.</p>}
        </div>}
      </form>
      </details>
      <details className="agenda-fold">
        <summary className="gestion-fold"><span className="agenda-fold-title">Filtrer l’agenda{filtersActive && <small>Filtres actifs</small>}</span></summary>
    <div className="agenda-filters">
      <label>Origine<select value={origin} onChange={e => setOrigin(e.target.value)}><option value="all">Toutes</option><option value="mediumia">MediumIA</option><option value="google">Google uniquement</option><option value="offer">Créneaux proposés</option><option value="bank">Virements à vérifier</option></select></label>
      <label>Statut<select value={status} onChange={e => setStatus(e.target.value)}><option value="all">Tous</option>{Object.entries(statusLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Paiement<select value={payment} onChange={e => setPayment(e.target.value)}><option value="all">Tous</option><option value="due">Reste à régler</option><option value="settled">Réglé</option><option value="unknown">Inconnu</option><option value="review">À vérifier</option></select></label>
      <label>Client, événement ou téléphone<input type="search" value={search} onChange={e => setSearch(e.target.value)} /></label>
    </div>
      </details>
    </div>
    <div className="agenda-layout">
      <div className="agenda-calendar">
        <div className="agenda-calendar-toolbar" aria-label="Commandes de l’agenda">
          <div className="agenda-calendar-navigation" role="group" aria-label="Navigation des dates">
            <button type="button" aria-label="Période précédente" title="Période précédente" onClick={() => calendarRef.current?.getApi().prev()}>‹</button>
            <button type="button" aria-label="Période suivante" title="Période suivante" onClick={() => calendarRef.current?.getApi().next()}>›</button>
            <button type="button" onClick={() => { resetFilters(); const api = calendarRef.current?.getApi(); api?.changeView('timeGridDay'); api?.today(); refreshAgenda() }}>Aujourd’hui</button>
            <button type="button" onClick={refreshAgenda}>Actualiser</button>
          </div>
          <h3 aria-live="polite">{calendarTitle}</h3>
          <div className="agenda-calendar-views" role="group" aria-label="Vues de l’agenda">
            {[
              ['timeGridDay', 'Jour'], ['timeGridWeek', 'Semaine'], ['dayGridMonth', 'Mois'],
            ].map(([view, label]) => <button key={view} type="button" aria-pressed={calendarView === view} onClick={() => calendarRef.current?.getApi().changeView(view)}>{label}</button>)}
          </div>
        </div>
        {calendarView === 'timeGridDay' && current && !snapshot.error && (
          <section aria-label="Liste complète de la journée" className="mb-4 rounded-xl border border-gold/25 bg-white/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-georgia font-semibold text-deep">Journée complète · {dayRecords.length} événement{dayRecords.length !== 1 ? 's' : ''}</h4>
              {filtersActive && <button type="button" className="min-h-11 rounded-lg border border-gold/40 px-3 text-xs" onClick={resetFilters}>Afficher tous les rendez-vous</button>}
            </div>
            {filtersActive && <p className="text-xs text-mist">Filtres actifs : certains événements sont masqués.</p>}
            {dayRecords.length === 0 && <p className="py-2 text-sm text-mist">Aucun événement visible pour cette journée.</p>}
            <ul className="mt-2 space-y-1">
              {dayRecords.map(event => {
                const record = event.extendedProps.record
                const paymentState = paymentCategory(record.payment)
                const paymentLabel = record.source === 'bank' ? 'Virement à vérifier' : record.source === 'google' ? 'Paiement non associé' : paymentState === 'settled' ? 'Réglé' : paymentState === 'due' ? 'Reste à régler' : 'Paiement à vérifier'
                return <li key={event.id}>
                  <button type="button" className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-gold/15 px-3 py-2 text-left hover:bg-gold/10" onClick={() => selectAgendaEvent(record)}>
                    <strong className="text-sm text-deep">{event.allDay ? 'Journée entière' : parisInputValue(event.start).slice(11) + ' – ' + parisInputValue(event.end).slice(11)}</strong>
                    <span className="min-w-0 flex-1 break-words text-sm text-deep">{event.title}</span>
                    <span className="basis-full text-xs text-mist sm:basis-auto">{record.source === 'offer' ? 'Lien envoyé, en attente de réservation : ne pas reproposer' : <>{statusLabel[record.status] || record.status} · {record.source === 'google' ? 'Google' : 'MediumIA'}{record.status === 'cancelled' || record.status === 'no_show' ? '' : ' · ' + paymentLabel}{record.session_outcome === 'completed' ? ' · Séance effectuée' : ''}{record.customer_message ? ' · Note client' : ''}</>}</span>
                  </button>
                </li>
              })}
            </ul>
          </section>
        )}
        <div className={`agenda-calendar-scroll agenda-calendar-scroll--${calendarView}`}>
          <FullCalendar ref={calendarRef} plugins={[dayGridPlugin, timeGridPlugin, luxonPlugin, interactionPlugin]} locale={frLocale} timeZone="Europe/Paris"
            initialView={initialView} firstDay={1} height={720} slotMinTime="08:00:00" slotMaxTime="19:00:00" scrollTime="08:00:00"
            headerToolbar={false}
            editable eventStartEditable eventDurationEditable={false} eventDrop={handleEventDrop} longPressDelay={400} selectable={false} events={events} datesSet={handleDatesSet} dayMaxEvents={3}
            eventContent={info => <button className="agenda-event" title={info.event.title} onClick={() => selectAgendaEvent(info.event.extendedProps.record)} aria-label={`${info.timeText} ${info.event.title}`}>
              <span>{info.timeText}</span><strong>{info.event.title}</strong>
              {modalityShort[info.event.extendedProps.record.modality] && <small className="agenda-event-mode">{modalityShort[info.event.extendedProps.record.modality]}</small>}
              {info.event.extendedProps.record.customer_message && <small className="agenda-event-mode">Note client</small>}
            </button>} />
        </div>
        <p className="agenda-legend"><span>MediumIA</span><span>Google uniquement</span><span className="agenda-legend-offer">⚠ Créneau déjà proposé</span><span>Glissez un rendez-vous MediumIA pour le décaler</span><span>{events.length} événement{events.length > 1 ? 's' : ''} · heure de Paris</span></p>
      </div>
      {selected && <aside ref={detailRef} className="agenda-detail scroll-mt-24" aria-label="Détail du rendez-vous">
        <button className="agenda-close" aria-label="Fermer le détail" title="Fermer" onClick={() => { selectedRef.current = null; setSelected(null) }}>×</button>
        <p className="agenda-origin">{selected.source === 'mediumia' ? 'MediumIA' : selected.source === 'offer' ? 'Créneau proposé' : selected.source === 'bank' ? 'Réservé par virement' : 'Google uniquement'}</p>
        <h3>{selected.title}</h3>
        <p>{selected.allDay ? 'Journée entière' : new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' }).format(new Date(selected.start))}</p>
        {selected.source === 'offer' ? <p className="agenda-action-status">⚠ Ce créneau a déjà été proposé par lien personnel{selected.offer_expires_at ? ` ; le lien expire le ${longDate(selected.offer_expires_at)}` : ''}. Il reste bloqué tant que le client n’a pas réservé ou que le lien n’a pas expiré : ne le proposez pas à quelqu’un d’autre.</p>
          : <p>{statusLabel[selected.status] || selected.status}</p>}
        {selected.source === 'mediumia' && selected.status === 'confirmed' && <form className="agenda-move-form agenda-move-form--top" onSubmit={moveBooking}>
          <label htmlFor="agenda-new-start">Décaler ce rendez-vous (heure de Paris)</label>
          <input id="agenda-new-start" type="datetime-local" value={newStart} onChange={event => { setNewStart(event.target.value); setMoveIdempotencyKey(''); setForcePrompt(null) }} required />
          <button type="submit" disabled={actionBusy || !selected.updated_at}>{actionBusy ? 'Traitement…' : 'Décaler le rendez-vous'}</button>
          {forcePrompt && forcePrompt.record.booking_id === selected.booking_id && <button type="button" className="agenda-force-action" disabled={actionBusy} onClick={forceMove}>Déplacer quand même</button>}
          {actionMessage && <p className="agenda-action-status" role="status">{actionMessage}</p>}
        </form>}
        {selected.source === 'mediumia' && selected.status === 'confirmed' && (snapshot.services || []).length > 0 && (() => {
          const minutes = Math.round((Date.parse(selected.end) - Date.parse(selected.start)) / 60000)
          const current = (snapshot.services || []).find(service => service.id === selected.service_id)
          const choices = (snapshot.services || []).filter(service => service.id !== selected.service_id && Number(service.duration_min) === minutes)
          return <form className="agenda-move-form agenda-move-form--top" onSubmit={changeService}>
            <label htmlFor="agenda-next-service">Changer la prestation{current ? <> (actuelle : <strong>{current.title}</strong>, {money(current.price_cents)})</> : ''}</label>
            <select id="agenda-next-service" value={nextServiceId} onChange={event => { setNextServiceId(event.target.value); setServiceMessage('') }} required>
              <option value="">— Choisir la nouvelle prestation —</option>
              {choices.map(service => <option key={service.id} value={service.id}>{service.title} · {money(service.price_cents)}</option>)}
            </select>
            <button type="submit" disabled={actionBusy || !nextServiceId || !selected.updated_at}>{actionBusy ? 'Traitement…' : 'Changer la prestation'}</button>
            <p className="agenda-action-status">Même heure, même durée. Le prix suit la nouvelle prestation ; les règlements reçus restent acquis.</p>
            {serviceMessage && <p className="agenda-action-status" role="status">{serviceMessage}</p>}
          </form>
        })()}
        {selected.source === 'mediumia' && selected.status === 'confirmed' && <p className="agenda-action-status"><strong>Suivi séance :</strong> {outcomeLabel[selected.session_outcome] || 'Non vérifiée'}{selected.review_request_sent_at ? ' · Demande d’avis déjà traitée (envoi ou tentative).' : ''}</p>}
        <p className="agenda-modality"><strong>Modalité :</strong> {modalityLabel[selected.modality] || 'Non précisée'}{selected.modality_source === 'service' && <small> (selon la prestation)</small>}</p>
        {selected.google_sync && <p className="agenda-sync-status" role="status" data-sync={selected.google_sync.status}>
          Synchronisation Google : {selected.google_sync.status === 'pending' ? 'en attente' : selected.google_sync.status === 'running' ? 'en cours' : selected.google_sync.status === 'retry' ? `nouvelle tentative requise (${selected.google_sync.attempts || 0} essai${(selected.google_sync.attempts || 0) > 1 ? 's' : ''})` : selected.google_sync.status === 'review' ? 'vérification manuelle requise' : selected.google_sync.status}
          {selected.google_sync.error && <> — {selected.google_sync.error}</>}
        </p>}
        {selected.source === 'mediumia' && selected.customer_message && (
          <section aria-label="Note de réservation du client" className="mt-3 rounded-lg border border-gold/35 bg-cream px-3 py-2">
            <h4 className="!mt-0 text-deep">Note de réservation du client</h4>
            <p className="whitespace-pre-wrap break-words text-deep">{selected.customer_message}</p>
          </section>
        )}
        {['mediumia','bank'].includes(selected.source) && validContactPhone && <section aria-label="Contact client" className="mt-3 rounded-lg border border-gold/25 bg-white/70 px-3 py-2">
          <h4 className="!mt-0">Contact</h4>
          <p className="select-all font-semibold tabular-nums">{selected.customer_phone}</p>
          <div className="flex flex-wrap gap-2">
            <a href={'tel:' + contactPhone} className="inline-flex min-h-11 items-center rounded border border-gold/40 px-3">Appeler</a>
            <a href={'sms:' + contactPhone} className="inline-flex min-h-11 items-center rounded border border-gold/40 px-3">Ouvrir Messages</a>
            <button type="button" className="min-h-11 rounded border border-gold/40 px-3" onClick={async () => {
              try { await navigator.clipboard.writeText(contactPhone); setContactCopyMessage('Numéro copié.') }
              catch { setContactCopyMessage('Copiez le numéro affiché ci-dessus.') }
            }}>Copier</button>
          </div>
          {contactCopyMessage && <p role="status">{contactCopyMessage}</p>}
        </section>}
        {selected.source === 'bank' && <section className="mt-3 rounded-lg border border-gold/40 bg-cream px-3 py-3"><h4>Virement à vérifier</h4><p>Montant demandé : {money(selected.bank_amount_cents)} · Réf. {selected.bank_reference}</p><p>Le créneau reste réservé. Ne validez que le règlement constaté sur votre compte.</p><button className="agenda-secondary-action" type="button" disabled={actionBusy} onClick={()=>validateBankTransfer(selected)}>{actionBusy?'Vérification…':'Virement reçu : comptabiliser'}</button></section>}
        {!['offer','bank'].includes(selected.source) && <>
        <h4>Paiement</h4>
        {selected.payment ? <><dl><dt>Montant</dt><dd>{money(selected.payment.total_cents)}</dd><dt>Enregistré net</dt><dd>{money(selected.payment.paid_cents)}</dd>{selected.status === 'no_show' ? <><dt>Solde non encaissé</dt><dd>{money(selected.payment.remaining_cents)}</dd></> : <><dt>Reste à régler</dt><dd>{money(selected.payment.remaining_cents)}</dd></>}</dl><p>Registre MediumIA. Non vérifié auprès du prestataire dans cet agenda.</p></> : <p>{selected.source === 'google' ? 'Aucun paiement MediumIA associé.' : 'Montants inconnus.'}</p>}
        </>}
        {selected.source === 'mediumia' && selected.status === 'confirmed' && !selected.google_linked && !selected.google_sync && snapshot.sources?.google === 'ready' && <GoogleEventAttach key={selected.booking_id} record={selected} session={session} onAttached={() => setRefreshKey(value => value + 1)} />}
        {selected.source === 'mediumia' && selected.status === 'no_show' && <p className="agenda-action-status">Client non présenté. Le solde non encaissé n’est pas facturé automatiquement ; les arrhes déjà versées restent inscrites à leur date d’encaissement.</p>}
        {selected.source === 'mediumia' && selected.status === 'confirmed' && <>
          {new Date(selected.end).getTime() <= Date.now() && selected.session_outcome === 'pending' && <button className="agenda-secondary-action" type="button" disabled={actionBusy} onClick={() => setSessionOutcome('completed')}>{Date.now() - new Date(selected.end).getTime() > 4 * 86400000 ? 'Séance effectuée — sans demande tardive' : 'Séance effectuée — autoriser le remerciement'}</button>}
          {selected.session_outcome === 'pending' && <button className="agenda-secondary-action" type="button" disabled={actionBusy} onClick={() => setSessionOutcome('to_reschedule')}>À reporter — bloquer le remerciement</button>}
          {selected.session_outcome !== 'pending' && <button className="agenda-secondary-action" type="button" disabled={actionBusy} onClick={() => setSessionOutcome('pending')}>Corriger : revenir à non vérifiée</button>}
          {new Date(selected.end).getTime() <= Date.now() && selected.session_outcome === 'pending' && <button
            className="agenda-secondary-action"
            type="button"
            disabled={actionBusy}
            onClick={markNoShow}
          >{actionBusy ? 'Traitement…' : 'Pas venu — conserver les arrhes'}</button>}
          <button className="agenda-secondary-action" type="button" disabled={actionBusy || !onOpenLumia} onClick={() => onOpenLumia?.(cancellationDraft(selected.start))}>
            Préparer l’annulation dans Lumia
          </button>
          <p className="agenda-action-status">Lumia présentera l’action et son code de confirmation. L’annulation ne part qu’après validation explicite dans cette conversation. Aucun remboursement automatique.</p>
          {(selected.google_linked || selected.google_sync) && <button className="agenda-secondary-action" type="button" disabled={actionBusy || selected.google_sync?.status === 'review'} onClick={retryGoogleSync}>{selected.google_sync?.status === 'review' ? 'Intervention manuelle requise' : 'Retenter la synchronisation Google'}</button>}
        </>}
        {actionMessage && !(selected.source === 'mediumia' && selected.status === 'confirmed') && <p className="agenda-action-status" role="status">{actionMessage}</p>}
        <h4>Historique</h4>
        {historyError ? <p role="status">{historyError}</p> : history.length ? <ol className="agenda-history">{history.map(item => <li key={`${item.source}:${item.id}`}>
          <strong>{item.kind === 'cancel' ? 'Annulation via Lumia' : item.kind === 'no_show' ? 'Pas venu — arrhes conservées' : 'Déplacement'}</strong>
          <time>{new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.occurred_at || item.created_at))}</time>
          {item.kind === 'reschedule' && <span>{new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.previous_starts_at))} → {new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.next_starts_at))}</span>}
          {item.kind === 'cancel' && <span>{item.status === 'succeeded' ? 'Exécutée' : `État : ${item.status}`}</span>}
          {item.kind === 'no_show' && <span>Montant des arrhes conservées : {money(item.retained_cents || 0)} · aucune recette supplémentaire créée</span>}
        </li>)}</ol> : <p>Aucune modification enregistrée.</p>}
      </aside>}
    </div>
  </section>
}
