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
