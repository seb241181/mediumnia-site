import { useCallback, useEffect, useState } from 'react'
import Fold from './Fold.jsx'
import { btn, btnMain, help } from './gestionUi.js'
import BankRequestSecretariatTools from './BankRequestSecretariatTools.jsx'
import BankRequestSettle from './BankRequestSettle.jsx'
import PaymentTransfersPanel from './PaymentTransfersPanel.jsx'

const money=n=>(Number(n)/100).toFixed(2).replace('.',',')+' €'
const when=d=>new Intl.DateTimeFormat('fr-FR',{
  dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Paris',
}).format(new Date(d))
// Séance déjà passée : on ne confirme plus de rendez-vous, on note les règlements.
const isPast=row=>Date.parse(row.starts_at)<=Date.now()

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
      : isPast(row)
      ? 'Fermer la demande de '+row.customer_name+' ? Vérifiez d’abord que rien n’a été reçu, ou que tout est déjà noté dans les Comptes. Aucun e-mail ne part.'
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
        : isPast(row) ? 'Demande fermée.' : 'Créneau libéré sur votre décision.')
      await load();onChanged?.();window.dispatchEvent(new Event('mediumia:finance-saved'))
    }catch{setError('Opération impossible. Vérifiez le statut et contactez l’assistance technique si nécessaire.')}
    finally{setBusy(null)}
  }
  const pending=rows.filter(r=>r.status==='pending'||r.status==='expired').sort((a,b)=>Number(a.status==='expired')-Number(b.status==='expired')||Date.parse(a.starts_at)-Date.parse(b.starts_at))
  const googleAlerts=rows.filter(r=>r.google_alert&&!pending.includes(r))
  return (<>
    <PaymentTransfersPanel session={session} onChanged={()=>{void load();onChanged?.()}}/>
    <Fold id="secretariat-virements" title="Virements bancaires" count={loading && !rows.length ? null : pending.length} open={Boolean(error || googleAlerts.length || refundRows.length)}>
      <p className={help}>
        Un créneau réservé par virement reste bloqué jusqu’à votre décision.
        Cliquez sur « Virement reçu » uniquement après l’avoir constaté sur votre relevé bancaire.
      </p>
      <button type="button" onClick={load} disabled={loading} className={btn}>{loading?'Actualisation…':'Actualiser'}</button>
      {error&&<p role="alert" className="text-red-800 text-sm mb-3">{error}</p>}
      {notice&&<p role="status" className="text-emerald-800 text-sm mb-3">{notice}</p>}
      {!loading&&!pending.length&&<p className="text-sm text-mist">Aucun virement en attente de validation.</p>}
      {refundRows.length>0&&(
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <h3 className="font-georgia font-semibold text-deep">Virements de rendez-vous annulés : à examiner</h3>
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
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <h3 className="font-georgia font-semibold text-deep">Google Agenda : événements à vérifier à la main</h3>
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
      <div>
        {pending.map(row=><article key={row.id} className="border-t border-gold/20 py-4">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <p className="font-georgia text-base font-semibold text-deep">{row.customer_name}</p>
              <p className="font-georgia text-sm text-mist">Rendez-vous : {when(row.starts_at)}</p>
              <p className="font-georgia text-xs text-mist">{row.customer_email}</p>
              {row.customer_phone&&<a href={'tel:'+row.customer_phone.replace(/[^+0-9]/g,'')} className="text-sm underline">{row.customer_phone}</a>}
            </div>
            <div className="sm:text-right">
              <p className="font-georgia font-semibold">{money(row.amount_cents)}</p>
              <p className="font-georgia text-xs">{row.payment_choice==='arrhes'?'Arrhes':'Totalité'}</p>
              <p className="font-georgia text-xs text-mist">Réf. {row.reference}</p>
            </div>
          </div>
          <p className="my-3 text-sm text-mist">
            {isPast(row)?'Date passée : notez ce que vous avez reçu, ou fermez la demande.':row.status==='expired'?'Ancien dossier expiré : créneau libéré, à régulariser manuellement':row.no_auto_expiry?'Créneau réservé, virement à vérifier (pas d’annulation automatique)':'Bloqué jusqu’au '+when(row.expires_at)}
          </p>
          {row.google_alert&&<p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {String(row.google_alert).startsWith('orphan')
              ?'Google Agenda : un événement jaune « Virement en attente » n’a pas pu être supprimé automatiquement. Vérifiez ce créneau dans l’agenda et supprimez-le à la main si besoin.'
              :'Google Agenda : la synchronisation de ce dossier a échoué plusieurs fois. Vérifiez ce créneau dans l’agenda.'}
          </p>}
          {isPast(row)&&<BankRequestSettle row={row} token={token} practitionerId={practitionerId} busy={busy===row.id} onClose={()=>act(row,'cancel')}
            onDone={text=>{setNotice(text);void load();onChanged?.();window.dispatchEvent(new Event('mediumia:finance-saved'))}}/>}
          {row.status==='expired'&&!isPast(row)&&<button onClick={()=>act(row,'cancel')} disabled={busy===row.id} className={btn}>Fermer la demande</button>}
          {row.status==='pending'&&!isPast(row)&&<div className="flex flex-wrap gap-2">
            <button onClick={()=>act(row,'confirm')} disabled={busy===row.id}
              className={btnMain}>Virement reçu : confirmer</button>
            <button onClick={()=>act(row,'cancel')} disabled={busy===row.id}
              className={`${btn} text-red-800`}>Libérer le créneau</button>
          </div>}
          {row.status==='pending'&&!isPast(row)&&<BankRequestSecretariatTools row={row} token={token} practitionerId={practitionerId}
            onDone={()=>{void load();onChanged?.();window.dispatchEvent(new Event('mediumia:finance-saved'))}}/>}
        </article>)}
      </div>
    </Fold>
  </>)
}
