import { useState } from 'react'
import { followupMessage, smsDraftHref, smsRecipient } from '../../lib/rdvFollowupMessage.js'

export default function FollowupSms({ phone, kind }) {
  const [open,setOpen]=useState(false)
  const [body,setBody]=useState(()=>followupMessage(kind))
  const [copied,setCopied]=useState(false)
  const recipient=smsRecipient(phone)
  const href=smsDraftHref(phone,body)
  const btn='inline-flex min-h-10 items-center justify-center rounded-lg border border-gold/35 bg-white px-3 py-2 text-sm text-deep'
  async function copy() {
    try { await navigator.clipboard.writeText(body);setCopied(true) }
    catch { window.prompt('Copiez ce message',body) }
  }
  return <div className="min-w-0 w-full">
    <button type="button" className="inline-flex min-h-10 items-center justify-center rounded-lg bg-deep px-3 py-2 text-sm font-semibold text-gold" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Masquer le SMS':'Préparer un SMS'}</button>
    {open&&<div className="mt-2 space-y-2 rounded-lg border border-gold/25 bg-cream/60 p-3">
      <p className="text-sm font-semibold text-deep">{recipient?'Destinataire : '+recipient:'Aucun numéro exploitable — vérifiez les coordonnées'}</p>
      <label className="block text-xs font-semibold text-deep">Message proposé (modifiable)
        <textarea className="mt-1 block w-full min-h-32 rounded-md border border-gold/35 bg-white p-2 text-sm leading-relaxed text-deep" rows={6} value={body} onChange={e=>{setBody(e.target.value);setCopied(false)}} />
      </label>
      <div className="flex flex-wrap gap-2">
        {href&&body.trim()&&<a href={href} className="inline-flex min-h-10 items-center justify-center rounded-lg bg-deep px-3 py-2 text-sm font-semibold text-gold">Ouvrir Messages</a>}
        <button type="button" className={btn} onClick={copy} disabled={!body.trim()}>{copied?'Texte copié':'Copier le texte'}</button>
      </div>
      <p className="text-xs leading-relaxed text-mist">Vérifiez le destinataire et le texte dans Messages, puis envoyez-le vous-même. Si le texte ne se remplit pas sur votre appareil, copiez-le puis collez-le dans Messages. Aucun SMS n’est envoyé automatiquement.</p>
    </div>}
  </div>
}
