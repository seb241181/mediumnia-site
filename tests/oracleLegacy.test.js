import test from 'node:test'
import assert from 'node:assert/strict'
import {readLegacy,previewLegacy} from '../lib/oracleLegacyCsv.js'
import {oracleRows} from '../src/lib/oracleExport.js'
const header='\uFEFFemail;nom;référence;date;origine\n'
const line='A@example.invalid;"Test; ""A""";A1;01/01/2020;Etsy'
test('CSV, conflicting references and repeated addresses',()=>{
 const rows=readLegacy(header+[line,line,line.replace('A@','B@'),line.replace('A1','B2')].join('\n'))
 assert.equal(rows[0].name,'Test; "A"')
 assert.deepEqual(rows.map(r=>r.status),['Référence ambiguë','Référence ambiguë','Référence ambiguë','Adresse répétée'])
})
test('invalid input fails closed',()=>{
 for(const item of ['a','2020-02-31','2999-01-01'])assert.notEqual(readLegacy(header+line.replace('01/01/2020',item))[0].status,'Candidat')
 assert.throws(()=>readLegacy(header+line+'"'))
 assert.throws(()=>readLegacy(header+Array(501).fill(line).join('\n')))
 assert.notEqual(readLegacy(header+line.replace('example.invalid','other.invalid'))[0].status,'Candidat')
})
test('rights, suspensions, existing orders and new candidate, reads only',async()=>{
 const db={from(){return this},select(){return this},in(col){return {data:col==='email_hash'?[{email_hash:'a@example.invalid',suspended_at:'2026'},{email_hash:'b@example.invalid'}]:[{[col]:'C1'}]}}}
 const csv=header+['A','B','C','D'].map(x=>line.replace('A@',x+'@').replace('A1',x+'1')).join('\n')
 assert.deepEqual((await previewLegacy(csv,db,x=>x)).map(r=>r.status),['Suspension préservée','Droit existant préservé','Commande existante','Candidat'])
})
test('Oracle export with refund and missing fee',()=>{
 const rows=oracleRows([{gross:3469,net:2891,vat:578,ref:'REF',fee:143},{gross:-3469,net:-2891,vat:-578,ref:'=1'}],()=>'-')
 assert.deepEqual(rows[0].slice(5),['34,69','28,91','5,78','','REF','1,43'])
 assert.deepEqual(rows[1].slice(5),['-34,69','-28,91','-5,78','','À vérifier','À vérifier'])
})
