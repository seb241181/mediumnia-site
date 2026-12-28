import { useEffect, useState } from 'react'
import BankPendingDetails from './BankPendingDetails.jsx'
import { titreSansTiret } from '../../lib/titreSansTiret.js'

const when = (iso) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso))
const euros = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} €`
const SAID = {
  taken: ['Cet horaire n’est plus libre', 'Quelqu’un l’a réservé entre-temps. Choisissez une autre place, cela prend une minute.'],
  too_close: ['Votre séance est trop proche', 'Il reste moins de 24 h. Écrivez-nous à contact@mediumia.fr, ou choisissez une autre place.'],
  already: ['Vous avez déjà réservé', 'Une réservation plus récente existe à votre nom. Vous n’avez rien à faire.'],
  confirmed: ['Votre rendez-vous est confirmé', 'Tout est en ordre, vous n’avez rien à faire.'],
  paying: ['Votre paiement est en cours de vérification', 'Ne payez pas une seconde fois. Revenez dans quelques minutes.'],
  closed: ['Ce lien n’est plus utilisable', 'Choisissez une place, ou écrivez-nous à contact@mediumia.fr.'],
}

// Lien de l'e-mail « Enregistrer mon rendez-vous » : #garder=<identifiant>
export default function KeepBooking({ reference, onChooseOther, onBack }) {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    fetch(`/api/rdv-config?keepBookingAction=1&ref=${encodeURIComponent(reference)}`, { cache: 'no-store' })
      .then(async r => { if (r.status === 404) return { state: 'closed' }; if (!r.ok) throw new Error('unavailable'); return r.json() })
      .then(v => { if (active) setData(v) })
      .catch(() => { if (active) setError('La page ne répond pas pour le moment. Réessayez dans une minute.') })
    return () => { active = false }
  }, [reference])

  async function keep() {
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/rdv-config?keepBookingAction=1', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: reference }) })
      if (!response.ok) throw new Error('unavailable')
      setData({ ...await response.json(), afterFailure: true })
      window.scrollTo(0, 0)
    } catch { setError('L’enregistrement n’a pas abouti. Réessayez : vous ne réserverez pas deux fois.') }
    finally { setBusy(false) }
  }

  const said = SAID[data?.state]
  const other = ['taken', 'too_close', 'closed'].includes(data?.state)
  return (
    <main className="cosmic-page cosmic-page--rdv min-h-screen bg-cream px-5 py-16 text-deep">
      <div className="mx-auto max-w-xl rounded-3xl border border-gold/30 bg-white/80 p-6 font-georgia sm:p-10">
        {!data && !error && <p role="status" className="text-mist">Un instant…</p>}
        {data?.state === 'free' && (
          <>
            <p className="text-xs uppercase tracking-[.16em] text-gold">Votre rendez-vous</p>
            <h1 className="mt-3 text-2xl font-semibold">Cet horaire est encore libre</h1>
            <div className="mt-5 space-y-2 rounded-xl border border-gold/20 bg-cream/70 p-5 text-base">
              <p className="font-semibold">{titreSansTiret(data.title)}</p>
              <p>{when(data.startsAt)}</p>
            </div>
            <p className="mt-5 text-sm leading-relaxed text-mist">
              Rien à payer maintenant et votre horaire est réservé tout de suite.{' '}
              {data.onSite
                ? <strong className="font-semibold text-deep">Le solde, {euros(data.priceCents)}, sera réglé le jour même.</strong>
                : <><strong className="font-semibold text-deep">Un RIB vous sera transmis par e-mail</strong> pour faire un virement de {euros(data.amountCents)} avant la séance.</>}
            </p>
            <button type="button" disabled={busy} onClick={keep} className="mt-6 min-h-12 w-full rounded-xl bg-gold px-4 py-3 text-base font-semibold text-deep hover:brightness-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold/40 disabled:opacity-60">
              {busy ? 'Enregistrement en cours…' : 'Enregistrer mon rendez-vous'}
            </button>
            <p className="mt-4 text-xs leading-relaxed text-mist">
              Les <a href="/conditions-rdv" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">conditions de réservation et d’annulation</a> que vous avez acceptées s’appliquent.
            </p>
            <button type="button" onClick={onChooseOther} className="mt-3 min-h-11 text-sm underline underline-offset-4">Choisir un autre horaire</button>
          </>
        )}
        {data?.state === 'kept' && <BankPendingDetails result={data} title={titreSansTiret(data.title)} when={when(data.startsAt)} />}
        {said && (
          <>
            <h1 className="text-2xl font-semibold">{said[0]}</h1>
            <p className="mt-4 text-base leading-relaxed text-mist">{said[1]}</p>
            {other && <button type="button" onClick={onChooseOther} className="mt-6 min-h-12 w-full rounded-xl bg-gold px-4 py-3 text-base font-semibold text-deep">Voir les places libres</button>}
          </>
        )}
        {error && <p role="alert" className="mt-5 text-sm text-red-800">{error}</p>}
        {data?.state !== 'free' && <button type="button" className="mt-7 min-h-11 rounded-lg border border-gold/35 px-5 py-3 text-sm" onClick={onBack}>Retour à MediumIA</button>}
      </div>
    </main>
  )
}
