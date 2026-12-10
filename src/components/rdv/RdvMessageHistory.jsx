import { useEffect, useState } from 'react'

const dateLabel = value => new Date(value).toLocaleString('fr-FR', {
  timeZone: 'Europe/Paris', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
})

export default function RdvMessageHistory({ kind, dossierId, practitionerId, session, phone }) {
  const token = session?.access_token
  const [version, setVersion] = useState(0)
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    if (!token || !practitionerId || !dossierId) return
    const controller = new AbortController()
    setState({ loading: true })
    const params = new URLSearchParams({ action: 'rdv-message-history', kind, id: dossierId, practitioner_id: practitionerId })
    fetch('/api/rdv-admin?' + params, {
      headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: controller.signal,
    }).then(async res => {
      if (!res.ok) throw new Error('history_unavailable')
      return res.json()
    }).then(data => {
      if (!controller.signal.aborted) setState({ ...data, loading: false })
    }).catch(() => {
      if (!controller.signal.aborted) setState({ error: true, loading: false })
    })
    return () => controller.abort()
  }, [kind, dossierId, practitionerId, token, phone, version])

  return (
    <section className="rounded-xl border border-gold/30 bg-white p-3 sm:p-4 min-w-0" aria-label="Historique des messages">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-georgia text-lg font-semibold text-deep">Historique des messages</h4>
        <button type="button" onClick={() => setVersion(v => v + 1)}
          className="min-h-11 rounded-lg border border-gold/40 px-3 py-2 font-georgia text-base font-semibold text-deep">Actualiser</button>
      </div>
      <p className="mt-1 font-georgia text-base leading-relaxed text-deep">SMS, iMessage et RCS synchronisés · le plus récent en haut · 90 derniers jours maximum.</p>
      {state.loading ? <p role="status" className="mt-3 text-base text-deep">Chargement…</p>
        : state.error ? <p role="alert" className="mt-3 text-base text-red-800">Historique indisponible. Réessayez.</p>
        : state.reason === 'no_phone' ? <p className="mt-3 text-base text-deep">Enregistrez le numéro du contact pour retrouver les échanges.</p>
        : !state.messages?.length ? <p className="mt-3 text-base text-deep">Aucun échange synchronisé pour ce numéro.</p>
        : <>
          {state.truncated && <p className="mt-2 text-base text-deep">Les 50 messages synchronisés les plus récents sont affichés.</p>}
          <div className="mt-3 space-y-3 max-h-[28rem] overflow-y-auto overscroll-contain pr-1">
            {[...state.messages].sort((a, b) => Date.parse(b.message_sent_at) - Date.parse(a.message_sent_at)).map(m => (
              <div key={m.id} className={'flex ' + (m.is_from_me ? 'justify-end' : 'justify-start')}>
                <div className={'max-w-[92%] min-w-0 rounded-xl px-3 py-2 border ' + (m.is_from_me ? 'border-blue-200 bg-blue-50' : 'border-gold/25 bg-cream')}>
                  <p className="text-base font-semibold text-deep">{m.is_from_me ? 'Votre réponse' : 'Message reçu'} · {dateLabel(m.message_sent_at)}</p>
                  <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] font-georgia text-base leading-relaxed text-deep">{m.message_text}</p>
                </div>
              </div>
            ))}
          </div>
        </>}
      <p className="mt-3 font-georgia text-base leading-relaxed text-deep">Lecture seule. L’absence de réponse visible ne prouve pas qu’aucune réponse n’a été envoyée.</p>
    </section>
  )
}
