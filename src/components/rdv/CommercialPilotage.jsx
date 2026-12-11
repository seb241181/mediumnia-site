import { useEffect, useState } from 'react'
import CommercialDetails from './CommercialDetails'
const OPTIONS = [['today',"Aujourd’hui"],['yesterday','Hier'],['7','7 jours'],['30','30 jours'],['month','Ce mois']]
const METRICS = [['quiz_view','Visites'],['quiz_started','Tests commencés'],['quiz_completed','Tests terminés'],['quiz_email_optin_completed','Demandes d’exercices'],['quiz_shared','Partages']]
const CHANNELS = [['quiz:instagram','Instagram'],['quiz:facebook','Facebook'],['quiz:tiktok','TikTok'],['quiz:google','Google'],['quiz','Non attribué']]
const fmt = n => Number(n ?? 0).toLocaleString('fr-FR')
function demoData(period){
  const n=period==='today'?1:period==='yesterday'?2:period==='7'?5:period==='30'?12:8
  const sources=Object.fromEntries(CHANNELS.map(([key],i)=>[key,Object.fromEntries(METRICS.map(([event],j)=>[event,([20,13,9,3,2][j])*n*(i===0?2:1)]))]))
  const totals=Object.fromEntries(METRICS.map(([key])=>[key,Object.values(sources).reduce((sum,s)=>sum+s[key],0)]))
  const leads={available:true,total:7*n,sources:{quiz_page:{active:4*n,pending:n,failed:0,unsubscribed:0},formation_page:{active:n,pending:0,failed:0,unsubscribed:n},oracle_free_result:{active:0,pending:0,failed:0,unsubscribed:0}}}
  const purchases={available:true,products:{discovery:{count:n,cents:2900*n,refundedRecords:0,activationPending:0},full:{count:1,cents:59700,refundedRecords:0,activationPending:0}}}
  const journal={available:true,monthly:{count:0,cents:0},unlock:{count:0,cents:0},refund:{count:0,cents:0}}
  const accounts={available:true,created:3*n,confirmed:2*n,total:150}
  return {period,totals,sources,details:{leads,purchases,journal,accounts}}
}
export default function CommercialPilotage({session,demoMode=false}){
  const [period,setPeriod]=useState('today')
  const [data,setData]=useState(null)
  const [error,setError]=useState(false)
  const [updated,setUpdated]=useState(null)
  const [refresh,setRefresh]=useState(0)
  const token=session?.access_token
  useEffect(()=>{
    setData(null);setError(false);setUpdated(null)
    if(demoMode){setData(demoData(period));return}
    if(!token)return
    const controller=new AbortController()
    let busy=false
    async function load(){
      if(busy||controller.signal.aborted)return
      busy=true
      try{
        const res=await fetch('/api/rdv-admin?action=quiz-commercial&period='+encodeURIComponent(period),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal})
        if(!res.ok)throw Error('unavailable')
        const body=await res.json()
        if(body.period!==period||!body.totals||!body.sources)throw Error('invalid')
        if(!controller.signal.aborted){setData(body);setError(false);setUpdated(new Date())}
      }catch{if(!controller.signal.aborted)setError(true)}
      finally{busy=false}
    }
    load()
    const visible=()=>{if(document.visibilityState==='visible')load()}
    const timer=setInterval(visible,60000)
    document.addEventListener('visibilitychange',visible)
    return()=>{controller.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visible)}
  },[period,token,demoMode,refresh])
  const active=data?.period===period?data:null
  const ratio=active?.totals.quiz_completed>0?100*active.totals.quiz_email_optin_completed/active.totals.quiz_completed:null
  return <section className="rounded-2xl border border-gold/25 bg-white/70 p-5 sm:p-6" aria-label="Pilotage commercial du questionnaire">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="font-georgia text-[10px] uppercase tracking-[0.2em] text-gold">Pilotage commercial · Les Quatre Portes</p><h3 className="mt-1 font-georgia text-xl text-deep">Suivi des inscriptions</h3></div>
      {!demoMode&&<button type="button" className="rounded-lg border border-gold/30 px-3 py-2 text-xs" onClick={()=>setRefresh(x=>x+1)}>Actualiser</button>}
    </div>
    <div className="mt-4 flex flex-wrap gap-2">{OPTIONS.map(([value,label])=><button type="button" key={value} aria-pressed={period===value} onClick={()=>setPeriod(value)} className={'rounded-lg border px-3 py-2 text-xs '+(period===value?'bg-deep text-gold border-deep':'border-gold/30')}>{label}</button>)}</div>
    <p className="mt-3 text-xs text-mist" aria-live="polite">{demoMode?'Démonstration · données fictives':error?(active?'Actualisation impossible · dernière lecture conservée':'Compteurs indisponibles'):(updated?'Relu à '+updated.toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'})+' · actualisation chaque minute':'Lecture des compteurs…')}</p>
    {active&&<>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{METRICS.map(([key,label])=><div key={key} className="rounded-xl border border-gold/20 p-3"><p className="text-xs text-mist">{label}</p><p className="mt-1 font-georgia text-2xl tabular-nums text-deep">{fmt(active.totals[key])}</p></div>)}<div className="rounded-xl border border-gold/20 p-3"><p className="text-xs text-mist">Rapport demandes / résultats</p><p className="mt-1 font-georgia text-2xl tabular-nums text-deep">{ratio===null?'—':ratio.toLocaleString('fr-FR',{maximumFractionDigits:1})+' %'}</p></div></div>
      <h4 className="mt-5 font-georgia text-base">Origine des visites et demandes</h4>
      <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b border-gold/20"><th className="py-2">Origine</th><th className="py-2 text-right">Visites</th><th className="py-2 text-right">Résultats</th><th className="py-2 text-right">Demandes</th></tr></thead><tbody>{CHANNELS.map(([key,label])=><tr key={key} className="border-b border-gold/10"><th className="py-2 font-normal">{label}</th><td className="text-right">{fmt(active.sources[key]?.quiz_view)}</td><td className="text-right">{fmt(active.sources[key]?.quiz_completed)}</td><td className="text-right">{fmt(active.sources[key]?.quiz_email_optin_completed)}</td></tr>)}</tbody></table></div>
      <p className="mt-3 text-xs leading-relaxed text-mist">Journées UTC (compteurs historiques). Événements agrégés, non personnes uniques ; les essais peuvent être inclus. Origines identifiées uniquement par liens marqués dans la session ; le reste demeure non attribué. Aucun chiffre d’affaires déduit de ces compteurs.</p>
      <CommercialDetails details={active.details}/>
    </>}
  </section>
}
