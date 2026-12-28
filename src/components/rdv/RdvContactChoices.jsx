// Compléments du formulaire de réservation :
// - consultation à distance : WhatsApp ou FaceTime (jamais de lien de visio) ;
// - proposition, facultative, de créer son espace personnel MediumIA.
// Aucun de ces choix ne déclenche d'action avant le paiement : le créneau et
// le règlement ne sont jamais retardés.

import { MARKETING_CONSENT_HINT, MARKETING_CONSENT_TEXT } from '../../../lib/marketingConsentText.js'

const CHANNELS = [
  ['whatsapp', 'WhatsApp'],
  ['facetime', 'FaceTime'],
]

const card = (active) => `flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 font-georgia text-sm transition-colors ${active ? 'border-gold bg-gold/10 text-deep' : 'border-gold/25 bg-white text-deep hover:border-gold/60'}`

export function VideoChannelField({ id, value, onChange, error }) {
  return (
    <fieldset id={id}>
      <legend className="mb-1.5 block font-georgia text-xs uppercase tracking-[0.12em] text-mist">
        WhatsApp ou FaceTime ? <span className="text-gold">*</span>
      </legend>
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Moyen de contact pour la consultation à distance">
        {CHANNELS.map(([id, text]) => (
          <label key={id} className={card(value === id)}>
            <input type="radio" name="rdv-video-channel" value={id} checked={value === id} onChange={() => onChange(id)} className="h-4 w-4 accent-[#C9A84C]" />
            <span className="font-semibold">{text}</span>
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 font-georgia text-sm text-red-700">{error}</p>}
    </fieldset>
  )
}

// Case décochée : sans choix, la réservation continue simplement sans compte.
export function AccountChoice({ value, onChange }) {
  return (
    <div className="rounded-xl border border-gold/25 bg-white px-4 py-3">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name="rdv-account-choice" checked={value === 'yes'} onChange={(event) => onChange(event.target.checked ? 'yes' : 'no')} className="mt-0.5 h-5 w-5 shrink-0 accent-[#C9A84C]" />
        <span className="font-georgia text-sm leading-relaxed text-deep">
          Créer mon espace MediumIA gratuitement
          <span className="mt-1 block text-xs text-mist">Facultatif. Vos rendez-vous et vos règlements au même endroit. Un code vous sera envoyé par e-mail après la confirmation.</span>
        </span>
      </label>
      <p className="mt-1 pl-8 font-georgia text-xs leading-relaxed text-mist">
        <a href="/mon-espace" target="_blank" rel="noopener" className="inline-block py-1 text-gold underline">Déjà un espace ? Se connecter</a> (nouvel onglet)
      </p>
    </div>
  )
}

export function SignedInNotice({ email }) {
  return (
    <p className="rounded-xl border border-gold/30 bg-gold/[.06] px-4 py-3 font-georgia text-sm leading-relaxed text-deep">
      Vous êtes connecté à votre espace MediumIA{email ? <> (<span className="break-all">{email}</span>)</> : null}. Ce rendez-vous y apparaîtra s’il est réservé avec cette adresse.
    </p>
  )
}

// Actualités par e-mail : case décochée, facultative, distincte des conditions
// de vente. Ne conditionne ni la réservation ni les e-mails de rendez-vous.
export function MarketingConsentField({ checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gold/25 bg-white px-4 py-3">
      <input type="checkbox" name="rdv-marketing-opt-in" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#C9A84C]" />
      <span className="font-georgia text-sm leading-relaxed text-deep">
        {MARKETING_CONSENT_TEXT}
        <span className="mt-1 block text-xs text-mist">{MARKETING_CONSENT_HINT}</span>
      </span>
    </label>
  )
}
