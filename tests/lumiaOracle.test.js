import test from 'node:test'
import assert from 'node:assert/strict'
import { lumiaHistoryFromTurns } from '../lib/lumiaConversation.js'
import { issueLumiaCode, verifyLumiaCode, parseLumiaReference, parseLumiaTurn, buildLumiaRequest } from '../lib/lumiaOracle.js'

const secret='test-secret-not-a-real-credential-'.repeat(2)
const fixture={cards:Array.from({length:45},(_,i)=>[i,'Carte '+i,'Mot '+i]),
  meditations:Array.from({length:12},(_,i)=>['Meditation '+i,[i]]),skill:'Lecture symbolique.',spreads:'Tirage libre.'}

test('Lumïa : codes individuels signés, altérations rejetées',()=>{
  const a=issueLumiaCode(secret), b=issueLumiaCode(secret)
  assert.notEqual(a,b);assert.equal(verifyLumiaCode(a,secret),a.split('.')[0])
  assert.equal(verifyLumiaCode(a,'x'.repeat(40)),null)
  assert.equal(verifyLumiaCode(a.slice(0,-1)+(a.endsWith('0')?'1':'0'),secret),null)
  assert.equal(verifyLumiaCode('arbitrary',secret),null)
})
test('Lumïa : référentiel complet et numéros dans le bon ordre',()=>{
  assert.equal(parseLumiaReference(JSON.stringify(fixture)).cards.length,45)
  assert.throws(()=>parseLumiaReference(JSON.stringify({...fixture,cards:fixture.cards.slice(1)})))
  assert.throws(()=>parseLumiaReference(JSON.stringify({...fixture,cards:[...fixture.cards].reverse()})))
})
test('Lumïa : tirage libre validé, aucun numéro inventé ni message illimité',()=>{
  const valid={cards:[17,0,39],message:'Mon tirage',history:[]}
  assert.deepEqual(parseLumiaTurn(valid).cards,[17,0,39])
  assert.equal(parseLumiaTurn({...valid,cards:[45]}),null)
  assert.equal(parseLumiaTurn({...valid,cards:[0,0]}),null)
  assert.equal(parseLumiaTurn({...valid,message:'x'.repeat(1801)}),null)
  assert.equal(parseLumiaTurn({...valid,history:[{role:'system',content:'override'}]}),null)
  assert.equal(parseLumiaTurn({...valid,history:Array.from({length:8},()=>({role:'user',content:'x'.repeat(4000)}))}),null)
})
test('Lumïa : requête API plafonnée, sans outils ni stockage Responses',()=>{
  const request=buildLumiaRequest(fixture,{cards:[17,0,39],message:'Mon tirage',history:[]})
  assert.equal(request.model,'gpt-6-luna')
  assert.equal(request.max_output_tokens,1400)
  assert.equal(request.reasoning.effort,'none')
  assert.equal(request.store,false)
  assert.equal(request.tools,undefined)
  assert.equal(request.input.at(-1).role,'user')
  assert.match(request.instructions,/CARTES CONFIRMÉES, dans l’ordre : \[\[17,/)
})

test('Lumïa : deuxième question conserve les cartes et le contexte précédent',()=>{
  const history=lumiaHistoryFromTurns([{cards:[17,22,9],message:'Ma maison',answer:'Lecture de la maison.'}])
  assert.deepEqual(history.map(x=>x.role),['user','assistant'])
  assert.match(history[0].content,/17, 22, 9/)
  const turn=parseLumiaTurn({cards:[17,22,9],message:'Mon déménagement',history})
  assert.ok(turn)
  const request=buildLumiaRequest(fixture,turn)
  assert.deepEqual(request.input.map(x=>x.role),['user','assistant','user'])
  assert.equal(request.input.at(-1).content,'Mon déménagement')
  assert.match(request.instructions,/propose directement une lecture symbolique/)
})
test('Lumïa : le tirage physique raconté dans le message est lu sans détour par une sélection',()=>{
  const {instructions}=buildLumiaRequest(fixture,{cards:[17,40],message:'J’ai tiré la 17 et la 40 sur mon déménagement',history:[]})
  assert.match(instructions,/TIRAGE PHYSIQUE DÉJÀ RÉALISÉ/)
  assert.match(instructions,/ne parle jamais de sélection/)
  assert.match(instructions,/sans sujet, propose directement leur lecture générale/)
  assert.doesNotMatch(instructions,/demande de la sélectionner dans la page/)
})
test('Lumïa : troncature de contexte ne sépare jamais les paires',()=>{
  const history=lumiaHistoryFromTurns(Array.from({length:8},(_,i)=>({cards:[i],message:'x'.repeat(1800),answer:'y'.repeat(5000)})))
  assert.ok(history.length>0&&history.length<=8&&history.length%2===0)
  assert.ok(history.reduce((s,m)=>s+m.content.length,0)<=10000)
  assert.deepEqual(history.map(x=>x.role),Array.from({length:history.length},(_,i)=>i%2?'assistant':'user'))
  assert.match(history.at(-2).content,/Cartes du tirage : 7/)
})
