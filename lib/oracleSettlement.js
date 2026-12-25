/* global process */
const REFERENCE='MEDIUMIA_ORACLE_AU_DELA_AME'
const UUID=/^[0-9a-f-]{36}$/i
const validId = id => typeof id === 'string' && /^[A-Za-z0-9]{8,128}$/.test(id)
function euros(money) {
  if (money?.currency_code !== 'EUR' || !/^\d{1,7}\.\d{2}$/.test(money.value)) throw Error('unverified_amount')
  return Number(money.value.replace('.', ''))
}

export function oracleTax(env = process.env) {
  const value = env.ORACLE_VAT_BPS ?? (env.VERCEL_ENV === 'preview' ? '2000' : '')
  if (!/^\d{1,5}$/.test(value) || Number(value) > 10000) throw Error('oracle_tax_unknown')
  return Number(value)
}

export async function settleOracle(db,row,capture,detail,env) {
  if (detail.id !== capture.id || detail.status !== 'COMPLETED' || euros(detail.amount)!==3469 ||
      !Number.isFinite(Date.parse(detail.create_time))) throw Error('capture_unconfirmed')
  const fee=detail.seller_receivable_breakdown?.paypal_fee
  const {data,error}=await db.rpc('lumia_oracle_settle',{
    p_id:row.id,p_order:row.paypal_order_id,p_capture:capture.id,p_shipping:capture.shipping,
    p_fee:fee==null?null:euros(fee),p_vat:oracleTax(env),p_time:detail.create_time
  })
  if(error||!['paid','paid_review'].includes(data))throw Error('finalize_failed')
  return data
}

export const isOtherSale=(order,id)=>order?.id===id&&order.purchase_units?.length>0&&
  order.purchase_units.every(unit=>!!unit.reference_id&&unit.reference_id!==REFERENCE)
async function otherSale(db,capture,access,request,mode){
  const custom=capture.custom_id
  if(custom){
    if(!UUID.test(custom))return true
    const own=await db.from('lumia_oracle_orders').select('id').eq('id',custom).maybeSingle()
    return !own.error&&!own.data
  }
  const id=capture.supplementary_data?.related_ids?.order_id
  if(!validId(id))return false
  const order=await request(mode,access,'GET','/v2/checkout/orders/'+id)
  return order.ok&&isOtherSale(order.data,id)
}

// Only after PayPal verified the signature. Never fetch an event-supplied URL.
export async function recordOracleRefund(db,id,access,request,mode='sandbox') {
  if(!validId(id))throw Error('refund_invalid')
  const r=await request(mode,access,'GET','/v2/payments/refunds/'+id)
  const refund=r.data
  if(!r.ok||refund?.id!==id||refund.status!=='COMPLETED'||!Number.isFinite(Date.parse(refund.create_time)))throw Error('refund_unconfirmed')
  const parent=refund.links?.find(link=>link.rel==='up')?.href
  const capture=mode==='live'?/^https:\/\/api(?:-m)?\.paypal\.com\/v2\/payments\/captures\/([A-Za-z0-9]{8,128})$/.exec(parent)?.[1]:/^https:\/\/api(?:-m)?\.sandbox\.paypal\.com\/v2\/payments\/captures\/([A-Za-z0-9]{8,128})$/.exec(parent)?.[1]
  if(!capture)throw Error('refund_parent_missing')
  const lookup=await db.from('lumia_oracle_orders').select('paypal_order_id').eq('environment',mode).eq('paypal_capture_id',capture).maybeSingle()
  if(lookup.error)throw Error('refund_unmatched')
  const c=await request(mode,access,'GET','/v2/payments/captures/'+capture)
  if(!lookup.data){
    // Drop it only when PayPal proves this capture belongs to another MediumIA sale.
    if(c.ok&&c.data?.id===capture&&await otherSale(db,c.data,access,request,mode))return 'ignored'
    throw Error('refund_unmatched')
  }
  if(!c.ok||c.data?.id!==capture||!['REFUNDED','PARTIALLY_REFUNDED'].includes(c.data.status)||
     euros(c.data.amount)!==3469||c.data.supplementary_data?.related_ids?.order_id!==lookup.data.paypal_order_id)throw Error('refund_capture_mismatch')
  const fee=refund.seller_payable_breakdown?.paypal_fee
  const {error,data}=await db.rpc('lumia_oracle_refund',{p_capture:capture,p_refund:id,p_cents:euros(refund.amount),
    p_fee_credit:fee==null?null:euros(fee),p_time:refund.create_time})
  if(error)throw Error('refund_failed')
  return data
}
