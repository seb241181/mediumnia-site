import FollowupSms from './FollowupSms.jsx'
import { useState, useEffect, useCallback } from 'react'

const states = {todo:'À contacter', contacted:'Contacté', waiting:'En attente de réponse', resolved:'Régularisé', stop:'Ne plus relancer'}
const labels = {
  bank_review: 'Virement à rapprocher du compte bancaire',
  payment_review: 'Paiement à vérifier en priorité',
  expired_paypal: 'Réservation PayPal non finalisée',
}
const dateLabel = value => new Date(value).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
const money = cents => (Number(cents || 0)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})

export default function IncompleteReservationsPanel({practitionerId,session}) {
  const [saving,setSaving] = useState(false)
  const [data,setData] = useState(null)
  const [error,setError] = useState(false)
  const [loading,setLoading] = useState(false)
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
    setSaving(true)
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
    } catch { setData(null); setError(true) }
    finally { setSaving(false) }
  }
  useEffect(() => {const ctrl = new AbortController(); load(ctrl.signal);return ()=>ctrl.abort()},[load])
  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-3" aria-label="Réservations non finalisées">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-georgia text-lg font-semibold text-deep">Réservations non finalisées {data ? '· '+data.rows.length : ''}</h3>
        <button type="button" disabled={loading || saving} onClick={()=>load()} className="min-h-11 rounded-lg border border-gold/40 bg-white px-3 py-2 text-sm">Actualiser</button>
      </div>
      <p className="text-sm text-mist">Depuis le 1er septembre 2026. Vérifiez le paiement avant de rappeler. Les tentatives PayPal répétées sont regroupées ; les virements et captures incertaines restent séparés. Aucun rendez-vous ni paiement n’est modifié ici.</p>
      {data?.report && <p>Nouveaux dossiers sur 24 h : {data.report.new_24h.length} · Créneaux souhaités sous 48 h : {data.report.upcoming_48h.length} (à contacter)</p>}
      {loading && <p role="status" className="text-sm">Chargement…</p>}
      {error && <p role="alert" className="text-red-700 text-sm">Suivi non vérifié. Actualisez avant de réessayer.</p>}
      {data && !data.rows.length && <p className="text-sm">Aucun dossier à vérifier.</p>}
      {data && !!data.rows.length && <details>
        <summary className="cursor-pointer font-semibold text-sm text-deep">Ouvrir les dossiers ({data.rows.length})</summary>
        <div className="mt-3 space-y-2">{data.rows.map(row => (
          <article key={row.id} className="rounded-lg border border-gold/25 bg-white p-3 space-y-1">
            <p className="font-semibold text-deep">{row.name || 'Client non identifié'}</p>
            <p className="text-sm font-semibold text-amber-900">{labels[row.reason]}</p>
            <p className="text-xs text-mist">Créneau demandé : {dateLabel(row.starts_at)} · montant prévu : {money(row.amount_cents)} (non comptabilisé ici)</p>
            <p className="text-xs text-mist">Expiration prévue : {dateLabel(row.expires_at)}{row.attempts > 1 ? ' · '+row.attempts+' tentatives regroupées' : ''}</p>
            {row.reference && <p className="break-all text-xs">Référence virement : {row.reference}</p>}
            {row.recovered && <p className="text-xs font-semibold">Autre réservation confirmée retrouvée : rapprocher séparément ce règlement.</p>}
            <div className="flex flex-wrap gap-2 items-center pt-2">
              {row.contact_allowed && row.phone && <a className="rounded border border-gold/30 px-3 py-2 text-sm" href={'tel:'+row.phone.replace(/[^+0-9]/g,'')}>{row.phone}</a>}
              {row.email && <span className="break-all text-xs">{row.email}</span>}
              {row.contact_allowed && <FollowupSms key={row.id} phone={row.phone} kind={row.reason} />}
            </div>
            <div className="space-y-1">
              <label>Suivi manuel
                <select className="block min-h-11 w-full rounded border p-2" value={row.state} disabled={saving || row.mail_state === 'claimed'} onChange={e=>change(row,e.target.value)}>
                  {Object.entries(states).map(([k,v])=><option key={k} value={k}>{k==='todo' && !row.contact_allowed ? 'À vérifier avant tout contact' : v}</option>)}
                </select>
              </label>
              {row.changed_at && <p>Dernière décision : {dateLabel(row.changed_at)}</p>}
              {row.mail_state && <p>{row.mail_state==='sent' ? 'Avis envoyé' : 'Envoi à vérifier — ne pas relancer'}</p>}
            </div>
          </article>
        ))}</div>
      </details>}
    </section>
  )
}
