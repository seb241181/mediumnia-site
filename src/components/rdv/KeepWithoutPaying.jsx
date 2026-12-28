import { useEffect, useRef } from 'react'

// Le paiement n'a pas abouti : le rendez-vous peut être enregistré quand même.
export default function KeepWithoutPaying({ bank, focus, amount }) {
  const ref = useRef(null)
  // Après un refus ou une fenêtre fermée, la proposition doit être sous les yeux.
  useEffect(() => { if (focus) ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }) }, [focus])
  if (!bank.enabled || !bank.startsAt || !bank.enoughTime) return null
  return (
    <section ref={ref} aria-label="Enregistrer mon rendez-vous quand même" className="mb-4 rounded-2xl border-2 border-gold bg-white p-4 sm:p-5">
      <p className="font-georgia text-lg font-semibold leading-snug text-deep">{focus ? 'Le paiement n’est pas passé, mais vous pouvez tout de même valider votre rendez-vous.' : 'Le paiement ne passe pas ? Gardez votre rendez-vous.'}</p>
      <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">
        Vous n’avez rien à payer maintenant. Votre horaire est réservé tout de suite et vous recevez le RIB par e-mail :
        vous ferez un virement de {amount} avant la séance.
      </p>
      {bank.error && <p role="alert" className="mt-3 font-georgia text-sm text-red-800">{bank.error}</p>}
      <button type="button" disabled={bank.busy} onClick={bank.submit}
        className="mt-4 min-h-12 w-full rounded-xl bg-gold px-4 py-3 font-georgia text-base font-semibold text-deep hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold/40 disabled:opacity-60">
        {bank.busy ? 'Enregistrement en cours…' : <>Enregistrer mon <span className="whitespace-nowrap">rendez-vous</span> quand même</>}
      </button>
    </section>
  )
}
