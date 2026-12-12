import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
const key='metro-payroll-facts-v1-2026';
function setup(request){
 const values=new Map(),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k),get length(){return values.size;},key:i=>[...values.keys()][i]??null};
 const context=vm.createContext({exports:{},localStorage:storage,navigator:{onLine:true},readSharedSession:()=>({access_token:'synthetic'}),authenticatedUserId:async()=> 'synthetic-user',SUPABASE_URL:'https://example.invalid',SUPABASE_PUBLIC_KEY:'synthetic',fetch:request});
 const source=readFileSync(new URL('../app/computo-sync.ts',import.meta.url),'utf8').replace(/^import .*?;\s*/,'');
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,context);
 return {values,api:context.exports};
}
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

