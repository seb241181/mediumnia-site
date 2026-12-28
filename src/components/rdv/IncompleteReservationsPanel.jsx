import FollowupSms from './FollowupSms.jsx'
import { btn, card, field, foldTitle, heading, help, label } from './gestionUi.js'
import { useState, useEffect, useCallback } from 'react'

const states = {todo:'À contacter', contacted:'Contacté', waiting:'En attente de réponse', resolved:'Régularisé', stop:'Ne plus relancer'}
// Décision prise : la fiche quitte la liste. Un virement à confirmer y reste toujours.
const isFiled = row => ['resolved','stop'].includes(row.state) && row.reason !== 'bank_review'
const labels = {
  bank_review: 'Virement à rapprocher du compte bancaire',
  payment_review: 'Paiement à vérifier en priorité',
  expired_paypal: 'Réservation PayPal non finalisée',
}
const dateLabel = value => new Date(value).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
const money = cents => (Number(cents || 0)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})

export default function IncompleteReservationsPanel({practitionerId,session}) {
  const [saving,setSaving] = useState(false)
  const [saved,setSaved] = useState('')
  const [data,setData] = useState(null)
  const [error,setError] = useState(false)
  const [loading,setLoading] = useState(false)
  const [open,setOpen] = useState(false)
  const load = useCallback(async (signal) => {
    if (!session?.access_token || !practitionerId) return
    setLoading(true); setError(false); setData(null)
    try {
      const response = await fetch('/api/rdv-admin?'+new URLSearchParams({action:'incomplete-reservations',practitioner_id:practitionerId}),{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',signal})
      if(!response.ok) throw new Error('lookup_failed')
      const result = await response.json()
      if(!Array.isArray(result.rows)) throw new Error('invalid_response')
      if(!signal?.aborted) setData(result)
    } catch { if(!signal?.aborted) setError(true) }
    finally { if(!signal?.aborted) setLoading(false) }
  },[practitionerId,session])
  async function change(row,state) {
    setSaving(true); setSaved('')
    try {
      const response = await fetch('/api/rdv-admin?'+new URLSearchParams({action:'incomplete-reservations',practitioner_id:practitionerId}),{
        method:'PUT', headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({id:row.id,state,version:row.version})
      })
      if (!response.ok || !(await response.json()).ok) throw new Error()
      const refreshed = await fetch('/api/rdv-admin?'+new URLSearchParams({action:'incomplete-reservations',practitioner_id:practitionerId}),{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'})
      if (!refreshed.ok) throw new Error()
      const next = await refreshed.json()
      if (!Array.isArray(next.rows)) throw new Error()
      setData(current => current === data ? next : current)
      const kept = next.rows.find(r => r.id === row.id)
      setSaved(`Enregistré : ${row.name || 'client'}, « ${states[state]} ».${kept && isFiled(kept) ? ' La fiche est rangée dans « Classées ».' : ''}`)
    } catch { setData(null); setError(true) }
    finally { setSaving(false) }
  }
  useEffect(() => {const ctrl = new AbortController(); load(ctrl.signal);return ()=>ctrl.abort()},[load])
  // « Vérifier » depuis Aujourd'hui ouvre directement ce panneau.
  useEffect(() => {
    const listen = event => { if (event.detail?.category === 'unfinished') setOpen(true) }
    window.addEventListener('mediumia:open-request', listen)
    return () => window.removeEventListener('mediumia:open-request', listen)
  }, [])
  const renderRow = row => (
    <article key={row.id} className="space-y-2 border-t border-gold/20 py-4">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="font-georgia text-base font-semibold text-deep">{row.name || 'Client non identifié'}</p>
        <p className="font-georgia text-sm text-amber-900">{labels[row.reason]}</p>
        <p className={help}>Créneau demandé : {dateLabel(row.starts_at)} · montant prévu : {money(row.amount_cents)} (non comptabilisé ici)</p>
        <p className={help}>{row.reason === 'bank_review' ? 'Créneau réservé jusqu’à votre décision' : 'Expiration prévue : '+dateLabel(row.expires_at)}{row.attempts > 1 ? ' · '+row.attempts+' tentatives regroupées' : ''}</p>
        {row.reference && <p className={`break-all ${help}`}>Référence virement : {row.reference}</p>}
        {row.recovered && <p className="font-georgia text-sm font-semibold text-deep">Autre réservation confirmée retrouvée : rapprocher séparément ce règlement.</p>}
        {row.email && <p className={`break-all ${help}`}>{row.email}</p>}
        {row.changed_at && <p className={help}>Dernière décision : {dateLabel(row.changed_at)}</p>}
        {row.mail_state && <p className={help}>{row.mail_state==='sent' ? 'Avis envoyé' : 'Envoi à vérifier : ne pas relancer'}</p>}
      </div>
      {row.contact_allowed && (
        <div className="flex flex-wrap gap-2">
          {row.phone && <a className={btn} href={'tel:'+row.phone.replace(/[^+0-9]/g,'')}>Appeler {row.phone}</a>}
          <FollowupSms key={row.id} phone={row.phone} kind={row.reason} />
        </div>
      )}
      {row.reason === 'bank_review' && <p className={help}>Pour confirmer le rendez-vous : Règlements, puis « Virements bancaires », puis « Virement reçu : confirmer ».</p>}
      <label className={label}>Suivi manuel (enregistré dès que vous choisissez)
        <select className={`${field} sm:max-w-xs`} value={row.state} disabled={saving || row.mail_state === 'claimed'} onChange={e=>change(row,e.target.value)}>
          {Object.entries(states).map(([k,v])=><option key={k} value={k}>{k==='todo' && !row.contact_allowed ? 'À vérifier avant tout contact' : v}</option>)}
        </select>
      </label>
    </article>
  )
  const active = (data?.rows || []).filter(row => !isFiled(row))
  const filed = (data?.rows || []).filter(isFiled)
  return (
    <details id="secretariat-unfinished" open={open} onToggle={event => setOpen(event.currentTarget.open)} className={`scroll-mt-24 ${card} !py-2`} aria-label="Réservations non finalisées">
      <summary className={foldTitle}><h3 className={heading}>Réservations non finalisées {data && <span className="font-normal text-mist">({active.length})</span>}</h3></summary>
      <div className="space-y-3 pb-3 pt-1">
      <p className={help}>Depuis le 1er septembre 2026. Vérifiez le paiement avant de rappeler. Aucun rendez-vous ni paiement n’est modifié ici.</p>
      {data?.report && <p className={help}>Nouveaux sur 24 h : {data.report.new_24h.length} · Créneaux souhaités sous 48 h : {data.report.upcoming_48h.length}</p>}
      <button type="button" disabled={loading || saving} onClick={()=>load()} className={btn}>Actualiser</button>
      {loading && <p role="status" className={help}>Chargement…</p>}
      {error && <p role="alert" className="font-georgia text-sm text-red-800">Suivi non vérifié. Actualisez avant de réessayer.</p>}
      {saved && <p role="status" className="font-georgia text-sm text-emerald-800">{saved}</p>}
      {data && !active.length && <p className={help}>Aucun dossier à vérifier.</p>}
      {!!active.length && <div>{active.map(renderRow)}</div>}
      {!!filed.length && (
        <details className="border-t border-gold/20 pt-2">
          <summary className={foldTitle}><span className="font-georgia text-base text-deep">Classées ({filed.length})</span></summary>
          <p className={help}>Décision déjà prise. Pour remettre une fiche dans la liste, changez son suivi.</p>
          <div>{filed.map(renderRow)}</div>
        </details>
      )}
      </div>
    </details>
  )
}
