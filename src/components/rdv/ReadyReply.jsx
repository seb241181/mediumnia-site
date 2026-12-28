import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fetchNextSlots } from '../../lib/rdvNextSlots.js'
import { NEXT_SESSION, NEXT_SESSION_DELAYS, READY_REPLIES, dateLabel, readyReply, smsWithText, untilLabel, whatsappWithText } from '../../lib/rdvReadyReplies.js'
import { titreSansTiret } from '../../lib/titreSansTiret.js'

// Réponse prête du secrétariat, en deux temps :
//   1. choisir les dates : elles sont retenues pour cette personne, donc
//      retirées du site et des autres messages ;
//   2. relire, modifier et envoyer soi-même le message.
// Avec request.booking_id, c'est « Proposer la suite » après une séance.
// Aucun message ne part automatiquement.

const btn = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep hover:bg-cream disabled:opacity-40'
const btnMain = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-deep px-3 py-2 font-georgia text-sm font-semibold text-gold hover:opacity-90 disabled:opacity-40'
const field = 'mt-1 block w-full min-w-0 rounded-lg border border-gold/35 bg-white px-3 py-2.5 font-georgia text-base font-normal text-deep'
const MAX = 3
const TICKED = 2
const slotKey = (slot) => `${slot.date} ${slot.time}`

const ERRORS = {
  slot_already_offered: 'est déjà gardé pour une autre personne',
  slot_booked: 'vient d’être réservé',
  slot_being_paid: 'est en cours de paiement par une autre personne',
  slot_busy: 'est occupé dans l’agenda',
  daily_limit_reached: 'est un jour déjà complet',
  slot_in_past: 'est trop proche',
}
const GENERAL_ERRORS = {
  contact_required: 'Ajoutez d’abord un téléphone ou un e-mail à la fiche de cette personne.',
  offer_payment_in_progress: 'Cette personne est en train de payer une des dates déjà proposées. Vérifiez l’agenda dans quelques minutes.',
}

const DEMO = {
  later: [{ date: '2027-01-28', time: '09:30' }, { date: '2027-01-29', time: '11:00' }, { date: '2027-02-01', time: '08:00' }, { date: '2027-02-02', time: '13:30' }],
  services: [{ id: 'd', slug: 'guidance-de-chemin-de-vie-en-presence', title: 'Guidance de chemin de vie, en présence', booking_mode: 'instant', reservation_payment_cents: 2000 }],
  slots: [{ date: '2027-01-05', time: '09:30' }, { date: '2027-01-12', time: '08:00' }, { date: '2027-01-14', time: '16:30' }, { date: '2027-01-15', time: '11:00' }, { date: '2027-01-18', time: '08:00' }, { date: '2027-01-19', time: '13:30' }],
}

const demoHeld = (slots, source) => ({ slots, url: `https://mediumia.fr/rdv/sebastien-seguin?src=${source}#choix=exemple`, expires_at: new Date(Date.now() + 72 * 3_600_000).toISOString() })

export default function ReadyReply({ request, practitionerId, practitionerSlug, session, initialKind = 'places', demo = false, archive = true, reply: canReply = true, onDone, children = null }) {
  const bookingId = request.booking_id || null
  const [open, setOpen] = useState(false)
  const [context, setContext] = useState(null)
  const [delay, setDelay] = useState(bookingId ? 30 : 1)
  const [sent, setSent] = useState(false)
  const [kind, setKind] = useState(bookingId ? NEXT_SESSION.id : initialKind)
  const [serviceSlug, setServiceSlug] = useState('')
  const [config, setConfig] = useState(demo ? { services: DEMO.services } : null)
  const [found, setFound] = useState(null)
  const [mine, setMine] = useState(demo ? [] : null)
  const [lookup, setLookup] = useState(0)
  const [ticked, setTicked] = useState(null)
  // null : dates pas encore décidées ; { slots: [] } : message sans date.
  const [held, setHeld] = useState(null)
  const [edited, setEdited] = useState(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const token = session?.access_token

  useEffect(() => {
    if (!open || demo || config) return undefined
    const controller = new AbortController()
    fetch(`/api/rdv-config?practitioner=${encodeURIComponent(practitionerSlug)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then((body) => { if (!controller.signal.aborted) setConfig(body || {}) })
      .catch(() => { if (!controller.signal.aborted) setConfig({}) })
    return () => controller.abort()
  }, [open, demo, config, practitionerSlug])

  // Après une séance : la personne, sa séance, ce qui est déjà prévu.
  useEffect(() => {
    if (!open || demo || !bookingId) return undefined
    const controller = new AbortController()
    fetch(`/api/rdv-admin?action=slot-offers&practitioner_id=${encodeURIComponent(practitionerId)}&booking_id=${encodeURIComponent(bookingId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error('context'); return r.json() })
      .then((body) => {
        if (controller.signal.aborted) return
        setContext((current) => { if (!current && body.service_slug) setServiceSlug(body.service_slug); return body })
        setMine(body.held || [])
      })
      .catch(() => { if (!controller.signal.aborted) { setMine([]); setError('Les coordonnées n’ont pas pu être lues. Fermez puis rouvrez.') } })
    return () => controller.abort()
  }, [open, demo, bookingId, practitionerId, token, lookup])

  // Dates déjà retenues pour cette demande : proposées à nouveau en premier.
  useEffect(() => {
    if (!open || demo || bookingId) return undefined
    const controller = new AbortController()
    fetch(`/api/rdv-admin?action=slot-offers&practitioner_id=${encodeURIComponent(practitionerId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then((body) => {
        if (controller.signal.aborted) return
        setMine((body.offers || []).filter((o) => o.blocking && o.request_id === request.id).map((o) => {
          const [date, time] = new Date(o.starts_at).toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).split(' ')
          return { date, time: time.slice(0, 5) }
        }))
      })
      .catch(() => { if (!controller.signal.aborted) setMine([]) })
    return () => controller.abort()
  }, [open, demo, bookingId, practitionerId, token, request.id, lookup])

  const services = useMemo(() => (config?.services || []).filter((s) => s.booking_mode === 'instant' && Number(s.reservation_payment_cents) > 0), [config])
  // Séance non précisée : on montre les places de la première, la personne choisit la sienne.
  // Une séance qui n'est plus réservable en ligne revient au choix de la personne.
  const chosenSlug = services.some((s) => s.slug === serviceSlug) ? serviceSlug : ''
  const wanted = chosenSlug || services[0]?.slug || ''
  const lookupKey = `${wanted}:${delay}:${lookup}`

  useEffect(() => {
    if (!open || demo || !config) return undefined
    const controller = new AbortController()
    ;(wanted
      ? fetchNextSlots({ practitionerSlug, serviceSlug: wanted, horizonDays: config.horizonDays, signal: controller.signal, wanted: 6, fromDay: delay })
      : Promise.resolve([]))
      .then((slots) => { if (!controller.signal.aborted) setFound({ key: lookupKey, slots }) })
      .catch(() => { if (!controller.signal.aborted) setFound({ key: lookupKey, slots: [] }) })
    return () => controller.abort()
  }, [open, demo, config, wanted, delay, lookupKey, practitionerSlug])

  const free = demo ? (bookingId ? DEMO.later : DEMO.slots) : found?.key === lookupKey ? found.slots : null
  const loading = free === null || mine === null
  const options = loading ? [] : [...new Map([...mine, ...free].map((s) => [slotKey(s), s])).values()]
  const chosen = ticked ?? (mine?.length ? mine : options.slice(0, bookingId ? 1 : TICKED)).map(slotKey)
  const picked = options.filter((s) => chosen.includes(slotKey(s))).slice(0, MAX)

  const reply = bookingId ? NEXT_SESSION : READY_REPLIES.find((r) => r.id === kind)
  const person = context || request
  const writing = !reply.slots || held !== null
  const cents = Number(services.find((s) => s.slug === wanted)?.reservation_payment_cents || 0)
  const proposed = writing ? readyReply({ kind, firstName: person.first_name, held: held?.slots.length ? held : null, serviceSlug: chosenSlug, practitionerSlug: practitionerSlug || undefined, depositLabel: cents ? `${(cents / 100).toLocaleString('fr-FR')} €` : '' }) : ''
  const text = edited ?? proposed
  const sms = smsWithText(person.phone, text)
  const whatsapp = whatsappWithText(person.phone, text)
  const ready = Boolean(text.trim())
  // Le champ prend la hauteur du texte : tout se voit, rien à faire défiler dedans.
  const box = useRef(null)
  useLayoutEffect(() => {
    if (!box.current) return
    box.current.style.height = 'auto'
    box.current.style.height = `${box.current.scrollHeight + 2}px`
  }, [text, open, writing])

  function toggle(key) {
    setError('')
    setTicked(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key].slice(-MAX))
  }
  function changeKind(event) {
    if (edited !== null && !window.confirm('Remplacer votre texte par celui de cette situation ?')) return
    setKind(event.target.value); setEdited(null); setCopied(false)
  }
  async function call(method, action, body) {
    const response = await fetch(`/api/rdv-admin?action=${action}`, {
      method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ practitioner_id: practitionerId, ...body }),
    })
    return { ok: response.ok, body: await response.json().catch(() => ({})) }
  }
  async function hold() {
    setError('')
    setEdited(null)
    if (!picked.length) { setHeld({ slots: [] }); return }
    if (demo) { setHeld(demoHeld(picked, bookingId ? 'suite' : 'secretariat')); return }
    setBusy(true)
    try {
      const { ok, body } = await call('POST', 'slot-offers', { op: 'choices', ...(bookingId ? { booking_id: bookingId } : { request_id: request.id }), slots: picked, service_id: services.find((s) => s.slug === wanted)?.id, service_flexible: !chosenSlug })
      if (ok) { setHeld(body); return }
      setError(body.date && ERRORS[body.error]
        ? `${dateLabel(body)} ${ERRORS[body.error]}. Aucune date n’a été retenue : choisissez-en une autre.`
        : GENERAL_ERRORS[body.error] || 'Les dates n’ont pas pu être retenues. Réessayez.')
      setTicked(null)
      setLookup((n) => n + 1)
    } catch { setError('Les dates n’ont pas pu être retenues. Réessayez.') } finally { setBusy(false) }
  }
  async function release() {
    if (!window.confirm('Remettre ces dates à la disposition de tous ? Le lien envoyé à cette personne ne marchera plus.')) return
    if (demo) { setHeld(null); return }
    setBusy(true)
    setError('')
    try {
      const { ok, body } = await call('POST', 'slot-offers', { op: 'release', ...(request.group_id || bookingId ? { group_id: request.group_id || held?.group_id } : { request_id: request.id }) })
      if (!ok) { setError(GENERAL_ERRORS[body.error] || 'Les dates n’ont pas pu être libérées. Réessayez.'); return }
      setHeld(null); setTicked(null); setEdited(null)
      setLookup((n) => n + 1)
      onDone?.()
    } catch { setError('Les dates n’ont pas pu être libérées. Réessayez.') } finally { setBusy(false) }
  }
  async function copy(quiet = false) {
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { if (!quiet) window.prompt('Copiez ce message', text) }
  }
  async function save(action, body) {
    if (demo || bookingId) { setOpen(false); setSent(true); return }
    setBusy(true)
    setError('')
    try {
      const { ok } = await call('PUT', action, { id: request.id, ...body })
      if (!ok) throw new Error('not_saved')
      setOpen(false)
      onDone?.()
    } catch { setError('Le suivi n’a pas été enregistré. Réessayez.') } finally { setBusy(false) }
  }

  const alert = error && <p role="alert" className="font-georgia text-sm text-red-800 first-letter:uppercase">{error}</p>
  return (
    <div className="w-full min-w-0 space-y-2" data-ready-reply="v2">
      {request.held?.length > 0 && !open && (
        <p className="font-georgia text-sm leading-relaxed text-deep">Gardé pour cette personne : <strong>{request.held.map(untilLabel).join(', ')}</strong></p>
      )}
      <div className="flex flex-wrap gap-2">
        {canReply && <button type="button" className={btnMain} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? (bookingId ? 'Fermer' : 'Fermer la réponse') : bookingId ? 'Proposer la suite' : 'Réponse prête'}</button>}
        {bookingId && sent && !open && <p className="self-center font-georgia text-sm text-emerald-800">Suite proposée ✓</p>}
        {archive && <button type="button" className={canReply ? btn : btnMain} disabled={busy} onClick={() => save('requests', { status: 'handled' })} title="Range la demande dans les archives, sans envoyer de message ni toucher aux rendez-vous">Déjà traité</button>}
        {request.held?.length > 0 && !open && <button type="button" className={btn} disabled={busy} onClick={release}>A dit non : libérer</button>}
        {!open && children}
      </div>
      {!open && alert}
      {open && (
        <div className="space-y-4 rounded-xl border border-gold/35 bg-white p-3 sm:p-4">
          {bookingId ? context?.next_booking_at && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 font-georgia text-sm text-amber-900">Cette personne a déjà rendez-vous {untilLabel(context.next_booking_at)}.</p>
          ) : <label className="block min-w-0 font-georgia text-sm font-semibold text-deep">Situation
            <select className={field} value={kind} onChange={changeKind}>
              {READY_REPLIES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </label>}

          {!writing && (
            <>
              <label className="block min-w-0 font-georgia text-sm font-semibold text-deep">Séance
                <select className={field} value={chosenSlug} onChange={(e) => { setServiceSlug(e.target.value); setTicked(null) }}>
                  <option value="">La personne choisira</option>
                  {services.map((s) => <option key={s.slug} value={s.slug}>{titreSansTiret(s.title)}</option>)}
                </select>
              </label>
              {bookingId && (
                <label className="block min-w-0 font-georgia text-sm font-semibold text-deep">Quand
                  <select className={field} value={delay} onChange={(e) => { setDelay(Number(e.target.value)); setTicked(null) }}>
                    {NEXT_SESSION_DELAYS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                  </select>
                </label>
              )}
              <fieldset className="min-w-0">
                <legend className="font-georgia text-sm font-semibold text-deep">Dates à garder pour cette personne (3 au plus)</legend>
                {loading && <p className="mt-2 font-georgia text-sm text-mist">Lecture des places libres…</p>}
                {!loading && !options.length && <p className="mt-2 font-georgia text-sm text-mist">Aucune place lue : le message mènera au calendrier du site.</p>}
                <div className="mt-2 grid gap-2">
                  {options.map((slot) => {
                    const key = slotKey(slot)
                    const on = picked.includes(slot)
                    return (
                      <label key={key} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 font-georgia text-base text-deep ${on ? 'border-gold bg-gold/10' : 'border-gold/25 bg-white'}`}>
                        <input type="checkbox" checked={on} onChange={() => toggle(key)} className="h-5 w-5 shrink-0 accent-[#C9A84C]" />
                        <span className="first-letter:uppercase">{dateLabel(slot)}</span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
              {alert}
              <button type="button" className={`${btnMain} w-full`} disabled={busy || loading} onClick={hold}>
                {busy ? 'Vérification…' : picked.length ? `Garder ${picked.length > 1 ? `ces ${picked.length} dates` : 'cette date'} et écrire` : 'Écrire sans proposer de date'}
              </button>
              <p className="font-georgia text-xs leading-relaxed text-mist">Une date gardée disparaît aussitôt du site et ne peut plus être proposée à quelqu’un d’autre.</p>
            </>
          )}

          {writing && (
            <>
              {reply.slots && held.slots.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 font-georgia text-sm leading-relaxed text-emerald-900">
                  <p><strong>Gardé pour cette personne :</strong> {held.slots.map(dateLabel).join(', ')}.</p>
                  {held.slots.length > 1 && <p>Dès qu’elle réserve, les autres dates redeviennent libres.</p>}
                </div>
              )}
              <label className="block font-georgia text-sm font-semibold text-deep">Votre message : touchez le texte pour le modifier
                <textarea ref={box} className={`${field} resize-none overflow-hidden leading-relaxed`} rows={8} value={text} onChange={(e) => { setEdited(e.target.value); setCopied(false) }} />
              </label>
              {edited !== null && edited !== proposed && <button type="button" className="font-georgia text-sm text-deep underline underline-offset-4" onClick={() => { setEdited(null); setCopied(false) }}>Remettre le texte proposé</button>}
              {held?.url && reply.slots && !text.includes(held.url) && <p role="alert" className="font-georgia text-sm text-amber-900">Le lien de réservation n’est plus dans votre message : la personne ne pourra pas choisir sa date.</p>}
              <div className="flex flex-wrap gap-2">
                {sms && ready && <a className={btnMain} href={sms} onClick={() => copy(true)}>Ouvrir dans Messages</a>}
                {whatsapp && ready && <a className={btnMain} href={whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                {person.email && ready && <a className={btn} href={`mailto:${person.email}?subject=${encodeURIComponent(bookingId ? 'Votre prochain rendez-vous' : 'Votre demande de rendez-vous')}&body=${encodeURIComponent(text)}`}>E-mail</a>}
                <button type="button" className={btn} disabled={!ready} onClick={() => copy()}>{copied ? 'Copié ✓' : 'Copier'}</button>
              </div>
              <p className="font-georgia text-xs leading-relaxed text-mist">Si le texte n’apparaît pas dans Messages, collez-le : il est déjà copié. Rien n’est envoyé sans vous.</p>
              {alert}
              <div className="flex flex-wrap items-center gap-2 border-t border-gold/20 pt-3">
                <button type="button" className={btnMain} disabled={busy} onClick={() => save('request-followup', { followup_state: reply.next })}>{busy ? 'Enregistrement…' : 'C’est envoyé ✓'}</button>
                {reply.slots && (held.slots.length
                  ? <button type="button" className={btn} disabled={busy} onClick={release}>Annuler et libérer les dates</button>
                  : <button type="button" className={btn} onClick={() => { setHeld(null); setEdited(null) }}>Choisir des dates</button>)}
              </div>
              <p className="font-georgia text-xs leading-relaxed text-mist">{bookingId ? 'Le lien marche trois jours. Sans réponse, les dates gardées reviennent dans « À faire » : vous relancez ou vous les libérez.' : '« C’est envoyé » retire la demande de la liste. Sans rendez-vous pris, elle revient dans trois jours.'}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
