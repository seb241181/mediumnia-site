import { useState } from 'react'
import AgentChat from '../AgentChat.jsx'
import { useAuth } from '../../lib/useAuth'

const LUMIA_AGENT_ID = 'fcd33963-3e5f-4726-abec-b9c5c5ee4fe2'


function OracleAccessPanel({ session }) {
  const [count, setCount] = useState(1)
  const [codes, setCodes] = useState([])
  const [inventory, setInventory] = useState(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const linkFor = code => window.location.origin + '/lumia#code=' + encodeURIComponent(code)
  async function request(action, body={}) {
    const response=await fetch('/api/rdv-config?lumiaOracleAction='+action,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
      body:JSON.stringify(body),cache:'no-store'
    })
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(data.error||'Service indisponible.')
    return data
  }
  async function execute(action) {
    if(busy)return
    if(action==='issue'&&!window.confirm('Réserver définitivement '+count+' accès dans l’édition de 500 ?'))return
    setBusy(true);setStatus('')
    try{
      const data=await request(action,action==='issue'?{count}:{})
      if(action==='inventory')setInventory(data)
      else{
        if(!Array.isArray(data.codes)||!Array.isArray(data.serials)||data.codes.length!==data.serials.length)throw new Error('Réponse incomplète.')
        setCodes(data.codes.map((code,i)=>({code,serial:data.serials[i]})))
        setStatus(data.codes.length+' lien(s) '+(action==='issue'?'généré(s).':'non activé(s) retrouvé(s).'))
        const summary=await request('inventory')
        setInventory(summary)
      }
    }catch(e){setStatus(e.message||'Service indisponible.')}
    finally{setBusy(false)}
  }
  function download() {
    const csv='Numero;Lien personnel Lumïa\n'+codes.map(({code,serial})=>String(serial).padStart(3,'0')+';'+linkFor(code)).join('\n')+'\n'
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
    const a=document.createElement('a');a.href=url;a.download='lumia-acces-collector.csv';a.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  }
  return <section className="mx-auto max-w-3xl mb-5 px-4">
    <details className="rounded-2xl border border-gold/30 bg-white p-5 text-deep">
      <summary className="cursor-pointer font-georgia font-semibold">Oracle Au-delà de l’Âme — édition collector 500</summary>
      <p className="mt-3 text-sm">Génère un lien personnel par oracle. Chaque lien est rattaché à un compte MediumIA lors de son activation. Ne publie pas les liens sur les réseaux ; remets-les aux acheteurs.</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-lg border border-gold px-3 py-2 text-sm" disabled={busy} onClick={()=>execute('inventory')}>Actualiser le registre</button>
        <button type="button" className="rounded-lg border border-gold px-3 py-2 text-sm" disabled={busy} onClick={()=>execute('issued')}>Retrouver les liens non activés</button>
      </div>
      {inventory&&<div className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.issued}/500</strong>Émis</div>
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.activated}</strong>Activés</div>
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{500-inventory.issued}</strong>Disponibles</div>
      </div>}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm">Nombre de liens<input className="block rounded border p-2 w-24" type="number" min="1" max="200" value={count} onChange={e=>setCount(Number(e.target.value))} /></label>
        <button type="button" disabled={busy||!Number.isInteger(count)||count<1||count>200||(inventory&&count>500-inventory.issued)} onClick={()=>execute('issue')} className="rounded-lg bg-deep px-4 py-2 text-gold disabled:opacity-50">{busy?'Chargement…':'Générer les accès'}</button>
        {codes.length>0&&<button type="button" className="rounded-lg border border-gold px-4 py-2" onClick={download}>Télécharger les liens</button>}
      </div>
      <p role="status" className="mt-3 text-sm">{status}</p>
      {codes.length>0&&<div className="mt-3 max-h-52 overflow-auto space-y-2">{codes.map(({code,serial})=><div key={serial} className="flex items-center gap-2"><span className="text-sm">Accès n° {String(serial).padStart(3,'0')}/500</span><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(linkFor(code));setStatus('Lien '+serial+' copié.')}catch{setStatus('Copie impossible : télécharge les liens.')}}} className="rounded border border-gold px-2 py-1 text-xs">Copier</button></div>)}</div>}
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
