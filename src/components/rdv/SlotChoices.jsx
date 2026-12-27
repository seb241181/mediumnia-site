import { useState } from 'react'
import { dateLabel, deadlineLabel } from '../../lib/rdvReadyReplies.js'
import { titreSansTiret } from '../../lib/titreSansTiret.js'

// Lien envoyé par le secrétariat : les dates retenues pour cette personne.
// Elle en choisit une (les autres sont libérées après sa réservation) ou dit
// qu'aucune ne convient, ce qui les rend aussitôt à tous.
export default function SlotChoices({ data, services, onPick, onDecline }) {
  const [picked, setPicked] = useState(data.choices.length === 1 ? 0 : null)
  const [serviceSlug, setServiceSlug] = useState(data.service_slug || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = services.filter((s) => s.bookingMode === 'instant' && s.reservationPaymentCents > 0 && s.duration_min === data.duration_min)
  const many = data.choices.length > 1
  const service = open.find((s) => s.slug === serviceSlug)

  async function decline() {
    if (!window.confirm(many ? 'Libérer ces dates pour d’autres personnes ?' : 'Libérer cette date pour d’autres personnes ?')) return
    setBusy(true)
    setError('')
    const failed = await onDecline()
    if (failed) { setBusy(false); setError(failed) }
  }

  return (
    <div>
      <h2 className="font-georgia font-medium text-xl">{data.first_name ? `${data.first_name}, ` : ''}{many ? 'choisissez votre date' : 'confirmez votre date'}</h2>
      <p className="mt-2 mb-5 font-georgia text-sm leading-relaxed text-mist">
        {many ? 'Ces dates sont gardées pour vous' : 'Cette date est gardée pour vous'} jusqu’au {deadlineLabel(data.choices.map((c) => c.expires_at).sort()[0])}. Personne d’autre ne peut {many ? 'les' : 'la'} réserver.
      </p>
      <div className="grid gap-3" role="radiogroup" aria-label="Dates gardées pour vous">
        {data.choices.map((choice, i) => (
          <button key={choice.starts_at} type="button" role="radio" aria-checked={picked === i} onClick={() => setPicked(i)}
            className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left font-georgia text-base text-deep transition-colors ${picked === i ? 'border-gold bg-gold/15 font-semibold' : 'border-gold/30 bg-white hover:border-gold'}`}>
            <span aria-hidden="true" className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-xs ${picked === i ? 'border-gold bg-gold text-deep' : 'border-gold/50'}`}>{picked === i ? '✓' : ''}</span>
            <span className="first-letter:uppercase">{dateLabel(choice)}</span>
          </button>
        ))}
      </div>
      {data.service_slug
        ? service && <p className="mt-4 font-georgia text-sm text-deep">Séance : <strong>{titreSansTiret(service.title)}</strong> · {service.priceLabel}</p>
        : (
          <label className="mt-5 block font-georgia text-sm font-semibold text-deep">Votre séance
            <select value={serviceSlug} onChange={(e) => setServiceSlug(e.target.value)} className="mt-1 block w-full min-w-0 rounded-xl border border-gold/35 bg-white px-3 py-3 font-georgia text-base font-normal text-deep">
              <option value="">Choisissez votre séance</option>
              {open.map((s) => <option key={s.slug} value={s.slug}>{titreSansTiret(s.title)} · {s.priceLabel}</option>)}
            </select>
          </label>
        )}
      <button type="button" disabled={busy || picked === null || !service} onClick={() => onPick(data.choices[picked], service.slug)}
        className="mt-6 w-full rounded-xl bg-gold py-4 font-georgia font-bold text-deep transition-colors hover:bg-gold/90 disabled:opacity-40">
        Continuer →
      </button>
      {error && <p role="alert" className="mt-3 font-georgia text-sm text-red-800">{error}</p>}
      <button type="button" disabled={busy} onClick={decline} className="mt-4 w-full py-2 font-georgia text-sm text-deep underline underline-offset-4">
        {many ? 'Aucune de ces dates ne me convient' : 'Cette date ne me convient pas'}
      </button>
      <p className="mt-2 text-center font-georgia text-xs text-mist">Vous pourrez alors choisir une autre place sur le calendrier.</p>
    </div>
  )
}
