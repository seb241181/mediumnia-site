import { useEffect, useState } from 'react'
import { MOMENTS, WANTED, fetchNextSlots, slotLabel, startsLate } from '../../lib/rdvNextSlots.js'

// Les prochains créneaux libres, visibles dès que la prestation est choisie.
// Un geste choisit le jour et l'heure. Lecture seule : rien n'est réservé ici,
// et la disponibilité est revérifiée au paiement. En cas de panne ou d'agenda
// complet, le calendrier placé dessous reste la référence.
// Le moment de la journée évite d'ouvrir les jours un par un.
export default function NextSlots({ practitionerSlug, serviceSlug, horizonDays, moment = 'any', onMoment, onEarlier, onPick, onShown, fallback = null }) {
  const [slots, setSlots] = useState(null)
  const [more, setMore] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setSlots(null)
    setMore(false)
    fetchNextSlots({ practitionerSlug, serviceSlug, horizonDays, moment, most: 6, signal: controller.signal })
      .then(found => {
        if (controller.signal.aborted) return
        setSlots(found)
        if (found.length) onShown?.()
      })
      .catch(() => { if (!controller.signal.aborted) setSlots([]) })
    return () => controller.abort()
  }, [practitionerSlug, serviceSlug, horizonDays, moment]) // eslint-disable-line react-hooks/exhaustive-deps

  if (slots?.length === 0 && moment === 'any') return fallback

  const shown = more ? slots : slots?.slice(0, WANTED)

  return (
    <section aria-labelledby="rdv-next-slots" className="mb-5 rounded-2xl border border-gold/40 bg-white/70 p-4" aria-busy={slots === null}>
      <h3 id="rdv-next-slots" className="font-georgia text-sm font-semibold text-deep">
        {slots?.length === 1 ? 'Prochaine place libre' : 'Prochaines places libres'}
      </h3>
      <div role="group" aria-label="Moment de la journée" className="mt-3 flex flex-wrap gap-1.5">
        {MOMENTS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={moment === value} onClick={() => { if (moment !== value) onMoment(value) }}
            className={`min-h-11 rounded-full border px-3 font-georgia text-sm text-deep ${moment === value ? 'border-gold bg-gold/25 font-semibold' : 'border-gold/30 bg-white'}`}>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {slots === null
          ? [0, 1, 2].map(i => <div key={i} aria-hidden="true" className="h-14 animate-pulse rounded-xl bg-gold/10 sm:h-[4.5rem]" />)
          : shown.map(slot => {
            const { day, hour } = slotLabel(slot)
            return (
              <button key={`${slot.date}-${slot.time}`} type="button" onClick={() => onPick(slot)}
                className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-gold/40 bg-gold/10 px-4 py-2.5 text-left font-georgia text-deep transition-colors hover:border-gold hover:bg-gold/20 sm:flex-col sm:items-start sm:justify-center sm:gap-0.5">
                <span className="text-sm first-letter:uppercase">{day}</span>
                <span className="text-lg font-semibold">{hour}</span>
              </button>
            )
          })}
      </div>
      {slots?.length === 0 && <p role="status" className="font-georgia text-sm text-deep">Aucune place trouvée à ce moment de la journée. Essayez un autre moment, ou le calendrier.</p>}
      {slots?.length > WANTED && !more && (
        <button type="button" onClick={() => setMore(true)} className="mt-2 min-h-11 w-full rounded-xl border border-gold/30 bg-white font-georgia text-sm font-semibold text-deep">
          Voir plus de places
        </button>
      )}
      {slots && startsLate(slots) && (
        <button type="button" onClick={onEarlier} className="mt-2 block min-h-11 w-full text-left font-georgia text-sm text-mist">
          Vous cherchez plus tôt ? <span className="font-semibold text-deep underline decoration-gold/60 underline-offset-4">Prévenez-moi si une place se libère</span>
        </button>
      )}
      <p className="mt-2 font-georgia text-xs text-mist">Une autre date ? Choisissez dans le calendrier.</p>
    </section>
  )
}
