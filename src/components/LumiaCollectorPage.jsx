import { useEffect, useRef, useState } from 'react'
import { lumiaHistoryFromTurns } from '../../lib/lumiaConversation.js'
import { useAuth } from '../lib/useAuth.js'
import { isSupabaseConfigured, supabase } from '../lib/supabase.js'
import { SignIn } from './account/AccountPage.jsx'
import { NewPasswordForm } from './account/PasswordForms.jsx'
import { isPasswordRecoveryUrl } from '../lib/accountView.js'

const welcome='Bienvenue, âme douce. Je suis Lumïa. Choisis les cartes de ton tirage ou écris-moi directement. Que souhaites-tu explorer aujourd’hui ?'
const primary='rounded-xl bg-[#dcc38b] px-4 py-3 font-semibold text-[#171324] disabled:opacity-50'
const secondary='rounded-xl border border-[#dcc38b]/50 px-4 py-3 text-[#dcc38b] disabled:opacity-50'
const panel='rounded-2xl border border-[#dcc38b]/25 bg-[#211d35] p-5 sm:p-6'
const field='w-full rounded-xl border border-[#dcc38b]/35 bg-[#141325] p-3 text-[#f4efe5] outline-none focus:border-[#dcc38b]'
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
function CollectorSpace({session,user,signOut}) {
  const token=session.access_token
  const tokenRef=useRef(token);tokenRef.current=token
  const [access,setAccess]=useState(null)
  const [catalog,setCatalog]=useState([])
  const [playlist,setPlaylist]=useState('')
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(false)
  const [selected,setSelected]=useState([])
  const [message,setMessage]=useState('')
  const [turns,setTurns]=useState([])
  const [archive,setArchive]=useState([])
  const [more,setMore]=useState(false)
  const [offset,setOffset]=useState(0)
  const [conversationId,setConversationId]=useState(()=>crypto.randomUUID())
  const [save,setSave]=useState(false)
  const [archiveError,setArchiveError]=useState('')
  const [pickerOpen,setPickerOpen]=useState(false)
  const [menuOpen,setMenuOpen]=useState(false)
  const [pending,setPending]=useState(null)
  const [viewportHeight,setViewportHeight]=useState(null)
  const chatRef=useRef(null)
  const sendLock=useRef(false)
  useEffect(()=>{
    const el=chatRef.current
    if(el)el.scrollTop=turns.length||pending?el.scrollHeight:0
  },[turns,pending,conversationId,access?.active,menuOpen])
  useEffect(()=>{
    if(!access?.active)return
    const html=document.documentElement
    const root=document.getElementById('root')
    html.classList.add('lumia-chat-active')
    root?.classList.add('lumia-chat-root')
    const viewport=window.visualViewport
    const sync=()=>setViewportHeight(Math.round(viewport?.height||window.innerHeight))
    sync()
    viewport?.addEventListener('resize',sync)
    window.addEventListener('resize',sync)
    return()=>{
      html.classList.remove('lumia-chat-active')
      root?.classList.remove('lumia-chat-root')
      viewport?.removeEventListener('resize',sync)
      window.removeEventListener('resize',sync)
    }
  },[access?.active])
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
  function newConversation(){
    if(busy)return
    if(turns.length&&!save&&!window.confirm('Cet échange n’est pas enregistré. Commencer un nouveau tirage ?'))return
    setConversationId(crypto.randomUUID());setTurns([]);setSelected([]);setMessage('');setSave(false);setStatus('');setPickerOpen(false);setMenuOpen(false);setPending(null)
  }
  async function send(e){
    e.preventDefault()
    const value=message.trim()
    if(busy||sendLock.current||!value)return
    sendLock.current=true
    const cards=[...selected]
    setBusy(true);setStatus('');setPending({message:value,cards});setMessage('');setPickerOpen(false)
    const history=lumiaHistoryFromTurns(turns)
    try{
      const data=await call('chat',{cards,message:value,history,conversationId,save})
      if(!active.current)return
      const turn=data.turn||{conversationId,cards,message:value,answer:data.answer}
      setTurns(prev=>[...prev,turn])
      setStatus(save&&!data.saved?'La réponse est affichée, mais son enregistrement a échoué. Exporte-la si tu souhaites la garder.':data.incomplete?'La réponse a atteint sa limite de longueur. Tu peux demander de poursuivre.':'')
      if(data.saved){
        setArchive(prev=>[data.turn,...prev.filter(t=>t.id!==data.turn.id)])
        setOffset(n=>n+1)
      }
    }catch(e){if(active.current){setStatus(e.message+' Tu peux renvoyer ton message.');setMessage(value)}}
    finally{sendLock.current=false;if(active.current){setPending(null);setBusy(false)}}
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
    setConversationId(id);setTurns(previous);setSelected(previous.at(-1)?.cards||[]);setMessage('');setSave(true);setStatus('');setPickerOpen(false);setMenuOpen(false)
  }
  async function remove(all=false,id=conversationId){
    if(busy||!window.confirm(all?'Supprimer définitivement tous tes échanges Lumïa enregistrés ?':'Supprimer définitivement cet échange enregistré ?'))return
    setBusy(true)
    try{
      await call('delete',all?{all:true}:{conversationId:id})
      if(!active.current)return
      if(all||id===conversationId){setConversationId(crypto.randomUUID());setTurns([]);setSelected([]);setSave(false);setMessage('');setPickerOpen(false)}
      await loadArchive()
      if(active.current)setStatus('Historique supprimé.')
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  const conversations=[...new Map(archive.map(t=>[t.conversationId,t])).values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))
  if(!access?.active)return <Shell>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#b7afc6]"><span className="break-all">Compte MediumIA : {user.email}</span><button className={secondary} disabled={busy} onClick={()=>signOut()}>Déconnexion</button></div>
    {status&&<p role="status" className="rounded-xl border border-[#dcc38b]/30 p-3 text-sm text-[#dcc38b]">{status}</p>}
    {!access&&<section className={panel}><p>{busy?'Ouverture de ton espace…':'Impossible de vérifier ton accès.'}</p>{!busy&&<button className={primary} onClick={refresh}>Réessayer</button>}</section>}
    {access&&!access.active&&<section className={panel}>
      <h2 className="font-georgia text-2xl text-[#dcc38b]">Retrouvons ton oracle</h2>
      <p className="mt-2 text-sm">Ton compte MediumIA est bien connecté. Ton accès Lumïa est associé à l’adresse e-mail de ton achat. Aucun code à conserver.</p>
      <p className="mt-3 text-sm">Si tu as déjà acheté l’oracle, vérifie que tu utilises la même adresse e-mail. Si ton accès n’apparaît pas encore, contacte MediumIA : nous retrouverons ta commande.</p>
      <div className="mt-4 flex flex-wrap gap-2"><button className={primary} onClick={refresh} disabled={busy}>Actualiser mon espace</button><a className={secondary} href="/oracle">Découvrir l’oracle</a></div>
    </section>}
  </Shell>
  return <main className="lumia-chat-view relative flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden bg-[#141325] text-[#f4efe5]" style={viewportHeight?{height:viewportHeight+'px'}:undefined}>
      <header className="shrink-0 border-b border-[#dcc38b]/20 bg-[#19162b] px-3 py-2" style={{paddingTop:'max(12px, env(safe-area-inset-top))'}}>
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2">
          <div className="min-w-0"><h1 className="font-georgia text-2xl tracking-[.12em] text-[#dcc38b]">LUMÏA</h1><p className="truncate text-xs text-[#b7afc6]">Au-delà de l’Âme · MediumIA</p></div>
          <div className="flex shrink-0 items-center gap-2 font-sans"><button type="button" className="min-h-[44px] rounded-lg border border-[#dcc38b]/45 px-2 py-2 text-sm text-[#dcc38b] disabled:opacity-50" onClick={newConversation} disabled={busy}>+ Nouveau</button><button type="button" aria-expanded={menuOpen} className="min-h-[44px] rounded-lg border border-[#dcc38b]/45 px-2 py-2 text-sm text-[#dcc38b]" onClick={()=>setMenuOpen(v=>!v)}>{menuOpen?'Fermer':'Historique'}</button></div>
        </div>
      </header>
      {menuOpen&&<aside className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#19162b] px-4 pb-8 pt-4">
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-georgia text-xl text-[#dcc38b]">Mes conversations</h2><button className={secondary} disabled={busy} onClick={()=>setMenuOpen(false)}>Retour au chat</button></div>
          <p className="break-all text-xs text-[#b7afc6]">Compte MediumIA : {user.email}</p>
          {archiveError&&<p role="alert" className="text-sm">{archiveError} <button className="underline" disabled={busy} onClick={loadArchive}>Réessayer</button></p>}
          {!conversations.length&&!archiveError&&<p className="text-sm text-[#b7afc6]">Aucun échange enregistré pour le moment.</p>}
          {conversations.map(t=><div key={t.conversationId} className="rounded-xl border border-[#dcc38b]/25 p-3"><p className="text-xs text-[#b7afc6]">{new Date(t.createdAt).toLocaleDateString('fr-FR')}</p><p className="my-1 break-words text-sm">{t.message.slice(0,140)}</p><div className="flex gap-4 text-sm text-[#dcc38b]"><button disabled={busy} onClick={()=>resume(t.conversationId)}>Reprendre</button><button disabled={busy} onClick={()=>remove(false,t.conversationId)}>Supprimer</button></div></div>)}
          {more&&<button className={secondary} disabled={busy} onClick={loadMore}>Charger les échanges plus anciens</button>}
          {archive.length>0&&<button className="block text-sm text-[#dcc38b] underline" disabled={busy} onClick={()=>remove(true)}>Supprimer tout mon historique Lumïa</button>}
          <button type="button" className={secondary} disabled={!turns.length||busy} onClick={()=>download(turns)}>Exporter la conversation affichée</button>
          {playlist&&<a href={playlist} className="block text-sm text-[#dcc38b] underline" target="_blank" rel="noopener noreferrer">Méditations officielles</a>}
          <a href="/mon-espace" className="block text-sm text-[#dcc38b] underline">Mon espace MediumIA</a>
          <button className={secondary} disabled={busy} onClick={signOut}>Déconnexion</button>
        </div>
      </aside>}
      {!menuOpen&&<>
      <div className="shrink-0 border-b border-[#dcc38b]/30 bg-[#211d35] px-3 py-2">
        <div className="mx-auto max-w-3xl">
          <div className="flex flex-wrap items-stretch gap-2 font-sans">
            <button type="button" className="flex min-h-[44px] min-w-[145px] flex-1 items-center justify-between gap-2 rounded-lg border border-[#dcc38b]/45 px-3 py-2 text-left text-sm font-medium text-[#f4efe5]" aria-expanded={pickerOpen} onClick={()=>setPickerOpen(v=>!v)} disabled={busy}>
              <span>{selected.length?'Cartes : '+selected.join(' · '):'Choisir mes cartes'} <span className="text-[#dcc38b]">({selected.length}/7)</span></span><span aria-hidden="true" className="shrink-0 text-[#dcc38b]">{pickerOpen?'▲':'▼'}</span>
            </button>
            {playlist&&<a href={playlist} className="flex min-h-[44px] shrink-0 items-center justify-center gap-1 rounded-lg border border-[#dcc38b]/50 px-3 py-2 text-sm font-medium text-[#dcc38b]" target="_blank" rel="noopener noreferrer">Méditations <span aria-hidden="true">↗</span></a>}
          </div>
          {pickerOpen&&<div className="mt-2 max-h-[34dvh] overflow-y-auto overscroll-contain">
            <p className="mb-2 text-xs text-[#b7afc6]">Sélectionne les numéros dans l’ordre de ton tirage physique.</p>
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9" role="group" aria-label="Numéros des cartes">
              {catalog.map(c=>{const picked=selected.includes(c.number);return <button key={c.number} type="button" aria-label={c.number+' — '+c.title} aria-pressed={picked} disabled={busy||(!picked&&selected.length>=7)} className={'min-h-[44px] rounded-lg border px-1 text-sm font-semibold disabled:opacity-40 '+(picked?'border-[#dcc38b] bg-[#dcc38b] text-[#171324]':'border-[#dcc38b]/40 bg-[#141325] text-[#f4efe5]')} onClick={()=>setSelected(v=>v.includes(c.number)?v.filter(n=>n!==c.number):v.length<7?[...v,c.number]:v)}>{c.number}{picked?' ✓':''}</button>})}
            </div>
            <div className="mt-2 flex gap-2 overflow-x-auto">{selected.map(n=>{const c=catalog.find(c=>c.number===n);return c&&<div className="w-16 shrink-0 text-center" key={n}><img src={c.image} alt={c.title} className="aspect-[7/12] w-full rounded-md object-contain" onError={e=>{e.currentTarget.hidden=true}}/><p className="text-[10px]">{n} — {c.title}</p></div>})}</div>
            <button type="button" className="mt-2 w-full rounded-lg bg-[#dcc38b] py-2 text-sm font-semibold text-[#171324]" onClick={()=>setPickerOpen(false)}>Revenir à la conversation</button>
          </div>}
        </div>
      </div>
      <div ref={chatRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4" role="log" aria-live="polite">
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="rounded-2xl bg-[#302943] p-4 font-georgia text-base leading-relaxed"><p className="mb-1 text-xs text-[#dcc38b]">Lumïa</p>{welcome}</div>
          {turns.map((t,i)=><div className="space-y-3" key={t.id||i}><div className="ml-8 whitespace-pre-wrap break-words rounded-2xl border border-[#dcc38b]/15 bg-[#211d35] p-3 text-sm"><p className="mb-1 text-xs text-[#dcc38b]">Toi</p>{t.cards?.length>0&&<p className="mb-1 text-xs text-[#b7afc6]">Cartes : {t.cards.join(' · ')}</p>}{t.message}</div><div className="whitespace-pre-wrap break-words rounded-2xl bg-[#302943] p-4 font-georgia leading-relaxed"><p className="mb-1 text-xs text-[#dcc38b]">Lumïa</p>{t.answer}</div></div>)}
          {pending&&<div className="space-y-3"><div className="ml-8 whitespace-pre-wrap break-words rounded-2xl bg-[#211d35] p-3 text-sm"><p className="mb-1 text-xs text-[#dcc38b]">Toi</p>{pending.message}</div><p role="status" className="rounded-2xl bg-[#302943] p-4 text-sm text-[#dcc38b]">Lumïa prépare sa réponse…</p></div>}
        </div>
      </div>
      <footer className="shrink-0 border-t border-[#dcc38b]/20 bg-[#19162b] px-3 pt-2" style={{paddingBottom:'max(12px, env(safe-area-inset-bottom))'}}>
        <form className="mx-auto max-w-3xl space-y-2" onSubmit={send}>
          {!turns.length&&!pending&&<label className="flex items-start gap-2 text-xs text-[#b7afc6]"><input type="checkbox" className="mt-0.5 accent-[#dcc38b]" checked={save} disabled={busy} onChange={e=>setSave(e.target.checked)}/><span>Conserver cette conversation dans mon compte (facultatif).</span></label>}
          {status&&<p role="status" className="text-xs text-[#dcc38b]">{status}</p>}
          <div className="flex items-end gap-2"><textarea id="lumia-message" aria-label="Message à Lumïa" className={field+' min-h-[48px] max-h-28 resize-y flex-1 text-base'} rows={2} maxLength={1800} placeholder="Écris à Lumïa…" value={message} onChange={e=>setMessage(e.target.value)} required disabled={busy}/><button type="submit" className={primary+' min-h-[48px] shrink-0'} disabled={busy||!message.trim()} aria-label="Envoyer à Lumïa">{busy?'…':'Envoyer ↑'}</button></div>
          <p className="text-center text-xs leading-snug text-[#d0c8db]">{save?'Historique activé · ':''}Accompagnement symbolique par IA · Messages traités par OpenAI · <a className="underline" href="/confidentialite">Confidentialité</a></p>
        </form>
      </footer>
      </>}
    </main>
}
export default function LumiaCollectorPage(){
  const auth=useAuth()
  const [recovery,setRecovery]=useState(()=>isPasswordRecoveryUrl(window.location.hash,window.location.search))
  useEffect(()=>{
    document.title='Lumïa · Au-delà de l’Âme — MediumIA'
    const robots=document.createElement('meta');robots.name='robots';robots.content='noindex,nofollow';document.head.append(robots)
    if(new URLSearchParams(window.location.hash.slice(1)).has('code'))window.history.replaceState(null,'',window.location.pathname+window.location.search)
    const {data:listener}=supabase?.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')setRecovery(true)})||{}
    return()=>{robots.remove();listener?.subscription?.unsubscribe?.()}
  },[])
  if(isSupabaseConfigured()&&!auth.loading&&auth.user&&auth.session&&!recovery)
    return <CollectorSpace key={auth.user.id} session={auth.session} user={auth.user} signOut={auth.signOut}/>
  return <Shell>
    {!isSupabaseConfigured()?<section className={panel}>L’espace Lumïa est momentanément indisponible.</section>:auth.loading?<section className={panel} role="status">Ouverture de ton espace MediumIA…</section>:!auth.user?<section className="rounded-2xl bg-[#f7f2e7] p-4 text-[#251d35]"><p className="mb-3 text-center text-sm">Connecte-toi une première fois avec ton compte MediumIA. Laisse « Rester connecté sur cet appareil » coché sur ton téléphone personnel pour retrouver Lumïa sans ressaisir tes identifiants.</p><SignIn sendEmailCode={auth.sendEmailCode} verifyEmailCode={auth.verifyEmailCode} signIn={auth.signIn} requestPasswordReset={auth.requestPasswordReset} returnPath="/lumia"/></section>:recovery?<section className="rounded-2xl bg-[#f7f2e7] p-5 text-[#251d35]"><h2 className="mb-3 font-georgia text-xl">Choisis ton nouveau mot de passe</h2><NewPasswordForm setPassword={auth.setPassword} onDone={()=>setRecovery(false)} idPrefix="lumia-recovery"/></section>:<section className={panel} role="status">Ouverture de ton espace MediumIA…</section>}
  </Shell>
}
