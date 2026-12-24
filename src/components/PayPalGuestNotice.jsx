// Information sur le paiement invité : PayPal décide de sa disponibilité
// pour chaque transaction. N'invente pas un second système d'encaissement CB.
const TITLE = 'Pas de compte PayPal ? Ce n’est pas forcément nécessaire !'
const DETAIL = 'Si PayPal affiche « Carte bancaire » ou « Carte de débit ou de crédit », choisissez cette option pour payer en une fois sans créer de compte PayPal. L’option dépend de PayPal et peut ne pas être proposée pour certains paiements.'

// « folded » : le titre reste visible, le détail s'ouvre au toucher.
export default function PayPalGuestNotice({ className = '', folded = false }) {
  if (folded) {
    return (
      <details className={`font-georgia text-deep ${className}`}>
        <summary className="min-h-11 cursor-pointer py-3 text-center text-xs text-mist underline decoration-gold/50 underline-offset-4">Pas de compte PayPal ?</summary>
        <p className="rounded-xl border border-gold/35 bg-gold/10 px-4 py-3 text-xs leading-relaxed">{DETAIL}</p>
      </details>
    )
  }
  return (
    <aside role="note" aria-label="Payer sans compte PayPal" className={`rounded-xl border border-gold/35 bg-gold/10 px-4 py-3 font-georgia text-deep ${className}`}>
      <p className="text-sm font-semibold leading-relaxed">{TITLE}</p>
      <p className="mt-1 text-xs leading-relaxed text-mist">{DETAIL}</p>
    </aside>
  )
}
