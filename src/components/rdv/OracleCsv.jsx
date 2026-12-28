import {useState} from 'react'

export default function OracleCsv({request}){
  const [rows,setRows]=useState([]),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
  const [pending,setPending]=useState(null)
  const test=import.meta.env.VITE_SUPABASE_URL==='https://wnbwhnqiulsdjcvkuwos.supabase.co'
  async function commit(){
    if(!pending||busy||!window.confirm('Confirmer les accès du lot vérifié, sans e-mail ni création de compte ?'))return
    setBusy(true)
    try{
      const data=await request('legacyCommit',{...pending,confirm:true})
      setStatus(data.created+' nouvel accès · '+data.linked+' référence(s) ajoutée(s). Aucun envoi.')
      setPending(null)
      setRows([])
    }catch{setStatus('Résultat à vérifier. Réessayer le même lot ou refaire l’aperçu.')}
    finally{setBusy(false)}
  }
  async function preview(event){
    const file=event.target.files[0]
    event.target.value=''
    setRows([]);setPending(null);setStatus('')
    if(!file)return
    setBusy(true)
    try{
      if(file.size>150000)throw Error()
      const csv=await file.text()
      if(csv.includes('�')||test&&csv.split(/\r?\n/).slice(1).some(l=>l.trim()&&!/^"?[a-z0-9._+-]+@example\.invalid"?[;,]/i.test(l)))throw Error()
      const result=await request('legacyPreview',{csv})
      setRows(result.rows)
      if(result.digest)setPending({csv,batch:result.batch,expires:result.expires,digest:result.digest})
      setStatus(result.rows.filter(r=>r.status==='Candidat').length+' candidat(s) sur '+result.rows.length+' · aucune écriture')
    }catch{setStatus('Vérifiez le format UTF-8 et les adresses, ou actualisez votre session.')}
    finally{setBusy(false)}
  }
  return <details className="mt-4"><summary>Anciens acheteurs · aperçu CSV</summary>
    <p>email;nom;reference;date;origine · 500 lignes maximum · {test?'TEST · @example.invalid uniquement.':''} Aperçu avant confirmation, sans envoi.</p>
    <input type="file" className="max-w-full" aria-label="Fichier CSV" accept=".csv" disabled={busy} onChange={preview}/>
    <p role="status">{busy?'Vérification…':status}</p>
    {pending&&<button type="button" disabled={busy} onClick={commit}>Confirmer l’import vérifié</button>}
    <ol className="max-h-72 overflow-auto break-words">{rows.map(r=><li key={r.line}>{r.line} · {r.email} · {r.name} · {r.origin} · {r.ref} · {r.date} — <strong>{r.status}</strong></li>)}</ol>
  </details>
}
