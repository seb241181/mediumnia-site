import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../lib/useAuth.js'
import { isSupabaseConfigured, supabase } from '../lib/supabase.js'
import { SignIn } from './account/AccountPage.jsx'
import { NewPasswordForm } from './account/PasswordForms.jsx'
import { isPasswordRecoveryUrl } from '../lib/accountView.js'

const CODE_RE=/^[0-9a-f]{32}\.[0-9a-f]{64}$/
const PENDING='mediumia-lumia-collector-pending-v1'
const welcome='Bienvenue, âme douce. Je suis Lumïa, compagne de ton Oracle Au-delà de l’Âme. Lorsque tes cartes seront posées devant toi, transmets-moi leurs numéros dans l’ordre de ton tirage. Nous pourrons alors explorer ensemble ce que leurs symboles viennent éclairer.'
const primary='rounded-xl bg-[#dcc38b] px-4 py-3 font-semibold text-[#171324] disabled:opacity-50'
const secondary='rounded-xl border border-[#dcc38b]/50 px-4 py-3 text-[#dcc38b] disabled:opacity-50'
const panel='rounded-2xl border border-[#dcc38b]/25 bg-[#211d35] p-5 sm:p-6'
const field='w-full rounded-xl border border-[#dcc38b]/35 bg-[#141325] p-3 text-[#f4efe5] outline-none focus:border-[#dcc38b]'
function readPending(){try{return sessionStorage.getItem(PENDING)||''}catch{return ''}}
function storePending(code){try{if(code)sessionStorage.setItem(PENDING,code);else sessionStorage.removeItem(PENDING)}catch{/* optional */}}
async function api(token,action,body={}) {
  const response=await fetch('/api/rdv-config?lumiaOracleAction='+action,{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(body),cache:'no-store'
  })
  const data=await response.json().catch(()=>({}))
  if(!response.ok)throw new Error(data.error||'Lumïa est momentanément indisponible.')
  return data
}
function download(turns){
  const file='Lumïa — Au-delà de l’Âme\n\n'+turns.map(t=>'Cartes : '+t.cards.join(', ')+'\n\nToi : '+t.message+'\n\nLumïa : '+t.answer).join('\n\n--------------------\n\n')
  const url=URL.createObjectURL(new Blob([file],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='mon-echange-lumia.txt';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function Shell({children}){
  return <main className="min-h-screen bg-[#141325] px-4 pb-20 pt-6 text-[#f4efe5] sm:px-7">
    <div className="mx-auto max-w-3xl space-y-5">
      <nav className="flex items-center justify-between gap-3 text-sm text-[#dcc38b]"><a href="/">✦ MEDIUMIA</a><a href="/mon-espace">Mon espace client</a></nav>
      <header className="py-7 text-center">
        <p className="text-[11px] uppercase tracking-[.25em] text-[#dcc38b]">Oracle physique · Édition originale</p>
        <h1 className="font-georgia text-5xl font-normal tracking-[.14em] text-[#dcc38b] sm:text-6xl">LUMÏA</h1>
        <p className="mt-2 font-georgia text-xl">Au-delà de l’Âme</p>
        <p className="mt-2 text-sm text-[#b7afc6]">Un espace de rencontre entre tes cartes et ton chemin intérieur.</p>
      </header>
      {children}
      <footer className="py-6 text-center text-xs text-[#b7afc6]">Oracle de Sébastien Seguin · <a className="underline" href="/confidentialite">Confidentialité</a> · <a className="underline" href="/">MediumIA</a></footer>
    </div>
  </main>
}
function CollectorSpace({session,user,pending,onClaim,signOut}) {
  const token=session.access_token
  const tokenRef=useRef(token);tokenRef.current=token
  const [access,setAccess]=useState(null)
  const [catalog,setCatalog]=useState([])
  const [playlist,setPlaylist]=useState('')
  const [code,setCode]=useState(pending)
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(false)
  const [card,setCard]=useState('0')
  const [selected,setSelected]=useState([])
  const [message,setMessage]=useState('')
  const [turns,setTurns]=useState([])
  const [archive,setArchive]=useState([])
  const [more,setMore]=useState(false)
  const [offset,setOffset]=useState(0)
  const [conversationId,setConversationId]=useState(()=>crypto.randomUUID())
  const [save,setSave]=useState(false)
  const [archiveError,setArchiveError]=useState('')
  const active=useRef(true)
  useEffect(()=>{active.current=true;return()=>{active.current=false}},[])
  const call=(action,body)=>api(tokenRef.current,action,body)
  async function loadArchive(){
    try{
      const data=await call('history',{offset:0})
      if(active.current){setArchive(data.turns);setMore(data.hasMore);setOffset(data.turns.length);setArchiveError('')}
    }catch(e){if(active.current)setArchiveError(e.message)}
  }
  async function activateView(data){
    const c=await call('catalog')
    if(!active.current)return
    setCatalog(c.cards);setPlaylist(c.playlist);setAccess(data)
    await loadArchive()
  }
  async function refresh(){
    setBusy(true);setStatus('')
    try{
      const data=await call('status')
      if(!active.current)return
      if(data.active)await activateView(data)
      else setAccess(data)
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  useEffect(()=>{refresh()},[])
  useEffect(()=>{if(pending)setCode(pending)},[pending])
  async function claim(e){
    e.preventDefault();if(busy)return
    const value=code.trim()
    if(!CODE_RE.test(value)){setStatus('Vérifie ton code personnel.');return}
    setBusy(true);setStatus('')
    try{
      const data=await call('claim',{code:value})
      if(!active.current)return
      setCode('');onClaim();await activateView(data)
      if(active.current)setStatus('Ton oracle est maintenant rattaché à ton compte MediumIA.')
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  function newConversation(){
    if(busy)return
    if(turns.length&&!save&&!window.confirm('Cet échange n’est pas enregistré. Commencer un nouveau tirage ?'))return
    setConversationId(crypto.randomUUID());setTurns([]);setSelected([]);setMessage('');setSave(false);setStatus('')
  }
  async function send(e){
    e.preventDefault()
    const value=message.trim()
    if(busy||!value)return
    setBusy(true);setStatus('Lumïa prépare sa réponse…')
    const history=turns.slice(-4).flatMap(t=>[{role:'user',content:t.message},{role:'assistant',content:t.answer.slice(0,4000)}])
    while(history.reduce((sum,m)=>sum+m.content.length,0)>10000)history.shift()
    try{
      const data=await call('chat',{cards:selected,message:value,history,conversationId,save})
      if(!active.current)return
      const turn=data.turn||{conversationId,cards:[...selected],message:value,answer:data.answer}
      setTurns(prev=>[...prev,turn]);setMessage('')
      setStatus(save&&!data.saved?'La réponse est affichée, mais son enregistrement a échoué. Exporte-la si tu souhaites la garder.':data.incomplete?'La réponse a atteint sa limite de longueur. Tu peux demander de poursuivre.':'')
      if(data.saved)await loadArchive()
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  async function loadMore(){
    if(busy||!more)return
    setBusy(true)
    try{
      const data=await call('history',{offset})
      if(active.current){setArchive(prev=>[...prev,...data.turns.filter(t=>!prev.some(p=>p.id===t.id))]);setOffset(n=>n+data.turns.length);setMore(data.hasMore)}
    }catch(e){if(active.current)setArchiveError(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  function resume(id){
    if(busy)return
    if(turns.length&&!save&&!window.confirm('Cet échange n’est pas enregistré. Ouvrir un autre tirage ?'))return
    const previous=archive.filter(t=>t.conversationId===id).reverse()
    setConversationId(id);setTurns(previous);setSelected(previous.at(-1)?.cards||[]);setMessage('');setSave(true);setStatus('')
  }
  async function remove(all=false,id=conversationId){
    if(busy||!window.confirm(all?'Supprimer définitivement tous tes échanges Lumïa enregistrés ?':'Supprimer définitivement cet échange enregistré ?'))return
    setBusy(true)
    try{
      await call('delete',all?{all:true}:{conversationId:id})
      if(!active.current)return
      if(all||id===conversationId){setConversationId(crypto.randomUUID());setTurns([]);setSelected([]);setSave(false);setMessage('')}
      await loadArchive()
      if(active.current)setStatus('Historique supprimé.')
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  const conversations=[...new Map(archive.map(t=>[t.conversationId,t])).values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#b7afc6]"><span className="break-all">Compte MediumIA : {user.email}</span><button className={secondary} disabled={busy} onClick={()=>signOut()}>Déconnexion</button></div>
    {status&&<p role="status" className="rounded-xl border border-[#dcc38b]/30 p-3 text-sm text-[#dcc38b]">{status}</p>}
    {!access&&<section className={panel}><p>{busy?'Ouverture de ton espace…':'Impossible de vérifier ton accès.'}</p>{!busy&&<button className={primary} onClick={refresh}>Réessayer</button>}</section>}
    {access&&!access.active&&<section className={panel}>
      <h2 className="font-georgia text-2xl text-[#dcc38b]">Activer mon oracle</h2>
      <p className="mt-2 text-sm">Le code personnel remis par MediumIA est associé une seule fois à ton compte. Tu n’auras plus à le saisir sur tes autres appareils.</p>
      <form className="mt-4 space-y-3" onSubmit={claim}>
        <label className="block text-sm" htmlFor="lumia-code">Code personnel</label>
        <input id="lumia-code" className={field} type="password" autoComplete="off" spellCheck={false} maxLength={97} value={code} onChange={e=>setCode(e.target.value)} required />
        <button className={primary} disabled={busy} type="submit">Activer mon accès</button>
      </form>
      <p className="mt-3 text-xs text-[#b7afc6]">Si tu possèdes déjà l’oracle sans avoir reçu de code, contacte MediumIA.</p>
    </section>}
    {access?.active&&<>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-georgia text-2xl text-[#dcc38b]">Ton accès collector</h2>
          <span className="rounded-full border border-[#dcc38b]/40 px-3 py-1 text-xs text-[#dcc38b]">{access.serials.map(n=>'N° '+String(n).padStart(3,'0')+'/500').join(' · ')}</span>
        </div>
        <p className="mt-2 text-xs text-[#b7afc6]">Numéro de ton accès numérique dans l’édition de 500, distinct d’un éventuel numéro imprimé sur la boîte.</p>
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={claim}>
          <label className="min-w-[160px] flex-1 text-xs">Autre code personnel<input className={field} type="password" autoComplete="off" maxLength={97} value={code} onChange={e=>setCode(e.target.value)} required /></label>
          <button className={secondary} disabled={busy||!code}>Rattacher un autre oracle</button>
        </form>
      </section>
      <section className={panel}>
        <h2 className="font-georgia text-2xl text-[#dcc38b]">Ton tirage physique</h2>
        <p className="mt-2 text-sm">Choisis les cartes de ton propre jeu, dans l’ordre où elles sont venues.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <select className={field+' min-w-[180px] flex-1'} aria-label="Choisir une carte" value={card} onChange={e=>setCard(e.target.value)} disabled={busy}>{catalog.map(c=><option key={c.number} value={c.number}>{c.number} — {c.title}</option>)}</select>
          <button className={primary} disabled={busy||selected.length>=7||selected.includes(Number(card))||!catalog.length} onClick={()=>setSelected(v=>[...v,Number(card)])}>Ajouter</button>
        </div>
        <div className="mt-4 flex gap-3 overflow-x-auto pb-2">{selected.map((n,i)=>{const c=catalog.find(c=>c.number===n);return c&&<div className="w-24 shrink-0 text-center" key={n}><img src={c.image} alt={c.title} className="aspect-[7/12] w-full rounded-lg object-contain" onError={e=>{e.currentTarget.hidden=true}}/><p className="mt-2 text-xs">{n} — {c.title}</p><button className="mt-1 text-xs text-[#dcc38b] underline" disabled={busy} onClick={()=>setSelected(v=>v.filter((_,k)=>k!==i))}>Retirer</button></div>})}</div>
        <p className="mt-2 text-xs text-[#b7afc6]">Cartes documentées : 0 à 44, sept cartes maximum par tirage.</p>
        <button className={secondary+' mt-3'} onClick={newConversation} disabled={busy}>Nouveau tirage</button>
      </section>
      <section className={panel}>
        <h2 className="font-georgia text-2xl text-[#dcc38b]">Dialogue avec Lumïa</h2>
        <div className="mt-4 space-y-3 max-h-[60vh] overflow-auto" role="log" aria-live="polite">
          <div className="rounded-xl bg-[#302943] p-4 font-georgia leading-relaxed">{welcome}</div>
          {turns.map((t,i)=><div className="space-y-2" key={t.id||i}><div className="ml-8 whitespace-pre-wrap break-words rounded-xl bg-[#141325] p-3 text-sm"><p className="mb-1 text-xs text-[#dcc38b]">Toi</p>{t.message}</div><div className="whitespace-pre-wrap break-words rounded-xl bg-[#302943] p-4 font-georgia leading-relaxed"><p className="mb-1 text-xs text-[#dcc38b]">Lumïa</p>{t.answer}</div></div>)}
        </div>
        <form className="mt-4 space-y-3" onSubmit={send}>
          <label className="block text-sm" htmlFor="lumia-message">Ce que tu souhaites explorer</label>
          <textarea id="lumia-message" className={field} rows={4} maxLength={1800} value={message} onChange={e=>setMessage(e.target.value)} required disabled={busy} />
          <label className="flex gap-2 items-start text-sm"><input type="checkbox" className="mt-1 accent-[#dcc38b]" checked={save} disabled={busy||turns.length>0} onChange={e=>setSave(e.target.checked)}/><span>Je souhaite conserver ce tirage et ses échanges dans mon compte MediumIA pour les retrouver sur mes appareils.</span></label>
          <p className="text-xs leading-relaxed text-[#b7afc6]">Accompagnement symbolique par IA, non prédictif. Tes messages et le contexte nécessaire sont transmis à OpenAI pour produire les réponses. Évite les informations sensibles ou concernant des tiers. Sans enregistrement, l’échange reste dans cet onglet. Le choix de conservation s’applique à cette conversation ; tu peux supprimer tes échanges sauvegardés. <a className="underline" href="/confidentialite">Confidentialité</a>.</p>
          <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy||!message.trim()}>Envoyer à Lumïa</button><button type="button" className={secondary} disabled={!turns.length||busy} onClick={()=>download(turns)}>Exporter les échanges affichés</button></div>
        </form>
        {status&&<p role="status" className="mt-3 text-sm text-[#dcc38b]">{status}</p>}
        {playlist&&<a href={playlist} className="mt-4 inline-block text-sm text-[#dcc38b] underline" target="_blank" rel="noopener noreferrer">Écouter les méditations officielles</a>}
      </section>
      <section className={panel}>
        <h2 className="font-georgia text-2xl text-[#dcc38b]">Mes échanges enregistrés</h2>
        {archiveError&&<p role="alert" className="mt-2 text-sm">{archiveError} <button className="underline" disabled={busy} onClick={loadArchive}>Réessayer</button></p>}
        {!conversations.length&&!archiveError&&<p className="mt-2 text-sm text-[#b7afc6]">Aucun échange enregistré pour le moment.</p>}
        <div className="mt-4 space-y-3">{conversations.map(t=><div key={t.conversationId} className="rounded-xl border border-[#dcc38b]/25 p-3"><p className="text-xs text-[#b7afc6]">{new Date(t.createdAt).toLocaleDateString('fr-FR')}</p><p className="my-1 break-words text-sm">{t.message.slice(0,140)}</p><div className="flex gap-4 text-sm text-[#dcc38b]"><button disabled={busy} onClick={()=>resume(t.conversationId)}>Reprendre</button><button disabled={busy} onClick={()=>remove(false,t.conversationId)}>Supprimer</button></div></div>)}</div>
        {more&&<button className={secondary+' mt-4'} disabled={busy} onClick={loadMore}>Charger les échanges plus anciens</button>}
        {archive.length>0&&<button className="mt-4 text-sm text-[#dcc38b] underline" disabled={busy} onClick={()=>remove(true)}>Supprimer tout mon historique Lumïa</button>}
      </section>
    </>}
  </>
}
export default function LumiaCollectorPage(){
  const auth=useAuth()
  const [pending,setPending]=useState(readPending)
  const [recovery,setRecovery]=useState(()=>isPasswordRecoveryUrl(window.location.hash,window.location.search))
  useEffect(()=>{
    document.title='Lumïa · Au-delà de l’Âme — MediumIA'
    const robots=document.createElement('meta');robots.name='robots';robots.content='noindex,nofollow';document.head.append(robots)
    const value=new URLSearchParams(window.location.hash.slice(1)).get('code')
    if(value!==null){
      window.history.replaceState(null,'',window.location.pathname+window.location.search)
      if(CODE_RE.test(value)){storePending(value);setPending(value)}
    }
    const {data:listener}=supabase?.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')setRecovery(true)})||{}
    return()=>{robots.remove();listener?.subscription?.unsubscribe?.()}
  },[])
  return <Shell>
    {!isSupabaseConfigured()?<section className={panel}>L’espace Lumïa est momentanément indisponible.</section>:auth.loading?<section className={panel} role="status">Ouverture de ton espace MediumIA…</section>:!auth.user?<section className="rounded-2xl bg-[#f7f2e7] p-4 text-[#251d35]"><p className="mb-3 text-center text-sm">Connecte-toi avec ton compte MediumIA ou crée ton espace si tu n’en as pas encore. {pending?'Ton code personnel sera proposé après connexion.':''}</p><SignIn sendEmailCode={auth.sendEmailCode} verifyEmailCode={auth.verifyEmailCode} signIn={auth.signIn} requestPasswordReset={auth.requestPasswordReset} returnPath="/lumia"/></section>:recovery?<section className="rounded-2xl bg-[#f7f2e7] p-5 text-[#251d35]"><h2 className="mb-3 font-georgia text-xl">Choisis ton nouveau mot de passe</h2><NewPasswordForm setPassword={auth.setPassword} onDone={()=>setRecovery(false)} idPrefix="lumia-recovery"/></section>:<CollectorSpace key={auth.user.id} session={auth.session} user={auth.user} pending={pending} onClaim={()=>{setPending('');storePending('')}} signOut={()=>{setPending('');storePending('');return auth.signOut()}}/>}
  </Shell>
}
