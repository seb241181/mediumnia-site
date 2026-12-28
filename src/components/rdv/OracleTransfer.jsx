import { useState } from 'react'
import { alertBox, btn, btnMain, field, help, label } from './gestionUi.js'

const day=value=>value?new Date(value+'T12:00:00Z').toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Paris'}):null
const ready=to=>`L’accès à Lumïa est maintenant rattaché à l’adresse ${to}.

Pour l’ouvrir : https://mediumia.fr/lumia
Il suffit de se connecter, ou de créer gratuitement un compte, avec cette adresse. Il n’y a rien à racheter.

Très belle rencontre avec l’oracle !
Sébastien, MediumIA`

// Oracle offert : l'accès passe de l'adresse d'achat à celle de la personne qui le reçoit.
export default function OracleTransfer({request}) {
  const [from,setFrom]=useState('')
  const [to,setTo]=useState('')
  const [check,setCheck]=useState(null)
  const [confirmed,setConfirmed]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [done,setDone]=useState(null)
  const [message,setMessage]=useState('')
  const [copied,setCopied]=useState(false)
  const change=set=>e=>{set(e.target.value);setCheck(null);setConfirmed(false);setError('');setDone(null)}
  async function run(commit) {
    if(busy)return
    setBusy(true);setError('');setCopied(false)
    try{
      const data=await request(commit?'transferCommit':'transferCheck',{from,to,...(commit?{serial:check.serial,confirmed}:{})})
      if(commit){const address=to.trim().toLowerCase();setDone(address);setMessage(ready(address));setCheck(null);setConfirmed(false);setFrom('');setTo('')}
      else setCheck(data)
    }catch(e){setError(e.message);if(commit)setCheck(null)}
    finally{setBusy(false)}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(message);setCopied(true)}catch{setError('Copie impossible ici : sélectionne le texte à la main.')}
  }
  return <details className="mt-4 rounded-xl border border-gold/30 bg-white p-4">
    <summary className="min-h-11 cursor-pointer font-georgia font-semibold leading-[2.75rem] text-deep">Oracle offert : transmettre l’accès</summary>
    <form className="mt-2 grid gap-3" onSubmit={e=>{e.preventDefault();run(false)}}>
      <p className={help}>L’accès passe de l’adresse d’achat à celle de la personne qui a reçu l’oracle. Aucun accès n’est créé en plus.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Adresse d’achat<input type="email" required maxLength={254} autoComplete="off" className={field} disabled={busy} value={from} onChange={change(setFrom)}/></label>
        <label className={label}>Adresse de la personne qui reçoit<input type="email" required maxLength={254} autoComplete="off" className={field} disabled={busy} value={to} onChange={change(setTo)}/></label>
      </div>
      {!check&&<button className={btnMain} disabled={busy||!from.trim()||!to.trim()}>{busy?'Vérification…':'Vérifier'}</button>}
    </form>
    {check&&<div className="mt-3 grid gap-3 rounded-lg border border-gold/30 bg-cream p-3">
      <ul className="grid gap-1 font-georgia text-sm text-deep">
        <li>{check.purchased?`Achat retrouvé, du ${day(check.purchased)}.`:'Accès retrouvé, sans date d’achat au registre.'}</li>
        <li>{check.activated?'Accès ouvert par l’acheteur, mais jamais utilisé.':'Accès pas encore ouvert par l’acheteur.'}</li>
        <li>{check.account?'La personne qui reçoit a déjà un compte MediumIA : Lumïa s’ouvrira à sa prochaine visite.':'La personne qui reçoit devra créer son compte gratuit avec cette adresse.'}</li>
      </ul>
      <label className="flex items-start gap-3 font-georgia text-sm text-deep"><input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-gold" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>L’acheteur m’a confirmé ce transfert depuis son adresse d’achat.</span></label>
      <div className="flex flex-wrap gap-2"><button type="button" className={btnMain} disabled={busy||!confirmed} onClick={()=>run(true)}>{busy?'Un instant…':'Transmettre l’accès'}</button><button type="button" className={btn} disabled={busy} onClick={()=>{setCheck(null);setConfirmed(false)}}>Annuler</button></div>
    </div>}
    {error&&<p role="alert" className={'mt-3 '+alertBox}>{error}</p>}
    {done&&<div className="mt-3 grid gap-3">
      <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 font-georgia text-sm text-emerald-900 [overflow-wrap:anywhere]">Accès transmis à {done}. Aucun message n’est parti : le texte ci-dessous est prêt si tu veux prévenir la personne.</p>
      <label className={label}>Message prêt<textarea rows={8} className={field} value={message} onChange={e=>{setMessage(e.target.value);setCopied(false)}}/></label>
      <button type="button" className={btn} onClick={copy}>{copied?'Copié':'Copier le message'}</button>
    </div>}
  </details>
}
