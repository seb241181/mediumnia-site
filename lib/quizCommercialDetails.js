// Read-only commercial records. Never return addresses, hashes, payment IDs or tokens.
const LEAD_SOURCES = ['quiz_page','formation_page','oracle_free_result']
const LEAD_STATES = ['active','pending','failed','unsubscribed']
const PURCHASE_TYPES = ['discovery','full']
const PURCHASE_STATES = ['captured','provisioned','provisioning_failed','refunded']
const JOURNAL_TYPES = ['monthly','unlock','refund']
const money = n => {const v=Number(n);if(!Number.isSafeInteger(v)||v<=0)throw Error('invalid_amount');return v}
const emptyMoney = () => ({count:0,cents:0})
function add(bucket,amount){bucket.count++;bucket.cents+=money(amount);if(!Number.isSafeInteger(bucket.cents))throw Error('invalid_total')}
export function summarizeLeads(rows){
  const sources=Object.fromEntries(LEAD_SOURCES.map(s=>[s,Object.fromEntries(LEAD_STATES.map(k=>[k,0]))]))
  for(const row of rows){
    if(!LEAD_SOURCES.includes(row.source)||!LEAD_STATES.includes(row.status))throw Error('unknown_lead')
    sources[row.source][row.status]++
  }
  return {total:rows.length,sources}
}
export function summarizePurchases(rows){
  const products=Object.fromEntries(PURCHASE_TYPES.map(k=>[k,{...emptyMoney(),refundedRecords:0,activationPending:0}]))
  for(const row of rows){
    if(!PURCHASE_TYPES.includes(row.product_code)||!PURCHASE_STATES.includes(row.status))throw Error('unknown_purchase')
    const p=products[row.product_code];add(p,row.amount_cents)
    if(row.status==='refunded')p.refundedRecords++
    if(row.status==='captured'||row.status==='provisioning_failed')p.activationPending++
  }
  return {products}
}
export function summarizeJournal(rows){
  const amounts=Object.fromEntries(JOURNAL_TYPES.map(k=>[k,emptyMoney()]))
  for(const row of rows){
    if(!JOURNAL_TYPES.includes(row.kind))throw Error('unknown_kind')
    add(amounts[row.kind],row.amount_cents)
  }
  return amounts
}
function exclusiveEnd(end){const d=new Date(end+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString()}
async function paged(query){
  const rows=[]
  for(let offset=0;offset<10000;offset+=500){
    const r=await query().order('id').range(offset,offset+499)
    if(r.error||!Array.isArray(r.data))throw Error('data_unavailable')
    rows.push(...r.data)
    if(r.data.length<500)return rows
  }
  throw Error('data_incomplete')
}
async function readSummary(query,summarize){
  try{return {available:true,...summarize(await paged(query))}}
  catch{return {available:false}}
}
// Read only, via the server's Auth Admin client, after the existing owner gate.
// Do not expose identities, email addresses, metadata or individual records.
export async function readAccountCounts(db,start,end){
  try{
    const from=Date.parse(start),to=Date.parse(end)
    if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to)throw Error('invalid_period')
    const seen=new Set()
    let created=0,confirmed=0,total=0
    const perPage=200
    for(let page=1;page<=50;page++){
      const r=await db.auth.admin.listUsers({page,perPage})
      const users=r.data?.users
      if(r.error||!Array.isArray(users))throw Error('accounts_unavailable')
      for(const user of users){
        if(!user.id||seen.has(user.id))throw Error('accounts_incomplete')
        seen.add(user.id)
        if(user.is_anonymous===true)continue
        const timestamp=Date.parse(user.created_at)
        if(!Number.isFinite(timestamp))throw Error('invalid_account')
        total++
        if(timestamp>=from&&timestamp<to){
          created++
          if(user.email_confirmed_at)confirmed++
        }
      }
      if(users.length<perPage){
        if(Number.isSafeInteger(r.data.total)&&r.data.total>seen.size)throw Error('accounts_incomplete')
        return {available:true,created,confirmed,total}
      }
    }
    throw Error('accounts_incomplete')
  }catch{return {available:false}}
}

// Must only be called after production environment and owner checks.
export async function readCommercialDetails(db,bounds){
  const start=bounds.start+'T00:00:00Z',end=exclusiveEnd(bounds.end)
  const [leads,purchases,journal,accounts]=await Promise.all([
    readSummary(()=>db.from('oracle_email_sequence_subscriptions').select('source,status').gte('consented_at',start).lt('consented_at',end),summarizeLeads),
    readSummary(()=>db.from('mediumia_paypal_purchases').select('product_code,status,amount_cents').eq('paypal_env','live').eq('currency','EUR').gte('captured_at',start).lt('captured_at',end),summarizePurchases),
    readSummary(()=>db.from('mediumia_formation_payments').select('kind,amount_cents').eq('paypal_env','live').in('kind',JOURNAL_TYPES).gte('paid_at',start).lt('paid_at',end),summarizeJournal),
    readAccountCounts(db,start,end),
  ])
  return {leads,purchases,journal,accounts}
}
