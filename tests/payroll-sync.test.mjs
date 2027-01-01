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
 return {values,api:context.exports};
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

test('SAP postcommit cache tolerates concurrent identical cloud download and object key ordering',async()=>{
 const {values,api}=setup(async()=>assert.fail("no network needed"));
 const target={plan:{1:{days:[{day:1,status:"AGCG"}]}},periods:[]};
 values.set("metro-year-2023",JSON.stringify({1:{days:[{status:"AGCG",day:1}]}}));
 await api.cacheCommittedSapCalendar(2023,"synthetic-user","synthetic",[null,null],target);
 assert.deepEqual(JSON.parse(values.get("metro-year-2023")),target.plan);
 assert.equal(values.get("metro-periods-2023"),"[]");
 assert.equal(values.has("computo-sync-pending-v1"),false);
});

test('SAP postcommit cache recovers quota across eight sequential years without losing calendars or pending edits',async()=>{
 const payload={derived:true},requests=[];
 const {values,api}=setup(async(url,opts)=>{requests.push({url,opts});return {ok:true,json:async()=>Array.from({length:8},(_,i)=>({storage_key:"metro-payroll-facts-v1-"+(2020+i),payload}))};},
 {quota:(k,v,m)=>/^metro-year-202[1-7]$/.test(k)&&m.has("metro-payroll-facts-v1-"+(Number(k.slice(-4))-1))});
 values.set("metro-calendar-backup-2020-original","{\"saved\":true}");
 values.set("metro-payroll-facts-v1-2019","{\"pending\":true}");
 values.set("computo-sync-pending-v1",'["metro-payroll-facts-v1-2019"]');
 for(let y=2020;y<=2027;y++){
   const target={plan:{1:{days:[{day:1,year:y}]}},periods:[{id:"p"+y}]};
   await api.cacheCommittedSapCalendar(y,"synthetic-user","synthetic",[null,null],target);
   assert.deepEqual(JSON.parse(values.get("metro-year-"+y)),target.plan);
   assert.deepEqual(JSON.parse(values.get("metro-periods-"+y)),target.periods);
   values.set("metro-payroll-facts-v1-"+y,JSON.stringify(payload));
 }
 assert.equal(requests.length,7);
 assert.ok(requests.every(r=>r.opts.cache==="no-store"&&r.url.includes("user_id=eq.synthetic-user")));
 for(let y=2020;y<=2027;y++)assert.ok(values.has("metro-year-"+y)&&values.has("metro-periods-"+y));
 assert.equal(values.get("metro-calendar-backup-2020-original"),'{"saved":true}');
 assert.equal(values.get("metro-payroll-facts-v1-2019"),'{"pending":true}');
 assert.equal(values.get("computo-sync-pending-v1"),'["metro-payroll-facts-v1-2019"]');
});

test('SAP postcommit cache preserves conflicting local changes and pending deletion',async()=>{
 for(const mode of ["divergent","pending","delete","changed-during-recovery","no-space"]){
   let values;const payload={derived:true},target={plan:{saved:true},periods:[{id:"p"}]};
   const setupResult=setup(async()=>{if(mode==="changed-during-recovery")values.set("metro-year-2023",'{"edited":true}');return {ok:true,json:async()=>[{storage_key:key,payload}]};},
     {quota:k=>k==="metro-year-2023"&&["changed-during-recovery","no-space"].includes(mode)});
   values=setupResult.values;
   values.set(key,JSON.stringify(payload));values.set("metro-year-2026","{}");
   if(mode==="divergent")values.set("metro-year-2023",'{"edited":true}');
   if(mode==="pending")values.set("computo-sync-pending-v1",'["metro-year-2023"]');
   if(mode==="delete")values.set("computo-sync-pending-delete-v1",'["metro-periods-2023"]');
   if(mode==="no-space")values.set(key,'{"different":true}');
   await assert.rejects(setupResult.api.cacheCommittedSapCalendar(2023,"synthetic-user","synthetic",[null,null],target));
   assert.equal(values.has("metro-periods-2023"),false,mode);
   assert.equal(values.get("metro-year-2023"),["divergent","changed-during-recovery"].includes(mode)?'{"edited":true}':undefined,mode);
   assert.ok(values.has(key),mode);
 }
});
