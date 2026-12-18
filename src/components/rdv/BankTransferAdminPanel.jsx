import { useCallback, useEffect, useState } from 'react'
import BankRequestSecretariatTools from './BankRequestSecretariatTools.jsx'

const money=n=>(Number(n)/100).toFixed(2).replace('.',',')+' €'
const when=d=>new Intl.DateTimeFormat('fr-FR',{
  dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Paris',
}).format(new Date(d))
export default function BankTransferAdminPanel({practitionerId,session,onChanged}) {
  const [rows,setRows]=useState([])
  const [refundRows,setRefundRows]=useState([])
  const [loading,setLoading]=useState(false)
  const [busy,setBusy]=useState(null)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const token=session?.access_token
  const load=useCallback(async()=>{
    if(!token||!practitionerId)return
    setLoading(true)
    try{
      const res=await fetch('/api/rdv-admin?action=bank-bookings&practitioner_id='+encodeURIComponent(practitionerId),{
        headers:{Authorization:'Bearer '+token},
      })
      const data=await res.json()
      if(!res.ok)throw new Error(data.error||'lecture impossible')
      setRows(data.requests||[])
      setRefundRows(data.refunds_to_review||[])
    }catch{setError('Impossible de récupérer les virements en attente.')}
    finally{setLoading(false)}
  },[practitionerId,token])
  useEffect(()=>{void load()},[load])
  async function act(row,op){
    const msg=op==='confirm'
      ? 'Avez-vous vérifié sur votre compte bancaire la réception du virement de '+money(row.amount_cents)+' (référence '+row.reference+') ?'
      : 'Libérer manuellement le créneau de '+row.customer_name+' ? Vérifiez d’abord qu’aucun virement n’a été reçu.'
    if(!window.confirm(msg))return
    setBusy(row.id);setError('');setNotice('')
    try{
      const response=await fetch('/api/rdv-admin?action=bank-bookings',{
        method:'POST',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({practitioner_id:practitionerId,request_id:row.id,op}),
      })
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'operation_refused')
      setNotice(op==='confirm'
        ? 'Virement comptabilisé ; rendez-vous confirmé.'+(data.googleSync==='failed'?' Vérifiez sa présence dans Google Agenda.':'')
        : 'Créneau libéré sur votre décision.')
      await load();onChanged?.();window.dispatchEvent(new Event('mediumia:finance-saved'))
    }catch{setError('Opération impossible. Vérifiez le statut et contactez l’assistance technique si nécessaire.')}
    finally{setBusy(null)}
  }
  async function resendRib(row){
    if(!window.confirm('Renvoyer le RIB et la référence '+row.reference+' à '+row.customer_email+' ?'))return
    setBusy(row.id);setError('');setNotice('')
    try{
      const response=await fetch('/api/rdv-admin?action=bank-bookings',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({practitioner_id:practitionerId,request_id:row.id,op:'resend_rib'})})
      const data=await response.json().catch(()=>({}))
      if(response.status===429||data.error==='rib_recently_sent')setError('RIB déjà renvoyé il y a moins de 10 minutes.')
      else if(!response.ok)setError('Renvoi impossible : la demande n’est plus en attente.')
      else setNotice(data.email_status==='sent'?'RIB renvoyé par e-mail.':'Renvoi enregistré, mais l’e-mail n’a pas pu partir : communiquez le RIB par téléphone.')
      await load()
    }catch{setError('Renvoi impossible pour le moment.')}finally{setBusy(null)}
  }
  const pending=rows.filter(r=>r.status==='pending'||r.status==='expired').sort((a,b)=>Number(a.status==='expired')-Number(b.status==='expired')||Date.parse(a.starts_at)-Date.parse(b.starts_at))
  const googleAlerts=rows.filter(r=>r.google_alert&&!pending.includes(r))
  return (
    <section className="rounded-2xl border border-gold/25 bg-white/60 p-4 sm:p-6">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <div>
          <p className="font-georgia text-[11px] uppercase tracking-[.18em] text-gold">Paiements en attente</p>
          <h2 className="font-georgia text-lg font-medium">Virements bancaires</h2>
        </div>
        <button onClick={load} disabled={loading} className="rounded-lg border border-gold/30 px-3 py-2 text-sm text-deep">
          {loading?'Actualisation…':'Actualiser'}
        </button>
      </div>
      <p className="font-georgia text-sm text-mist mb-4">
        Un créneau réservé par virement reste bloqué jusqu’à une décision manuelle. Le virement n’est pas réputé reçu tant que vous ne l’avez pas vérifié.
        Cliquez sur « Virement reçu » uniquement après l'avoir constaté sur votre relevé bancaire.
      </p>
      {error&&<p role="alert" className="text-red-800 text-sm mb-3">{error}</p>}
      {notice&&<p role="status" className="text-emerald-800 text-sm mb-3">{notice}</p>}
      {!loading&&!pending.length&&<p className="text-sm text-mist">Aucun virement en attente de validation.</p>}
      {refundRows.length>0&&(
        <div className="my-5 rounded-xl border border-amber-300 bg-amber-50/80 p-4">
          <h3 className="font-georgia font-semibold text-deep">Virements de rendez-vous annulés — à examiner</h3>
          <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">
            Le remboursement d'un virement n'est jamais automatique. Vérifiez les droits du client et
            demandez au payeur les coordonnées bancaires nécessaires. Après le virement de remboursement,
            conservez le justificatif pour votre comptabilité : cette rubrique ne comptabilise pas encore automatiquement les remboursements bancaires.
          </p>
          <div className="mt-3 space-y-3">
            {refundRows.map(row=>(
              <article key={row.request_id} className="rounded-lg border border-amber-200 bg-white p-3">
                <p className="font-georgia text-sm font-semibold">{row.customer_name} — {when(row.starts_at)}</p>
                <p className="mt-1 text-sm text-deep">Annulation enregistrée : {row.cancelled_at ? when(row.cancelled_at) : 'date indisponible'}</p>
                <p className="text-xs text-mist">Réf. {row.reference} · reçu initialement : {money(row.amount_cents)}</p>
                <p className="mt-2 text-sm font-georgia text-deep">
                  {row.recommended_refund_cents == null
                    ? 'Montant à vérifier manuellement (ancien contrat, annulation du praticien ou droit légal).'
                    : 'Remboursement restant indicatif : '+money(row.recommended_refund_cents)+' (sous réserve des droits légaux).'}
                </p>
                <a className="mt-2 inline-block text-xs text-gold underline" href={'mailto:'+row.customer_email}>Contacter le client</a>
              </article>
            ))}
          </div>
        </div>
      )}
      {googleAlerts.length>0&&(
        <div role="alert" className="my-5 rounded-xl border border-amber-300 bg-amber-50/80 p-4">
          <h3 className="font-georgia font-semibold text-deep">Google Agenda — événements à vérifier à la main</h3>
          <p className="mt-2 font-georgia text-xs leading-relaxed text-mist">
            La suppression automatique d’un événement jaune « Virement en attente » a échoué plusieurs fois. Ouvrez Google Agenda à ce créneau et supprimez l’événement jaune s’il est encore présent.
          </p>
          <ul className="mt-3 space-y-2">
            {googleAlerts.map(row=>(
              <li key={row.id} className="rounded-lg border border-amber-200 bg-white p-3 text-sm">
                <span className="font-georgia font-semibold">{row.customer_name}</span> — {when(row.starts_at)}
                <span className="block text-xs text-mist">Réf. {row.reference} · {row.status==='confirmed'?'virement confirmé':row.status==='cancelled'?'demande annulée':row.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-3">
        {pending.map(row=><article key={row.id} className="rounded-xl border border-gold/20 bg-white/75 p-4">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <p className="font-georgia font-semibold">{row.customer_name}</p>
              <p className="font-georgia text-sm text-mist">Rendez-vous : {when(row.starts_at)}</p>
              <p className="font-georgia text-xs text-mist">{row.customer_email}</p>
              {row.customer_phone&&<a href={'tel:'+row.customer_phone.replace(/[^+0-9]/g,'')} className="text-sm underline">{row.customer_phone}</a>}
            </div>
            <div className="text-right">
              <p className="font-georgia font-semibold">{money(row.amount_cents)}</p>
              <p className="font-georgia text-xs">{row.payment_choice==='arrhes'?'Arrhes':'Totalité'}</p>
              <p className="font-georgia text-xs text-mist">Réf. {row.reference}</p>
            </div>
          </div>
          <p className="my-3 text-sm text-mist">
            {row.status==='expired'?'Ancien dossier expiré : créneau libéré, à régulariser manuellement':row.no_auto_expiry?'Créneau réservé — virement à vérifier (pas d’annulation automatique)':'Bloqué jusqu’au '+when(row.expires_at)}
          </p>
          {row.google_alert&&<p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {String(row.google_alert).startsWith('orphan')
              ?'Google Agenda : un événement jaune « Virement en attente » n’a pas pu être supprimé automatiquement. Vérifiez ce créneau dans l’agenda et supprimez-le à la main si besoin.'
              :'Google Agenda : la synchronisation de ce dossier a échoué plusieurs fois. Vérifiez ce créneau dans l’agenda.'}
          </p>}
          {row.status==='pending'&&<div className="flex flex-wrap gap-2">
            <button onClick={()=>act(row,'confirm')} disabled={busy===row.id}
              className="rounded-lg bg-deep px-3 py-2 text-sm text-cream disabled:opacity-50">Virement reçu : confirmer</button>
            <button onClick={()=>act(row,'cancel')} disabled={busy===row.id}
              className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700 disabled:opacity-50">Libérer le créneau</button>
            <button onClick={()=>resendRib(row)} disabled={busy===row.id}
              className="rounded-lg border border-gold/40 px-3 py-2 text-sm disabled:opacity-50">Renvoyer le RIB</button>
          </div>}
          {row.rib_resend_count>0&&<p className="mt-1 text-xs text-mist">RIB renvoyé {row.rib_resend_count} fois{row.rib_resent_at?' (dernier : '+new Date(row.rib_resent_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})+')':''}.</p>}
          {row.status==='pending'&&<BankRequestSecretariatTools row={row} token={token} practitionerId={practitionerId}
            onDone={()=>{void load();onChanged?.();window.dispatchEvent(new Event('mediumia:finance-saved'))}}/>}
        </article>)}
      </div>
    </section>
  )
}
