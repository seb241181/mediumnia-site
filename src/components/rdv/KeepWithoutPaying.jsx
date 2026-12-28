import { useEffect, useRef } from 'react'

// Le paiement n'a pas abouti : le rendez-vous est gardé quand même.
// Visio refusée (auto) : enregistrée sans clic, le RIB part par e-mail. En présence : un bouton, réglé le jour même.
export default function KeepWithoutPaying({ bank, focus, auto, amount, price, inPerson }) {
  const ref = useRef(null)
  const started = useRef(false)
  const possible = Boolean(bank.enabled && bank.startsAt && bank.enoughTime)
  const { submit } = bank
  // Après un refus ou une fenêtre fermée, la proposition doit être sous les yeux.
  useEffect(() => { if (focus) ref.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }) }, [focus, possible])
  useEffect(() => {
    if (!auto || !possible || started.current) return
    started.current = true
    void submit({ afterFailure: true })
  }, [auto, possible, submit])
  if (!possible) return null
  if (auto && !bank.error) return (
    <section ref={ref} role="status" className="mb-4 rounded-2xl border-2 border-gold bg-white p-4 sm:p-5">
      <p className="font-georgia text-lg font-semibold leading-snug text-deep">Le paiement n’est pas passé, mais nous gardons votre rendez-vous.</p>
      <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">Un instant, nous l’enregistrons. Vous allez recevoir un e-mail avec le RIB.</p>
    </section>
  )
  return (
    <section ref={ref} aria-label="Enregistrer mon rendez-vous quand même" className="mb-4 rounded-2xl border-2 border-gold bg-white p-4 sm:p-5">
      <p className="font-georgia text-lg font-semibold leading-snug text-deep">{!focus ? 'Le paiement ne passe pas ? Gardez votre rendez-vous.'
        : inPerson ? 'Le paiement par PayPal n’a pas fonctionné, mais vous pouvez tout de même valider votre rendez-vous.'
          : 'Le paiement n’est pas passé, mais vous pouvez tout de même valider votre rendez-vous.'}</p>
      <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">
        Vous n’avez rien à payer maintenant et votre horaire est réservé tout de suite.{' '}
        {inPerson
          ? <strong className="font-semibold text-deep">Le solde, {price}, sera réglé le jour même.</strong>
          : <><strong className="font-semibold text-deep">Un RIB vous sera transmis par e-mail</strong> pour faire un virement de {amount} avant la séance.</>}
      </p>
      {bank.error && <p role="alert" className="mt-3 font-georgia text-sm text-red-800">{bank.error}</p>}
      <button type="button" disabled={bank.busy} onClick={() => submit({ onSite: inPerson, afterFailure: true })}
        className="mt-4 min-h-12 w-full rounded-xl bg-gold px-4 py-3 font-georgia text-base font-semibold text-deep hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold/40 disabled:opacity-60">
        {bank.busy ? 'Enregistrement en cours…' : <>Enregistrer mon <span className="whitespace-nowrap">rendez-vous</span> quand même</>}
      </button>
    </section>
  )
}
