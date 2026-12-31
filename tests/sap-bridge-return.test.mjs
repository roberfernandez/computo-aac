import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {Receiver,sha256,validateDocument,matchesProfile} from '../public/sap-return/protocol.mjs';
globalThis.crypto??=webcrypto;
const id='a'.repeat(32),row={Date:'/Date('+Date.UTC(2026,9,1)+')/',LongText:'Synthetic',Number:'1.00',Wagetype:'TEST',Tmtype:'H'};
const periods=Array.from({length:12},(_,i)=>'2026-'+String(i+1).padStart(2,'0'));
const legacyFixture=()=>({schema:'tmb-computo-bridge-v1',period:'2026-10',extractedAt:new Date().toISOString(),
  rows:Array.from({length:127},()=>({...row})),completedPeriods:['2026-10']});
const annualFixture=()=>({schema:'tmb-computo-bridge-v2',period:'2026',extractedAt:new Date().toISOString(),employeeNumber:'00000001',
  rows:Array.from({length:127},()=>({...row})),
  anuales:{
    calendario:Array.from({length:365},(_,i)=>({Date:'/Date('+(Date.UTC(2026,0,1)+i*86400000)+')/',DayType:'0',Teorico:'18:46 a 24:50',Phtd:'AGCG',Type:'Type10'})),
    actividades:[{Campo1:'01.01.2026',Campo2:'18:46',Campo3:'24:50',Campo4:'Trabajo',Campo5:'',Campo6:'',Campo7:'',Extra1:''}],
    contingentes:[{Quotatype:'90',Quotatext:'Vacaciones',Entitle:'23',Deduct:'22',Ordered:'0',Rest:'1',TimeunitText:'Días'}],
    leyenda:[{Awart:'FM14',Colorfu:'Type10',Atext:'VACACIONES',Type:'Type04'}]
  },completedPeriods:[...periods]});

test('legacy 127-record return is acknowledged only after storage commits',async()=>{
  let saved=false;const doc=legacyFixture(),data=JSON.stringify(doc),hash=await sha256(data);
  const receiver=new Receiver(id,async record=>{assert.equal(record.doc.rows.length,127);saved=true;});
  assert.equal((await receiver.accept({type:'begin',id,length:data.length,count:127,period:doc.period,sha256:hash})).type,'begin-ack');
  for(let offset=0,seq=0;offset<data.length;offset+=24000,seq++)
    await receiver.accept({type:'chunk',id,seq,data:data.slice(offset,offset+24000)});
  const ack=await receiver.accept({type:'end',id});
  assert.equal(saved,true);assert.equal(ack.count,127);assert.equal(ack.type,'complete');
  await assert.rejects(()=>receiver.accept({type:'end',id}));
});

test('annual v2 return carries the complete SAP calendar to the local save callback',async()=>{
  let saved=null;const doc=annualFixture(),data=JSON.stringify(doc),hash=await sha256(data);
  const receiver=new Receiver(id,async record=>{saved=record;},{profile:()=>({employeeNumber:"1"})});
  await receiver.accept({type:'begin',id,length:data.length,count:127,period:'2026',sha256:hash});
  for(let offset=0,seq=0;offset<data.length;offset+=24000,seq++)
    await receiver.accept({type:'chunk',id,seq,data:data.slice(offset,offset+24000)});
  const ack=await receiver.accept({type:'end',id});
  assert.equal(ack.type,'complete');assert.equal(saved.doc.employeeNumber,'00000001');
  assert.equal(saved.doc.anuales.calendario.length,365);assert.equal(saved.doc.anuales.actividades.length,1);
});

test('annual v2 requires all twelve valuation periods and the complete annual calendar',()=>{
  const doc=annualFixture();assert.equal(validateDocument(doc,127,'2026').rows.length,127);
  doc.completedPeriods.pop();assert.throws(()=>validateDocument(doc,127,'2026'),/incomplete-periods/);
  doc.completedPeriods=periods;doc.anuales.calendario.pop();
  assert.throws(()=>validateDocument(doc,127,'2026'),/incomplete-calendar/);
});

test('rejects employee identifiers inside SAP section rows and malformed annual identity',()=>{
  const doc=annualFixture();
  assert.throws(()=>validateDocument({...doc,anuales:{...doc.anuales,actividades:[{...doc.anuales.actividades[0],Pernr:'00000001'}]}},127,'2026'),/unexpected-field/);
  assert.throws(()=>validateDocument({...doc,employeeNumber:'not-an-employee'},127,'2026'),/invalid-employee/);
});

test('wrong period, unexpected valuation identity fields, corrupt payload and failed storage never confirm',async()=>{
  const doc=legacyFixture();doc.rows[0].Pernr='must-not-be-transferred';
  assert.throws(()=>validateDocument(doc,127,'2026-10'),/unexpected-field/);
  let saved=false;const receiver=new Receiver(id,async()=>{saved=true;});
  await receiver.accept({type:'begin',id,length:2,count:0,period:'2026',sha256:'b'.repeat(64)});
  await receiver.accept({type:'chunk',id,seq:0,data:'{}'});
  await assert.rejects(()=>receiver.accept({type:'end',id}));
  assert.equal(saved,false);
});

test('Metro pilot compares the full SAP number and preserves exact forms',()=>{
  for(const [employeeNumber,id] of [['1234','02001234'],['001234','02001234'],['98765','02098765'],['123456','02123456'],['2001234','02001234'],['02001234','02001234'],['3103456','03103456']])
    assert.equal(matchesProfile({employeeNumber},id),true);
  for(const [employeeNumber,id] of [['1234','03001234'],['1234','02011234'],['1234','02001235'],['3001234','02001234'],['1-234','02001234'],['0','00000000'],['','02001234'],[['1234'],'02001234'],['1234','2001234']])
    assert.equal(matchesProfile({employeeNumber},id),false);
});
test('monthly and annual transfer reject another account before the save callback',async()=>{
  for(const annual of [true,false])for(const identity of ['02001234','03001234','02001235']){
    const raw=annual?annualFixture():legacyFixture();
    raw.employeeNumber=identity;
    const data=JSON.stringify(raw);
    let saves=0;
    const rx=new Receiver(id,async()=>{saves++;},{profile:()=>({employeeNumber:'1234'})});
    await rx.accept({type:'begin',id,length:data.length,count:127,period:raw.period,sha256:await sha256(data)});
    for(let i=0;i<data.length;i+=12000)await rx.accept({type:'chunk',id,seq:i/12000,data:data.slice(i,i+12000)});
    const end=rx.accept({type:'end',id});
    if(identity==='02001234')assert.equal((await end).type,'complete');
    else await assert.rejects(end,/employee-mismatch/);
    assert.equal(saves,identity==='02001234'?1:0);
  }
});
test('annual return rejects duplicate dates and malformed valuation metadata',()=>{
  const d=annualFixture();
  d.anuales.calendario[1]=d.anuales.calendario[0];
  assert.throws(()=>validateDocument(d,127,'2026'));
  const v=annualFixture();
  v.rows[0].Tmtype={};
  assert.throws(()=>validateDocument(v,127,'2026'));
});

import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const page=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
const receiverSource=readFileSync(new URL('../public/sap-return/receiver.mjs',import.meta.url),'utf8');
const startup=page.match(/let resume=0;[\s\S]*?loadYear\(Number\.isInteger\(resume\)[^\n]+/)[0];
function run(url,stored=null){let result;const window={location:{href:url},history:{state:null,replaceState(_,__,next){window.location.href=next;}}};vm.runInNewContext(startup,{URL,window,sessionStorage:{getItem:()=>stored,removeItem(){}},INITIAL_YEAR:2026,Date:class extends Date{getFullYear(){return 2026;}},loadYear:y=>result=y});return [result,window.location.href];}
test('historical SAP return is consumed once; normal launch remains current',()=>{for(const y of [2022,2023,2024,2026]){const [year,url]=run('https://example.test/computo-aac/?sap-return-year='+y);assert.equal(year,y);assert.equal(run(url)[0],2026);}assert.equal(run('https://example.test/computo-aac/')[0],2026);assert.equal(run('https://example.test/computo-aac/?sap-return-year=2099')[0],2026);assert.equal(run('https://example.test/computo-aac/', '2023')[0],2023);});
test('successful receiver links and redirects to the same verified grant year',()=>{assert.match(receiverSource,/returnUrl=adminPilot\?'\/computo-aac\/\?sap-return-year='\+encodeURIComponent\(String\(grant.year\)\)/);assert.ok(receiverSource.includes("$('back').href=returnUrl"));assert.ok(receiverSource.includes('location.replace(returnUrl)'));assert.ok(receiverSource.includes(":'/computo-aac/'"));});

test("evaluation metadata survives both protocols only as a valid calendar date",()=>{
 for(const doc of [annualFixture(),legacyFixture()]){
   doc.evaluatedThrough="2024-02-29";
   assert.equal(validateDocument(doc,127,doc.period).evaluatedThrough,"2024-02-29");
   for(const value of ["2025-02-29","private",null,{}]){
     doc.evaluatedThrough=value;
     assert.throws(()=>validateDocument(doc,127,doc.period),/invalid-evaluation-date/);
   }
 }
});

test('short test stores the evaluation date only when included in the verified transfer',async()=>{
 for(const supportsDate of [false,true]){
   const doc={...legacyFixture(),employeeNumber:'00000001',evaluatedThrough:'2025-01-01'};
   if(!supportsDate)delete doc.evaluatedThrough;
   const data=JSON.stringify(doc),hash=await sha256(data);
   let stored;
   const receiver=new Receiver(id,async record=>{stored=record.doc;},{profile:()=>({employeeNumber:'1'})});
   await receiver.accept({type:'begin',id,length:data.length,count:doc.rows.length,period:doc.period,sha256:hash});
   await receiver.accept({type:'chunk',id,seq:0,data});
   const ack=await receiver.accept({type:'end',id});
   assert.equal(ack.sha256,hash);
   assert.equal(stored.evaluatedThrough,doc.evaluatedThrough);
   assert.equal(stored.rows.length,doc.rows.length);
 }
});
