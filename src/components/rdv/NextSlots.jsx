import { useEffect, useState } from 'react'
import { fetchNextSlots, slotLabel } from '../../lib/rdvNextSlots.js'

// Les prochains créneaux libres, visibles dès que la prestation est choisie.
// Un geste choisit le jour et l'heure. Lecture seule : rien n'est réservé ici,
// et la disponibilité est revérifiée au paiement. En cas de panne ou d'agenda
// complet, le calendrier placé dessous reste la référence.
export default function NextSlots({ practitionerSlug, serviceSlug, horizonDays, onPick, onShown, fallback = null }) {
  const [slots, setSlots] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchNextSlots({ practitionerSlug, serviceSlug, horizonDays, signal: controller.signal })
      .then(found => {
        if (controller.signal.aborted) return
        setSlots(found)
        if (found.length) onShown?.()
      })
      .catch(() => { if (!controller.signal.aborted) setSlots([]) })
    return () => controller.abort()
  }, [practitionerSlug, serviceSlug, horizonDays]) // eslint-disable-line react-hooks/exhaustive-deps

  if (slots?.length === 0) return fallback

  return (
    <section aria-labelledby="rdv-next-slots" className="mb-5 rounded-2xl border border-gold/40 bg-white/70 p-4" aria-busy={slots === null}>
      <h3 id="rdv-next-slots" className="font-georgia text-sm font-semibold text-deep">
        {slots?.length === 1 ? 'Prochaine place libre' : 'Prochaines places libres'}
      </h3>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {slots === null
          ? [0, 1, 2].map(i => <div key={i} aria-hidden="true" className="h-14 animate-pulse rounded-xl bg-gold/10 sm:h-[4.5rem]" />)
          : slots.map(slot => {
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
      <p className="mt-3 font-georgia text-xs text-mist">Une autre date ? Choisissez dans le calendrier.</p>
    </section>
  )
}
