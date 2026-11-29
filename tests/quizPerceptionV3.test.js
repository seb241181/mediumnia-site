import test from 'node:test'
import assert from 'node:assert/strict'
import {CHANNELS,SITUATIONS,scorePerception,toggleFirstSignal} from '../src/lib/quizPerceptionV3.js'
const ids=Object.fromEntries(CHANNELS.map(c=>[c,SITUATIONS.flatMap(s=>s.items).filter(i=>i[1]===c).map(i=>i[0])]))
const fill=(rows)=>Object.fromEntries(CHANNELS.flatMap((c,j)=>ids[c].map((id,i)=>[id,rows[j][i]])))
const run=(rows,signals={})=>scorePerception(fill(rows),signals)
const a=[3,3,2,2],b=[3,2,2,2],c=[1,1,1,1],d=[1,1,0,0],u=['unknown','unknown','unknown','unknown']
test('balanced questionnaire: each situation contains all four channels and unique IDs',()=>{assert.equal(SITUATIONS.flatMap(s=>s.items).length,16);assert.equal(new Set(SITUATIONS.flatMap(s=>s.items.map(i=>i[0]))).size,16);for(const s of SITUATIONS)assert.deepEqual(s.items.map(i=>i[1]).sort(),[...CHANNELS].sort())})
test('all high no dominant, signals independent',()=>{const r=run(Array(4).fill([3,3,3,3]),{0:'V',1:'V',2:'V',3:'none'});assert.equal(r.kind,'undifferentiated');assert.deepEqual(r.tendencies,[]);assert.equal(r.first.V,3)})
test('near tendencies and exact strict boundary',()=>{assert.deepEqual(run([a,b,c,d]).tendencies,['V','A']);assert.deepEqual(run([a,[2,2,2,2],c,d]).tendencies,['V'])})
test('three near tendencies',()=>assert.deepEqual(run([[2,2,2,2],[2,2,2,2],[2,2,2,2],[1,1,1,0]]).tendencies,['V','A','S']))
test('partial and exploratory never rank',()=>{assert.equal(run([a,b,c,u]).kind,'partial');assert.equal(run([a,b,u,u]).kind,'exploratory');assert.deepEqual(run([u,u,u,u]).tendencies,[])})
test('all zero or low is discreet',()=>{assert.equal(run(Array(4).fill([0,0,0,0])).kind,'discreet');assert.equal(run(Array(4).fill(c)).kind,'discreet')})
test('unknown is not zero, three valid enough',()=>{const r=run([[3,2,2,'unknown'],b,c,d]);assert.equal(r.channels.V.count,3);assert.equal(r.channels.V.mean,7/3);assert.deepEqual(r.tendencies,['V','A'])})
test('signals never redistributed',()=>{const r=run([a,b,c,d],{0:'multiple',1:'multiple',2:'none',3:'unknown'});assert.equal(r.first.multiple,2);assert.equal(r.first.none,1);assert.equal(r.first.unknown,1);assert.equal(r.first.V,0);assert.deepEqual(r.tendencies,['V','A'])})
test('missing answers never scored',()=>assert.equal(scorePerception({1:99,2:null,3:'3'}).kind,'exploratory'))

test('multiple first signals count each concrete form once per situation without modifying frequency',()=>{const r=run([a,b,c,d],{0:['V','A'],1:['S','C','C'],2:['unknown'],3:['none']});assert.equal(r.first.V,1);assert.equal(r.first.A,1);assert.equal(r.first.S,1);assert.equal(r.first.C,1);assert.equal(r.first.multiple,2);assert.equal(r.first.unknown,1);assert.equal(r.first.none,1);assert.deepEqual(r.tendencies,['V','A'])})
test('signal choice allows several concrete forms and exclusive alternatives',()=>{let x=toggleFirstSignal([],'V');x=toggleFirstSignal(x,'C');assert.deepEqual(x,['V','C']);assert.deepEqual(toggleFirstSignal(x,'V'),['C']);assert.deepEqual(toggleFirstSignal(x,'none'),['none']);assert.deepEqual(toggleFirstSignal(['none'],'A'),['A']);assert.deepEqual(toggleFirstSignal(['A'],'unknown'),['unknown']);assert.deepEqual(toggleFirstSignal(['unknown'],'unknown'),[])})
