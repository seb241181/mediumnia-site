import test from 'node:test'
import assert from 'node:assert/strict'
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
