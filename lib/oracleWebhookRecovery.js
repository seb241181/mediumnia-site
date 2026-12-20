// Only minimal IDs from events already verified through PayPal enter this private queue.
// Every business decision is made from fresh PayPal GETs, never the event amounts.
const table='lumia_oracle_receipts'
export function oracleReceipt(event,environment){
  const type=event?.event_type
  if(!['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.REFUNDED','CHECKOUT.ORDER.APPROVED'].includes(type))return null
  const order=type==='PAYMENT.CAPTURE.COMPLETED'?event.resource?.supplementary_data?.related_ids?.order_id:null
  if(!/^[a-zA-Z0-9_-]{3,128}$/.test(event.id||'')||!/^([a-zA-Z0-9]{8,128})$/.test(event.resource?.id||'')||
    (type==='PAYMENT.CAPTURE.COMPLETED'&&!/^[a-zA-Z0-9]{8,128}$/.test(order||'')))throw Error('missing_reference')
  return {environment,event_id:event.id,kind:type,resource_id:event.resource.id,order_id:order}
}
export async function recoverOracleEvent({db,dispatch,environment,receipt,now=Date.now()}){
  if(receipt){
    const insert=await db.from(table).upsert(receipt,{onConflict:'environment,event_id',ignoreDuplicates:true})
    if(insert.error)throw Error('receipt_unrecorded')
  }
  const scoped=()=>db.from(table)
  let query=scoped().select('*').eq('environment',environment).eq('finished',false)
    .lte('next_at',new Date(now).toISOString()).lt('attempts',8)
  if(receipt)query=query.eq('event_id',receipt.event_id)
  const {data:row,error}=await query.order('next_at').limit(1).maybeSingle()
  if(error)throw Error('queue_unavailable')
  if(!row)return {state:'idle'}
  const attempt=row.attempts+1
  const update=(patch,n)=>scoped().update(patch).eq('environment',environment)
    .eq('event_id',row.event_id).eq('attempts',n).eq('finished',false).select('event_id').maybeSingle()
  const claim=await update({attempts:attempt,next_at:new Date(now+120000).toISOString()},row.attempts)
  if(claim.error)throw Error('claim_failed')
  if(!claim.data)return {state:'busy'}
  let result
  try{result=await dispatch(row)}catch{result=null}
  const saved=await update(result?{finished:true}:{next_at:new Date(now+Math.min(3600000,60000*2**(attempt-1))).toISOString()},attempt)
  if(saved.error||!saved.data)throw Error('receipt_unrecorded')
  return result?{state:'done',...result}:{state:attempt===8?'review':'retry'}
}
