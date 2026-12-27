import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import SlotOfferModal from './SlotOfferModal.jsx'
import { fetchNextSlots, slotLabel } from '../../lib/rdvNextSlots.js'
import { READY_REPLIES, readyReply, smsWithText, whatsappWithText } from '../../lib/rdvReadyReplies.js'
import { titreSansTiret } from '../../lib/titreSansTiret.js'

// Réponse prête du secrétariat : les vraies places libres, un texte modifiable,
// puis le suivi en un geste. Rien n'est envoyé ni réservé automatiquement.

const btn = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep hover:bg-cream disabled:opacity-40'
const btnMain = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-deep px-3 py-2 font-georgia text-sm font-semibold text-gold hover:opacity-90 disabled:opacity-40'
const field = 'mt-1 block w-full min-w-0 rounded-lg border border-gold/35 bg-white px-3 py-2.5 font-georgia text-base font-normal text-deep'

const DEMO = {
  services: [{ slug: 'guidance-de-chemin-de-vie-en-presence', title: 'Guidance de chemin de vie, en présence', booking_mode: 'instant', reservation_payment_cents: 2000 }],
  slots: [{ date: '2027-01-05', time: '09:30' }, { date: '2027-01-12', time: '08:00' }, { date: '2027-01-14', time: '16:30' }],
}

export default function ReadyReply({ request, practitionerId, practitionerSlug, session, initialKind = 'places', demo = false, archive = true, reply: canReply = true, onDone }) {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState(initialKind)
  const [serviceSlug, setServiceSlug] = useState('')
  const [config, setConfig] = useState(demo ? { services: DEMO.services } : null)
  const [found, setFound] = useState(null)
  const [edited, setEdited] = useState(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [offering, setOffering] = useState(false)

  useEffect(() => {
    if (!open || demo || config) return undefined
    const controller = new AbortController()
    fetch(`/api/rdv-config?practitioner=${encodeURIComponent(practitionerSlug)}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : {}))
      .then((body) => { if (!controller.signal.aborted) setConfig(body || {}) })
      .catch(() => { if (!controller.signal.aborted) setConfig({}) })
    return () => controller.abort()
  }, [open, demo, config, practitionerSlug])

  const services = useMemo(() => (config?.services || []).filter((s) => s.booking_mode === 'instant' && Number(s.reservation_payment_cents) > 0), [config])
  // Séance non précisée : on montre les places de la première, la personne choisit sur le site.
  const wanted = serviceSlug || services[0]?.slug || ''

  useEffect(() => {
    if (!open || demo || !config) return undefined
    const controller = new AbortController()
    ;(wanted
      ? fetchNextSlots({ practitionerSlug, serviceSlug: wanted, horizonDays: config.horizonDays, signal: controller.signal })
      : Promise.resolve([]))
      .then((slots) => { if (!controller.signal.aborted) setFound({ wanted, slots }) })
      .catch(() => { if (!controller.signal.aborted) setFound({ wanted, slots: [] }) })
    return () => controller.abort()
  }, [open, demo, config, wanted, practitionerSlug])

  const slots = demo ? DEMO.slots : found && found.wanted === wanted ? found.slots : null
  const reply = READY_REPLIES.find((r) => r.id === kind)
  const cents = Number(services.find((s) => s.slug === wanted)?.reservation_payment_cents || 0)
  const loading = reply.slots && slots === null
  const proposed = loading ? '' : readyReply({ kind, firstName: request.first_name, slots: slots || [], serviceSlug, practitionerSlug: practitionerSlug || undefined, depositLabel: cents ? `${(cents / 100).toLocaleString('fr-FR')} €` : '' })
  const text = edited ?? proposed
  const sms = smsWithText(request.phone, text)
  const whatsapp = whatsappWithText(request.phone, text)
  const ready = Boolean(text.trim())

  function change(setter) {
    return (event) => { setter(event.target.value); setEdited(null); setCopied(false) }
  }
  async function copy(quiet = false) {
    try { await navigator.clipboard.writeText(text); setCopied(true) } catch { if (!quiet) window.prompt('Copiez ce message', text) }
  }
  async function save(action, body) {
    if (demo) { setOpen(false); return }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/rdv-admin?action=${action}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ id: request.id, practitioner_id: practitionerId, ...body }),
      })
      if (!response.ok) throw new Error('not_saved')
      setOpen(false)
      onDone?.()
    } catch { setError('Le suivi n’a pas été enregistré. Réessayez.') } finally { setBusy(false) }
  }

  return (
    <div className="w-full min-w-0" data-ready-reply="v1">
      <div className="flex flex-wrap gap-2">
        {canReply && <button type="button" className={btnMain} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Fermer la réponse' : 'Réponse prête'}</button>}
        {archive && <button type="button" className={canReply ? btn : btnMain} disabled={busy} onClick={() => save('requests', { status: 'handled' })} title="Range la demande dans les archives, sans envoyer de message ni toucher aux rendez-vous">Déjà traité</button>}
      </div>
      {error && <p role="alert" className="mt-2 font-georgia text-sm text-red-800">{error}</p>}
      {open && (
        <div className="mt-3 space-y-3 rounded-xl border border-gold/35 bg-white p-3 sm:p-4">
          <div className="grid gap-3">
            <label className="block min-w-0 font-georgia text-sm font-semibold text-deep">Situation
              <select className={field} value={kind} onChange={change(setKind)}>
                {READY_REPLIES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            {reply.slots && (
              <label className="block min-w-0 font-georgia text-sm font-semibold text-deep">Séance
                <select className={field} value={serviceSlug} onChange={change(setServiceSlug)}>
                  <option value="">La personne choisira</option>
                  {services.map((s) => <option key={s.slug} value={s.slug}>{titreSansTiret(s.title)}</option>)}
                </select>
              </label>
            )}
          </div>
          {reply.slots && (
            <p className="font-georgia text-sm text-deep" aria-live="polite">
              {loading ? 'Lecture des places libres…' : slots.length
                ? <>Places libres à dire au téléphone : <strong>{slots.map((s) => { const { day, hour } = slotLabel(s); return `${day} à ${hour.replace(/ h 00$/, ' h')}` }).join(', ')}</strong>.</>
                : 'Les places n’ont pas pu être lues : le message envoie vers le calendrier.'}
            </p>
          )}
          <label className="block font-georgia text-sm font-semibold text-deep">Message (modifiable)
            <textarea className={`${field} min-h-64 leading-relaxed`} rows={12} value={loading && edited === null ? 'Préparation du message…' : text} disabled={loading && edited === null}
              onChange={(e) => { setEdited(e.target.value); setCopied(false) }} />
          </label>
          <div className="flex flex-wrap gap-2">
            {sms && ready && <a className={btnMain} href={sms} onClick={() => copy(true)}>Ouvrir dans Messages</a>}
            {whatsapp && ready && <a className={btnMain} href={whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
            {request.email && ready && <a className={btn} href={`mailto:${request.email}?subject=${encodeURIComponent('Votre demande de rendez-vous')}&body=${encodeURIComponent(text)}`}>E-mail</a>}
            <button type="button" className={btn} disabled={!ready} onClick={() => copy()}>{copied ? 'Copié ✓' : 'Copier'}</button>
          </div>
          <p className="font-georgia text-xs leading-relaxed text-mist">Si le texte n’apparaît pas dans Messages, collez-le : il est déjà copié. Rien n’est envoyé sans vous.</p>
          <div className="flex flex-wrap items-center gap-2 border-t border-gold/20 pt-3">
            <button type="button" className={btnMain} disabled={busy} onClick={() => save('request-followup', { followup_state: reply.next })}>{busy ? 'Enregistrement…' : 'C’est envoyé ✓'}</button>
            {!demo && <button type="button" className={btn} onClick={() => setOffering(true)}>Garder une place pour cette personne</button>}
          </div>
          <p className="font-georgia text-xs leading-relaxed text-mist">« C’est envoyé » retire la demande de la liste. Sans rendez-vous pris, elle revient dans trois jours.</p>
        </div>
      )}
      {offering && createPortal(
        <SlotOfferModal practitionerId={practitionerId} session={session} onClose={() => { setOffering(false); onDone?.() }}
          prefill={{ firstName: request.first_name || '', phone: request.phone, email: request.email, serviceId: services.find((s) => s.slug === serviceSlug)?.id }} />, document.body)}
    </div>
  )
}
