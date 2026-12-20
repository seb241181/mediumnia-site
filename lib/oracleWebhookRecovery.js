// Runs only on the private worker. Payloads are verified a second time by PayPal.
export async function recoverOracleEvent({db,dispatch,now=Date.now(),leaseMs=60000}){
  const table='lumia_oracle_sandbox_inbox'
  const {data:row,error}=await db.from(table).select('event_id,raw,signature,attempts')
    .eq('finished',false).lte('next_at',new Date(now).toISOString()).lt('attempts',8)
    .order('next_at').limit(1).maybeSingle()
  if(error)throw Error('queue_unavailable')
  if(!row)return 'idle'
  const attempt=row.attempts+1
  const claim=await db.from(table).update({attempts:attempt,next_at:new Date(now+leaseMs).toISOString()})
    .eq('event_id',row.event_id).eq('attempts',row.attempts).eq('finished',false).select('event_id').maybeSingle()
  if(claim.error)throw Error('claim_failed')
  if(!claim.data)return 'busy'
  let r
  try{
    const event=JSON.parse(row.raw)
    if(event.id!==row.event_id)throw Error()
    r=await dispatch(event,row.signature)
  }catch{r={http:503}}
  const success=r?.http===200
  const patch=success?{finished:true,raw:null,signature:null}:
    {next_at:new Date(now+Math.min(600000,2000*2**(attempt-1))).toISOString()}
  const saved=await db.from(table).update(patch).eq('event_id',row.event_id).eq('attempts',attempt).select('event_id').single()
  if(saved.error)throw Error('receipt_unrecorded')
  return success?'done':attempt===8?'review':'retry'
}
