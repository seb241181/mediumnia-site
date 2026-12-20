/* global process */
import {isPlatformAdmin} from './proWorkspace.js'
import {splitVat} from './chronosphereFinance.js'

export function summarizeOracle(sales,refunds) {
  const lines=[]
  for(const s of sales){
    const net=s.vat_bps==null?null:splitVat(s.amount_cents,s.vat_bps).net_cents
    lines.push({date:s.captured_at,ref:s.paypal_capture_id,gross:s.amount_cents,net,fee:s.paypal_fee_cents})
  }
  for(const r of refunds)lines.push({date:r.refunded_at,ref:r.refund_id,gross:-r.cents,
    net:r.net_cents==null?null:-r.net_cents,fee:r.fee_credit_cents==null?null:-r.fee_credit_cents})
  for(const line of lines)line.vat=line.net==null?null:line.gross-line.net
  const sum=k=>lines.some(l=>l[k]==null)?null:lines.reduce((s,l)=>s+l[k],0)
  return {lines,gross:sum('gross'),net:sum('net'),vat:sum('vat'),fee:sum('fee')}
}
export async function oracleIncome({supabase,userId,query},env=process.env) {
  const test=env.VERCEL_ENV==='preview'&&env.SUPABASE_URL==='https://wnbwhnqiulsdjcvkuwos.supabase.co'
  const live=env.VERCEL_ENV==='production'&&env.SUPABASE_URL==='https://uotkpygeqqnekpolezts.supabase.co'&&env.LUMIA_ORACLE_ACCOUNTING==='true'
  if(!test&&!live)return {status:403,body:{error:'test_only'}}
  const from=new Date(query.from),to=new Date(query.to)
  if(!(to>from)||to-from>370*86400000)return {status:400,body:{error:'periode_invalide'}}
  const admin=await isPlatformAdmin(supabase,userId)
  if(!admin.allowed)return {status:403,body:{error:'pilotage_forbidden'}}
  const range=(q,col)=>q.gte(col,from.toISOString()).lt(col,to.toISOString())
  const [sales,refunds]=await Promise.all([
    range(supabase.from('lumia_oracle_orders').select('captured_at,paypal_capture_id,amount_cents,vat_bps,paypal_fee_cents',{count:'exact'})
      .eq('environment',test?'sandbox':'live').in('status',['paid','paid_review']),'captured_at'),
    range(supabase.from('lumia_oracle_refunds').select('refunded_at,refund_id,cents,net_cents,fee_credit_cents,lumia_oracle_orders!inner(environment)',{count:'exact'})
      .eq('lumia_oracle_orders.environment',test?'sandbox':'live'),'refunded_at')
  ])
  if([sales,refunds].some(r=>r.error||r.count!==r.data?.length))return {status:503,body:{error:'incomplete'}}
  return {status:200,body:{sandbox:test,...summarizeOracle(sales.data,refunds.data)}}
}
