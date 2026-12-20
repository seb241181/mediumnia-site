// Read-only rehearsal. No account or entitlement creation.
export function readLegacy(text, today=new Date().toISOString().slice(0,10)){
  if(typeof text!=='string'||text.length>150000)throw Error('size')
  const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r?\n/)
  const header=lines.shift().toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
  const sep=header.includes(';')?';':','
  if(header.split(sep).map(x=>x.trim()).join(';')!=='email;nom;reference;date;origine'||!lines.length||lines.length>500)throw Error('format')
  const seen=new Set(),refs=new Map()
  const rows=lines.map((line,i)=>{
    const fields=[]
    let field='',quoted=false,closed=false
    for(let j=0;j<line.length;j++){
      const c=line[j]
      if(c===sep&&!quoted){fields.push(field.trim());field='';closed=false}
      else if(closed)throw Error('quote')
      else if(c!=='"')field+=c
      else if(quoted&&line[j+1]==='"'){field+=c;j++}
      else if(quoted){quoted=false;closed=true}
      else if(!field)quoted=true
      else throw Error('quote')
    }
    fields.push(field.trim())
    if(quoted||fields.length!==5)throw Error('columns')
    const [address,name,id,d,source]=fields
    const email=address.toLowerCase(),ref=id.toUpperCase(),origin=source.toLowerCase()
    const date=d.replace(/^(\d\d)\/(\d\d)\/(\d{4})$/,'$3-$2-$1')
    const row={line:i+2,email,name,ref,date,origin,status:'Candidat'}
    if(!/^[a-z0-9._+-]+@example\.invalid$/.test(email)||email.length>254||!name||name.length>120||
      !/^[A-Z0-9][A-Z0-9_./-]{0,99}$/.test(ref)||!['paypal','etsy','autre'].includes(origin)||
      !/^\d{4}-\d\d-\d\d$/.test(date)||date>today||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date){
      row.status='Invalide ou hors TEST'
      return row
    }
    const key=origin+':'+ref
    if(!refs.has(key))refs.set(key,[])
    refs.get(key).push(row)
    if(seen.has(email))row.status='Adresse répétée'
    seen.add(email)
    return row
  })
  for(const group of refs.values())if(new Set(group.map(r=>r.email)).size>1)
    for(const row of group)row.status='Référence ambiguë'
  return rows
}

export async function previewLegacy(text,db,hash){
  const rows=readLegacy(text)
  const valid=rows.filter(r=>r.status==='Candidat')
  for(let i=0;i<valid.length;i+=40){
    const part=valid.slice(i,i+40),ids=part.map(r=>r.ref)
    const [rights,...orders]=await Promise.all([
      db.from('lumia_collector_access').select('email_hash,suspended_at').in('email_hash',part.map(r=>hash(r.email))),
      ...['paypal_order_id','paypal_capture_id'].map(col=>db.from('lumia_oracle_orders').select(col).in(col,ids))
    ])
    if([rights,...orders].some(result=>result.error))throw Error('registry')
    const known=new Set(orders.flatMap(result=>result.data.flatMap(r=>Object.values(r))))
    for(const row of part){
      const matches=rights.data.filter(a=>a.email_hash===hash(row.email))
      if(matches.length)row.status=matches.some(a=>a.suspended_at)?'Suspension préservée':'Droit existant préservé'
      else if(known.has(row.ref))row.status='Commande existante'
    }
  }
  return rows
}
