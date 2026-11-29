import { useEffect, useState } from 'react'

export default function ReviewRequestPilotage({ session, demoMode = false }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const token = session?.access_token
  useEffect(() => {
    setData(null)
    setError(false)
    if (demoMode || !token) return
    const controller = new AbortController()
    fetch('/api/rdv-admin?action=review-request-stats', {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: controller.signal,
    }).then(async r => {
      if (!r.ok) throw new Error('unavailable')
      const body = await r.json()
      if (!['sent30','pending','eligible','expired30'].every(k => Number.isSafeInteger(body[k]))) throw new Error('invalid')
      if (!controller.signal.aborted) setData(body)
    }).catch(() => { if (!controller.signal.aborted) setError(true) })
    return () => controller.abort()
  }, [demoMode, token, refresh])
  const active = demoMode ? { sent30: 24, pending: 3, eligible: 1, expired30: 2, lastRecordedAt: null } : data
  return <section className="rounded-2xl border border-gold/25 bg-white/70 p-5 sm:p-6" aria-label="Suivi des demandes d’avis">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs uppercase tracking-widest text-gold">Après consultation</p><h3 className="mt-1 font-georgia text-xl text-deep">Demandes d’avis</h3></div>
      {!demoMode && <button type="button" className="min-h-[44px] rounded-lg border border-gold/30 px-3 text-xs" onClick={() => setRefresh(x => x+1)}>Actualiser</button>}
    </div>
    {demoMode && <p className="mt-2 text-xs text-mist">Démonstration · chiffres fictifs</p>}
    {error && <p role="alert" className="mt-3 text-sm text-red-800">Compteurs indisponibles.</p>}
    {!active && !error && <p className="mt-3 text-sm text-mist">Lecture des compteurs…</p>}
    {active && <>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Demandes enregistrées (30 j)',active.sent30],['Séances à confirmer (12 h–4 j)',active.pending],['En attente d’envoi (12 h–4 j)',active.eligible],['Délai dépassé (30 j)',active.expired30]].map(([label,n]) => <div key={label} className="rounded-xl border border-gold/20 p-3"><p className="text-xs text-mist">{label}</p><p className="mt-1 font-georgia text-2xl tabular-nums text-deep">{n.toLocaleString('fr-FR')}</p></div>)}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-mist">Une séance doit être déclarée effectuée. La date d’envoi enregistrée est une trace interne, pas une preuve de livraison. {active.lastRecordedAt && 'Dernière trace : ' + new Date(active.lastRecordedAt).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})}</p>
    </>}
  </section>
}
