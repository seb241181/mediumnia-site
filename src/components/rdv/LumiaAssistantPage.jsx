import OracleCsv from './OracleCsv.jsx'
import OracleTransfer from './OracleTransfer.jsx'
import OracleSalesGuard from './OracleSalesGuard.jsx'
import { useEffect, useState } from 'react'
import AgentChat from '../AgentChat.jsx'
import { useAuth } from '../../lib/useAuth'

const LUMIA_AGENT_ID = 'fcd33963-3e5f-4726-abec-b9c5c5ee4fe2'


function OracleAccessPanel({ session }) {
  const [email,setEmail]=useState('')
  const [busy,setBusy]=useState(false)
  const [operation,setOperation]=useState('grant')
  const [source,setSource]=useState('legacy')
  const [inventory,setInventory]=useState(null)
  const [orders,setOrders]=useState([])
  const [status,setStatus]=useState('')
  const [unread,setUnread]=useState(null)
  const token=session?.access_token
  useEffect(()=>{
    if(!token)return
    const controller=new AbortController()
    async function check(){
      try{
        const res=await fetch('/api/rdv-config?lumiaOracleAction=dispatchCount',{method:'POST',
          headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal})
        if(!res.ok)throw Error()
        const data=await res.json()
        if(!controller.signal.aborted)setUnread(data.count)
      }catch{if(!controller.signal.aborted)setUnread(-1)}
    }
    void check()
    window.addEventListener('focus',check)
    return ()=>{controller.abort();window.removeEventListener('focus',check)}
  },[token])
  async function request(action,body={}) {
    const response=await fetch('/api/rdv-config?lumiaOracleAction='+action,{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
      body:JSON.stringify(body),cache:'no-store'
    })
    const data=await response.json().catch(()=>({}))
    if(!response.ok)throw Object.assign(new Error(data.error||'Service indisponible.'),{gaveAway:data.gaveAway})
    return data
  }
  async function refresh(){
    if(busy)return
    setBusy(true);setStatus('')
    try{setUnread((await request('dispatchCount')).count);setInventory(await request('inventory'));setOrders((await request('orders')).orders||[])}catch(e){setStatus(e.message)}
    finally{setBusy(false)}
  }
  async function grant(e){
    e.preventDefault()
    if(busy||!email.trim())return
    const address=email.trim().toLowerCase()
    if(!window.confirm(({grant:source==='gift'?'Offrir un accès Lumïa':'Confirmer un ancien achat',suspend:'Suspendre cet accès',restore:'Rétablir après vérification de la vente et du titulaire'})[operation]+' pour '+address+' ?'))return
    setBusy(true);setStatus('')
    try{
      const data=await request(operation,{email:address,source}).catch(e=>{
        if(e.gaveAway&&window.confirm(e.message+' Est-ce un nouveau coffret, avec un nouvel achat ?'))return request(operation,{email:address,source,again:true})
        throw e
      })
      setOperation('grant')
      setStatus(data.state==='suspended'?'Accès suspendu.':data.active?'Ce compte possède déjà son accès Lumïa.':'Accès enregistré. Le client retrouvera Lumïa avec son compte MediumIA utilisant cette adresse.')
      setEmail('')
      setInventory(await request('inventory'))
    }catch(e){setStatus(e.message)}
    finally{setBusy(false)}
  }
  return <section className="mx-auto max-w-3xl mb-5 px-4">
    <details className="rounded-2xl border border-gold/30 bg-white p-5 text-deep">
      <summary className="cursor-pointer font-georgia font-semibold">Oracle Au-de-l’Âme — accès acheteurs
        {unread>0&&<span role="status"> · {unread} commande(s) à consulter</span>}
        {unread===-1&&<span> · notifications à vérifier</span>}
      </summary>
      <p className="mt-3 text-sm">Après vérification d’une vente, enregistre simplement l’adresse e-mail de la commande. Aucun code à transmettre. L’accès se rattache au compte confirmé correspondant, même s’il est créé plus tard.</p>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={grant}>
        <label>Action<select className="block rounded border p-3" disabled={busy} value={operation} onChange={e=>setOperation(e.target.value)}>
          <option value="grant">Attribuer</option><option value="suspend">Suspendre</option><option value="restore">Rétablir après contrôle</option>
        </select></label>
        {operation==='grant'&&<label>Origine<select className="block rounded border p-3" value={source} onChange={e=>setSource(e.target.value)}><option value="legacy">Ancien acheteur (Etsy inclus)</option><option value="gift">Accès offert</option></select></label>}
        <label className="min-w-[220px] flex-1 text-sm">E-mail du bénéficiaire<input type="email" required maxLength={254} className="mt-1 block w-full rounded border p-3" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label>
        <button type="submit" className="rounded-lg bg-deep px-4 py-3 text-gold disabled:opacity-50" disabled={busy||!email.trim()}>{operation==='grant'?'Attribuer l’accès':operation==='restore'?'Rétablir l’accès':'Suspendre l’accès'}</button>
      </form>
      <p role="status" className="mt-3 text-sm">{status}</p>
      <OracleTransfer request={request}/>
      <button type="button" className="mt-3 rounded-lg border border-gold px-3 py-2 text-sm" disabled={busy} onClick={refresh}>Actualiser le registre</button>
      {(import.meta.env?.VITE_SUPABASE_URL==="https://wnbwhnqiulsdjcvkuwos.supabase.co"||import.meta.env?.VITE_LUMIA_IMPORT==="true")&&<OracleCsv request={request}/> }
      {inventory&&<div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.issued}</strong>Enregistrés</div>
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.activated}</strong>Rattachés</div>
        <div className="rounded-xl bg-cream p-2"><strong className="block text-lg">{inventory.review||0}</strong>Achats à vérifier</div>
      </div>}
      {inventory?.sources&&<p className="mt-3 text-sm">Anciens acheteurs {inventory.sources.legacy} · Offerts {inventory.sources.gift} · Achats directs {inventory.sources.purchase} · Achats cadeaux {inventory.sources.giftPurchase} · Historique {inventory.sources.historical} · Commandes réglées {inventory.paid} · Notifications en attente {inventory.notifications}</p>}
      {orders.some(o=>o.dispatch_notice_at&&!o.dispatch_seen_at&&!o.refunded_cents)&&<p role="status" className="mt-3 font-semibold">Nouvelle commande Oracle · coordonnées d’expédition à consulter</p>}
      {orders.length>0&&<details className="mt-4"><summary className="font-semibold">Dernières commandes Oracle ({orders.length})</summary>
        <ul className="mt-2 grid gap-2">{orders.map(order=><li className="rounded border p-3 text-sm break-words" key={order.id}>
          {order.dispatch_notice_at&&!order.refunded_cents&&<p>Commande reçue le {new Date(order.dispatch_notice_at).toLocaleString('fr-FR')} · {order.shipping?.review?'Vérifier la livraison':'Coordonnées d’expédition ci-dessous'}</p>}
          {order.dispatch_notice_at&&!order.dispatch_seen_at&&!order.refunded_cents&&<button type="button" className="min-h-11 underline" disabled={busy} onClick={async()=>{
            try{await request('dispatchSeen',{orderId:order.id});await refresh()}catch(e){setStatus(e.message)}
          }}>Marquer la notification comme lue</button>}
          <strong>{order.refunded_cents>0?(order.refunded_cents===order.amount_cents?'Remboursée — ne pas expédier':'Remboursement partiel — vérifier avant expédition'):order.status==='paid'?'Payée':order.status==='paid_review'?'Payée — accès à vérifier':'Paiement à confirmer'}</strong>
          <div>Acheteur : {order.buyer_email}</div><div>Bénéficiaire : {order.beneficiary_email}</div>
          {order.paypal_capture_id&&<div>Capture : {order.paypal_capture_id}</div>}
          {order.shipping&&<div>{order.shipping.review?'Adresse de livraison à vérifier':[
            order.shipping.name,order.shipping.address?.address_line_1,order.shipping.address?.address_line_2,order.shipping.address?.postal_code,order.shipping.address?.admin_area_2,order.shipping.address?.country_code,order.shipping.phone
          ].filter(Boolean).join(' · ')}</div>}
        </li>)}</ul></details>}
      {inventory?.notifications>0&&<button type="button" className="mt-2 min-h-11 rounded border px-3" disabled={busy} onClick={async()=>{setBusy(true);try {const result=await request('notifications');setStatus(result.enabled?'Traitement des notifications terminé.':'Notifications conservées en attente (envois désactivés).');setInventory(await request('inventory'))}catch(e){setStatus(e.message)}finally{setBusy(false)}}}>Traiter les notifications en attente</button>}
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
      <div className="mx-auto max-w-3xl px-4"><OracleSalesGuard session={session} details /></div>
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
