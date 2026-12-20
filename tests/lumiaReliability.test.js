/* global process */
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { extractLumiaCards,lumiaDraftCards } from '../lib/lumiaCards.js'
import { titles, associations, meditationMap } from '../lib/lumiaReference.js'
import { buildLumiaRequest, parseLumiaReference } from '../lib/lumiaOracle.js'
import { lumiaHistoryFromTurns } from '../lib/lumiaConversation.js'
import { allowance,provision,monthStatus,estimateUsage,receipt,verifyReceipt } from '../lib/lumiaReliability.js'

test('Budget mensuel global, alerte inclusive à 80 %, pause et provision cache',()=>{
  assert.equal(allowance({max_output_tokens:1400},{}).p_month,3000000)
  assert.equal(provision(8000,1400),1700)
  assert.equal(monthStatus([{micro_usd:2399999}],3000000).alert,false)
  assert.equal(monthStatus([{micro_usd:2000000},{micro_usd:400000}],3000000).alert,true)
  assert.equal(monthStatus([],allowance({}, {LUMIA_MONTHLY_USD_CENTS:'0'}).p_month).paused,true)
  for(const value of ['','-1','1.2','abc'])assert.throws(()=>allowance({}, {LUMIA_MONTHLY_USD_CENTS:value}))
})
const catalog=titles.map((title,number)=>({number,title}))
const reference={cards:titles.map((title,i)=>[i,title,'QA']),meditations:associations,skill:'QA',spreads:''}
const turn={message:'Mon tirage',cards:[7,12],history:[]}

test('45 rectos numérotés de 0 à 44, original et vignette',()=>{
  assert.equal(titles.length,45)
  for(const c of catalog){
    assert.deepEqual(extractLumiaCards(c.title,catalog),[c.number])
    assert.ok(existsSync('public/images/oracle/'+c.number+'.png'))
    assert.ok(existsSync('public/images/oracle/thumbs/'+c.number+'.webp'))
  }
  assert.deepEqual(extractLumiaCards('La Vision sacrée',catalog),[6])
})
test('Dates, listes compactes, rectification et conservation du tirage',()=>{
  for(const date of ['Le 18/12 à 9h30','Mon anniversaire est le 17.','le 12/07/2026'])assert.deepEqual(extractLumiaCards(date),[])
  for(const list of ['J’ai tiré la 17,22,9','J’ai tiré 17 22 9'])assert.deepEqual(extractLumiaCards(list),[17,22,9])
  assert.deepEqual(extractLumiaCards('Je n’ai pas tiré la 22, c’est la 9'),[9])
  assert.deepEqual(extractLumiaCards('cartes 7,12'),[7,12])
  assert.deepEqual(lumiaDraftCards([7,12],[12],'Cette fois la 12 me parle'),[7,12])
})
test('Guide imprimé recto et verso, la carte 7 ne désigne pas la piste 7',()=>{
  assert.deepEqual(meditationMap([7,12]).map(c=>c.pistes),[['Le Passage'],['La Guérison']])
  assert.deepEqual(meditationMap([39,43,17]).map(c=>c.pistes),[['L’Enfant intérieur','La Guérison'],['L’Enfant intérieur','La Mémoire'],[]])
  assert.equal(meditationMap(titles.map((_,n)=>n)).filter(c=>c.pistes.length).length,34)
  const {instructions}=buildLumiaRequest(reference,turn)
  assert.ok(instructions.includes(JSON.stringify(meditationMap(turn.cards))))
})
test('Mots-clés originaux des 45 cartes transmis une fois, voix et ordre préservés',()=>{
  const ref={...reference,cards:reference.cards.map(([n,t])=>[n,t,'repère-'+n+'!'])}
  const {instructions}=buildLumiaRequest(ref,turn)
  for(const [,,key] of ref.cards)assert.equal(instructions.split(key).length,2)
  assert.ok(instructions.startsWith(ref.skill))
})
test('Refus du référentiel vide, inversé ou incomplet',()=>{
  const parse=ref=>parseLumiaReference(JSON.stringify(ref))
  assert.equal(parse(reference).cards.length,45)
  assert.throws(()=>parse({...reference,meditations:Array(12).fill(['',[]])}))
  const changed=structuredClone(reference)
  changed.meditations[3][1][0]=12
  assert.throws(()=>parse(changed))
  assert.throws(()=>parse({...reference,cards:reference.cards.slice(1)}))
})
test('Rectification intermédiaire et repères facultatifs restent dans les messages non privilégiés',()=>{
  const history=lumiaHistoryFromTurns(['Je pars','Je rectifie, je reste','Trois','Quatre','Cinq','Six'].map(message=>({message,answer:'QA'})))
  assert.match(JSON.stringify(history),/je reste/)
  const data=buildLumiaRequest(reference,{...turn,history},{story:'Souvenir QA',symbols:'Le Pont'})
  assert.doesNotMatch(data.instructions,/Souvenir QA/)
  assert.equal(data.input[0].role,'user')
  assert.match(data.input[0].content,/Souvenir QA/)
  assert.doesNotMatch(JSON.stringify(buildLumiaRequest(reference,turn)),/Souvenir QA/)
})
test('Budget journalier fermé si incorrect et coût en microdollars',()=>{
  assert.throws(()=>allowance({max_output_tokens:1400},{LUMIA_DAILY_USD_CENTS:'-1'}))
  assert.equal(allowance({max_output_tokens:1400},{LUMIA_DAILY_USD_CENTS:'0'}).p_budget,0)
  assert.equal(estimateUsage(8000,1400),1500)
  assert.equal(estimateUsage(null,1400),null)
})
test('Reçu lié au compte et au texte, valable 15 minutes',t=>{
  const previous=process.env.LUMIA_ACCESS_SECRET
  process.env.LUMIA_ACCESS_SECRET=randomUUID()
  t.after(()=>{if(previous===undefined)delete process.env.LUMIA_ACCESS_SECRET;else process.env.LUMIA_ACCESS_SECRET=previous})
  const proof=receipt('A',{turn})
  assert.deepEqual(verifyReceipt('A',proof).turn,turn)
  assert.equal(verifyReceipt('B',proof),null)
  assert.equal(verifyReceipt('A',{...proof,data:proof.data+' '}),null)
  const now=Date.now()
  t.mock.method(Date,'now',()=>now+901000)
  assert.equal(verifyReceipt('A',proof),null)
})

test('API simulée sans réseau : refus, double clic, réparation et récupération sans deuxième génération',async t=>{
  const env={VERCEL_ENV:'preview',LUMIA_ORACLE_ENABLED:'true',OPENAI_API_KEY:'fake',LUMIA_ACCESS_SECRET:randomUUID(),
    LUMIA_SUPABASE_TEST_KEY:'fake',SUPABASE_URL:'https://wnbwhnqiulsdjcvkuwos.supabase.co',LUMIA_ORACLE_REFERENCE_JSON:JSON.stringify(reference)}
  const old=process.env
  process.env={...old,...env}
  t.after(()=>{process.env=old})
  let allowed=false, count=0, failed=true, row
  const states=new Map()
  t.mock.method(globalThis,'fetch',async (req,options)=>{
    const u=new URL(req.url||req)
    const p=u.pathname
    if(p==='/auth/v1/user')return Response.json({id:'fake',email:'qa@example.invalid',email_confirmed_at:'2026-01-01'})
    if(p.endsWith('lumia_match_email'))return Response.json(allowed?[{serial:1}]:[])
    if(p.endsWith('lumia_notes'))return Response.json([])
    if(p.endsWith('lumia_collector_turns'))return Response.json(u.searchParams.has('request_id')?row:[])
    const body=JSON.parse(options.body)
    if(p.endsWith('lumia_begin')){
      const state=states.get(body.p_request)
      if(!state)states.set(body.p_request,'running')
      return Response.json(state||'new')
    }
    if(p.endsWith('responses')){
      count++
      assert.equal(body.store,false)
      return Response.json({output:[{type:'message',content:[{type:'output_text',text:'Fictif'}]}],usage:{input_tokens:100,output_tokens:2}})
    }
    if(p.endsWith('lumia_finish')){
      if(failed)return Response.json({error:'db'},{status:400})
      states.set(body.p_request,'done')
      row={id:'1',...body.p_turn}
      return Response.json(row)
    }
    throw Error('unanticipated call')
  })
  const {handleLumiaOracle}=await import('../lib/lumiaOracle.js?offline')
  const body={...turn,conversationId:randomUUID(),requestId:randomUUID(),save:true}
  async function run(action='chat',data=body,headers={authorization:'Bearer QA'}){
    const res={setHeader(){},status(s){this.s=s;return this},json(b){this.b=b}}
    await handleLumiaOracle({method:'POST',headers,body:data},res,action)
    return res
  }
  assert.equal((await run('chat',body,{})).s,401)
  assert.equal((await run()).s,403)
  allowed=true
  const results=await Promise.all([run(),run()])
  assert.deepEqual(results.map(r=>r.s).sort(),[200,409])
  const proof=results.find(r=>r.s===200).b.repair
  assert.ok(proof)
  failed=false
  assert.equal((await run('repair',{proof})).b.turn.answer,'Fictif')
  assert.equal((await run()).b.turn.answer,'Fictif')
  assert.equal(count,1)
})
