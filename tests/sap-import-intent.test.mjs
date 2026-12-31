import test from "node:test";
import assert from "node:assert/strict";
import {beginSapImportIntent,readSapImportIntent,clearSapImportIntent,SAP_IMPORT_INTENT_KEY} from "../lib/sap-import-intent.js";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const store=()=>{
 const items=new Map();
 return {getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};
};
const panel=readFileSync("app/sap-review-panel.tsx","utf8");
const resume=panel.slice(panel.indexOf("  const resumeDirectImport="),panel.indexOf("  useEffect(",panel.indexOf("  const resumeDirectImport=")));
const start=panel.slice(panel.indexOf("  function cancelDirectImport"),panel.indexOf('  const [welcomeMode,'));
function screen(storage,{uid="synthetic",year=2026,existing=false,ready=true,stamp="fresh",synced="synced",android=true}={}){
 const result={commits:[],launches:0,ticks:0,waiting:false,error:""};
 const c=vm.createContext({
  uid,year,auth:"owner",adminPilot:false,calendarExists:existing,currentPlan:{},currentPeriods:[],sapSyncState:synced,
  saved:ready?{doc:{ano:year,extraido:stamp,anuales:{},valoraciones:{}},sha256:"hash"}:null,
  annualReady:ready,canExtract:android,importInFlight:{current:false},
  localStorage:storage,beginSapImportIntent,readSapImportIntent,clearSapImportIntent,
  useEffectEvent:fn=>fn,setSwapError:v=>result.error=v,setDirectImport:v=>result.waiting=v,
  setImportTick:fn=>result.ticks=fn(result.ticks),setSapSyncRetry:()=>{},
  buildSapCalendarProposal:doc=>({year:doc.ano,yearPlan:{},periods:[]}),autumnShift:undefined,
  commitChange:async value=>result.commits.push(value),
  launchSap:async()=>{result.launches++;return true;}
 });
 vm.runInContext(ts.transpileModule(resume+start+"\nglobalThis.resume=resumeDirectImport;",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);
 return {c,result};
}
test("loading SAP data without a user action never imports",async()=>{
 const {c,result}=screen(store());await c.resume();assert.equal(result.commits.length,0);
});
test("one empty-year click uses available data without a second confirmation or launching SAP again",async()=>{
 const {c,result}=screen(store());await c.importCalendar();await c.resume();await c.resume();
 assert.equal(result.commits.length,1);assert.equal(result.launches,0);assert.equal(result.waiting,false);
});
test("Android import resumes in another tab only after fresh data arrives",async()=>{
 const storage=store(),first=screen(storage,{ready:false});
 await first.c.importCalendar();assert.equal(first.result.launches,1);
 const returned=screen(storage);await returned.c.resume();await returned.c.resume();
 assert.equal(returned.result.commits.length,1);assert.equal(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
});
test("waiting for Android never consumes the extraction that predates the request",async()=>{
 const storage=store();beginSapImportIntent(storage,"synthetic",2026,"old");
 const stale=screen(storage,{stamp:"old"});await stale.c.resume();
 assert.equal(stale.result.commits.length,0);assert.notEqual(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
 const fresh=screen(storage);await fresh.c.resume();assert.equal(fresh.result.commits.length,1);
});
test("another year, another account, expired requests and unsynchronized data cannot resume",async()=>{
 const storage=store();beginSapImportIntent(storage,"synthetic",2026);
 for(const options of [{uid:"another"},{year:2027},{synced:"checking"},{synced:"error"}]){
  const {c,result}=screen(storage,options);await c.resume();assert.equal(result.commits.length,0);
 }
 beginSapImportIntent(storage,"synthetic",2026,"",Date.now()-21*60*1000);
 const {c,result}=screen(storage);await c.resume();assert.equal(result.commits.length,0);
});
test("a calendar created while waiting is preserved; cancellation prevents later automatic import",async()=>{
 const storage=store();beginSapImportIntent(storage,"synthetic",2026);
 const existing=screen(storage,{existing:true});await existing.c.resume();
 assert.equal(existing.result.commits.length,0);assert.notEqual(existing.result.error,"");
 const canceled=screen(storage,{ready:false});await canceled.c.importCalendar();canceled.c.cancelDirectImport();
 const returned=screen(storage);await returned.c.resume();assert.equal(returned.result.commits.length,0);
});
test("existing-year update never registers permission to replace",async()=>{
 const storage=store(),{c,result}=screen(storage,{existing:true});
 await c.importCalendar();assert.equal(result.launches,1);assert.equal(readSapImportIntent(storage,"synthetic",2026),null);
});
test("malformed intent metadata fails closed",()=>{
 const storage=store();
 for(const value of ["{",null,{uid:"synthetic",year:2026,after:[],started:Date.now()},
 {uid:"synthetic",year:2026,after:"",started:Date.now()+60000}]){
  storage.setItem(SAP_IMPORT_INTENT_KEY,typeof value==="string"?value:JSON.stringify(value));
  assert.equal(readSapImportIntent(storage,"synthetic",2026),null);
 }
});
