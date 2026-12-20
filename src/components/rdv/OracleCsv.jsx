import {useState} from 'react'

export default function OracleCsv({request}){
  const [rows,setRows]=useState([]),[status,setStatus]=useState(''),[busy,setBusy]=useState(false)
  async function preview(event){
    const file=event.target.files[0]
    event.target.value=''
    setRows([])
    if(!file)return
    setBusy(true)
    try{
      if(file.size>150000)throw Error()
      const csv=await file.text()
      if(csv.includes('�')||csv.split(/\r?\n/).slice(1).some(l=>l.trim()&&!/^"?[a-z0-9._+-]+@example\.invalid"?[;,]/i.test(l)))throw Error()
      const result=await request('legacyPreview',{csv})
      setRows(result.rows)
      setStatus(result.rows.filter(r=>r.status==='Candidat').length+' candidat(s) sur '+result.rows.length+' · aucune écriture')
    }catch{setStatus('Vérifiez le format UTF-8 et les adresses fictives, ou actualisez votre session TEST.')}
    finally{setBusy(false)}
  }
  return <details className="mt-4"><summary>Anciens acheteurs · aperçu CSV TEST</summary>
    <p>email;nom;reference;date;origine · 500 lignes maximum · adresses @example.invalid uniquement. Aucun import ni envoi.</p>
    <input type="file" aria-label="CSV fictif" accept=".csv" disabled={busy} onChange={preview}/>
    <p role="status">{busy?'Vérification…':status}</p>
    <ol className="max-h-72 overflow-auto break-words">{rows.map(r=><li key={r.line}>{r.line} · {r.email} · {r.name} · {r.origin} · {r.ref} · {r.date} — <strong>{r.status}</strong></li>)}</ol>
  </details>
}
