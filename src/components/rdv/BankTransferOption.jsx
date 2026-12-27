import { useEffect, useState } from 'react'

// Paiement par virement : pas d'annonce "payé" avant validation humaine.
// Possible jusqu'à 24 h avant la séance ; sous 4 jours, on demande un virement instantané. Le serveur revalide.
export default function BankTransferOption({
  practitionerSlug,service,dateStr,time,customer,checkoutId,
  paymentChoice,consentsReady,selectedModality,onBankPending,onUnavailable,offerToken,
}) {
  const [config,setConfig]=useState({enabled:false,minLeadHours:24,instantUnderHours:96})
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [expanded,setExpanded]=useState(false)
  useEffect(()=>{
    let active=true
    fetch('/api/rdv-config?bankBookingAction=config')
      .then(r=>r.ok?r.json():{enabled:false})
      .then(v=>{if(active)setConfig(v)})
      .catch(()=>{})
    return ()=>{active=false}
  },[])
  const startsAt=dateStr&&time?new Date(dateStr+'T'+time+':00'):null
  const hoursLeft=startsAt&&Number.isFinite(startsAt.getTime())?(startsAt.getTime()-Date.now())/3600000:0
  const enoughTime=hoursLeft>(config.minLeadHours||24)
  const instant=hoursLeft<(config.instantUnderHours||96)
  if(config.enabled && !offerToken && startsAt && !enoughTime) return (
    <p className="rounded-xl border border-gold/20 bg-gold/5 px-4 py-3 font-georgia text-sm leading-relaxed text-mist">
      Votre séance est dans moins de 24 h : le virement n’est plus possible en ligne.
      Si PayPal ou la carte ne passe pas, ouvrez « Une difficulté pour réserver ? » juste au-dessus.
    </p>
  )
  if(!config.enabled || offerToken || !enoughTime) return null
  async function submit() {
    if(busy||!consentsReady)return
    setBusy(true);setError('')
    try {
      const response=await fetch('/api/rdv-config?bankBookingAction=create',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          practitioner_slug:practitionerSlug,service_slug:service.slug,date:dateStr,time,
          customer,client_checkout_id:checkoutId,
          payment_choice:paymentChoice,termsAccepted:true,earlyPerformance:true,
        }),
      })
      const data=await response.json()
      if(!response.ok||!data.pending){
        if(data.error==='slot_unavailable')onUnavailable?.({code:'slot_held'})
        else setError({
          bank_too_close:'Votre séance est dans moins de 24 h : le virement n’est plus possible en ligne.',
          payment_in_progress:'Votre paiement PayPal est en cours de vérification. Ne payez pas une seconde fois : attendez quelques minutes, puis contactez le secrétariat si besoin.',
          bank_request_rate_limited:'Trop de tentatives. Réessayez plus tard ou contactez MediumIA.',
          checkout_context_changed:'Ce formulaire a changé. Revenez au choix du créneau et recommencez.',
        }[data.error]||'Le virement ne peut pas être préparé actuellement. Contactez le secrétariat avant tout règlement.')
        return
      }
      onBankPending?.(data)
    } catch {setError('Connexion indisponible. Ne payez pas à nouveau. Contactez le secrétariat.')}
    finally {setBusy(false)}
  }
  return (
    <section id="rdv-bank-transfer" className="scroll-mt-20">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="rdv-bank-transfer-details"
        onClick={() => setExpanded(open => !open)}
        className="flex min-h-[55px] w-full items-center justify-center gap-3 rounded-md bg-deep px-4 py-3 font-georgia text-base font-semibold text-cream transition hover:bg-deep/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold/40"
      >
        <span>{instant ? 'Virement bancaire instantané' : 'Virement bancaire'}</span>
        <span aria-hidden="true" className="text-xl">{expanded ? '−' : '+'}</span>
      </button>
      {expanded && (
      <div id="rdv-bank-transfer-details" className="mt-3 rounded-xl border border-gold/30 bg-white/80 p-4">
      <p className="font-georgia text-xs uppercase tracking-[.16em] text-gold">Paiement par virement : mode d’emploi</p>
      <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">
        Vous pouvez effectuer un virement pour les arrhes ou pour la totalité.
        Le créneau sera <strong>réservé</strong>. Votre virement restera à vérifier par Sébastien.
        Merci d’effectuer le règlement avant la séance.
      </p>
      {instant&&<p className="mt-2 rounded-lg bg-gold/10 px-3 py-2 font-georgia text-sm font-semibold leading-relaxed text-deep">
        Votre séance est proche : choisissez « virement instantané » dans votre banque et faites-le aujourd’hui. Il arrive en général en quelques secondes.
      </p>}
      <p className="mt-2 font-georgia text-xs text-mist">
        Le RIB et la référence à indiquer seront affichés après votre demande
        et envoyés par e-mail. Pensez à vérifier votre dossier spam.
      </p>
      {error&&<p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
      <button type="button" disabled={!consentsReady||busy} onClick={submit}
        className="mt-4 w-full rounded-xl border border-gold/50 bg-deep px-4 py-3 font-georgia text-sm font-semibold text-cream disabled:opacity-50">
        {busy?'Réservation provisoire en cours…':'Bloquer mon créneau et recevoir le RIB'}
      </button>
      {!consentsReady&&<p className="mt-2 text-xs text-mist">Acceptez d’abord les conditions de réservation ci-dessus.</p>}
      </div>
      )}
    </section>
  )
}
