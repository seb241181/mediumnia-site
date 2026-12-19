import { useState } from 'react'

const blank = {story:'', symbols:'', version:null}
export default function LumiaMemory({call,disabled,onChange}) {
  const [data,setData]=useState(null)
  const [pending,setPending]=useState(false)
  const [notice,setNotice]=useState('')
  async function run(op) {
    if(pending||disabled)return
    if(op==='delete'&&!window.confirm('Effacer les deux repères pour toutes les conversations ? Les anciens échanges restent séparés.'))return
    setPending(true)
    setNotice('')
    try {
      const result=await call('notes',{...data,op})
      setData(result.notes||blank)
      onChange(Boolean(result.notes))
      setNotice(op==='delete'?'Repères effacés.':op==='update'?'Repères enregistrés.':'')
    } catch(e){setNotice(e.message)}
    finally{setPending(false)}
  }
  return <section className="px-3 py-2 text-sm">
    <button className="min-h-12 font-semibold text-[#795408]" disabled={pending||disabled}
      aria-expanded={!!data} onClick={()=>data?setData(null):run('read')}>Mes repères facultatifs {data?'−':'+'}</button>
    {data&&<div className="grid gap-3">
      <p>Le fil immédiat suit cet échange. Seuls les repères que tu enregistres ici accompagnent aussi les prochains, même sans conserver la conversation. Ils sont transmis à OpenAI avec tes messages.</p>
      {Object.entries({story:'Mon histoire et mes rectifications',symbols:'Mes cartes et ce qu’elles évoquent'}).map(([field,label])=>
        <label key={field}>{label}<textarea className="mt-1 block w-full rounded-lg border p-2 text-base" rows={3}
          disabled={pending||disabled} maxLength={field==='story'?900:500} value={data[field]}
          onChange={e=>setData({...data,[field]:e.target.value})}/></label>)}
      <button className="min-h-12 rounded-lg bg-deep text-white" disabled={pending||disabled||!(data.story.trim()||data.symbols.trim())}
        onClick={()=>run('update')}>Enregistrer mes repères</button>
      {data.version&&<button className="min-h-12 text-[#A3322A]" disabled={pending||disabled} onClick={()=>run('delete')}>Effacer mes repères</button>}
    </div>}
    {notice&&<p role="status">{notice}</p>}
  </section>
}
