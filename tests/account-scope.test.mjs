import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const code=ts.transpileModule(readFileSync('app/tmb-session.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
test('storage is pinned to verified owner and excludes legacy and other queues',async()=>{
 const data=new Map([['metro-year-2021','legacy']]);
 const localStorage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const tab=()=>{const exports={};vm.runInNewContext(code,{exports,localStorage,fetch:async()=>({ok:true,json:async()=>({id:who})})});return exports};
 let who='A';
 const a=tab(),b=tab(),login=()=>data.set(a.SESSION_KEY,JSON.stringify({access_token:who,expires_at:4e9}));
 login();await a.openAccount();
 const keys=['metro-year-2021','metro-profile-v2','computo-sync-pending-delete-v1','metro-payroll-facts-v1-2021'];
 for(const key of keys){assert.equal(a.accountStorage.getItem(key),null);a.accountStorage.setItem(key,'A')}
 who='B';login();await b.openAccount();
 assert.equal(b.accountStorage.length,0);
 for(const key of keys){assert.throws(()=>a.accountStorage.getItem(key));assert.equal(b.accountStorage.getItem(key),null)}
 assert.equal(a.readSharedSession(),null);
 assert.equal(data.get(keys[0]),'legacy');
 data.delete(a.SESSION_KEY);assert.throws(()=>b.accountStorage.setItem(keys[0],'B'));
});

test('real session and sync modules never retry A data or legacy tombstones as B',async()=>{
 const syncCode=ts.transpileModule(readFileSync('app/computo-sync.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const personal='metro-profile-v2',queue='computo-sync-pending-delete-v1';
 const data=new Map([[personal,'{"name":"legacy"}'],[queue,JSON.stringify(['metro-year-2026'])]]);
 const localStorage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const posts=[];
 async function open(who){
  const fetch=async(url,o)=>{
   assert.equal(o.headers.Authorization,'Bearer '+who);
   if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:who})};
   if(o.method==='POST'){posts.push(who);return {ok:false,status:503}}
   return {ok:true,json:async()=>[]};
  };
  const auth={},sync={};
  vm.runInNewContext(code,{exports:auth,localStorage,fetch});
  data.set(auth.SESSION_KEY,JSON.stringify({access_token:who,expires_at:4e9}));
  await auth.openAccount();
  vm.runInNewContext(syncCode,{exports:sync,require:()=>auth,navigator:{onLine:true},fetch});
  return {auth,sync};
 }
 const a=await open('A');
 a.auth.accountStorage.setItem(personal,'{"name":"A"}');
 await assert.rejects(a.sync.pushStorageKey(personal),/503/);
 a.auth.accountStorage.setItem(queue,JSON.stringify(['metro-year-2026','metro-periods-2026']));
 const b=await open('B');
 let state;
 await b.sync.syncComputoStorage(x=>state=x);
 assert.equal(state,'synced');
 assert.equal(b.auth.accountStorage.getItem(personal),null);
 assert.deepEqual(posts,['A']);
 assert.equal(data.get(personal),'{"name":"legacy"}');
});

test('two guest tabs cannot overwrite one calendar and a resumed old tab stays locked',async()=>{
 const data=new Map([['metro-year-2021','legacy']]);
 const localStorage={get length(){return data.size},key:i=>[...data.keys()][i],getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 let held=false;
 const locks={async request(name,opts,fn){
   assert.equal(opts.ifAvailable,true);
   if(held)return fn(null);
   held=true;
   try{await fn({name})}finally{held=false}
 }};
 const tab=()=>{const exports={};vm.runInNewContext(code,{exports,localStorage,navigator:{locks}});return exports};
 const a=tab(),b=tab();
 await a.openExclusive();
 assert.equal(a.hasLegacyStorage(),true);
 await assert.rejects(b.openExclusive(),/busy/);
 a.accountStorage.setItem('metro-year-2021','fresh');
 a.closeExclusive();
 await new Promise(resolve=>setImmediate(resolve));
 await b.openExclusive();
 assert.equal(b.accountStorage.getItem('metro-year-2021'),'fresh');
 assert.throws(()=>a.accountStorage.setItem('metro-year-2021','stale'));
 assert.equal(data.get('metro-year-2021'),'legacy');
 b.closeExclusive();
});
