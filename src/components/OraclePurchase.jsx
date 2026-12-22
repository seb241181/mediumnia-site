import {useEffect,useRef,useState} from 'react'
import {useAuth} from '../lib/useAuth.js'
const STORAGE='mediumia-oracle-attempt-v1'
const initial=()=>{try{return JSON.parse(localStorage.getItem(STORAGE)||'null')}catch{return null}}
const endpoint='/api/rdv-config?oraclePurchaseAction='
async function call(action,body){
  const res=await fetch(endpoint+action,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'})
  const result=await res.json().catch(()=>({}))
  if(!res.ok)throw Error(result.error||'Commande momentanément indisponible.')
  return result
}
export default function OraclePurchase(){
  const {user}=useAuth()
  const [buyerInput,setBuyer]=useState(null)
  const buyer=buyerInput??user?.email??''
  const [beneficiary,setBeneficiary]=useState('')
  const [gift,setGift]=useState(false)
  const [accepted,setAccepted]=useState(false)
  const [enabled,setEnabled]=useState(false)
  const [attempt,setAttempt]=useState(initial)
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [paid,setPaid]=useState(false)
  const lock=useRef(false)
  async function run(action,current,details={}){
    if(lock.current)return
    lock.current=true;setBusy(true);setNotice('')
    try{
      const data=await call(action,{...current,...details})
      if(data.approval){window.location.assign(data.approval);return}
      if(data.status==='cancelled'){
        localStorage.removeItem(STORAGE);setAttempt(null);setNotice('Commande annulée par PayPal. Tu peux reprendre une nouvelle commande.');return
      }
      if(['paid','paid_review'].includes(data.status)){
        setPaid(true);setNotice(data.status==='paid'?'Paiement confirmé. L’accès Lumïa est disponible pour l’adresse choisie.':'Paiement confirmé. Ton accès doit être vérifié par MediumIA. Ne paie pas une seconde fois.')
        localStorage.removeItem(STORAGE);setAttempt(null)
      }
    }catch(error){setNotice(error.message)}
    finally{lock.current=false;setBusy(false)}
  }
  useEffect(()=>{
    call('config').then(r=>{
      setEnabled(r.enabled===true)
      const previous=initial()
      const params=new URLSearchParams(location.search)
      if(!previous)return
      if(params.has('oracleReturn'))void run('confirm',previous)
      else if(params.has('oracleCancel'))setNotice('Retour de PayPal. Vérifie le paiement existant avant toute nouvelle tentative.')
    }).catch(()=>{})
    // Only reconcile on the initial return from PayPal; the retry button is explicit.
  },[])
  function create(e){
    e.preventDefault()
    if(!enabled||lock.current||!accepted)return
    const next=attempt||{id:crypto.randomUUID(),secret:crypto.randomUUID()}
    try{localStorage.setItem(STORAGE,JSON.stringify(next))}catch{setNotice('Impossible de conserver une référence de commande sur cet appareil.');return}
    setAttempt(next);void run('create',next,{buyerEmail:buyer,beneficiaryEmail:gift?beneficiary:buyer,termsAccepted:accepted})
  }
  return <section id="oracle-commande" className="mx-auto max-w-xl rounded-2xl border border-gold/40 bg-white p-5 text-left text-deep">
    <h2 className="font-georgia text-xl font-bold">Commander l’Oracle</h2>
    <p className="mt-2 text-sm">Votre Oracle Au-de-l’Âme inclut un accès à Lumïa, votre accompagnatrice interactive. Indiquez l'adresse e-mail que vous souhaitez utiliser pour accéder à cet espace.</p>
    <p className="mt-2 font-semibold">1 coffret · 34,69 € TTC · livraison en France métropolitaine comprise</p>
    {!enabled&&<p role="status" className="mt-4">La commande MediumIA est momentanément indisponible.</p>}
    {attempt&&!paid&&<button type="button" disabled={busy} onClick={()=>run('confirm',attempt)} className="mt-4 min-h-12 rounded border p-2">Vérifier mon paiement existant</button>}
    {enabled&&!paid&&<form onSubmit={create} className="mt-4 grid gap-3">
      <p>Vérifiez votre adresse de livraison dans PayPal. Aucun compte MediumIA n’est nécessaire pour acheter. Après paiement, le bénéficiaire pourra vérifier son adresse sur Lumïa.</p>
      <label>Votre adresse e-mail<input required type="email" autoComplete="email" className="block w-full rounded border p-3 text-base" value={buyer} onChange={e=>setBuyer(e.target.value)}/></label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={gift} onChange={e=>{setGift(e.target.checked);if(e.target.checked)setBeneficiary('')}}/>J’offre l’Oracle à une autre personne</label>
      {gift&&<label>Adresse e-mail du bénéficiaire<input required type="email" autoComplete="off" className="block w-full rounded border p-3 text-base" value={beneficiary} onChange={e=>setBeneficiary(e.target.value)}/></label>}
      <label className="flex items-start gap-2"><input required type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>J’accepte les <a href="/cgv-oracle" className="underline">conditions générales de vente</a>.</span></label>
      <button disabled={busy||!accepted} className="min-h-12 rounded-lg bg-gold p-3 font-bold">{busy?'Vérification en cours…':attempt?'Reprendre ma commande PayPal':'Payer 34,69 € avec PayPal'}</button>

    </form>}
    {notice&&<p role="status" className="mt-3 text-sm">{notice}</p>}
    {paid&&<a href="/lumia" className="mt-3 inline-block rounded bg-deep p-3 text-white">Retrouver Lumïa</a>}
  </section>
}
