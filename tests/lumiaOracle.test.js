import test from 'node:test'
import assert from 'node:assert/strict'
import { lumiaHistoryFromTurns } from '../lib/lumiaConversation.js'
import { issueLumiaCode, verifyLumiaCode, parseLumiaReference, parseLumiaTurn, buildLumiaRequest } from '../lib/lumiaOracle.js'

const secret='test-secret-not-a-real-credential-'.repeat(2)
import {titles,associations} from '../lib/lumiaReference.js'
const fixture={cards:Array.from({length:45},(_,i)=>[i,titles[i],'Mot '+i]),
  meditations:associations,skill:'Lecture symbolique.',spreads:'Tirage libre.'}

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

test('Lumïa : l’histoire racontée au premier message reste en mémoire au fil des échanges',()=>{
  const turns=[{cards:[7,12],message:'Je quitte la maison de mon enfance, j’ai peur de perdre mes racines',answer:'Le Pont et L’Empreinte…'},
    ...Array.from({length:6},(_,i)=>({cards:[7,12],message:'Relance '+i,answer:'Réponse '+i}))]
  const history=lumiaHistoryFromTurns(turns)
  assert.equal(history.length,8)
  assert.match(history[0].content,/maison de mon enfance/)
  assert.match(history.at(-2).content,/Relance 5/)
  assert.deepEqual(history.map(x=>x.role),['user','assistant','user','assistant','user','assistant','user','assistant'])
  assert.ok(parseLumiaTurn({cards:[7,12],message:'Et maintenant ?',history}))
})
test('Lumïa : réponses longues abrégées, premier et dernier échanges conservés, limites serveur respectées',()=>{
  const turns=Array.from({length:7},(_,i)=>({cards:[i],message:(i===0?'Mon histoire. ':'')+'x'.repeat(1700),answer:'y'.repeat(5000)}))
  const history=lumiaHistoryFromTurns(turns)
  assert.match(history[0].content,/Mon histoire/)
  assert.match(history.at(-2).content,/Cartes du tirage : 6/)
  assert.ok(history.every(m=>m.content.length<=4000))
  assert.ok(parseLumiaTurn({cards:[6],message:'Suite',history}))
})
test('Lumïa : voix incarnée, conversation continue et méditations sans base documentaire',()=>{
  const {instructions}=buildLumiaRequest(fixture,{cards:[7,12],message:'Mon déménagement',history:[]})
  for (const rule of [/INCARNER LES SYMBOLES/,/RELIER À L’HISTOIRE/,/CONTINUITÉ ÉMOTIONNELLE/,/OUVRIR SANS PRÉDIRE/,/ne promets jamais qu’un événement arrivera/,/VARIER/,/ne répète pas d’avertissement/,/Ne mentionne jamais de base, de tableau, de référentiel/,/n’accorde jamais un adjectif ou un participe qui la désigne/,/une seule au plus par réponse/,/ne renomme pas les cartes à chaque message/,/Si aucune piste n’est associée, ne lui en attribue pas/,/Pas dans la première lecture/,/Ne repropose pas une méditation déjà proposée/,/CLÔTURE : n’ajoute pas de rituel de fin/,/nomme au plus une carte par réponse/,/ne repropose pas un geste déjà suggéré/,/une conversation sans aucune question devient un monologue/,/AU-DELÀ DE L’ÂME : cet oracle porte un message personnel venant de l’âme/,/relie ce message à sa situation/,/N’emploie ni point médian ni double forme/,/pas de question à options d’un message à l’autre/,/ne commence pas par ce que tu ne peux pas savoir/])
    assert.match(instructions,rule)
  assert.doesNotMatch(instructions,/suggestion issue du tableau/)
  assert.ok(instructions.indexOf('VOIX DE LUMÏA')>instructions.indexOf('Lecture symbolique.'),'la voix web suit la consigne d’origine')
})
