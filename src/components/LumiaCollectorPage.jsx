import { sansTiretsLongs } from '../../lib/sansTiretsLongs.js'
import LumiaMemory from './LumiaMemory.jsx'
import LumiaGive from './LumiaGive.jsx'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { lumiaHistoryFromTurns } from '../../lib/lumiaConversation.js'
import { extractLumiaCards, lumiaDraftCards, LUMIA_MAX_CARDS } from '../../lib/lumiaCards.js'
import { useAuth } from '../lib/useAuth.js'
import { isSupabaseConfigured, supabase } from '../lib/supabase.js'
import { SignIn } from './account/AccountPage.jsx'
import { NewPasswordForm } from './account/PasswordForms.jsx'
import { isPasswordRecoveryUrl } from '../lib/accountView.js'

const welcome='Bienvenue, âme douce. Je suis Lumïa. Donne-moi les cartes que tu as tirées : je te transmettrai le message que ton âme t’adresse. Tu pourras ensuite me raconter ce que tu vis, ou poser directement ta question.'
const example='« J’ai tiré la 17 et la 40. »'
const MAX_CARDS=LUMIA_MAX_CARDS
const primary='rounded-xl bg-[#C9A84C] px-4 py-3 font-semibold text-[#1A1535] disabled:opacity-50'
const secondary='rounded-xl border border-[#C9A84C]/60 px-4 py-3 text-[#8A6514] disabled:opacity-50'
const panel='rounded-2xl border border-[#C9A84C]/40 bg-[#FFFFFF] p-5 sm:p-6'
const iconButton='flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#8A6514] transition-colors hover:bg-[#C9A84C]/10 disabled:opacity-40'
const menuItem='flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] text-[#1A1535] hover:bg-[#C9A84C]/10 disabled:opacity-40'
const userBubble='max-w-[85%] whitespace-pre-wrap break-words rounded-[20px] rounded-br-md bg-[#F4ECDC] px-4 py-2.5 text-[15px] leading-relaxed'
// Vignettes légères (≈5 Ko) générées depuis les illustrations originales, qui restent le repli.
const thumb=n=>'/images/oracle/thumbs/'+n+'.webp'
const fullImage=(catalog,n)=>catalog.find(c=>c.number===n)?.image||'/images/oracle/'+n+'.png'
const sameCards=(a=[],b=[])=>a.length===b.length&&a.every((n,i)=>n===b[i])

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
  const file='Lumïa · Au-de-l’Âme\n\n'+turns.map(t=>'Cartes : '+t.cards.join(', ')+'\n\nToi : '+t.message+'\n\nLumïa : '+sansTiretsLongs(t.answer)).join('\n\n--------------------\n\n')
  const url=URL.createObjectURL(new Blob([file],{type:'text/plain;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='mon-echange-lumia.txt';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

const Icon={
  play:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9.2"/><path d="M10 8.6v6.8l5.6-3.4z" fill="currentColor" stroke="none"/></svg>,
  compose:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4H6.5A2.5 2.5 0 0 0 4 6.5v11A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V12"/><path d="M17.6 3.6a2 2 0 0 1 2.8 2.8L12 14.8l-3.6.8.8-3.6z"/></svg>,
  menu:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>,
  back:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>,
  close:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>,
  cards:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><rect x="8.5" y="3.5" width="11" height="16" rx="2" transform="rotate(8 14 11.5)"/><rect x="4" y="4.5" width="11" height="16" rx="2" fill="#FFFFFF"/><path d="M9.5 10.2l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="currentColor" stroke="none"/></svg>,
  send:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>,
  down:<svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg>,
}

function Shell({children}){
  return <main className="min-h-screen bg-[#FFFDF9] px-4 pb-20 text-[#1A1535] sm:px-7" style={{paddingTop:'max(24px, env(safe-area-inset-top))'}}>
    <div className="mx-auto max-w-3xl space-y-5">
      <nav className="flex items-center justify-between gap-3 text-sm text-[#8A6514]"><a href="/">✦ MEDIUMIA</a><a href="/mon-espace">Mon espace client</a></nav>
      <header className="py-6 text-center">
        <p className="text-[11px] uppercase tracking-[.2em] text-[#8A6514]">Oracle physique · Édition originale</p>
        <h1 className="mt-2 font-georgia text-[2.6rem] font-normal leading-none tracking-[.12em] text-[#8A6514] sm:text-6xl">LUMÏA</h1>
        <p className="mt-3 font-georgia text-xl">Au-de-l’Âme</p>
        <p className="mt-2 text-sm text-[#5E5874]">Un espace de rencontre entre tes cartes et ton chemin intérieur.</p>
      </header>
      {children}
      <footer className="py-6 text-center text-xs text-[#5E5874]">Oracle de Sébastien Seguin · <a className="underline" href="/confidentialite">Confidentialité</a> · <a className="underline" href="/">MediumIA</a></footer>
    </div>
  </main>
}

/*
 * Le chat occupe exactement la zone visible du navigateur.
 * iOS Safari ne réduit pas la page quand le clavier s’ouvre : il fait glisser
 * la zone visible (visualViewport) vers le bas. La vue fixe est donc calée sur
 * cette zone (hauteur + décalage) : en-tête, messages et champ de saisie
 * restent visibles au-dessus du clavier, sans saut ni page qui défile derrière.
 */
function useLumiaViewport(viewRef,onChange){
  const changeRef=useRef(onChange)
  useEffect(()=>{changeRef.current=onChange},[onChange])
  useLayoutEffect(()=>{
    const view=viewRef.current
    if(!view)return
    const html=document.documentElement
    const root=document.getElementById('root')
    html.classList.add('lumia-chat-active')
    root?.classList.add('lumia-chat-root')
    const meta=document.querySelector('meta[name="viewport"]')
    const previousViewport=meta?.getAttribute('content')
    // viewport-fit=cover active env(safe-area-inset-*) sur iPhone (encoche, barre d’accueil) ;
    // interactive-widget : Chrome Android réduit la page à l’ouverture du clavier.
    meta?.setAttribute('content','width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content')
    let theme=document.querySelector('meta[name="theme-color"]')
    const previousTheme=theme?.getAttribute('content')
    const createdTheme=!theme
    if(!theme){theme=document.createElement('meta');theme.name='theme-color';document.head.append(theme)}
    theme.setAttribute('content','#FFFFFF')
    const vv=window.visualViewport
    let frame=0
    const apply=()=>{
      frame=0
      const height=Math.round(vv?.height||window.innerHeight)
      const top=Math.max(0,Math.round(vv?.offsetTop||0))
      view.style.height=height+'px'
      view.style.transform=top?'translateY('+top+'px)':''
      view.dataset.keyboard=window.innerHeight-height>120?'open':'closed'
      changeRef.current?.()
    }
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(apply)}
    apply()
    vv?.addEventListener('resize',schedule)
    vv?.addEventListener('scroll',schedule)
    window.addEventListener('resize',schedule)
    window.addEventListener('orientationchange',schedule)
    return()=>{
      cancelAnimationFrame(frame)
      vv?.removeEventListener('resize',schedule)
      vv?.removeEventListener('scroll',schedule)
      window.removeEventListener('resize',schedule)
      window.removeEventListener('orientationchange',schedule)
      html.classList.remove('lumia-chat-active')
      root?.classList.remove('lumia-chat-root')
      if(meta&&previousViewport!=null)meta.setAttribute('content',previousViewport)
      if(createdTheme)theme.remove();else theme.setAttribute('content',previousTheme)
    }
  },[viewRef])
}

function ChatView({viewRef,onViewport,children}){
  useLumiaViewport(viewRef,onViewport)
  return <main ref={viewRef} className="lumia-chat-view fixed inset-x-0 top-0 flex h-[100dvh] w-full min-w-0 flex-col overflow-hidden bg-[#FFFDF9] text-[#1A1535]">{children}</main>
}

function CardStrip({cards,catalog}){
  return <div className="flex gap-2 overflow-x-auto pb-1 pl-1 pt-1" role="group" aria-label="Cartes du tirage">
    {cards.map((n,i)=>{const c=catalog.find(c=>c.number===n);return <figure key={n} className="relative w-[68px] shrink-0">
      {cards.length>1&&<span aria-hidden="true" className="absolute -left-1 -top-1 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#C9A84C] px-1 text-[11px] font-bold leading-none text-[#1A1535] shadow-[0_1px_4px_rgba(26,21,53,.2)]">{i+1}</span>}
      <img src={thumb(n)} alt={c?.title||'Carte '+n} loading="lazy" decoding="async" width="68" height="109" className="aspect-[588/946] h-auto w-full rounded-md bg-[#F4ECDC] object-cover shadow-[0_2px_10px_rgba(26,21,53,.18)] ring-1 ring-[#C9A84C]/40" onError={e=>{const img=e.currentTarget;if(!img.dataset.fallback){img.dataset.fallback='1';img.src=fullImage(catalog,n)}else img.hidden=true}}/>
      <figcaption className="mt-1 line-clamp-2 break-words text-center text-[10px] leading-tight text-[#5E5874]">{cards.length>1&&<span className="sr-only">{'Position '+(i+1)+' : '}</span>}{c?.title||'Carte '+n}</figcaption>
    </figure>})}
  </div>
}

function UserTurn({message,cards,previousCards,catalog}){
  return <div className="flex flex-col items-end gap-2">
    {cards?.length>0&&!sameCards(cards,previousCards)&&<div className="max-w-full"><CardStrip cards={cards} catalog={catalog}/></div>}
    <div className={userBubble}><span className="sr-only">Toi : </span>{message}</div>
  </div>
}

function CollectorSpace({session,user,signOut}) {
  const tokenRef=useRef(session.access_token)
  useEffect(()=>{tokenRef.current=session.access_token},[session.access_token])
  const [access,setAccess]=useState(null)
  const [catalog,setCatalog]=useState([])
  const [playlist,setPlaylist]=useState('')
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(true)
  // selected : le tirage en cours (déjà raconté ou retrouvé dans la liste).
  // Les cartes écrites dans le message s’y ajoutent ; ignored : celles que la personne a retirées.
  const [selected,setSelected]=useState([])
  const [ignored,setIgnored]=useState([])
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
  const [failed,setFailed]=useState(null)
  const [repair,setRepair]=useState(null)
  const [memoryOn,setMemoryOn]=useState(false)
  const pickerRef=useRef(null)
  const [pending,setPending]=useState(null)
  const [atBottom,setAtBottom]=useState(true)
  const [copied,setCopied]=useState(null)
  const viewRef=useRef(null)
  const chatRef=useRef(null)
  const inputRef=useRef(null)
  const menuButtonRef=useRef(null)
  const drawerRef=useRef(null)
  const sendLock=useRef(false)
  const stickRef=useRef(true)
  const scrollIntent=useRef('bottom')
  const written=useMemo(()=>extractLumiaCards(message,catalog).filter(n=>!ignored.includes(n)),[message,catalog,ignored])
  const draft=useMemo(()=>lumiaDraftCards(selected,written,message),[selected,written,message])

  const scrollToBottom=useCallback((smooth=false)=>{
    const el=chatRef.current
    if(el)el.scrollTo({top:el.scrollHeight,behavior:smooth?'smooth':'auto'})
  },[])
  // Clavier ouvert/fermé, rotation : si l’on suivait le bas du fil, on le garde visible.
  const onViewport=useCallback(()=>{if(stickRef.current)scrollToBottom()},[scrollToBottom])

  // Une nouvelle réponse s’affiche depuis son début (comme ChatGPT) ;
  // sinon le fil suit le dernier message.
  useLayoutEffect(()=>{
    const el=chatRef.current
    if(!el)return
    const intent=scrollIntent.current
    scrollIntent.current='bottom'
    if(intent==='answer'){
      const last=[...el.querySelectorAll('[data-turn]')].at(-1)
      if(last){el.scrollTop=last.getBoundingClientRect().top-el.getBoundingClientRect().top+el.scrollTop-12;return}
    }
    el.scrollTop=intent==='top'?0:el.scrollHeight
  },[turns,pending,conversationId,access?.active])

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
    setMemoryOn(!!c.hasMemory);setCatalog(c.cards);setPlaylist(c.playlist);setAccess(data)
    await loadArchive()
  }
  async function checkAccess(){
    try{
      const data=await call('status')
      if(!active.current)return
      if(data.active)await activateView(data)
      else setAccess(data)
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  function refresh(){setBusy(true);setStatus('');checkAccess()}
  // Vérification unique à l’ouverture ; les mises à jour d’état ont lieu après la réponse du serveur.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(()=>{checkAccess()},[])

  useEffect(()=>{
    const dialog=menuOpen?drawerRef.current:pickerOpen?pickerRef.current:null
    if(!dialog)return
    const trigger=document.activeElement
    dialog.focus()
    const onKey=e=>{
      if(e.key==='Escape'){setMenuOpen(false);setPickerOpen(false);return}
      if(e.key!=='Tab')return
      const targets=[...dialog.querySelectorAll('button:enabled,a[href],textarea:enabled')]
      const first=targets[0],last=targets.at(-1)
      if(document.activeElement===dialog||(e.shiftKey?document.activeElement===first:document.activeElement===last)){
        e.preventDefault();(e.shiftKey?last:first)?.focus()
      }
    }
    window.addEventListener('keydown',onKey)
    return()=>{window.removeEventListener('keydown',onKey);if(document.activeElement===document.body)trigger?.focus()}
  },[menuOpen,pickerOpen])

  function closeMenu(){setMenuOpen(false);menuButtonRef.current?.focus()}
  function openPicker(){
    inputRef.current?.blur()
    setSelected(draft)
    setMenuOpen(false);setPickerOpen(true)
  }
  function closePicker(focusInput=false){
    setPickerOpen(false)
    if(focusInput)inputRef.current?.focus()
  }
  function toggleCard(n){
    setSelected(v=>v.includes(n)?v.filter(x=>x!==n):v.length<MAX_CARDS?[...v,n]:v)
    setIgnored(v=>selected.includes(n)?[...new Set([...v,n])]:v.filter(x=>x!==n))
  }
  function removeCard(n){
    setSelected(v=>v.filter(x=>x!==n))
    setIgnored(v=>v.includes(n)?v:[...v,n])
  }
  function discardRisk(){
    return (failed||repair||message.trim())&&!window.confirm('Quitter malgré un brouillon ou un échange non enregistré ?')
  }
  function newConversation(){
    if(busy)return
    if(discardRisk())return
    if(turns.length&&!save&&!window.confirm('Cet échange n’est pas enregistré. Commencer un nouveau tirage ?'))return
    setFailed(null);setRepair(null)
    scrollIntent.current='top'
    setConversationId(crypto.randomUUID());setTurns([]);setSelected([]);setIgnored([]);setMessage('');setSave(false);setStatus('');setPickerOpen(false);setMenuOpen(false);setPending(null)
  }
  async function send(e,retry=null){
    e?.preventDefault()
    if(busy||sendLock.current||repair||(!retry&&failed))return
    const attempt=retry||{requestId:crypto.randomUUID(),cards:[...draft],message:message.trim(),
      history:lumiaHistoryFromTurns(turns),conversationId,save}
    if(!attempt.message)return
    sendLock.current=true
    stickRef.current=true
    setBusy(true);setStatus('');setPending(attempt);setPickerOpen(false)
    if(!retry)setMessage('')
    try{
      const data=await call('chat',attempt)
      if(!active.current)return
      if(!data.answer)throw Error('Réponse indisponible.')
      const turn=data.turn||{conversationId,cards:attempt.cards,message:attempt.message,answer:data.answer}
      scrollIntent.current='answer'
      setTurns(prev=>[...prev,turn])
      setSelected(attempt.cards);setIgnored([]);setFailed(null)
      setRepair(data.repair||null)
      setStatus(attempt.save&&!data.saved?'La réponse est affichée mais non enregistrée. Exporte-la avant de quitter.':data.incomplete?'La réponse a atteint sa limite de longueur.':'')
      if(data.saved){
        setArchive(prev=>[data.turn,...prev.filter(t=>t.id!==data.turn.id)])
        setOffset(n=>n+1)
      }
    }catch(e){if(active.current){setStatus(e.message);setFailed(attempt)}}
    finally{sendLock.current=false;if(active.current){setPending(null);setBusy(false)}}
  }
  async function repairTurn(){
    if(!repair||busy||sendLock.current)return
    sendLock.current=true;setBusy(true)
    try{
      const data=await call('repair',{proof:repair})
      if(!active.current)return
      setTurns(prev=>[...prev.slice(0,-1),data.turn])
      setRepair(null);setStatus('Échange enregistré.');await loadArchive()
    }catch(e){setStatus(e.message)}
    finally{sendLock.current=false;setBusy(false)}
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
  async function resume(id){
    if(busy||discardRisk())return
    if(turns.length&&!save&&!window.confirm('Cet échange n’est pas enregistré. Ouvrir un autre tirage ?'))return
    setBusy(true)
    try{
      const rows=[]
      let page
      do{
        page=await call('history',{conversationId:id,offset:rows.length})
        if(!active.current)return
        if(!page.turns.length&&page.hasMore)throw Error('Historique incomplet.')
        rows.push(...page.turns)
      }while(page.hasMore)
      if(!rows.length||new Set(rows.map(t=>t.id)).size!==rows.length)throw Error('Historique modifié. Actualise la liste.')
      const previous=rows.reverse()
      scrollIntent.current='bottom';stickRef.current=true
      setFailed(null);setRepair(null);setConversationId(id);setTurns(previous);setSelected(previous.at(-1)?.cards||[])
      setIgnored([]);setMessage('');setSave(true);setStatus('');setPickerOpen(false);setMenuOpen(false)
    }catch(e){setArchiveError(e.message)}
    finally{setBusy(false)}
  }
  async function remove(all=false,id=conversationId){
    if(busy||!window.confirm(all?'Supprimer définitivement tous tes échanges Lumïa enregistrés et tes repères ?':'Supprimer définitivement cet échange enregistré ?'))return
    setBusy(true)
    try{
      await call('delete',all?{all:true}:{conversationId:id})
      if(!active.current)return
      if(all){setMemoryOn(false);setMenuOpen(false)}
      if(all||id===conversationId){setFailed(null);setRepair(null);setIgnored([]);scrollIntent.current='top';setConversationId(crypto.randomUUID());setTurns([]);setSelected([]);setSave(false);setMessage('');setPickerOpen(false)}
      await loadArchive()
      if(active.current)setStatus('Historique supprimé.')
    }catch(e){if(active.current)setStatus(e.message)}
    finally{if(active.current)setBusy(false)}
  }
  function onChatScroll(){
    const el=chatRef.current
    if(!el)return
    const near=el.scrollHeight-el.scrollTop-el.clientHeight<80
    stickRef.current=near
    setAtBottom(near)
  }
  function onKeyDown(e){
    // Ordinateur : Entrée envoie, Maj+Entrée va à la ligne. Écran tactile : Entrée va à la ligne.
    if(e.key!=='Enter'||e.shiftKey||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return
    if(window.matchMedia?.('(pointer: coarse)').matches)return
    e.preventDefault();send()
  }
  // Le champ grandit avec le texte, jusqu’à environ cinq lignes.
  useLayoutEffect(()=>{
    const el=inputRef.current
    if(!el)return
    el.style.height='auto'
    el.style.height=Math.min(el.scrollHeight,140)+'px'
  },[message,access?.active])
  async function copy(text,key){
    try{
      await navigator.clipboard.writeText(text)
      setCopied(key)
      setTimeout(()=>{if(active.current)setCopied(c=>c===key?null:c)},1600)
    }catch{/* presse-papiers indisponible */}
  }

  const conversations=[...new Map(archive.map(t=>[t.conversationId,t])).values()].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)))

  if(!access?.active)return <Shell>
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E5874]"><span className="break-all">Compte MediumIA : {user.email}</span><button className={secondary} disabled={busy} onClick={()=>signOut()}>Déconnexion</button></div>
    {status&&<p role="status" className="rounded-xl border border-[#C9A84C]/45 p-3 text-sm text-[#8A6514]">{status}</p>}
    {!access&&<section className={panel}><p>{busy?'Ouverture de ton espace…':'Impossible de vérifier ton accès.'}</p>{!busy&&<button className={primary+' mt-3'} onClick={refresh}>Réessayer</button>}</section>}
    {access?.given&&<section className={panel} role="status">
      <h2 className="font-georgia text-2xl text-[#8A6514]">C’est transmis</h2>
      <p className="mt-2 text-sm [overflow-wrap:anywhere]">L’accès à Lumïa est maintenant rattaché à {access.given}. Préviens cette personne : il lui suffit d’ouvrir mediumia.fr/lumia et de se connecter, ou de créer son compte gratuit, avec cette adresse.</p>
    </section>}
    {access&&!access.active&&!access.given&&<section className={panel}>
      <h2 className="font-georgia text-2xl text-[#8A6514]">Retrouvons ton oracle</h2>
      <p className="mt-2 text-sm">Ton compte MediumIA est bien connecté. Lumïa est réservée à ceux qui ont acheté le jeu : l’accès est associé à l’adresse e-mail de ton achat. Aucun code à conserver.</p>
      <p className="mt-3 text-sm">Si tu as déjà acheté l’oracle, vérifie que tu utilises la même adresse e-mail. Si ton accès n’apparaît pas encore, contacte MediumIA : nous retrouverons ta commande.</p>
      <p className="mt-3 text-sm"><strong>On t’a offert l’oracle ?</strong> La personne qui l’a acheté peut te transmettre l’accès : elle se connecte sur mediumia.fr/lumia avec son adresse d’achat, ouvre le menu et choisit « J’offre mon oracle ».</p>
      <div className="mt-4 flex flex-wrap gap-2"><button className={primary} onClick={refresh} disabled={busy}>Actualiser mon espace</button><a className={secondary} href="/oracle">Découvrir l’oracle</a></div>
    </section>}
  </Shell>

  return <ChatView viewRef={viewRef} onViewport={onViewport}>
    <header className="lumia-header relative z-20 shrink-0 border-b border-[#C9A84C]/30 bg-[#FFFFFF]">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-0.5 pl-3.5 pr-1 min-[360px]:gap-1 min-[360px]:pl-4 min-[360px]:pr-1.5">
        <a href="/" className="-ml-2 mr-1 flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-medium text-[#8A6514] hover:bg-[#C9A84C]/10 sm:mr-3 sm:border sm:border-[#C9A84C]/55 sm:px-4" aria-label="Retour au site MediumIA" title="Retour au site">{Icon.back}<span className="hidden sm:inline">Retour au site</span></a>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-georgia text-[19px] leading-none tracking-[.1em] text-[#8A6514] min-[380px]:text-[21px] min-[380px]:tracking-[.14em]">LUMÏA</h1>
          <p className="mt-0.5 hidden truncate text-[11px] leading-[1.35] text-[#5E5874] min-[400px]:block">Au-de-l’Âme</p>
        </div>
        {playlist&&<a href={playlist} target="_blank" rel="noopener noreferrer" className="mr-0.5 flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[#C9A84C]/70 bg-[#C9A84C]/10 px-2.5 text-[13px] font-medium text-[#8A6514] min-[360px]:mr-1 min-[360px]:px-3 min-[380px]:text-sm" aria-label="Méditations guidées (nouvel onglet)"><span className="hidden min-[360px]:inline-flex">{Icon.play}</span><span>Méditations</span></a>}
        <button type="button" className={iconButton} onClick={newConversation} disabled={busy} aria-label="Nouvelle conversation" title="Nouvelle conversation">{Icon.compose}</button>
        <button ref={menuButtonRef} type="button" className={iconButton} onClick={()=>{setPickerOpen(false);setMenuOpen(true)}} aria-label="Menu : historique et compte" aria-expanded={menuOpen} aria-controls="lumia-drawer" title="Historique et compte">{Icon.menu}</button>
      </div>
    </header>

    <div className="relative min-h-0 flex-1">
      <div ref={chatRef} onScroll={onChatScroll} className="lumia-log absolute inset-0 overflow-y-auto overscroll-contain px-4" role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversation avec Lumïa">
        <div className="mx-auto max-w-3xl space-y-6 pb-6 pt-5">
          <div className="flex gap-3">
            <span aria-hidden="true" className="lumia-avatar">✦</span>
            <div className="min-w-0 flex-1">
              <p className="font-georgia text-[17px] leading-relaxed">{welcome}</p>
              {!turns.length&&!pending&&<>
                <p className="mt-3 font-georgia text-[15px] italic leading-relaxed text-[#4A4460]">Par exemple : {example}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {playlist&&<a href={playlist} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center gap-2 rounded-full border border-[#C9A84C]/45 px-4 text-sm text-[#8A6514]">{Icon.play}<span>Écouter une méditation</span></a>}
                </div>
                <label className="mt-5 flex items-start gap-3 text-[13px] leading-snug text-[#4A4460]"><input type="checkbox" className="mt-0.5 accent-[#C9A84C]" checked={save} disabled={busy} onChange={e=>setSave(e.target.checked)}/><span>Conserver cette conversation dans mon compte <span className="text-[#6B6580]">(facultatif)</span></span></label>
                <p className="mt-3 text-xs leading-snug text-[#6B6580]">Accompagnement symbolique par IA · Messages et repères activés traités par OpenAI · <a className="underline" href="/confidentialite">Confidentialité</a></p>
              </>}
            </div>
          </div>
          {turns.map((t,i)=>{const key=t.id||i;return <div className="space-y-4" key={key} data-turn>
            <UserTurn message={t.message} cards={t.cards} previousCards={turns[i-1]?.cards} catalog={catalog}/>
            <div className="flex gap-3">
              <span aria-hidden="true" className="lumia-avatar">✦</span>
              <div className="min-w-0 flex-1">
                <div className="whitespace-pre-wrap break-words font-georgia text-[17px] leading-relaxed"><span className="sr-only">Lumïa : </span>{sansTiretsLongs(t.answer)}</div>
                <button type="button" className="-ml-2 mt-1 min-h-[36px] rounded-lg px-2 text-xs text-[#6B6580] hover:text-[#8A6514]" onClick={()=>copy(sansTiretsLongs(t.answer),key)}>{copied===key?'Copié ✓':'Copier'}</button>
              </div>
            </div>
          </div>})}
          {pending&&<div className="space-y-4">
            <UserTurn message={pending.message} cards={pending.cards} previousCards={turns.at(-1)?.cards} catalog={catalog}/>
            <div className="flex items-center gap-3" role="status"><span aria-hidden="true" className="lumia-avatar">✦</span><span className="lumia-typing" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">Lumïa prépare sa réponse…</span></div>
          </div>}
        </div>
      </div>
      {!atBottom&&!pickerOpen&&<button type="button" className="absolute bottom-3 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-[#C9A84C]/55 bg-[#FFFFFF] text-[#8A6514] shadow-lg" onClick={()=>{stickRef.current=true;scrollToBottom(true)}} aria-label="Aller au dernier message">{Icon.down}</button>}

      {pickerOpen&&<>
        <div aria-hidden="true" className="absolute inset-0 z-20 bg-[#1A1535]/30" onClick={()=>closePicker()}/>
        <section ref={pickerRef} tabIndex={-1} className="absolute inset-x-0 bottom-0 z-30 flex max-h-[88%] flex-col rounded-t-3xl border-t border-[#C9A84C]/45 bg-[#FFFFFF] shadow-[0_-12px_40px_rgba(26,21,53,.14)]" role="dialog" aria-modal="true" aria-labelledby="lumia-picker-title">
          <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-[#C9A84C]/45" aria-hidden="true"/>
          <div className="mx-auto flex w-full max-w-3xl shrink-0 items-center justify-between gap-2 pb-2 pl-4 pr-1.5 pt-1">
            <div className="min-w-0"><h2 id="lumia-picker-title" className="font-georgia text-lg text-[#8A6514]">Retrouver mes cartes <span className="font-sans text-sm text-[#5E5874]">{selected.length}/{MAX_CARDS}</span></h2><p className="text-xs leading-snug text-[#5E5874]">Touche les numéros imprimés sur tes cartes, dans l’ordre de ton tirage. Tu peux aussi les écrire dans ton message.</p></div>
            <button type="button" className={iconButton} onClick={()=>closePicker()} aria-label="Fermer le choix des cartes">{Icon.close}</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4">
            <div className="mx-auto max-w-3xl">
              <div className="grid grid-cols-6 gap-2 pb-3 min-[420px]:grid-cols-8 sm:grid-cols-9" role="group" aria-label="Numéros des cartes">
                {catalog.map(c=>{const order=selected.indexOf(c.number);const picked=order>=0;return <button key={c.number} type="button" aria-label={c.number+' : '+c.title+(picked?', position '+(order+1)+' du tirage':'')} aria-pressed={picked} disabled={!picked&&selected.length>=MAX_CARDS} className={'relative min-h-[46px] rounded-xl border text-[15px] font-semibold disabled:opacity-35 '+(picked?'border-[#C9A84C] bg-[#C9A84C] text-[#1A1535]':'border-[#C9A84C]/45 bg-[#FFFDF9] text-[#1A1535]')} onClick={()=>toggleCard(c.number)}>{c.number}{picked&&<span aria-hidden="true" className="absolute right-1 top-0.5 text-[10px] font-bold leading-none">{order+1}</span>}</button>})}
              </div>
            </div>
          </div>
          <div className="mx-auto flex w-full max-w-3xl shrink-0 gap-2 border-t border-[#C9A84C]/30 px-4 pt-3" style={{paddingBottom:'max(12px, env(safe-area-inset-bottom))'}}>
            <button type="button" className="min-h-[48px] rounded-xl border border-[#C9A84C]/55 px-4 text-sm text-[#8A6514] disabled:opacity-40" disabled={!selected.length} onClick={()=>{setIgnored(v=>[...new Set([...v,...selected])]);setSelected([])}}>Effacer</button>
            <button type="button" className="min-h-[48px] flex-1 rounded-xl bg-[#C9A84C] text-[15px] font-semibold text-[#1A1535]" onClick={()=>closePicker(true)}>{selected.length?'Valider '+selected.length+' carte'+(selected.length>1?'s':''):'Fermer'}</button>
          </div>
        </section>
      </>}
    </div>

    <footer className="lumia-composer relative z-10 shrink-0 bg-[#FFFDF9] px-3 pt-1">
      <form className="mx-auto max-w-3xl" onSubmit={send}>
        {failed&&<div className="flex items-center gap-2 text-sm">
          <span className="min-w-0 flex-1 truncate">{failed.message}</span>
          <button type="button" className={secondary} disabled={busy} onClick={()=>send(null,failed)}>Réessayer</button>
          <button type="button" className="min-h-12" disabled={busy} onClick={()=>{setFailed(null);setStatus('')}}>Écarter</button>
        </div>}
        {repair&&<button type="button" disabled={busy} className={secondary} onClick={repairTurn}>Réessayer l’enregistrement sans régénérer</button>}
        {status&&<p role="status" className="mb-2 flex items-start justify-between gap-2 rounded-xl border border-[#C9A84C]/40 bg-[#FFFFFF] px-3 py-2 text-xs leading-snug text-[#8A6514]"><span>{status}</span><button type="button" className="-my-1 shrink-0 px-1 text-[#5E5874]" onClick={()=>setStatus('')} aria-label="Masquer ce message">✕</button></p>}
        <div className="rounded-[26px] border border-[#C9A84C]/45 bg-[#FFFFFF] p-1.5 shadow-[0_2px_14px_rgba(26,21,53,.07)] focus-within:border-[#C9A84C]/90">
          {draft.length>0&&<div className="lumia-chips flex items-center gap-1.5 overflow-x-auto px-1 pb-1.5 pt-0.5" role="group" aria-label="Ton tirage">
            <span className="shrink-0 pl-1.5 pr-0.5 font-georgia text-[12px] italic text-[#8A6514]">Ton tirage</span>
            {draft.map(n=>{const c=catalog.find(c=>c.number===n);return <span key={n} className="flex shrink-0 items-center gap-1.5 rounded-full border border-[#C9A84C]/50 bg-[#FFFDF9] py-0.5 pl-1 text-xs text-[#1A1535]">
              <img src={thumb(n)} alt="" aria-hidden="true" className="h-7 w-[18px] rounded-sm object-cover" onError={e=>{e.currentTarget.hidden=true}}/>
              <span className="max-w-[9rem] truncate"><span className="text-[#8A6514]">{n} · </span>{c?.title||'Carte '+n}</span>
              <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full text-[#5E5874] hover:text-[#8A6514]" onClick={()=>removeCard(n)} disabled={busy} aria-label={'Retirer la carte '+n+(c?' : '+c.title:'')}>✕</button>
            </span>})}
          </div>}
          <div className="flex items-end gap-1">
            <button type="button" disabled={busy} className={'relative '+iconButton} onClick={openPicker} aria-label={draft.length?'Revoir mes cartes ('+draft.length+')':'Retrouver mes cartes dans la liste'} aria-haspopup="dialog" aria-expanded={pickerOpen} title="Retrouver mes cartes">
              {Icon.cards}{draft.length>0&&<span aria-hidden="true" className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#C9A84C] px-1 text-[11px] font-bold text-[#1A1535]">{draft.length}</span>}
            </button>
            <textarea ref={inputRef} id="lumia-message" aria-label="Message à Lumïa" className="max-h-[140px] min-h-[44px] flex-1 resize-none bg-transparent px-1 py-[11px] text-base leading-[22px] text-[#1A1535] outline-none placeholder:text-[#8E88A0]" rows={1} maxLength={1800} placeholder={turns.length||draft.length?'Ta question…':'Raconte ton tirage…'} value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={onKeyDown} enterKeyHint="enter" autoComplete="off"/>
            <button type="submit" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#C9A84C] text-[#1A1535] transition-opacity disabled:opacity-30" disabled={busy||!!failed||!!repair||!message.trim()} aria-label="Envoyer à Lumïa">{busy?<span className="lumia-spinner" aria-hidden="true"/>:Icon.send}</button>
          </div>
        </div>
        <p className="lumia-footnote mt-1 truncate text-center text-[11px] text-[#6B6580]">{memoryOn?'Repères actifs · ':''}{save&&!repair?'Conversation conservée · ':''}Lecture symbolique, pas une prédiction.</p>
      </form>
    </footer>

    {menuOpen&&<>
      <div aria-hidden="true" className="absolute inset-0 z-40 bg-[#1A1535]/30" onClick={closeMenu}/>
      <aside id="lumia-drawer" ref={drawerRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Historique et compte" className="lumia-drawer absolute inset-y-0 right-0 z-50 flex w-[min(88%,380px)] flex-col bg-[#FFFFFF] shadow-[-12px_0_40px_rgba(26,21,53,.14)] outline-none">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#C9A84C]/30 pl-4 pr-1.5"><h2 className="font-georgia text-lg text-[#8A6514]">Mes conversations</h2><button type="button" className={iconButton} onClick={closeMenu} aria-label="Fermer le menu">{Icon.close}</button></div>
        <button type="button" className="mx-4 my-2 min-h-[44px] shrink-0 rounded-xl border border-[#C9A84C]/55 text-sm font-semibold text-[#1A1535]" disabled={busy} onClick={()=>signOut()}>Se déconnecter</button>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-3">
          <button type="button" className={menuItem+' text-[#8A6514]'} onClick={newConversation} disabled={busy}>{Icon.compose}<span>Nouvelle conversation</span></button>
          <LumiaMemory call={call} disabled={busy} onChange={setMemoryOn}/>
          {!archive.length&&!turns.length&&!memoryOn&&<LumiaGive call={call} disabled={busy} email={user.email} onGiven={to=>{setMenuOpen(false);setAccess({active:false,given:to})}}/>}
          {archiveError&&<p role="alert" className="px-3 py-2 text-sm">{archiveError} <button className="underline" disabled={busy} onClick={loadArchive}>Réessayer</button></p>}
          {!conversations.length&&!archiveError&&<p className="px-3 py-3 text-sm leading-snug text-[#5E5874]">Aucune conversation conservée. Coche « Conserver » au début d’un échange pour la retrouver ici.</p>}
          <ul className="mt-1 space-y-1">
            {conversations.map(t=><li key={t.conversationId} className={'rounded-xl '+(t.conversationId===conversationId?'bg-[#C9A84C]/10':'')}>
              <button type="button" className="block w-full rounded-xl px-3 pb-1 pt-2.5 text-left disabled:opacity-40" disabled={busy} onClick={()=>resume(t.conversationId)}>
                <span className="line-clamp-2 break-words text-[15px] leading-snug">{t.message}</span>
                <span className="mt-0.5 block text-xs text-[#6B6580]">{new Date(t.createdAt).toLocaleDateString('fr-FR',{day:'numeric',month:'long'})}{t.cards?.length?' · cartes '+t.cards.join(' · '):''}</span>
              </button>
              <div className="flex justify-end px-1 pb-1"><button type="button" className="min-h-[36px] rounded-lg px-2 text-xs text-[#6B6580] hover:text-[#8A6514]" disabled={busy} onClick={()=>remove(false,t.conversationId)}>Supprimer</button></div>
            </li>)}
          </ul>
          {more&&<button type="button" className="mt-2 w-full rounded-xl border border-[#C9A84C]/45 px-3 py-3 text-sm text-[#8A6514]" disabled={busy} onClick={loadMore}>Afficher les plus anciennes</button>}
          <div className="mt-4 space-y-0.5 border-t border-[#C9A84C]/30 pt-3">
            {playlist&&<a href={playlist} target="_blank" rel="noopener noreferrer" className={menuItem}><span className="flex w-[22px] justify-center">{Icon.play}</span><span>Méditations guidées <span aria-hidden="true">↗</span></span></a>}
            <button type="button" className={menuItem} disabled={!turns.length||busy} onClick={()=>download(turns)}><span aria-hidden="true" className="w-[22px] text-center">⤓</span><span>Exporter cette conversation</span></button>
            <a href="/" className={menuItem}><span className="flex w-[22px] justify-center">{Icon.back}</span><span>Retour au site</span></a>
            <a href="/mon-espace" className={menuItem}><span aria-hidden="true" className="w-[22px] text-center">◎</span><span>Mon espace MediumIA</span></a>
            <a href="/confidentialite" className={menuItem}><span aria-hidden="true" className="w-[22px] text-center">§</span><span>Confidentialité</span></a>
            {(archive.length>0||memoryOn)&&<button type="button" className={menuItem+' text-[#A3322A]'} disabled={busy} onClick={()=>remove(true)}><span aria-hidden="true" className="w-[22px] text-center">✕</span><span>Supprimer tout mon historique</span></button>}
          </div>
        </div>
        <div className="shrink-0 border-t border-[#C9A84C]/30 px-4 pt-3" style={{paddingBottom:'max(14px, env(safe-area-inset-bottom))'}}>
          <p className="truncate text-xs text-[#6B6580]">{user.email}</p>
        </div>
      </aside>
    </>}
  </ChatView>
}

export default function LumiaCollectorPage(){
  const auth=useAuth()
  const [recovery,setRecovery]=useState(()=>isPasswordRecoveryUrl(window.location.hash,window.location.search))
  useEffect(()=>{
    document.title='Lumïa · Au-de-l’Âme · MediumIA'
    const robots=document.createElement('meta');robots.name='robots';robots.content='noindex,nofollow';document.head.append(robots)
    if(new URLSearchParams(window.location.hash.slice(1)).has('code'))window.history.replaceState(null,'',window.location.pathname+window.location.search)
    const {data:listener}=supabase?.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')setRecovery(true)})||{}
    return()=>{robots.remove();listener?.subscription?.unsubscribe?.()}
  },[])
  if(isSupabaseConfigured()&&!auth.loading&&auth.user&&auth.session&&!recovery)
    return <CollectorSpace key={auth.user.id} session={auth.session} user={auth.user} signOut={auth.signOut}/>
  return <Shell>
    {!isSupabaseConfigured()?<section className={panel}>L’espace Lumïa est momentanément indisponible.</section>:auth.loading?<section className={panel} role="status">Ouverture de ton espace MediumIA…</section>:!auth.user?<section className="rounded-2xl bg-[#f7f2e7] p-4 text-[#251d35]"><p className="mb-3 text-center text-sm">Lumïa est réservée aux propriétaires de l’Oracle Au-de-l’Âme. Connecte-toi avec l’adresse e-mail de ton achat pour la retrouver, avec tes conversations. <a className="underline" href="/oracle">Je n’ai pas encore le jeu</a></p><SignIn initialMode={lumiaLoginMode} sendEmailCode={auth.sendEmailCode} verifyEmailCode={auth.verifyEmailCode} signIn={auth.signIn} requestPasswordReset={auth.requestPasswordReset} returnPath="/lumia"/></section>:recovery?<section className="rounded-2xl bg-[#f7f2e7] p-5 text-[#251d35]"><h2 className="mb-3 font-georgia text-xl">Choisis ton nouveau mot de passe</h2><NewPasswordForm setPassword={auth.setPassword} onDone={()=>setRecovery(false)} idPrefix="lumia-recovery"/></section>:<section className={panel} role="status">Ouverture de ton espace MediumIA…</section>}
  </Shell>
}

function lumiaLoginMode(){
  try{return localStorage.getItem('lumia.login.mode')==='code'?'code':'password'}
  catch{return 'password'}
}
