import { useEffect, useId, useState } from 'react'
import PublicPageNav from './PublicPageNav'
import LegalFooter from './LegalFooter'
import { DEFAULT_WORKSHOP } from '../../lib/newsletterMessage.js'

// « Les ateliers reviennent en 2027 » : aucune date annoncée. La page sert à savoir
// qui viendrait, et pour quoi, avant de réserver un lieu.

const MOMENTS = [['week', 'En semaine'], ['weekend', 'Le week-end'], ['any', 'Peu importe']]
const ERRORS = {
  first_name_required: 'Indiquez votre prénom.',
  invalid_email: 'Cet e-mail est à vérifier.',
  invalid_postal_code: 'Le code postal comporte cinq chiffres.',
}

const inputClass = 'w-full rounded-xl border border-gold/40 bg-white px-4 py-3 font-georgia text-base text-deep focus:border-gold focus:outline-none'
const labelClass = 'mb-1.5 block font-georgia text-sm font-semibold text-deep'
const chip = (on) => `inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 py-2 font-georgia text-sm text-deep focus-within:outline focus-within:outline-2 focus-within:outline-gold ${on ? 'border-gold bg-gold/25 font-semibold' : 'border-gold/40 bg-white'}`

export default function AteliersPage({ onBack, onNavigate }) {
  const id = useId()
  const [form, setForm] = useState({ firstName: '', email: '', themes: [], moment: 'any', postalCode: '', website: '' })
  const [state, setState] = useState('idle')
  const [error, setError] = useState('')
  const [source] = useState(() => {
    const src = new URLSearchParams(window.location.search).get('src')
    return ['nouvelles', 'accueil', 'conferences'].includes(src) ? src : 'direct'
  })

  // Intitulés, places et lieu réglés par Sébastien.
  const [workshop, setWorkshop] = useState(null)
  useEffect(() => {
    let active = true
    fetch('/api/rdv-book?action=atelier', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((data) => { if (active) setWorkshop(Array.isArray(data?.themes) && data.themes.length ? data : DEFAULT_WORKSHOP) })
    return () => { active = false }
  }, [])

  useEffect(() => { document.title = 'Les ateliers reviennent en 2027 · MediumIA' }, [])

  const set = (field) => (event) => { setError(''); setForm((current) => ({ ...current, [field]: event.target.value })) }
  const toggle = (theme) => () => setForm((current) => ({
    ...current, themes: current.themes.includes(theme) ? current.themes.filter((t) => t !== theme) : [...current.themes, theme],
  }))

  async function submit(event) {
    event.preventDefault()
    if (state === 'sending') return
    if (!form.firstName.trim()) { setError(ERRORS.first_name_required); return }
    if (!form.email.trim()) { setError('Indiquez votre e-mail.'); return }
    setState('sending')
    setError('')
    try {
      const response = await fetch('/api/rdv-book?action=atelier', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          first_name: form.firstName.trim(), email: form.email.trim(), themes: form.themes, moment: form.moment,
          postal_code: form.postalCode.trim(), source, website: form.website,
        }),
      })
      const body = await response.json().catch(() => ({}))
      if (response.ok && body.ok) { setState('done'); return }
      setError(response.status === 429 ? 'Trop de demandes ont été envoyées. Réessayez plus tard.' : ERRORS[body.error] || 'Votre réponse n’a pas pu être enregistrée. Réessayez dans un instant.')
    } catch {
      setError('Connexion interrompue. Réessayez.')
    }
    setState('idle')
  }

  return (
    <div className="cosmic-page min-h-screen bg-cream text-deep">
      <PublicPageNav onHome={onBack} />
      <main className="mx-auto max-w-2xl px-5 pb-16 pt-6 md:pt-12">
        <p className="text-center font-georgia text-xs uppercase tracking-[0.2em] text-[#8a6a1c]">Ateliers en présence</p>
        <h1 className="mt-3 text-center font-georgia text-3xl font-medium leading-tight md:text-5xl">Les ateliers reviennent en 2027</h1>
        <p className="mx-auto mt-5 max-w-xl text-center font-georgia text-base leading-relaxed">
          J’ai envie de vous retrouver en vrai, pour échanger et pratiquer ensemble. Avant de fixer une date, dites-moi si l’idée vous plaît.
        </p>
        {(workshop?.address || workshop?.places) && (
          <p className="mx-auto mt-5 w-fit max-w-full rounded-2xl border border-gold/50 bg-white/80 px-5 py-3 text-center font-georgia text-base leading-relaxed">
            {workshop.address && <span className="block"><strong>Lieu envisagé :</strong> {workshop.address}</span>}
            {workshop.places && <span className="block"><strong>{workshop.places} place{workshop.places > 1 ? 's' : ''}</strong> par atelier</span>}
          </p>
        )}

        {state === 'done' ? (
          <div role="status" className="mt-8 rounded-2xl border border-gold/50 bg-white p-6 text-center font-georgia">
            <p className="text-xl font-semibold">C’est noté, {form.firstName.trim()}. Merci !</p>
            <p className="mt-3 text-base leading-relaxed">Si une date est fixée, je vous préviens par e-mail. D’ici là, vous n’avez rien à faire.</p>
            <a href="/" className="mt-5 inline-block font-bold underline decoration-gold/60 underline-offset-4">Retour à MediumIA</a>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-8 space-y-5 rounded-2xl border border-gold/40 bg-white/80 p-5 md:p-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-first`} className={labelClass}>Prénom</label>
                <input id={`${id}-first`} type="text" autoComplete="given-name" maxLength={80} value={form.firstName} onChange={set('firstName')} className={inputClass} />
              </div>
              <div>
                <label htmlFor={`${id}-email`} className={labelClass}>E-mail</label>
                <input id={`${id}-email`} type="email" autoComplete="email" maxLength={254} value={form.email} onChange={set('email')} className={inputClass} />
              </div>
            </div>
            <fieldset>
              <legend className={labelClass}>Qu’est-ce qui vous attire ?</legend>
              <div className="flex min-h-11 flex-wrap gap-2">
                {(workshop?.themes || []).map((value) => (
                  <label key={value} className={chip(form.themes.includes(value))}>
                    <input type="checkbox" checked={form.themes.includes(value)} onChange={toggle(value)} className="sr-only" />{value}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className={labelClass}>Vous seriez plutôt disponible</legend>
              <div className="flex flex-wrap gap-2">
                {MOMENTS.map(([value, label]) => (
                  <label key={value} className={chip(form.moment === value)}>
                    <input type="radio" name={`${id}-moment`} value={value} checked={form.moment === value} onChange={set('moment')} className="sr-only" />{label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={`${id}-postal`} className={labelClass}>Code postal <span className="font-normal">(facultatif{workshop?.address ? '' : ', pour choisir le lieu'})</span></label>
              <input id={`${id}-postal`} type="text" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={form.postalCode} onChange={set('postalCode')} className={`${inputClass} max-w-40`} />
            </div>
            <div className="hidden" aria-hidden="true">
              <label>Ne pas remplir<input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} /></label>
            </div>
            {error && <p role="alert" className="font-georgia text-sm text-red-800">{error}</p>}
            <button type="submit" disabled={state === 'sending'} className="min-h-14 w-full rounded-xl bg-gold px-4 py-3 font-georgia text-base font-bold text-deep disabled:opacity-60">
              {state === 'sending' ? 'Un instant…' : 'Oui, ça m’intéresse'}
            </button>
            <p className="text-center font-georgia text-sm text-mist">
              Gratuit et sans engagement. Votre e-mail sert uniquement à vous prévenir des ateliers. <a href="/confidentialite" target="_blank" rel="noopener" className="underline">Confidentialité</a>
            </p>
          </form>
        )}
      </main>
      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
