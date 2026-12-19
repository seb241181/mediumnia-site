import { useState } from 'react'
import AgentChat from '../AgentChat.jsx'
import { useAuth } from '../../lib/useAuth'

const LUMIA_AGENT_ID = 'fcd33963-3e5f-4726-abec-b9c5c5ee4fe2'


function OracleAccessPanel({ session }) {
  const [email,setEmail]=useState('')
  const [busy,setBusy]=useState(false)
  const [operation,setOperation]=useState('grant')
  const [inventory,setInventory]=useState(null)
  const [status,setStatus]=useState('')
  async function request(action,body={}) {
    const response=await fetch('/api/rdv-config?lumiaOracleAction='+action,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
      body:JSON.stringify(body),cache:'no-store'
    })
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw new Error(data.error||'Service indisponible.')
    return data
  }
  async function refresh(){
    if(busy)return
    setBusy(true);setStatus('')
    try{setInventory(await request('inventory'))}catch(e){setStatus(e.message)}
    finally{setBusy(false)}
  }
  async function grant(e){
    e.preventDefault()
    if(busy||!email.trim())return
    const address=email.trim().toLowerCase()
    if(!window.confirm(({grant:'Confirmer l’achat de l’oracle',suspend:'Suspendre cet accès',restore:'Rétablir après vérification de la vente et du titulaire'})[operation]+' pour '+address+' ?'))return
    setBusy(true);setStatus('')
    try{
      const data=await request(operation,{email:address})
      setOperation('grant')
      setStatus(data.state==='suspended'?'Accès suspendu.':data.active?'Ce compte possède déjà son accès Lumïa.':'Accès enregistré. Le client retrouvera Lumïa avec son compte MediumIA utilisant cette adresse.')
      setEmail('')
      setInventory(await request('inventory'))
    }catch(e){setStatus(e.message)}
    finally{setBusy(false)}
  }
  return <section className="mx-auto max-w-3xl mb-5 px-4">
    <details className="rounded-2xl border border-gold/30 bg-white p-5 text-deep">
      <summary className="cursor-pointer font-georgia font-semibold">Oracle Au-delà de l’Âme — accès acheteurs</summary>
      <p className="mt-3 text-sm">Après vérification d’une vente, enregistre simplement l’adresse e-mail de la commande. Aucun code à transmettre. L’accès se rattache au compte confirmé correspondant, même s’il est créé plus tard.</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={grant}>
        <label>Action<select className="block rounded border p-3" disabled={busy} value={operation} onChange={e=>setOperation(e.target.value)}>
          <option value="grant">Attribuer</option><option value="suspend">Suspendre</option><option value="restore">Rétablir après contrôle</option>
        </select></label>
        <label className="min-w-[220px] flex-1 text-sm">E-mail de la commande<input type="email" required maxLength={254} className="mt-1 block w-full rounded border p-3" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>
        <button type="submit" className="rounded-lg bg-deep px-4 py-3 text-gold disabled:opacity-50" disabled={busy||!email.trim()}>{operation==='grant'?'Enregistrer l’achat':operation==='restore'?'Rétablir l’accès':'Suspendre l’accès'}</button>
      </form>
      <p role="status" className="mt-3 text-sm">{status}</p>
      <button type="button" className="mt-3 rounded-lg border border-gold px-3 py-2 text-sm" disabled={busy} onClick={refresh}>Actualiser le registre</button>
      {inventory&&<div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.issued}/{inventory.total}</strong>Enregistrés</div>
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.activated}</strong>Rattachés</div>
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.total-inventory.issued}</strong>Disponibles</div>
      </div>}
      {inventory?.month&&<p className="mt-3 text-sm" role={inventory.month.alert||inventory.month.paused?'alert':'status'}>
        Mois en cours (UTC) · provision globale {(inventory.month.reserved/1e6).toFixed(4)} $ / {(inventory.month.limit/1e6).toFixed(2)} $
        {inventory.month.paused?' — Générations suspendues':inventory.month.alert?' — Attention, seuil de 80 % atteint':''}
      </p>}
      {inventory&&<p className="mt-3 text-xs">Aujourd’hui (UTC) · {inventory.usage?.input_tokens||0} tokens entrants · {inventory.usage?.output_tokens||0} sortants · estimation avec réserves {((inventory.usage?.micro_usd||0)/1e6).toFixed(4)} $ / {(inventory.budget/1e6).toFixed(2)} $</p>}
      <p className="mt-3 text-xs">Le registre est un outil interne ; aucun numéro collector n’est demandé aux clients.</p>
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
