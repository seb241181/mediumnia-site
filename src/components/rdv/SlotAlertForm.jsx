import { useId, useRef, useState } from 'react'

// « Prévenez-moi si une place se libère » : la personne rejoint la liste
// d'attente du secrétariat. Aucun message automatique : Sébastien la contacte.

const PERIODS = [['any', 'Peu importe'], ['morning', 'Le matin'], ['afternoon', 'L’après-midi'], ['late', 'Dès 16 h']]

const ERRORS = {
  first_name_required: 'Indiquez votre prénom.',
  contact_required: 'Indiquez un téléphone ou un e-mail.',
  invalid_phone: 'Ce numéro de téléphone est à vérifier.',
  invalid_email: 'Cet e-mail est à vérifier.',
  rate_limited: 'Trop de demandes ont été envoyées. Réessayez plus tard.',
}

const inputClass = 'w-full rounded-xl border border-gold/30 bg-white px-4 py-3 font-georgia text-base text-deep focus:border-gold/70 focus:outline-none'
const labelClass = 'mb-1 block font-georgia text-xs text-mist'

export default function SlotAlertForm({ practitionerSlug, practitionerFirstName = 'Sébastien', serviceSlug, prefill = null, moment = 'any', open, onToggle, onJoined }) {
  const id = useId()
  const key = useRef(null)
  const [form, setForm] = useState({ firstName: prefill?.firstName || '', phone: prefill?.phone || '', email: prefill?.email || '', period: null, website: '' })
  const [state, setState] = useState('idle')
  const [error, setError] = useState('')
  // Tant que la personne n'a rien coché, on reprend le moment choisi plus haut.
  const period = form.period ?? moment
  const set = (field) => (event) => { key.current = null; setError(''); setForm(current => ({ ...current, [field]: event.target.value })) }

  async function submit(event) {
    event.preventDefault()
    if (state === 'sending') return
    if (!form.firstName.trim()) { setError(ERRORS.first_name_required); return }
    if (!form.phone.trim() && !form.email.trim()) { setError(ERRORS.contact_required); return }
    setState('sending')
    setError('')
    if (!key.current) key.current = crypto.randomUUID()
    try {
      const response = await fetch('/api/rdv-book?action=waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          practitioner_slug: practitionerSlug, service_slug: serviceSlug, idempotency_key: key.current,
          first_name: form.firstName.trim(), phone: form.phone.trim(), email: form.email.trim(), period, website: form.website,
        }),
      })
      const body = await response.json().catch(() => ({}))
      if (!response.ok || !body.ok) {
        setError(response.status === 429 ? ERRORS.rate_limited : ERRORS[body.error] || 'Votre demande n’a pas pu être enregistrée. Réessayez dans un instant.')
        setState('idle')
        return
      }
      setState('done')
      onJoined?.()
    } catch {
      setError('Connexion interrompue. Réessayez.')
      setState('idle')
    }
  }

  if (state === 'done') {
    return (
      <div role="status" className="mt-6 rounded-2xl border border-gold/40 bg-gold/10 p-4 font-georgia text-deep">
        <p className="text-base font-semibold">C’est noté, {form.firstName.trim()}.</p>
        <p className="mt-1 text-sm">{practitionerFirstName} vous contactera si une place se libère. Aucun rendez-vous n’est réservé pour l’instant.</p>
      </div>
    )
  }

  return (
    <div className="mt-6 rounded-2xl border border-gold/30 bg-white/60">
      <button type="button" aria-expanded={open} aria-controls={`${id}-form`} onClick={onToggle}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left font-georgia text-sm text-deep">
        <span><span className="block text-mist">Aucune date ne vous convient ?</span><span className="font-semibold">Prévenez-moi si une place se libère</span></span>
        <span aria-hidden="true" className="text-gold">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <form id={`${id}-form`} onSubmit={submit} noValidate className="space-y-3 border-t border-gold/20 p-4">
          <div>
            <label htmlFor={`${id}-first`} className={labelClass}>Prénom</label>
            <input id={`${id}-first`} type="text" autoComplete="given-name" maxLength={80} value={form.firstName} onChange={set('firstName')} className={inputClass} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${id}-phone`} className={labelClass}>Téléphone</label>
              <input id={`${id}-phone`} type="tel" autoComplete="tel" maxLength={30} value={form.phone} onChange={set('phone')} className={inputClass} />
            </div>
            <div>
              <label htmlFor={`${id}-email`} className={labelClass}>ou e-mail</label>
              <input id={`${id}-email`} type="email" autoComplete="email" maxLength={254} value={form.email} onChange={set('email')} className={inputClass} />
            </div>
          </div>
          <fieldset>
            <legend className={labelClass}>Vous préférez</legend>
            <div className="flex flex-wrap gap-2">
              {PERIODS.map(([value, label]) => (
                <label key={value} className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 font-georgia text-sm text-deep focus-within:outline focus-within:outline-2 focus-within:outline-gold ${period === value ? 'border-gold bg-gold/20 font-semibold' : 'border-gold/30 bg-white'}`}>
                  <input type="radio" name={`${id}-period`} value={value} checked={period === value} onChange={set('period')} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="hidden" aria-hidden="true">
            <label>Ne pas remplir<input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
          </div>
          {error && <p role="alert" className="font-georgia text-sm text-red-800">{error}</p>}
          <button type="submit" disabled={state === 'sending'}
            className="min-h-12 w-full rounded-xl bg-deep px-4 py-3 font-georgia text-sm font-semibold text-gold disabled:opacity-60">
            {state === 'sending' ? 'Enregistrement…' : 'Prévenez-moi'}
          </button>
          <p className="font-georgia text-xs text-mist">
            Vos coordonnées servent uniquement à vous proposer un rendez-vous. <a href="/confidentialite" target="_blank" rel="noopener" className="underline">Confidentialité</a>
          </p>
        </form>
      )}
    </div>
  )
}
