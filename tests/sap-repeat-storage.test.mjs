import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {sapChangeCount} from '../lib/sap-comparison.js';
const panel=readFileSync('app/sap-review-panel.tsx','utf8');
const source=panel.slice(panel.indexOf('async function replaceSaved'),panel.indexOf('type CloudSapRecord'));
function setup(){
 const records=new Map();
 const openPrivateDb=async()=>({close(){},transaction(){
  const tx={objectStore:()=>({get(key){const request={};queueMicrotask(()=>{request.result=records.get(key);request.onsuccess();if(!tx.aborted)queueMicrotask(()=>tx.oncomplete());});return request;},put(record){records.set(record.key,record);}}),abort(){tx.aborted=true;queueMicrotask(()=>tx.onabort());}};return tx;
 }});
 const context=vm.createContext({openPrivateDb,sapChangeCount,STORE:'exports'});
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,context);
 return {context,records};
}
const doc=(stamp='2026-12-24T10:00:00Z')=>({ano:2026,extraido:stamp,valoraciones:{'2026-10':[{Date:'2026-10-01',LongText:'Synthetic',Number:'1'}],'2026-12':[]}});
test('reimport replaces one annual snapshot, preserves row count and reports zero changes',async()=>{
 const {context,records}=setup();
 await context.replaceSaved('user-a',doc());
 const repeated=await context.replaceSaved('user-a',doc('2026-12-24T11:00:00Z'));
 assert.equal(records.size,1);assert.equal(repeated.cambios,0);
 assert.equal(repeated.record.doc.valoraciones['2026-10'].length,1);
 assert.equal(repeated.record.doc.valoraciones['2026-12'].length,0);
 assert.equal(repeated.record.history.length,2); // extraction audit history is intentional
});
test('separate users retain separate snapshots and older data cannot replace the active copy',async()=>{
 const {context,records}=setup();
 await context.replaceSaved('user-a',doc());
 const other=doc();other.valoraciones['2026-10'][0].Number='2';
 await context.replaceSaved('user-b',other);
 assert.equal(records.size,2);
 assert.equal(records.get('user-a:2026').doc.valoraciones['2026-10'][0].Number,'1');
 await assert.rejects(context.replaceSaved('user-a',doc('2026-12-23T10:00:00Z')),/anterior/);
 assert.equal(records.get('user-a:2026').doc.extraido,doc().extraido);
});
