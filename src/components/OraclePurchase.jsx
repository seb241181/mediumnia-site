import {useEffect,useRef,useState} from 'react'
import {useAuth} from '../lib/useAuth.js'
import {trackMediumiaMetric} from '../lib/mediumiaMetrics.js'
const STORAGE='mediumia-oracle-attempt-v1'
const initial=()=>{try{return JSON.parse(localStorage.getItem(STORAGE)||'null')}catch{return null}}
// Never announce a date: nobody can promise when sales reopen.
const CLOSED={loading:'Vérification de la disponibilité…',soldOut:'L’Oracle est en rupture de stock pour le moment.',
  closed:'Les ventes sont momentanément fermées. Elles reprendront dès que possible.',
  unknown:'La disponibilité n’a pas pu être vérifiée. Recharge la page dans un instant.'}
const endpoint='/api/rdv-config?oraclePurchaseAction='
async function call(action,body){
  const res=await fetch(endpoint+action,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  const result=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(result.error||'Commande momentanément indisponible.')
  return result
}
const track=event=>trackMediumiaMetric(event,'oracle')
export default function OraclePurchase(){
  const {user}=useAuth()
  const [buyerInput,setBuyer]=useState(null)
  const buyer=buyerInput??user?.email??''
  const [beneficiary,setBeneficiary]=useState('')
  const [gift,setGift]=useState(false)
  const [accepted,setAccepted]=useState(false)
  const [sales,setSales]=useState('loading')
  const enabled=sales==='open'
  const [attempt,setAttempt]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [paid,setPaid]=useState(false)
  const [declined,setDeclined]=useState(null)
  const lock=useRef(false)
  const started=useRef(false)
  function keep(next){
    if(next)localStorage.setItem(STORAGE,JSON.stringify(next));else localStorage.removeItem(STORAGE)
    setAttempt(next)
  }
  async function run(action,current,details={}){
    if(lock.current)return
    lock.current=true;setBusy(true);setNotice('')
    try{
      const data=await call(action,{id:current.id,secret:current.secret,...details})
      if(data.status==='declined'){
        // The same refusal is read again on each reload: only a new one counts.
        if(!current.declines||data.declines>current.declines)track('oracle_payment_refused')
        // Nothing was charged. The same PayPal order is offered again, never a second one.
        setDeclined(data.approval?data:null)
        keep(data.approval?{id:current.id,secret:current.secret,declines:data.declines}:null)
        setNotice(data.approval?'':'PayPal a refusé le paiement. Tu n’as pas été débité. Tu peux passer une nouvelle commande avec un autre moyen de paiement.')
        return
      }
      setDeclined(null)
      if(data.approval&&action==='create')track('oracle_paypal_opened')
      if(data.approval){window.location.assign(data.approval);return}
      if(data.status==='cancelled'){
        keep(null);setNotice('Commande annulée par PayPal. Tu peux reprendre une nouvelle commande.');return
      }
      if(['paid','paid_review'].includes(data.status)){
        setPaid(true);setNotice(data.status==='paid'?'Paiement confirmé. L’accès Lumïa est disponible pour l’adresse choisie.':'Paiement confirmé. Ton accès doit être vérifié par MediumIA. Ne paie pas une seconde fois.')
        keep(null)
      }
    }catch(error){
      if(action==='create')track('oracle_order_error')
      setNotice(error.message)
    }
    finally{lock.current=false;setBusy(false)}
  }
  useEffect(()=>{
    call('config').then(r=>{
      setSales(r.enabled===true?'open':r.soldOut===true?'soldOut':'closed')
      const previous=initial()
      const params=new URLSearchParams(location.search)
      if(!previous)return
      const returned=params.has('oracleReturn'),cancelled=params.has('oracleCancel')
      if(cancelled)track('oracle_paypal_cancelled')
      if(returned||cancelled){
        // A page reload must not be read as a new return from PayPal.
        for(const key of ['oracleReturn','oracleCancel','token','PayerID'])params.delete(key)
        const query=params.toString()
        window.history.replaceState(window.history.state,'',location.pathname+(query?'?'+query:'')+location.hash)
      }
      if(returned){
        // Only the retry chosen by the buyer may charge an order PayPal refused before.
        const retry=previous.retrying?previous.declines:undefined
        if(previous.retrying)keep({...previous,retrying:false})
        void run('confirm',previous,retry?{retry}:{})
      }
      else if(previous.declines)void run('confirm',previous)
      else if(cancelled)setNotice('Retour de PayPal. Vérifie le paiement existant avant toute nouvelle tentative.')
    }).catch(()=>setSales('unknown'))
    // Only reconcile on the initial return from PayPal; the retry button is explicit.
  },[])
  function retry(){
    if(lock.current||!declined)return
    try{keep({...attempt,declines:declined.declines,retrying:true})}catch{setNotice('Impossible de conserver une référence de commande sur cet appareil.');return}
    window.location.assign(declined.approval)
  }
  function start(){
    if(started.current)return
    started.current=true;track('oracle_order_started')
  }
  function create(e){
    e.preventDefault()
    if(!enabled||lock.current||!accepted)return
    const next=attempt||{id:crypto.randomUUID(),secret:crypto.randomUUID()}
    try{keep(next)}catch{setNotice('Impossible de conserver une référence de commande sur cet appareil.');return}
    void run('create',next,{buyerEmail:buyer,beneficiaryEmail:gift?beneficiary:buyer,termsAccepted:accepted})
  }
  return <section id="oracle-commande" className="scroll-mt-28 mx-auto max-w-xl rounded-2xl border border-gold/40 bg-white p-5 text-left text-deep">
    <p className="font-georgia text-3xl font-medium">34,69 € TTC</p>
    <p className="mt-1 text-sm text-mist">1 coffret · 29,90 € + 4,79 € de livraison, en France métropolitaine</p>
    {!enabled&&<p role="status" className="mt-4 rounded-xl bg-gold/10 px-4 py-3 font-semibold">{CLOSED[sales]}</p>}
    {sales==='closed'&&attempt&&<p className="mt-2 text-sm text-mist">Un paiement déjà effectué reste pris en compte : vérifie-le ci-dessous.</p>}
    {declined&&<div role="alert" className="mt-4 rounded-xl border border-gold/60 bg-gold/10 px-4 py-3">
      <p className="font-semibold">PayPal a refusé ce paiement. Tu n’as pas été débité.</p>
      <p className="mt-1 text-sm">Choisis une autre carte ou un autre moyen de paiement dans PayPal. Ta commande est conservée.</p>
      <button type="button" disabled={busy||!enabled} onClick={retry} className="mt-3 min-h-12 w-full rounded-lg bg-gold p-3 font-bold disabled:opacity-50">Réessayer avec un autre moyen de paiement</button>
      <button type="button" disabled={busy} onClick={()=>{keep(null);setDeclined(null)}} className="mt-2 min-h-11 w-full text-sm underline">Recommencer une nouvelle commande</button>
    </div>}
    {attempt&&!paid&&!declined&&<button type="button" disabled={busy} onClick={()=>run('confirm',attempt)} className="mt-4 min-h-12 rounded border p-2">Vérifier mon paiement existant</button>}
    {enabled&&!paid&&!declined&&<form onSubmit={create} onChange={start} className="mt-4 grid gap-3">
      <p className="text-sm text-mist">Aucun compte MediumIA n’est nécessaire pour acheter. Vérifiez votre adresse de livraison dans PayPal.</p>
      <label>Votre adresse e-mail, qui ouvrira aussi l’accès à Lumïa<input required type="email" autoComplete="email" className="block w-full rounded border p-3 text-base" value={buyer} onChange={e=>setBuyer(e.target.value)}/></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={gift} onChange={e=>{setGift(e.target.checked);if(e.target.checked)setBeneficiary('')}}/>J’offre l’Oracle à une autre personne</label>
      {gift&&<label>Adresse e-mail du bénéficiaire<input required type="email" autoComplete="off" className="block w-full rounded border p-3 text-base" value={beneficiary} onChange={e=>setBeneficiary(e.target.value)}/><span className="mt-1 block text-sm text-mist">C’est avec cette adresse que Lumïa s’ouvrira. Vérifie-la bien.</span></label>}
      <label className="flex items-start gap-2"><input required type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>J’accepte les <a href="/cgv-oracle" className="underline">conditions générales de vente</a>.</span></label>
      <button disabled={busy||!accepted} className="min-h-12 rounded-lg bg-gold p-3 font-bold">{busy?'Vérification en cours…':attempt?'Reprendre ma commande PayPal':'Payer 34,69 € avec PayPal'}</button>
    </form>}
    {notice&&<p role="status" className="mt-3 text-sm">{notice}</p>}
    {paid&&<a href="/lumia" className="mt-3 inline-block rounded bg-deep p-3 text-white">Retrouver Lumïa</a>}
  </section>
}
