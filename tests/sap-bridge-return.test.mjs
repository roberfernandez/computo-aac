import test from 'node:test';import assert from 'node:assert/strict';import {webcrypto} from 'node:crypto';import {Receiver,sha256,validateDocument} from '../public/sap-return/protocol.mjs';globalThis.crypto??=webcrypto;
const id='a'.repeat(32),row={Date:'/Date('+Date.UTC(2026,9,1)+')/',LongText:'Synthetic',Number:'1.00',Wagetype:'TEST'};
const fixture=(annual=false)=>({schema:'tmb-computo-bridge-v1',period:annual?'2026':'2026-10',extractedAt:new Date().toISOString(),rows:Array.from({length:127},()=>({...row})),calendar:annual?Array.from({length:365},(_,i)=>({Date:'/Date('+(Date.UTC(2026,0,1)+i*86400000)+')/'})):[],completedPeriods:annual?Array.from({length:12},(_,i)=>'2026-'+String(i+1).padStart(2,'0')):['2026-10']});
test('127-record return is acknowledged only after storage commits',async()=>{let saved=false;const doc=fixture(),data=JSON.stringify(doc),hash=await sha256(data);const r=new Receiver(id,async x=>{assert.equal(x.doc.rows.length,127);saved=true;});assert.equal((await r.accept({type:'begin',id,length:data.length,count:127,period:doc.period,sha256:hash})).type,'begin-ack');await r.accept({type:'chunk',id,seq:0,data});const ack=await r.accept({type:'end',id});assert.equal(saved,true);assert.equal(ack.count,127);assert.equal(ack.type,'complete');await assert.rejects(()=>r.accept({type:'end',id}));});
test('annual return requires all 12 periods and actual 365-day calendar',()=>{const doc=fixture(true);assert.equal(validateDocument(doc,127,'2026').rows.length,127);doc.completedPeriods.pop();assert.throws(()=>validateDocument(doc,127,'2026'));doc.completedPeriods=fixture(true).completedPeriods;doc.calendar.pop();assert.throws(()=>validateDocument(doc,127,'2026'));});
test('wrong period, unexpected identity fields, corrupt payload and failed storage never confirm',async()=>{const doc=fixture();doc.rows[0].Pernr='must-not-be-transferred';assert.throws(()=>validateDocument(doc,127,'2026-10'));let saved=false;const r=new Receiver(id,async()=>{saved=true;});await r.accept({type:'begin',id,length:2,count:0,period:'2026',sha256:'b'.repeat(64)});await r.accept({type:'chunk',id,seq:0,data:'{}'});await assert.rejects(()=>r.accept({type:'end',id}));assert.equal(saved,false);});

function current(annual){
  const d=fixture(annual);
  d.employeeNumber='0'.repeat(8);
  d.rows.forEach(r=>r.Tmtype='TEST');
  if(annual){
    d.schema='tmb-computo-bridge-v2';
    d.anuales={calendario:d.calendar.map(r=>({...r,DayType:'',Teorico:'',Phtd:'',Type:''})),actividades:[],contingentes:[],leyenda:[]};
  }
  delete d.calendar;
  return d;
}
for(const annual of [false,true])test('comparison parity and minimization annual='+annual,()=>{
  const d=current(annual),legacy=fixture(annual);
  legacy.extractedAt=d.extractedAt;
  const read=()=>validateDocument(d,127,d.period);
  assert.deepEqual(read(),validateDocument(legacy,127,d.period));
  d.rows[0].Tmtype={};assert.throws(read);
  d.rows[0].Tmtype='';delete d.employeeNumber;assert.throws(read);
});
test('reject duplicate days, partial years and unexpected fields',()=>{
  for(const change of [d=>d.anuales.calendario[1]=d.anuales.calendario[0],d=>d.completedPeriods.pop(),d=>d.anuales.other=[],d=>d.rows[0].other=true]){
    const d=current(true);change(d);assert.throws(()=>validateDocument(d,127,d.period));
  }
});

test('only matching extended returns reach storage, with identity removed',async()=>{
  for(const annual of [true,false])for(const profile of [null,{employeeNumber:'1'},{employeeNumber:'0'}]){
    const raw=current(annual),data=JSON.stringify(raw);
    let saved;
    const rx=new Receiver(id,async record=>{saved=record;},{profile:()=>profile});
    await rx.accept({type:'begin',id,length:data.length,count:127,period:raw.period,sha256:await sha256(data)});
    for(let i=0;i<data.length;i+=12000)await rx.accept({type:'chunk',id,seq:i/12000,data:data.slice(i,i+12000)});
    const end=rx.accept({type:'end',id});
    if(profile?.employeeNumber==='0'){
      assert.equal((await end).type,'complete');
      assert.ok(saved);assert.equal('employeeNumber' in saved.doc,false);
      assert.equal('anuales' in saved.doc,false);
    }else{
      await assert.rejects(end,/employee-mismatch/);assert.equal(saved,undefined);
    }
  }
});
