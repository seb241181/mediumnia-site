import { useState } from 'react'
import AgentChat from '../AgentChat.jsx'
import { useAuth } from '../../lib/useAuth'

const LUMIA_AGENT_ID = 'fcd33963-3e5f-4726-abec-b9c5c5ee4fe2'


function OracleAccessPanel({ session }) {
  const [count, setCount] = useState(1)
  const [codes, setCodes] = useState([])
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const linkFor = code => window.location.origin + '/lumia#code=' + encodeURIComponent(code)
  async function issue() {
    if (busy || (codes.length && !window.confirm('Les anciens codes ne sont pas sauvegardés ici. As-tu téléchargé la liste ?'))) return
    setBusy(true); setStatus('')
    try {
      const response = await fetch('/api/rdv-config?lumiaOracleAction=issue', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token },
        body: JSON.stringify({ count })
      })
      const data = await response.json()
      if (!response.ok || !Array.isArray(data.codes)) throw new Error(data.error || 'Création impossible.')
      setCodes(data.codes)
      setStatus(data.codes.length + ' lien(s) généré(s). Télécharge la liste avant de quitter.')
    } catch (e) { setStatus(e.message || 'Service indisponible.') }
    finally { setBusy(false) }
  }
  function download() {
    const blob = new Blob(['Lien personnel Lumïa\n' + codes.map(linkFor).join('\n') + '\n'], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = 'lumia-liens-personnels.txt'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="mx-auto max-w-3xl mb-5 px-4">
    <details className="rounded-2xl border border-gold/30 bg-white p-5 text-deep">
      <summary className="cursor-pointer font-georgia font-semibold">Oracle Au-delà de l’Âme — accès clients</summary>
      <p className="mt-3 text-sm">Réservé au propriétaire. Génère des liens individuels pour les acheteurs. Ces liens donnent accès à Lumïa : ne les publie pas sur les réseaux. Télécharge-les et conserve la liste en lieu sûr.</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">Nombre de liens<input className="block rounded border p-2 w-24" type="number" min="1" max="200" value={count} onChange={e => setCount(Number(e.target.value))} /></label>
        <button type="button" disabled={busy || !Number.isInteger(count) || count < 1 || count > 200} onClick={issue} className="rounded-lg bg-deep px-4 py-2 text-gold disabled:opacity-50">{busy ? 'Création…' : 'Générer les accès'}</button>
        {codes.length > 0 && <button type="button" className="rounded-lg border border-gold px-4 py-2" onClick={download}>Télécharger les liens</button>}
      </div>
      <p role="status" className="mt-3 text-sm">{status}</p>
      {codes.length > 0 && <div className="mt-3 max-h-52 overflow-auto space-y-2">{codes.map((code, index) => <div key={code} className="flex items-center gap-2"><span className="text-sm">Accès {index + 1}</span><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(linkFor(code)); setStatus('Lien ' + (index + 1) + ' copié.') } catch { setStatus('Copie impossible : télécharge les liens.') } }} className="rounded border border-gold px-2 py-1 text-xs">Copier</button></div>)}</div>}
    </details>
  </section>
}

export default function LumiaAssistantPage({ onBack, initialMessage = '' }) {
  const { session, loading } = useAuth()

  if (loading) {
    return (
      <main className="min-h-screen bg-cream px-6 py-16">
        <p className="font-georgia text-center text-mist">Ouverture de Lumia…</p>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-cream px-6 py-16">
        <div className="mx-auto max-w-md rounded-2xl border border-gold/25 bg-white/60 p-7 text-center">
          <h1 className="font-georgia text-2xl text-deep">Lumia</h1>
          <p className="mt-3 font-georgia text-sm leading-relaxed text-mist">
            Connectez-vous d’abord à votre espace Rendez-vous pour ouvrir votre assistante privée.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="mt-6 rounded-xl bg-deep px-5 py-3 font-georgia text-sm font-semibold text-gold"
          >
            Retour à l’agenda
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-cream pt-8 md:pt-12">
      <OracleAccessPanel session={session} />
      <AgentChat
        agentId={LUMIA_AGENT_ID}
        onBack={onBack}
        backLabel="Retour à l’agenda"
        documentsEnabled={false}
        initialMessage={initialMessage}
      />
    </main>
  )
}
