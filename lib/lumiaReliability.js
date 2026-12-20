/* global process, Buffer */
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto'

const sign = data=>createHmac('sha256',process.env.LUMIA_ACCESS_SECRET).update('lumia-repair-v1:'+data).digest('hex')
const failure=(res,status,error)=>res.status(status).json({error})
export function estimateUsage(input,output) {
  // Standard USD per million tokens excluding cache discounts and writes.
  if(!Number.isSafeInteger(input)||input<1||!Number.isSafeInteger(output)||output<1)return null
  return Math.ceil(input*0.1+output*0.5)
}
// Provision at the higher cache-write rate. No cache discount assumed.
export function provision(input,output){
  if(estimateUsage(input,output)===null)return null
  return Math.ceil(input*0.125+output*0.5)
}
function budget(value, fallback) {
  const raw=String(value??fallback)
  if(!/^\d+$/.test(raw)||Number(raw)>100000) throw Error('budget_invalid')
  return Number(raw)*10000
}
export function allowance(payload,env=process.env) {
  return {p_budget:budget(env.LUMIA_DAILY_USD_CENTS,100),
    p_month:Math.min(3000000,budget(env.LUMIA_MONTHLY_USD_CENTS,300)),
    p_reserve:provision(Buffer.byteLength(JSON.stringify(payload))+1024,payload.max_output_tokens)}
}
export function monthStatus(rows,limit){
  const reserved=rows.reduce((sum,row)=>sum+Number(row.micro_usd),0)
  return {reserved,limit,alert:limit>0&&reserved*5>=limit*4,paused:reserved>=limit}
}
export async function finish(db,userId,packet){
  const {requestId,input,output,turn}=packet
  const {data,error}=await db.rpc('lumia_finish',{p_user:userId,p_request:requestId,p_in:input,p_out:output,
    p_cost:provision(input,output),p_turn:turn})
  if(error)throw Error('save_failed')
  return data?.id ? data : null
}
export function receipt(userId,packet){
  const data=JSON.stringify({...packet,userId,until:Date.now()+900000})
  return {data,signature:sign(data)}
}
export function verifyReceipt(userId,proof){
  if(typeof proof?.data!=='string'||proof.data.length>50000||typeof proof.signature!=='string'||!/^[a-f0-9]{64}$/.test(proof.signature))return null
  if(!timingSafeEqual(Buffer.from(proof.signature),Buffer.from(sign(proof.data))))return null
  const packet=JSON.parse(proof.data)
  return packet.userId===userId&&packet.until>Date.now()?packet:null
}

export async function notes(db,userId,body,res){
  const table=()=>db.from('lumia_notes')
  const fields='story,symbols,version'
  let query
  if(body.op==='read')query=table().select(fields).eq('user_id',userId)
  else {
    const {story,symbols,version}=body
    if(typeof story!=='string'||typeof symbols!=='string'||story.length>900||symbols.length>500||
        !['update','delete'].includes(body.op))return failure(res,400,'Vérifie tes repères.')
    const row={story:story.trim(),symbols:symbols.trim(),version:randomUUID()}
    if(body.op==='delete'&&!version)return failure(res,400,'Aucune mémoire sélectionnée.')
    query=version?(body.op==='delete'?table().delete():table().update(row)).eq('user_id',userId).eq('version',version).select(fields)
      :table().insert({...row,user_id:userId}).select(fields)
  }
  const {data,error}=await query.maybeSingle()
  if(error||(!data&&body.op!=='read'))return failure(res,409,'Repères indisponibles ou modifiés. Rouvre le panneau.')
  return res.status(200).json({notes:body.op==='delete'?null:data})
}
