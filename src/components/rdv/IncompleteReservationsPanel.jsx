import { useState, useEffect, useCallback } from 'react'

const labels = {
  bank_review: 'Virement à rapprocher du compte bancaire',
  payment_review: 'Paiement à vérifier en priorité',
  expired_paypal: 'Réservation PayPal non finalisée',
}
const dateLabel = value => new Date(value).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})
const money = cents => (Number(cents || 0)/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})

export default function IncompleteReservationsPanel({practitionerId,session}) {
  const [data,setData] = useState(null)
  const [error,setError] = useState(false)
  const [loading,setLoading] = useState(false)
  const [copied,setCopied] = useState(null)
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
  useEffect(() => {const ctrl = new AbortController(); load(ctrl.signal);return ()=>ctrl.abort()},[load])
  const copyDraft = async row => {
    const body = row.reason === 'bank_review'
      ? "Bonjour, une demande de rendez-vous par virement est arrivée à expiration avant sa confirmation. Si vous avez déjà effectué le virement, ne payez pas à nouveau. Contactez-nous pour que nous vérifiions le règlement et trouvions une solution. Sébastien"
      : row.reason === 'payment_review'
      ? "Bonjour, votre demande de rendez-vous nécessite une vérification du paiement. Ne réglez pas une seconde fois. Contactez-nous afin que nous puissions vérifier votre dossier. Sébastien"
      : "Bonjour, votre tentative de réservation n’a pas abouti à un rendez-vous confirmé. Si vous pensez avoir été débité(e), contactez-nous avant tout nouveau paiement. Si vous souhaitez toujours un rendez-vous, nous pouvons vous accompagner. Sébastien"
    try { await navigator.clipboard.writeText(body); setCopied(row.id) } catch { setCopied(null); window.prompt('Copiez ce brouillon',body) }
  }
  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50/60 p-4 space-y-3" aria-label="Réservations non finalisées">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-georgia text-lg font-semibold text-deep">Réservations non finalisées {data ? '· '+data.rows.length : ''}</h3>
        <button type="button" disabled={loading} onClick={()=>load()} className="min-h-11 rounded-lg border border-gold/40 bg-white px-3 py-2 text-sm">Actualiser</button>
      </div>
      <p className="text-sm text-mist">Depuis le 1er novembre 2026. Vérifiez le paiement avant de rappeler. Les tentatives PayPal répétées sont regroupées ; les virements et captures incertaines restent séparés. Aucun rendez-vous ni paiement n’est modifié ici.</p>
      {loading && <p role="status" className="text-sm">Chargement…</p>}
      {error && <p role="alert" className="text-red-700 text-sm">Liste indisponible. Réessayez.</p>}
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
              {row.phone && <a className="rounded border border-gold/30 px-3 py-2 text-sm" href={'tel:'+row.phone.replace(/[^+0-9]/g,'')}>{row.phone}</a>}
              {row.email && <span className="break-all text-xs">{row.email}</span>}
              <button type="button" onClick={()=>copyDraft(row)} className="rounded border border-gold/30 px-3 py-2 text-sm">{copied===row.id?'Brouillon copié':'Copier un message'}</button>
            </div>
          </article>
        ))}</div>
      </details>}
    </section>
  )
}
