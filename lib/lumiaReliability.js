/* global process, Buffer */
import {createHmac, timingSafeEqual, randomUUID} from 'node:crypto'

const sign = data=>createHmac('sha256',process.env.LUMIA_ACCESS_SECRET).update('lumia-repair-v1:'+data).digest('hex')
const failure=(res,status,error)=>res.status(status).json({error})
export function estimateUsage(input,output) {
  // Standard USD per million tokens, full input price even on cache hits.
  if(!Number.isSafeInteger(input)||input<1||!Number.isSafeInteger(output)||output<1)return null
  return Math.ceil(input*0.1+output*0.5)
}
export function allowance(payload,env=process.env) {
  const cents=Number(env.LUMIA_DAILY_USD_CENTS ?? 100)
  if(!Number.isSafeInteger(cents)||cents<0||cents>100000) throw Error('budget_invalid')
  return {p_budget:cents*10000,p_reserve:estimateUsage(Buffer.byteLength(JSON.stringify(payload))+1024,payload.max_output_tokens)}
}
export async function finish(db,userId,packet){
  const {requestId,input,output,turn}=packet
  const {data,error}=await db.rpc('lumia_finish',{p_user:userId,p_request:requestId,p_in:input,p_out:output,
    p_cost:estimateUsage(input,output),p_turn:turn})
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
