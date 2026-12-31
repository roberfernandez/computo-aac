import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const key='metro-payroll-facts-v1-2026';
function setup(request,{quota=()=>false}={}){
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{if(quota(k,v,values))throw new DOMException('Full','QuotaExceededError');values.set(k,v);},removeItem:k=>values.delete(k),get length(){return values.size;},key:i=>[...values.keys()][i]??null};
 const context=vm.createContext({exports:{},DOMException,localStorage:storage,navigator:{onLine:true},readSharedSession:()=>({access_token:'synthetic'}),authenticatedUserId:async()=> 'synthetic-user',SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLIC_KEY:'synthetic',fetch:request});
 const source=readFileSync(new URL('../app/computo-sync.ts',import.meta.url),'utf8').replace(/^import .*?;\s*/,'');
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,context);
 return {values,api:context.exports,context};
}

test('quota recovery releases only an equivalent cloud-backed payroll cache and preserves all calendars and backups',async()=>{
 const target='metro-year-2028',phase='metro-cycle-phase-2028-M',version='metro-detector-version-2028';
 const payload={months:{1:{hours:8,status:'AGCG'}}},requests=[];
 const {values,api}=setup(async(url,options)=>{requests.push({url,options});return {ok:true,json:async()=>[{storage_key:key,payload}]};},
  {quota:(k,v,values)=>k===target&&values.has(key)});
 const calendar='{"1":{"days":[{"day":1,"status":"VACACIONES","periodId":"p1"}]}}';
 values.set('metro-year-2026',calendar);
 values.set('metro-calendar-backup-2027-original-M','{"recovery":true}');
 values.set(key,JSON.stringify({months:{1:{status:'AGCG',hours:8}}}));
 const beforeYear=values.get('metro-year-2026');
 await api.storeCalendarYearSnapshot(2028,'{"forecast":true}',{[phase]:'19',[version]:'5'});
 assert.equal(values.get(target),'{"forecast":true}');assert.equal(values.get(phase),'19');
 assert.equal(values.has(key),false);
 assert.equal(values.get('metro-year-2026'),beforeYear);
 assert.equal(values.get('metro-calendar-backup-2027-original-M'),'{"recovery":true}');
 assert.ok(JSON.parse(values.get('computo-sync-pending-v1')).includes(target));
 assert.equal(requests.length,1);assert.equal(requests[0].options.cache,'no-store');
 assert.match(requests[0].url,/user_id=eq.synthetic-user/);
});

test('quota failure rolls back metadata and never removes divergent, unsynced or unbacked facts',async()=>{
 for(const kind of ['different','pending','missing-source','no-cloud']){
  const payload={months:{1:{hours:8}}},target='metro-year-2028',phase='metro-cycle-phase-2028-M';
  const {values,api}=setup(async()=>({ok:kind!=='no-cloud',json:async()=>[{storage_key:key,payload:kind==='different'?{changed:true}:payload}]}),{quota:k=>k===target});
  values.set(key,JSON.stringify(payload));
  if(kind!=='missing-source')values.set('metro-year-2026','{"1":{"days":[]}}');
  if(kind==='pending')values.set('computo-sync-pending-v1',JSON.stringify([key]));
  values.set(phase,'7');values.set('computo-sync-pending-delete-v1',JSON.stringify([target]));
  const before=JSON.stringify([...values]);
  await assert.rejects(api.storeCalendarYearSnapshot(2028,'{}',{[phase]:'19'}));
  assert.equal(JSON.stringify([...values].sort()),JSON.stringify(JSON.parse(before).sort()),kind);
 }
});

test('a calendar edited while quota recovery waits is never overwritten by the older request',async()=>{
 let release;const payload={months:{1:{hours:8}}};
 const {values,api}=setup(async()=>{await new Promise(resolve=>{release=resolve;});return {ok:true,json:async()=>[{storage_key:key,payload}]};},
  {quota:(k,v,values)=>k==='metro-year-2028'&&values.has(key)});
 values.set(key,JSON.stringify(payload));values.set('metro-year-2026','{"1":{"days":[]}}');
 const saving=api.storeCalendarYearSnapshot(2028,'{"older":true}');
 await new Promise(resolve=>setImmediate(resolve));
 values.set('metro-year-2028','{"newer":true}');release();
 await assert.rejects(saving,/Calendar changed/);
 assert.equal(values.get('metro-year-2028'),'{"newer":true}');assert.equal(values.has(key),true);
});
test('payroll edits made during a pending write reach cloud in the right order',async()=>{
 let release,start;const started=new Promise(r=>start=r),bodies=[];
 const {values,api}=setup(async(url,options)=>{bodies.push(JSON.parse(options.body));if(bodies.length===1){start();await new Promise(r=>release=r);}return {ok:true};});
 values.set(key,JSON.stringify({revision:1}));const a=api.pushStorageKey(key);await started;
 values.set(key,JSON.stringify({revision:2}));const b=api.pushStorageKey(key);release();await Promise.all([a,b]);
 assert.deepEqual(bodies.map(b=>b.payload.revision),[1,2]);
});
test('failed payroll sync retains the export in the retry queue',async()=>{
 const {values,api}=setup(async()=>({ok:false,status:503}));values.set(key,'{}');
 await assert.rejects(api.pushStorageKey(key));
 assert.ok(JSON.parse(values.get('computo-sync-pending-v1')).includes(key));
});

test('annual calendar backup uses the account sync and retains the original snapshot',async()=>{
 const backupKey='metro-calendar-backup-2027-2027-klmn-1-M',bodies=[];
 const {values,api}=setup(async(url,options)=>{bodies.push(JSON.parse(options.body));return {ok:true};});
 const snapshot={3:{confirmed:true,days:[{day:29,status:'VACACIONES',periodId:'p1'}]}};
 values.set(backupKey,JSON.stringify(snapshot));
 api.markStorageKeyPending(backupKey);
 assert.ok(JSON.parse(values.get('computo-sync-pending-v1')).includes(backupKey));
 await api.pushStorageKey(backupKey);
 assert.equal(bodies[0].user_id,'synthetic-user');
 assert.equal(bodies[0].storage_key,backupKey);
 assert.deepEqual(bodies[0].payload,snapshot);
});

test('direct calendar backup does not require local storage and never replaces an existing revision',async()=>{
 const bodies=[],{api}=setup(async(url,options)=>{bodies.push({headers:options.headers,body:JSON.parse(options.body)});return {ok:true};});
 assert.equal(await api.pushCalendarBackupSnapshot('metro-calendar-backup-2027-2027-klmn-1-M','{"original":true}'),true);
 assert.equal(bodies[0].headers.Prefer,'resolution=ignore-duplicates,return=minimal');
 assert.equal(bodies[0].body.user_id,'synthetic-user');
 assert.deepEqual(bodies[0].body.payload,{original:true});
 assert.equal(await api.pushCalendarBackupSnapshot('metro-year-2027','{}'),false);
});

test('only derived backups confirmed equal to authenticated cloud are pruned, regardless of JSON key order',async()=>{
 const payload={months:{1:{hours:8,status:'AGCG'}}};
 const {values,api}=setup(async()=>({ok:true,json:async()=>[
   {storage_key:key,payload},
   {storage_key:'metro-payroll-facts-v1-2025',payload:{months:{1:{hours:8}}}},
   {storage_key:'metro-year-2027',payload:{personal:true}},
 ]}));
 values.set(key,JSON.stringify(payload));
 const redundant=`computo-sync-backup-v1:${key}`;
 values.set(redundant,JSON.stringify({months:{1:{status:'AGCG',hours:8}}}));
 const divergent='computo-sync-backup-v1:metro-payroll-facts-v1-2025';
 values.set(divergent,'{"months":{"1":{"hours":9}}}');
 const calendar='computo-sync-backup-v1:metro-year-2027';values.set(calendar,'{"personal":true}');
 await api.syncComputoStorage();
 assert.equal(values.has(redundant),false);
 assert.equal(values.has(divergent),true);
 assert.equal(values.has(calendar),true);
 assert.equal(values.get(key),JSON.stringify(payload));
});
test('annual deletion cannot be overwritten by an older in-flight export',async()=>{
 let release,start;const started=new Promise(r=>start=r),bodies=[];
 const {values,api}=setup(async(url,options)=>{bodies.push(JSON.parse(options.body));if(bodies.length===1){start();await new Promise(r=>release=r);}return {ok:true};});
 values.set(key,'{}');const a=api.pushStorageKey(key);await started;
 const b=api.deleteStorageKeys([key]);release();await Promise.all([a,b]);
 assert.equal(bodies.at(-1).payload.__deleted,true);assert.equal(values.has(key),false);
});

test('restoring a payroll export cancels its queued deletion',async()=>{
 const bodies=[];
 const {values,api}=setup(async(url,options)=>{
   if(!options) return {ok:true,json:async()=>[]};
   bodies.push(JSON.parse(options.body));return {ok:true};
 });
 values.set('computo-sync-pending-delete-v1',JSON.stringify([key]));
 values.set(key,JSON.stringify({revision:'restored'}));
 api.markStorageKeyPending(key);
 assert.equal(JSON.parse(values.get('computo-sync-pending-delete-v1')).includes(key),false);
 await api.syncComputoStorage();
 assert.equal(bodies.some(b=>b.payload.__deleted===true),false);
 assert.equal(bodies.some(b=>b.payload.revision==='restored'),true);
});
test('restoration during an in-flight deletion is republished after the tombstone',async()=>{
 let start,release;const started=new Promise(r=>start=r),bodies=[];
 const {values,api}=setup(async(url,options)=>{
   const body=JSON.parse(options.body);bodies.push(body);
   if(body.payload.__deleted===true){start();await new Promise(r=>release=r);}
   return {ok:true};
 });
 const deletion=api.deleteStorageKeys([key]);
 await started;
 values.set(key,JSON.stringify({revision:'restored'}));
 api.markStorageKeyPending(key);
 release();
 await deletion;
 assert.equal(bodies.at(-1).payload.revision,'restored');
 assert.equal(values.has(key),true);
});



test('download gives calendars priority over verified derived caches',async()=>{
 const target='metro-year-2030',payload={derived:true};
 const {values,api}=setup(async()=>({ok:true,json:async()=>[{storage_key:key,payload},{storage_key:target,payload:{saved:true}}]}),
 {quota:(k,v,m)=>k===target&&m.has(key)||k===key&&m.has(target)});
 values.set(key,JSON.stringify(payload));values.set('metro-year-2026','{}');
 await api.syncComputoStorage();
 assert.equal(values.get(target),'{"saved":true}');
 assert.equal(values.get('metro-year-2026'),'{}');
});

const yearKey='metro-year-2026',pending='computo-sync-pending-v1';
for(const failure of ['empty','auth','network','http']){
 test('calendar remains pending after '+failure,async()=>{
  const {values,api,context}=setup(async()=>{
   if(failure==='network') throw new Error('offline');
   return {ok:false,status:503};
  });
  if(failure==='empty') context.authenticatedUserId=async()=>null;
  if(failure==='auth') context.authenticatedUserId=async()=>{throw new Error('expired');};
  values.set(yearKey,'{}');
  if(failure==='empty') assert.equal(await api.pushStorageKey(yearKey),false);
  else await assert.rejects(api.pushStorageKey(yearKey));
  assert.deepEqual(JSON.parse(values.get(pending)),[yearKey]);
 });
}
test('an acknowledgement cannot clear a newer edit',async()=>{
 const {values,api}=setup(async()=>{values.set(yearKey,'{"new":1}');return {ok:true,json:async()=>({plan:'2026-01-01T00:00:00Z',periods:'2026-01-01T00:00:00Z'})};});
 values.set(yearKey,'{}');
 assert.equal(await api.pushStorageKey(yearKey),false);
 assert.deepEqual(JSON.parse(values.get(pending)),[yearKey]);
});
for(const payload of [{__deleted:true},{old:1}]){
 test('late download preserves acknowledged edit '+JSON.stringify(payload),async()=>{
  const {values,api}=setup(async(_,options)=>{
   if(options.method==='POST') return {ok:true,json:async()=>({plan:'2026-01-01T00:00:00Z',periods:'2026-01-01T00:00:00Z'})};
   values.set(yearKey,'{"new":1}');
   assert.equal(await api.pushStorageKey(yearKey),true);
   return {ok:true,json:async()=>[{storage_key:yearKey,payload}]};
  });
  values.set(yearKey,'{}');
  let state;
  await api.syncComputoStorage(s=>state=s);
  assert.equal(values.get(yearKey),'{"new":1}');
  assert.equal(state,'error');
 });
}

const periodKey='metro-periods-2026';
const pair=[{storage_key:yearKey,payload:{updated:true}},{storage_key:periodKey,payload:[{id:'p'}]}];
test('quota while applying periods restores the calendar and retains an older backup',async()=>{
 const {values,api}=setup(async()=>({ok:true,json:async()=>pair}),{quota:k=>k===periodKey});
 const backup='computo-sync-backup-v1:'+yearKey;
 values.set(backup,'{"older":true}');
 values.set(yearKey,'{}');values.set(periodKey,'[]');
 const before=new Map(values);
 let state;
 await api.syncComputoStorage(s=>state=s);
 assert.equal(state,'error');
 assert.deepEqual(values,before);
});
test('pending period blocks the entire downloaded calendar pair',async()=>{
 const {values,api}=setup(async()=>{
  values.set(pending,JSON.stringify([periodKey]));
  return {ok:true,json:async()=>pair};
 });
 values.set(yearKey,'{}');values.set(periodKey,'[]');
 await api.syncComputoStorage();
 assert.equal(values.get(yearKey),'{}');
 assert.equal(values.get(periodKey),'[]');
});
test('deletion keeps a distinct recoverable copy beside the prior backup',async()=>{
 const {values,api}=setup(async()=>({ok:true,json:async()=>[{storage_key:yearKey,payload:{__deleted:true}}]}));
 const backup='computo-sync-backup-v1:'+yearKey;
 values.set(backup,'{"older":true}');values.set(yearKey,'{}');
 await api.syncComputoStorage();
 assert.equal(values.has(yearKey),false);
 assert.equal(values.get(backup),'{"older":true}');
 assert.equal(values.get(backup+':1'),'{}');
});
test('late response for a previous session is discarded before local writes',async()=>{
 const {values,api,context}=setup(async()=>{
  context.readSharedSession=()=>({access_token:'other'});
  return {ok:true,json:async()=>pair};
 });
 await api.syncComputoStorage();
 assert.equal(values.size,0);
});

test('queued payroll export cannot follow a session switch',async()=>{
 let release,start;
 const started=new Promise(resolve=>start=resolve),requests=[];
 const {api,context}=setup(async(_,opts)=>{
  requests.push(opts.method);start();await new Promise(resolve=>release=resolve);return {ok:true};
 });
 const first=api.pushPayrollSnapshot(key,'{}');await started;
 const next=api.pushPayrollSnapshot(key,'{"revision":2}');
 context.readSharedSession=()=>({access_token:'other'});
 release();
 await Promise.all([assert.rejects(first,/Session changed/),assert.rejects(next,/Session changed/)]);
 assert.equal(requests.length,1);
});
test('a session switch during authentication blocks uploads and preserves retry markers',async()=>{
 let posts=0;
 const {api,context,values}=setup(async()=>{posts++;return {ok:true};});
 values.set(yearKey,'{}');
 context.authenticatedUserId=async()=>{
  context.readSharedSession=()=>({access_token:'other'});
  return 'synthetic-user';
 };
 await assert.rejects(api.pushStorageKey(yearKey),/Session changed/);
 assert.equal(posts,0);
 assert.deepEqual(JSON.parse(values.get(pending)),[yearKey]);
});
test('a late acknowledgement cannot clear deletion after sign-out',async()=>{
 const {api,context,values}=setup(async()=>{
  context.readSharedSession=()=>null;
  return {ok:true};
 });
 values.set(yearKey,'{}');
 await assert.rejects(api.deleteStorageKeys([yearKey,periodKey]),/Session changed/);
 assert.deepEqual(JSON.parse(values.get('computo-sync-pending-delete-v1')),[yearKey,periodKey]);
});
test('a direct payroll snapshot supersedes an earlier queued delete',async()=>{
 const sent=[];
 const {api,values}=setup(async(_,o)=>{
  if(o.method==='POST')sent.push(JSON.parse(o.body).payload);
  return {ok:true,json:async()=>[]};
 });
 values.set('computo-sync-pending-delete-v1',JSON.stringify([key]));
 assert.equal(await api.pushPayrollSnapshot(key,'{"fresh":true}'),true);
 await api.syncComputoStorage();
 assert.deepEqual(sent,[{fresh:true}]);
});
test('full delete queue preserves all source keys',async()=>{
 const {api,values}=setup(async()=>({ok:true}),{quota:k=>k==='computo-sync-pending-delete-v1'});
 values.set(yearKey,'{}');values.set('metro-periods-2026','[]');
 await assert.rejects(api.deleteStorageKeys([yearKey,'metro-periods-2026']));
 assert.equal(values.get(yearKey),'{}');
});
test('a lone tombstone cannot detach or republish local periods',async()=>{
 const sent=[];
 const {api,values}=setup(async(_,o)=>{
  if(o.method==='POST')sent.push(o.body);
  return {ok:true,json:async()=>[{storage_key:yearKey,payload:{__deleted:true}}]};
 });
 values.set(yearKey,'{}');values.set('metro-periods-2026','[{}]');
 let state;await api.syncComputoStorage(x=>state=x);
 assert.equal(state,'error');assert.equal(values.get(yearKey),'{}');assert.equal(sent.length,0);
});
test('calendar conflict keeps both edits without legacy upsert',async()=>{
 const requests=[];
 const {api,values}=setup(async(url,o)=>{requests.push([url,JSON.parse(o.body)]);return {ok:false,status:409}});
 values.set(yearKey,'{}');values.set(periodKey,'[]');
 api.markStorageKeyPending(periodKey);
 await assert.rejects(api.pushStorageKey(yearKey));
 assert.equal(requests.length,1);
 assert.match(requests[0][0],/rpc\/computo_calendar_commit$/);
 assert.deepEqual(requests[0][1],{p_year:2026,p_plan:{},p_periods:[],p_expected:{plan:null,periods:null}});
 assert.deepEqual(new Set(JSON.parse(values.get(pending))),new Set([yearKey,periodKey]));
});
test('joint deletion carries both downloaded revisions',async()=>{
 const sent=[];
 const {api,values}=setup(async(url,o)=>{
  if(o.method!=='POST')return {ok:true,json:async()=>pair.map((r,i)=>({...r,updated_at:'2026-01-0'+(i+1)+'T00:00:00Z'}))};
  sent.push(JSON.parse(o.body));return {ok:true,json:async()=>({plan:'2026-01-03T00:00:00Z',periods:'2026-01-03T00:00:00Z'})};
 });
 await api.syncComputoStorage();
 await api.deleteStorageKeys([yearKey,periodKey]);
 assert.deepEqual(sent,[{p_year:2026,p_plan:null,p_periods:null,p_expected:{plan:'2026-01-01T00:00:00Z',periods:'2026-01-02T00:00:00Z'}}]);
});
test('a late GET cannot replace an acknowledged revision even for unchanged bytes',async()=>{
 const stamps={plan:'2027-01-02T00:00:00Z',periods:'2027-01-02T00:00:00Z'};
 const {api,values}=setup(async(_,o)=>{
  if(o.method==='POST')return {ok:true,json:async()=>stamps};
  await api.pushStorageKey(yearKey);
  return {ok:true,json:async()=>pair};
 });
 values.set(yearKey,'{}');await api.syncComputoStorage();
 assert.equal(values.get(yearKey),'{}');
 assert.deepEqual(JSON.parse(values.get('computo-pair-rev:2026')),stamps);
});
test('a refused pair keeps its queue but does not prevent an unrelated profile download',async()=>{
 const writes=[];
 const {api,values}=setup(async(url,o)=>{
  if(o.method==='POST'){writes.push(url);return {ok:false,status:403}}
  return {ok:true,json:async()=>[{storage_key:'metro-profile-v2',payload:{fresh:true}}]};
 });
 values.set(yearKey,'{}');values.set(periodKey,'[]');
 values.set(pending,JSON.stringify([yearKey,periodKey]));
 let state;await api.syncComputoStorage(x=>state=x);
 assert.equal(state,'error');
 assert.equal(values.get('metro-profile-v2'),'{"fresh":true}');
 assert.equal(writes.length,1);
 assert.deepEqual(JSON.parse(values.get(pending)),[yearKey,periodKey]);
});
test('corrupt local queue prevents destructive reconciliation',async()=>{
 const {api,values}=setup(async()=>({ok:true,json:async()=>pair}));
 values.set(pending,'[');values.set(yearKey,'{"personal":1}');
 let state;await api.syncComputoStorage(x=>state=x);
 assert.equal(state,'error');assert.equal(values.get(yearKey),'{"personal":1}');
 assert.equal(values.get(pending),'[');
});
