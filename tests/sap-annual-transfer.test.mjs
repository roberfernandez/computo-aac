import assert from "node:assert/strict";
import test from "node:test";
import {buildSapCalendarProposal,compareCalendarDays} from "../lib/sap-calendar-import.js";

const DAY=86400000;
const odataDate=(date)=>"/Date("+Date.parse(date+"T00:00:00Z")+")/";
const activityDate=(date)=>date.slice(8,10)+"."+date.slice(5,7)+"."+date.slice(0,4);
function makeDocument(year=2026){
  const days=Array.from({length:new Date(Date.UTC(year,1,29)).getUTCMonth()===1?366:365},(_,i)=>{
    const date=new Date(Date.UTC(year,0,1)+i*DAY).toISOString().slice(0,10);
    return {Date:odataDate(date),DayType:"0",Teorico:"18:46 a 24:50",Phtd:"AGCG",Type:"Type10"};
  });
  return {ano:year,origen:"fixture sintético",extraido:year+"-11-12T10:00:00Z",
    anuales:{calendario:days,actividades:[],contingentes:[],leyenda:[{Awart:"FM14",Atext:"VACACIONES",Colorfu:"Type10",Type:"Type04"}]},
    valoraciones:{}};
}
import {privateAnnualSnapshot,restoreAnnualSnapshot} from "../lib/sap-calendar-import.js";
test("opt-in transfer preserves shifts, omits private fields and rejects mismatched copies",()=>{
 const doc=makeDocument(2028);
 doc.anuales.actividades.push({Campo1:"01.01.2028",Campo2:"19:00",Campo3:"25:30",Campo4:"Trabajo",note:"PRIVATE"});
 doc.anuales.calendario[0].extra="PRIVATE";
 doc.anuales.leyenda[0].Atext="PRIVATE";
 const copy=privateAnnualSnapshot(doc);
 assert.ok(!JSON.stringify(copy).includes("PRIVATE"));
 const restored=restoreAnnualSnapshot(copy,doc);
 assert.deepEqual(buildSapCalendarProposal({...doc,anuales:restored}).yearPlan,buildSapCalendarProposal(doc).yearPlan);
 assert.equal(restoreAnnualSnapshot(copy,{...doc,ano:2029}),null);
 assert.equal(restoreAnnualSnapshot({...copy,stamp:0},doc),null);
 copy.rows[0][3][0][2]="PRIVATE";
 assert.throws(()=>restoreAnnualSnapshot(copy,doc));
});
test("unknown labels stay pending without transferring their text",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[{Campo1:"02.02.2026",Campo4:"PRIVATE"}];
 const copy=privateAnnualSnapshot(doc);
 assert.ok(!JSON.stringify(copy).includes("PRIVATE"));
 const restored=restoreAnnualSnapshot(copy,doc);
 assert.equal(restored.actividades[0].Campo4,"?");
 assert.ok(buildSapCalendarProposal({...doc,anuales:restored}).provenance.find(x=>x.date==="2026-02-02").reviewFlags.length);
});
