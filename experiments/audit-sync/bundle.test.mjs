import test from 'node:test';
import assert from 'node:assert/strict';
import {prepare,publish} from './bundle.mjs';
import {FakeLS,Backend} from '../auditoria-v3/v3/real/harness.mjs';

const year=2028, owner='demo',key='audit-bundle:demo:2028';
const empty={plan:{},periods:[]};
const calendar=()=>({plan:{1:{original:[],confirmed:true,days:[1,2].map(day=>({day,status:'AGCG'}))}},periods:[]});
function linked(kind,status,previous=false){
  const c=calendar();
  c.periods.push({id:'p',kind,start:'2028-01-01',end:'2028-01-02',...(previous && {periodYear:'ANTERIOR'})});
  Object.assign(c.plan[1].days[0],{periodId:'p',status,...(previous && {priorOrigin:kind})});
  return c;
}
function setup(){
  const storage=new FakeLS(), backend=new Backend(), calls=[];
  const local=linked('MINI','LAUDO');
  storage.setItem(key,JSON.stringify({base:empty,local,pending:true}));
  const params={year,owner,storage,activeOwner:()=>owner,
    read:async()=>({...empty,year,owner,stamps:{plan:null,periods:null}}),
    commit:async payload=>{
      calls.push(payload);
      const response=await backend.handle('https://backend.invalid/rest/v1/rpc/computo_calendar_commit',
        {method:'POST',body:JSON.stringify(payload)});
      if (!response.ok) throw new Error('conflict');
      return response.json();
    }};
  return {params,storage,calls,backend,local,state:()=>JSON.parse(storage.getItem(key))};
}
test('first write keeps LAUDO and metadata with its MINI in one RPC',async()=>{
  const {params,backend,state,local}=setup();
  assert.equal((await publish(params)).state,'saved');
  assert.deepEqual(backend.log,[['rpc-commit',year]]);
  assert.deepEqual(state(),{base:local,local,pending:false});
});
for(const kind of ['VACACIONES','MINI']) test('previous year '+kind,()=>{
  const local=linked(kind,'VAC_ANTERIOR',true);
  assert.deepEqual(prepare(year,empty,local,empty),local);
});
test('independent edits survive, including a manual correction',()=>{
  const l=calendar(),r=calendar();
  l.plan[1].days[0].manualEdited=true;
  r.plan[1].days[1].status='FEST';
  assert.deepEqual(prepare(year,calendar(),l,r).plan[1].days,[l.plan[1].days[0],r.plan[1].days[1]]);
});
test('opposing edits to a day require manual resolution',()=>{
  const l=calendar(),r=calendar();
  l.plan[1].days[0].status='FEST';
  r.plan[1].days[0].status='DCOM';
  assert.equal(prepare(year,calendar(),l,r).conflicts[0].reason,'concurrent');
});
for (const [label,edit] of [
  ['orphan',c=>c.periods.pop()],
  ['invalid date',c=>c.periods[0].end='2028-02-31'],
  ['wrong status',c=>c.plan[1].days[0].status='RJ'],
  ['duplicate LAUDO',c=>Object.assign(c.plan[1].days[1],{periodId:'p',status:'LAUDO'})],
  ['unlinked period',c=>delete c.plan[1].days[0].periodId]
]) test(label+' blocks the whole proposal',async()=>{
  const {params,state,storage,calls}=setup();
  const data=state();edit(data.local);storage.setItem(key,JSON.stringify(data));
  assert.equal((await publish(params)).state,'conflict');
  assert.equal(calls.length,0);
  assert.deepEqual(state(),data);
});
test('missing base blocks network access',async()=>{
  const {params,storage}=setup();storage.removeItem(key);
  params.read=assert.fail;
  assert.equal((await publish(params)).state,'missing-base');
});
for(const n of [1,2]) test('quota failure at local write '+n,async()=>{
  const {params,storage,state,calls}=setup();
  let writes=0;
  storage.hook=()=>{if(++writes===n) throw new Error('quota');};
  await assert.rejects(publish(params),/quota/);
  assert.equal(calls.length,n-1);
  assert.equal(state().pending,true);
});
for (const reason of ['P0001','409','offline','RPC unavailable']) test(reason+' never retries as single-key upsert',async()=>{
  const {params,state}=setup();let calls=0;
  params.commit=async()=>{calls++;throw new Error(reason);};
  await assert.rejects(publish(params),new RegExp(reason));
  assert.equal(calls,1);
  assert.equal(state().pending,true);
});
test('edit while committing survives stale acknowledgement',async()=>{
  const {params,state,storage}=setup(),commit=params.commit;
  params.commit=async p=>{
    const newer=state();newer.local.plan[1].days[1].manualEdited=true;
    storage.setItem(key,JSON.stringify(newer));
    return commit(p);
  };
  assert.equal((await publish(params)).state,'changed');
  assert.equal(state().local.plan[1].days[1].manualEdited,true);
  assert.equal(state().pending,true);
});
test('account switch cancels submission',async()=>{
  const {params,calls}=setup(),read=params.read;
  let current=owner;
  params.activeOwner=()=>current;
  params.read=()=>{current='other';return read();};
  assert.equal((await publish(params)).state,'changed');
  assert.equal(calls.length,0);
});
test('a manual choice resolves only the specified day and preserves independent changes',()=>{
  const base=calendar(),l=calendar(),r=calendar();
  l.plan[1].days[0].status='FEST';
  r.plan[1].days[0].status='DCOM';
  r.plan[1].days[1].manualEdited=true;
  const decision={ [JSON.stringify(['days','2028-01-01'])]:'local' };
  const proposal=prepare(year,base,l,r,decision);
  assert.equal(proposal.plan[1].days[0].status,'FEST');
  assert.equal(proposal.plan[1].days[1].manualEdited,true);
  assert.deepEqual(prepare(year,base,l,r,{...decision,'["days","2028-01-01"]':'remote'}),r);
  assert.equal(prepare(year,base,l,r).conflicts.length,1);
});
test('choosing a deletion cannot orphan a period link',()=>{
  const base=linked('RJ','RJ'),l=calendar(),r=linked('RJ','RJ');
  r.periods[0].end='2028-01-03';
  r.plan[1].days[0].manualEdited=true;
  const result=prepare(year,base,l,r,{'["days","2028-01-01"]':'remote','["periods","p"]':'local'});
  assert.equal(result.conflicts[0].reason,'reference');
});
test('normalized prior computo preserves its period reference',()=>{
 const c=calendar();
 c.plan[1].days[0]={day:1,status:'COMPUTO_POSITIVO_ANTERIOR',periodId:'p'};
 c.periods=[{id:'p',kind:'VAC_ANTERIOR',priorOrigin:'COMPUTO',start:'2028-01-01',end:'2028-01-01'}];
 assert.equal(prepare(year,empty,c,empty).conflicts,undefined);
});
