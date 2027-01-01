import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const panel=readFileSync("app/sap-review-panel.tsx","utf8");
const source=panel.slice(panel.indexOf("async function commitChange"),panel.indexOf("async function recordReview"));
async function execute(ok,{automatic=false,existing=false,pending=false,flushDelete=false,concurrent=false,selective=false,stale=false,admin=true,postCommitFailure=false}={}){
 const target={plan:{"1":{days:[]}},periods:[]};
 const storage=new Map();
 let applied=null,error="",draft=true,closed=false,scrolled=false,scrollTarget="",calls=0,body=null;
 if(pending)storage.set("computo-sync-pending-delete-v1",JSON.stringify(["metro-year-2026"]));
 const c=vm.createContext({
  confirm:automatic?null:{key:"",before:JSON.stringify({plan:{},periods:[]}),stamp:"fresh"},
  calendarExists:existing,
  changing:false,uid:"synthetic",year:2026,currentPlan:{},currentPeriods:[],
  proposalReady:!stale,adminPilot:admin,proposalContext:"context",
  resolveSapReviewDays:()=>({plan:target.plan,periods:target.periods,dates:["2026-01-01"]}),
  calendarProposal:automatic?null:{year:2026,yearPlan:target.plan,periods:[]},
  saved:{doc:{ano:2026,extraido:stale?"newer":"fresh"},sha256:"hash"},
  calendarProposalSource:automatic?null:{extraido:"fresh",sha256:"hash"},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  reviewSession:async()=>({access_token:"test"}),reviewHeaders:()=>({}),syncComputoStorage:async()=>{if(flushDelete)storage.delete("computo-sync-pending-delete-v1");if(concurrent)storage.set("metro-year-2026",JSON.stringify({changed:true}));},
  sameJson:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
  cacheCommittedSapCalendar:async(year,uid,token,prior,target)=>{if(postCommitFailure)throw Error("cache conflict");storage.set("metro-year-"+year,JSON.stringify(target.plan));storage.set("metro-periods-"+year,JSON.stringify(target.periods));},
  SUPABASE_URL:"https://example.invalid",AbortSignal,
  fetch:async(_url,opts)=>{calls++;body=JSON.parse(opts.body);return {ok,json:async()=>target};},
  setChanging:()=>{},setConfirm:()=>{},setSwapError:v=>error=v,
  setCalendarProposal:v=>draft=v!==null,setCalendarProposalSource:()=>{},setNotice:()=>{},
  onImported:v=>applied=v,requestAnimationFrame:fn=>fn(),
  document:{getElementById:id=>({set open(v){if(id==="sap-pilot")closed=!v;},scrollIntoView:()=>{scrolled=true;scrollTarget=id;}})},
  sessionStorage:{setItem:()=>assert.fail("should update the live calendar")},
  window:{location:{reload:()=>assert.fail("should update the live calendar")}}
 });
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);
 await c.commitChange(automatic||selective?{proposal:{year:2026,yearPlan:target.plan,periods:[]},
 source:{year:2026,extraido:"fresh",sha256:"hash"},before:JSON.stringify({plan:{},periods:[]}),...(selective?{resolvedCount:1}:{})}:undefined);
 return {applied,error,draft,closed,scrolled,storage,target,calls,body,scrollTarget};
}
test("a confirmed import applies the server result and opens the live calendar",async()=>{
 const r=await execute(true);
 assert.deepEqual(r.applied,r.target);
 assert.equal(JSON.parse(r.storage.get("metro-year-2026"))["1"].days.length,0);
 assert.equal(r.draft,false);assert.equal(r.closed,true);assert.equal(r.scrolled,true);
 assert.equal(r.error,"");
});
test("a failed server import preserves the draft and never reports completion",async()=>{
 const r=await execute(false);
 assert.equal(r.applied,null);assert.equal(r.draft,true);assert.equal(r.storage.size,0);
 assert.notEqual(r.error,"");assert.equal(r.scrolled,false);
});

test("an explicit empty-year import saves without a confirmation dialog or stale proposal state",async()=>{
 const r=await execute(true,{automatic:true});
 assert.deepEqual(r.applied,r.target);assert.equal(r.calls,1);assert.equal(r.scrolled,true);
});
test("automatic import refuses an existing calendar",async()=>{
 await assert.rejects(execute(true,{automatic:true,existing:true}),/calendar exists/);
});
test("automatic import waits for the previous empty-year deletion to finish syncing",async()=>{
 const r=await execute(true,{automatic:true,pending:true});
 assert.equal(r.calls,0);assert.equal(r.applied,null);assert.notEqual(r.error,"");
});

test("automatic import flushes a completed year deletion before saving",async()=>{
 const r=await execute(true,{automatic:true,pending:true,flushDelete:true});
 assert.equal(r.calls,1);assert.deepEqual(r.applied,r.target);
});
test("a calendar changed during synchronization prevents automatic replacement",async()=>{
 const r=await execute(true,{automatic:true,concurrent:true});
 assert.equal(r.calls,0);assert.equal(r.applied,null);
 assert.equal(JSON.parse(r.storage.get("metro-year-2026")).changed,true);
});

test("authorized automatic selective update works for non-admins and keeps the contrast open",async()=>{
 const r=await execute(true,{existing:true,selective:true,admin:false});
 assert.equal(r.calls,1);assert.deepEqual(r.body.p_next,r.target);
 assert.deepEqual(r.applied,r.target);assert.equal(r.draft,true);assert.equal(r.closed,false);assert.equal(r.scrolled,true);assert.equal(r.scrollTarget,"sap-pilot");assert.equal(r.error,"");
});
test("selective update refuses stale proposals, concurrent changes and pending writes",async()=>{
 for(const condition of [{stale:true},{concurrent:true},{pending:true}]){
   const r=await execute(true,{existing:true,selective:true,...condition});
   assert.equal(r.calls,0);assert.equal(r.applied,null);
 }
});

test("selective update cannot create a missing calendar",async()=>{
 await assert.rejects(execute(true,{existing:false,selective:true}),/invalid selective update/);
});

test("postcommit cache failure does not repeat the RPC or report the year complete",async()=>{
 const r=await execute(true,{automatic:true,postCommitFailure:true});
 assert.equal(r.calls,1);assert.equal(r.applied,null);assert.match(r.error,/Canvi desat al compte/);
});
