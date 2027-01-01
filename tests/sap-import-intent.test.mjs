import test from "node:test";
import assert from "node:assert/strict";
import {beginSapImportIntent,readSapImportIntent,clearSapImportIntent,SAP_IMPORT_INTENT_KEY,sapImportExtractionReady} from "../lib/sap-import-intent.js";
import {createSapBatch,saveSapBatch,readSapBatch,nextSapBatchYear,completeSapBatchYear} from "../lib/sap-batch-import.js";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const store=()=>{
 const items=new Map();
 return {getItem:k=>items.get(k)??null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};
};
const panel=readFileSync("app/sap-review-panel.tsx","utf8");
const resume=panel.slice(panel.indexOf("  const resumeDirectImport="),panel.indexOf("  useEffect(",panel.indexOf("  const resumeDirectImport=")));
const start=panel.slice(panel.indexOf("  function cancelDirectImport"),panel.indexOf('  function startBatch('));
const finish=panel.slice(panel.indexOf("  function finishBatchYear("),panel.indexOf("  const [notice,",panel.indexOf("  function finishBatchYear(")));
const queued=panel.slice(panel.indexOf("  const launchQueuedYear="),panel.indexOf("  useEffect(",panel.indexOf("  const launchQueuedYear=")));
function screen(storage,{uid="synthetic",year=2026,existing=false,ready=true,stamp="fresh",synced="synced",android=true,hydrated=true,count=1,admin=false,commitOK=true}={}){
 const result={commits:[],launches:0,ticks:0,waiting:false,error:"",navigations:[]};
 const c=vm.createContext({
  uid,year,auth:"owner",calendarExists:existing,currentPlan:{},currentPeriods:[],sapSyncState:synced,
  calendarReady:hydrated,busy:false,changing:false,directImport:false,adminPilot:admin,
  saved:ready?{key:uid+":"+year,doc:{ano:year,extraido:stamp,anuales:{},valoraciones:{}},sha256:"hash"}:null,
  annualReady:ready,canExtract:android,importInFlight:{current:false},launchInFlight:{current:false},document:{hidden:false},
  localStorage:storage,sessionStorage:store(),batchNavigationKey:"computo-sap-batch-next-v1:"+uid,currentExercise:2027,
  onNavigateYear:()=>{},navigateBatch:next=>result.navigations.push(next),setBatch:()=>{},readSapBatch,nextSapBatchYear,completeSapBatchYear,saveSapBatch,
  beginSapImportIntent,readSapImportIntent,clearSapImportIntent,sapImportExtractionReady,
  useEffectEvent:fn=>fn,setSwapError:v=>result.error=v,setDirectImport:v=>result.waiting=v,
  setImportTick:fn=>result.ticks=fn(result.ticks),setSapSyncRetry:()=>{},setSapSyncState:()=>{},setWelcomeMode:()=>{},setNotice:()=>{},
  resolveSapReviewDays:()=>({dates:Array.from({length:count},(_,n)=>String(n))}),
  buildSapCalendarProposal:doc=>({year:doc.ano,yearPlan:{},periods:[]}),autumnShift:undefined,
  commitChange:async value=>{result.commits.push(value);return commitOK;},
  launchSap:async()=>{result.launches++;return true;}
 });
 vm.runInContext(ts.transpileModule(resume+start+finish+queued+"\nglobalThis.resume=resumeDirectImport;globalThis.launchQueued=launchQueuedYear;",{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);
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
test("existing-year update resumes once with a fresh extraction and only a safe subset, including non-admins",async()=>{
 const storage=store(),old="2026-12-30T00:00:00Z",fresh="2026-12-31T00:00:00Z";
 const first=screen(storage,{existing:true,stamp:old});
 await first.c.importCalendar();assert.equal(first.result.launches,1);
 assert.equal(readSapImportIntent(storage,"synthetic",2026).mode,"update");
 await first.c.resume();assert.equal(first.result.commits.length,0);
 const earlier=screen(storage,{existing:true,stamp:"2026-12-29T00:00:00Z"});
 await earlier.c.resume();assert.equal(earlier.result.commits.length,0);
 const loading=screen(storage,{existing:false,stamp:fresh,hydrated:false});
 await loading.c.resume();assert.equal(loading.result.commits.length,0);
 assert.notEqual(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
 const returned=screen(storage,{existing:true,stamp:fresh,admin:false,count:3});
 await returned.c.resume();await returned.c.resume();
 assert.equal(returned.result.commits.length,1);
 assert.equal(returned.result.commits[0].resolvedCount,3);
 assert.equal(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
});
test("no safe changes means no write; an update cannot create a missing calendar",async()=>{
 const storage=store(),stamp="2026-12-31T00:00:00Z";
 beginSapImportIntent(storage,"synthetic",2026,"",Date.now(),"update");
 const noChanges=screen(storage,{existing:true,stamp,count:0});
 await noChanges.c.resume();assert.equal(noChanges.result.commits.length,0);
 assert.equal(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
 beginSapImportIntent(storage,"synthetic",2026,"",Date.now(),"update");
 const deleted=screen(storage,{existing:false,stamp});
 await deleted.c.resume();assert.equal(deleted.result.commits.length,0);
 assert.notEqual(deleted.result.error,"");
});
test("passive contrast, canceled update and wrong-account update cannot write",async()=>{
 const storage=store(),stamp="2026-12-31T00:00:00Z";
 const passive=screen(storage,{existing:true,stamp});
 await passive.c.resume();assert.equal(passive.result.commits.length,0);
 beginSapImportIntent(storage,"synthetic",2026,"",Date.now(),"update");
 const other=screen(storage,{existing:true,stamp,uid:"other"});
 await other.c.resume();assert.equal(other.result.commits.length,0);
 passive.c.cancelDirectImport();await passive.c.resume();assert.equal(passive.result.commits.length,0);
});
test("device without bridge uses explicitly requested synced private data only",async()=>{
 const storage=store(),stamp="2026-12-31T00:00:00Z";
 const first=screen(storage,{existing:true,android:false,stamp});
 await first.c.importCalendar();assert.equal(first.result.launches,1);
 const pending=screen(storage,{existing:true,android:false,stamp,synced:"checking"});
 await pending.c.resume();assert.equal(pending.result.commits.length,0);
 const synced=screen(storage,{existing:true,android:false,stamp});
 await synced.c.resume();assert.equal(synced.result.commits.length,1);
});
test("malformed intent metadata fails closed",()=>{
 const storage=store();
 for(const value of ["{",null,{uid:"synthetic",year:2026,after:[],started:Date.now()},
 {uid:"synthetic",year:2026,after:"",started:Date.now()+60000}]){
  storage.setItem(SAP_IMPORT_INTENT_KEY,typeof value==="string"?value:JSON.stringify(value));
  assert.equal(readSapImportIntent(storage,"synthetic",2026),null);
 }
});

test("batch only advances after a fresh extraction and successful save",async()=>{
 const storage=store(),old="2027-01-01T18:00:00.000Z",fresh="2027-01-01T18:01:00.000Z";
 saveSapBatch(storage,"synthetic",createSapBatch([2026,2027],2027));
 beginSapImportIntent(storage,"synthetic",2026,old,Date.now(),"create",true);
 const stale=screen(storage,{stamp:old});await stale.c.resume();
 assert.equal(stale.result.commits.length,0);
 assert.equal(nextSapBatchYear(readSapBatch(storage,"synthetic",2027)),2026);
 const failed=screen(storage,{stamp:fresh,commitOK:false});await failed.c.resume();
 assert.equal(failed.result.commits.length,1);
 assert.equal(nextSapBatchYear(readSapBatch(storage,"synthetic",2027)),2026);
 assert.deepEqual(failed.result.navigations,[]);
 beginSapImportIntent(storage,"synthetic",2026,old,Date.now(),"create",true);
 const saved=screen(storage,{stamp:fresh});await saved.c.resume();await saved.c.resume();
 assert.equal(saved.result.commits.length,1);
 assert.equal(nextSapBatchYear(readSapBatch(storage,"synthetic",2027)),2027);
 assert.deepEqual(saved.result.navigations,[2027]);
});
test("batch intent cannot write after its checkpoint is canceled or points to another year",async()=>{
 const storage=store(),stamp="2027-01-01T18:01:00.000Z";
 for(const selection of [null,[2027]]){
  if(selection)saveSapBatch(storage,"synthetic",createSapBatch(selection,2027));
  beginSapImportIntent(storage,"synthetic",2026,"",Date.now(),"create",true);
  const {c,result}=screen(storage,{stamp});await c.resume();
  assert.equal(result.commits.length,0);
  assert.equal(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
 }
});
test("batch contrast with no safe changes finishes without a write",async()=>{
 const storage=store(),stamp="2027-01-01T18:01:00.000Z";
 saveSapBatch(storage,"synthetic",createSapBatch([2026,2027],2027));
 beginSapImportIntent(storage,"synthetic",2026,"",Date.now(),"update",true);
 const {c,result}=screen(storage,{stamp,existing:true,count:0});await c.resume();
 assert.equal(result.commits.length,0);
 assert.deepEqual(result.navigations,[2027]);
 assert.equal(nextSapBatchYear(readSapBatch(storage,"synthetic",2027)),2027);
});


test("a hidden tab retains its queued year and resumes exactly once on becoming visible",async()=>{
 const storage=store();
 saveSapBatch(storage,"synthetic",createSapBatch([2026,2027],2027));
 const {c,result}=screen(storage,{ready:false});
 const marker=c.batchNavigationKey;
 c.sessionStorage.setItem(marker,"2026");
 c.document.hidden=true;
 c.launchQueued();await Promise.resolve();
 assert.equal(result.launches,0);assert.equal(c.sessionStorage.getItem(marker),"2026");
 assert.equal(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
 c.document.hidden=false;
 c.launchQueued();c.launchQueued();await Promise.resolve();
 assert.equal(result.launches,1);assert.equal(c.sessionStorage.getItem(marker),null);
 assert.equal(readSapImportIntent(storage,"synthetic",2026).batch,true);
});
test("a queue cannot launch from a hidden tab, wrong year or while another launch is in flight",async()=>{
 const storage=store();saveSapBatch(storage,"synthetic",createSapBatch([2026,2027],2027));
 const {c,result}=screen(storage,{ready:false});
 c.document.hidden=true;await c.importCalendar(true);
 assert.equal(result.launches,0);
 assert.equal(c.sessionStorage.getItem(c.batchNavigationKey),"2026");
 c.document.hidden=false;c.launchInFlight.current=true;c.launchQueued();
 assert.equal(result.launches,0);assert.equal(c.sessionStorage.getItem(c.batchNavigationKey),"2026");
 c.launchInFlight.current=false;
 saveSapBatch(storage,"synthetic",createSapBatch([2027],2027));c.launchQueued();
 assert.equal(result.launches,0);
 assert.equal(storage.getItem(SAP_IMPORT_INTENT_KEY),null);
});
