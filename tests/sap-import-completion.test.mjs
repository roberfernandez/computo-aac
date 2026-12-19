import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const panel=readFileSync("app/sap-review-panel.tsx","utf8");
const source=panel.slice(panel.indexOf("async function commitChange"),panel.indexOf("async function recordReview"));
async function execute(ok){
 const target={plan:{"1":{days:[]}},periods:[]};
 const storage=new Map();
 let applied=null,error="",draft=true,closed=false,scrolled=false;
 const c=vm.createContext({
  confirm:{key:"",before:JSON.stringify({plan:{},periods:[]}),stamp:"fresh"},
  changing:false,uid:"synthetic",year:2026,currentPlan:{},currentPeriods:[],
  calendarProposal:{year:2026,yearPlan:target.plan,periods:[]},
  saved:{doc:{ano:2026,extraido:"fresh"},sha256:"hash"},
  calendarProposalSource:{extraido:"fresh",sha256:"hash"},
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  reviewSession:async()=>({access_token:"test"}),reviewHeaders:()=>({}),
  sameJson:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
  SUPABASE_URL:"https://example.invalid",AbortSignal,
  fetch:async()=>({ok,json:async()=>target}),
  setChanging:()=>{},setConfirm:()=>{},setSwapError:v=>error=v,
  setCalendarProposal:()=>draft=false,setCalendarProposalSource:()=>{},setNotice:()=>{},
  onImported:v=>applied=v,requestAnimationFrame:fn=>fn(),
  document:{getElementById:id=>id==="sap-pilot"?{set open(v){closed=!v;}}:{scrollIntoView:()=>scrolled=true}},
  sessionStorage:{setItem:()=>assert.fail("should update the live calendar")},
  window:{location:{reload:()=>assert.fail("should update the live calendar")}}
 });
 vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);
 await c.commitChange();
 return {applied,error,draft,closed,scrolled,storage,target};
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
