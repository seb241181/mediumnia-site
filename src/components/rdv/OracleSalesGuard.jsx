import { useCallback, useEffect, useState } from 'react'
import { oracleRule, RECONCILABLE, RECONCILED } from '../../lib/oracleSalesRules.js'

const REFRESH_MS=2*60*1000
const when=iso=>iso?new Date(iso).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'—'
const ACTIONS={closed_auto:'Fermeture automatique',reopened:'Réouverture',stock_changed:'Stock modifié'}
const reference=subject=>String(subject).slice(0,8)

export function OracleSalesView({data,details,busy,message,onResolve,onReopen,onReconcile}){
  const [notes,setNotes]=useState({})
  const note=key=>notes[key]||''
  const setNote=(key,value)=>setNotes(all=>({...all,[key]:value}))
  const blocking=data.incidents.filter(i=>i.closes)
  const alerts=data.incidents.filter(i=>!i.closes)
  const closed=data.closedAuto
  if(!details&&!closed&&!blocking.length&&!alerts.length&&!data.stale)return null
  const field='mt-2 block w-full rounded-lg border border-deep/25 bg-white p-3 text-base'
  const check=i=>RECONCILABLE.includes(i.rule)&&!i.clearedAt&&<button type="button" className="mt-2 min-h-11 rounded-lg border border-deep/40 bg-white px-4 py-2 disabled:opacity-50" disabled={busy} onClick={()=>onReconcile(i.subject)}>Vérifier auprès de PayPal</button>
  const button='mt-2 min-h-11 rounded-lg bg-deep px-4 py-2 font-semibold text-gold disabled:opacity-50'
  return <section aria-label="Ventes de l’Oracle" className={`mb-5 rounded-2xl border-2 p-4 font-georgia text-deep sm:p-5 ${closed||blocking.length?'border-red-700 bg-red-50':alerts.length||data.stale?'border-amber-400 bg-amber-50':'border-emerald-200 bg-emerald-50'}`}>
    <h2 className="text-lg font-semibold" role={closed?'alert':undefined}>{closed?'Ventes de l’Oracle fermées automatiquement':data.stock===0?'Ventes de l’Oracle fermées':alerts.length?'Ventes de l’Oracle ouvertes · à surveiller':'Ventes de l’Oracle ouvertes'}</h2>
    <p className="mt-1 text-sm">{data.sold} vendu(s) ou en cours{data.stock>0?` sur ${data.stock}`:''} · dernier contrôle : {when(data.lastTick)}</p>
    {data.stale&&<p role="alert" className="mt-2 font-semibold">La surveillance automatique ne répond plus. Les ventes ne se fermeraient pas toutes seules.</p>}
    {closed&&<p className="mt-2 text-sm">Les commandes déjà payées, les remboursements et les rendez-vous continuent normalement.</p>}
    {blocking.map(i=><article key={i.id} className="mt-3 rounded-xl border border-red-200 bg-white p-3">
      <h3 className="font-semibold">{oracleRule(i.rule)[0]}</h3>
      <p className="text-sm">{oracleRule(i.rule)[1]}</p>
      <p className="mt-1 text-xs">Référence {reference(i.subject)} · depuis {when(i.since)}{i.clearedAt?` · rentré dans l’ordre à ${when(i.clearedAt)}, à confirmer`:''}</p>
      {check(i)}
      <label className="mt-2 block text-sm">Ce que tu as vérifié
        <textarea rows={2} maxLength={500} className={field} value={note(i.id)} disabled={busy} onChange={e=>setNote(i.id,e.target.value)}/></label>
      <button type="button" className={button} disabled={busy||note(i.id).trim().length<10} onClick={()=>onResolve(i.id,note(i.id))}>Marquer comme vérifié</button>
    </article>)}
    {closed&&!blocking.length&&<div className="mt-3 rounded-xl bg-white p-3">
      <p className="text-sm">Toutes les causes sont vérifiées. Les ventes restent fermées tant que tu ne les rouvres pas.</p>
      <label className="mt-2 block text-sm">Pourquoi tu rouvres
        <textarea rows={2} maxLength={500} className={field} value={note('open')} disabled={busy} onChange={e=>setNote('open',e.target.value)}/></label>
      <button type="button" className={button} disabled={busy||note('open').trim().length<10} onClick={()=>onReopen(note('open'))}>Rouvrir les ventes</button>
    </div>}
    {alerts.length>0&&<ul className="mt-3 grid gap-2">{alerts.map(i=><li key={i.id} className="rounded-xl bg-white p-3 text-sm">
      <strong>{oracleRule(i.rule)[0]}</strong><br/>{oracleRule(i.rule)[1]}<br/><span className="text-xs">Référence {reference(i.subject)} · depuis {when(i.since)}</span><br/>{check(i)}</li>)}</ul>}
    {message&&<p role="status" className="mt-3 text-sm font-semibold">{message}</p>}
    {details&&(data.history.length>0||data.resolved.length>0)&&<details className="mt-3 text-sm"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Historique</summary>
      <ul className="grid gap-2">{data.history.map(h=><li key={h.at}>{when(h.at)} · <strong>{ACTIONS[h.action]}</strong> ({h.from} → {h.to}){h.causes?.length?` · ${h.causes.map(c=>oracleRule(c)[0]).join(', ')}`:''}{h.note?` · ${h.note}`:''}</li>)}
        {data.resolved.map(r=><li key={r.rule+r.subject}>{when(r.resolvedAt)} · Vérifié : {oracleRule(r.rule)[0]} ({reference(r.subject)}) · {r.note}</li>)}</ul></details>}
  </section>
}

export default function OracleSalesGuard({session,details=false}){
  const token=session?.access_token
  const [data,setData]=useState(null)
  const [failed,setFailed]=useState(false)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const call=useCallback(async(action,body={})=>{
    const res=await fetch('/api/rdv-config?lumiaOracleAction='+action,{method:'POST',cache:'no-store',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)})
    const result=await res.json().catch(()=>({}))
    if(!res.ok)throw Object.assign(Error(result.error||'Service indisponible.'),{status:res.status})
    return result
  },[token])
  useEffect(()=>{
    if(!token)return undefined
    let active=true
    const load=()=>call('salesStatus').then(r=>{if(active){setData(r);setFailed(false)}})
      .catch(e=>{if(active)setFailed(![401,403].includes(e.status))})
    void load()
    const timer=window.setInterval(load,REFRESH_MS)
    window.addEventListener('focus',load)
    return ()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',load)}
  },[token,call])
  async function act(action,body,done){
    if(busy)return
    setBusy(true);setMessage('')
    try{const r=await call(action,body);setMessage(done(r));setData(await call('salesStatus'))}
    catch(e){setMessage(e.message)}finally{setBusy(false)}
  }
  if(failed)return <p role="alert" className="mb-5 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 font-georgia text-sm text-deep">L’état des ventes de l’Oracle ne s’affiche pas. Actualise la page.</p>
  if(!data?.installed)return null
  return <OracleSalesView data={data} details={details} busy={busy} message={message}
    onResolve={(incidentId,note)=>act('salesResolve',{incidentId,note},()=>'Vérification enregistrée.')}
    onReconcile={orderId=>act('salesReconcile',{orderId},r=>RECONCILED[r.state]||'État à vérifier dans PayPal.')}
    onReopen={note=>{if(window.confirm('Rouvrir les ventes de l’Oracle maintenant ?'))void act('salesReopen',{note},r=>`Ventes rouvertes avec un stock de ${r.stock}.`)}}/>
}
