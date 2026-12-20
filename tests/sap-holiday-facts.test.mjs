import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import ts from "typescript";
import {readFileSync} from "node:fs";
import {calendarContext} from "./helpers/calendar-context.mjs";
import {buildSapCalendarProposal} from "../lib/sap-calendar-import.js";
import {compareSapToComputo} from "../lib/sap-comparison.js";
const c=await calendarContext();
const source=readFileSync("app/page.tsx","utf8");
const ast=ts.createSourceFile("page.tsx",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const home=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==="Home");
const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)&&n.pos<home.pos).map(n=>n.getText(ast)).join("\n");
vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText+
 "\nglobalThis.profile={...DEFAULT_PROFILE,turn:'T8',contract:'85.81',fiestaLetter:'M'};",c);
const odata=date=>"/Date("+Date.parse(date+"T00:00:00Z")+")/";
test("imported daily holiday modes reach the facts consumed by the SAP comparison",()=>{
 const calendar=Array.from({length:365},(_,i)=>{
  const date=new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10);
  return {Date:odata(date),Phtd:"AGCG",Teorico:"18:46 a 24:50"};
 });
 const dates=["2026-02-02","2026-02-04"],labels=["Plus Festivo Oficial","P.Festivo Oficial E"];
 const doc={ano:2026,extraido:"2026-12-01T10:00:00Z",anuales:{
  calendario:calendar,actividades:dates.map(date=>({Campo1:date.slice(8)+"."+date.slice(5,7)+"."+date.slice(0,4),
   Campo2:"18:46",Campo3:"24:50",Campo4:"Trabajo"})),contingentes:[],leyenda:[]},
  valoraciones:{"2026-02":dates.map((date,i)=>({Date:odata(date),LongText:labels[i],Number:"1"}))}};
 const p=buildSapCalendarProposal(doc);
 const facts=c.payrollFactsFor(p.yearPlan,2026,c.profile);
 const days=facts.months[2].days;
 assert.equal(days.find(d=>d.date===dates[0]).activity.officialHolidayMode,"PROPORTIONAL");
 assert.equal(days.find(d=>d.date===dates[1]).activity.officialHolidayMode,"E");
 const old=structuredClone(p.yearPlan);
 for(const month of Object.values(old))for(const d of month.days)delete d.officialHolidayMode;
 const before=compareSapToComputo(doc,c.payrollFactsFor(old,2026,c.profile));
 assert.ok(before.rows.filter(r=>labels.includes(r.concept)).some(r=>r.status==="diff"));
 const result=compareSapToComputo(doc,facts);
 for(const label of labels){
  const row=result.rows.find(r=>r.period==="2026-02"&&r.concept===label);
  assert.ok(row);
  assert.equal(row.status,"match");
 }
});
