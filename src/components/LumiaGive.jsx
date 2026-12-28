import { useState } from 'react'

const input='mt-1 block min-h-[44px] w-full min-w-0 rounded-lg border border-[#C9A84C]/45 bg-white p-2.5 text-base text-[#1A1535]'
// « J'offre mon oracle » : l'acheteur connecté transmet lui-même son accès.
export default function LumiaGive({call,disabled,email,onGiven}) {
  const [open,setOpen]=useState(false)
  const [to,setTo]=useState('')
  const [again,setAgain]=useState('')
  const [confirmed,setConfirmed]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const differs=again.trim()!==''&&again.trim().toLowerCase()!==to.trim().toLowerCase()
  async function give(e) {
    e.preventDefault()
    if(busy||disabled||differs)return
    setBusy(true);setError('')
    try{await call('giveAway',{to,again,confirmed});onGiven(to.trim().toLowerCase())}
    catch(e){setError(e.message);setBusy(false)}
  }
  return <section className="px-3 py-2 text-sm">
    <button type="button" className="min-h-12 font-semibold text-[#795408]" aria-expanded={open} disabled={busy} onClick={()=>{setOpen(!open);setError('')}}>J’offre mon oracle {open?'−':'+'}</button>
    {open&&<form className="grid gap-3" onSubmit={give}>
      <p>Tu as acheté l’oracle pour quelqu’un ? Transmets-lui l’accès à Lumïa. Il quittera ton compte ({email}) pour le sien.</p>
      <label>Son adresse e-mail<input type="email" required maxLength={254} autoComplete="off" className={input} value={to} onChange={e=>setTo(e.target.value)}/></label>
      <label>Son adresse, une deuxième fois<input type="email" required maxLength={254} autoComplete="off" className={input} value={again} onChange={e=>setAgain(e.target.value)} onPaste={e=>e.preventDefault()}/></label>
      {differs&&<p role="alert" className="text-[#A3322A]">Les deux adresses sont différentes.</p>}
      <label className="flex items-start gap-3"><input type="checkbox" required className="mt-1 accent-[#C9A84C]" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>J’ai compris que je n’aurai plus accès à Lumïa.</span></label>
      <button className="min-h-12 rounded-lg bg-deep text-white disabled:opacity-50" disabled={busy||disabled||!confirmed||!to.trim()||!again.trim()||differs}>{busy?'Un instant…':'Transmettre l’accès'}</button>
      {error&&<p role="alert" className="text-[#A3322A]">{error}</p>}
    </form>}
  </section>
}
