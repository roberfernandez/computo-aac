import {calculateEntitlement} from '../../lib/payroll-entitlements.js';
import { calendarContext } from '../../tests/helpers/calendar-context.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=readFileSync(new URL('../../app/page.tsx',import.meta.url),'utf8');
const parsed=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const body=parsed.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(parsed)).join('\n');
const context=await calendarContext(); context.process={env:{}};context.calculateEntitlement=calculateEntitlement;
vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText+'\nglobalThis.api={payrollFactsFor,calcDay,DEFAULT_PROFILE,retributiveSummaryFor};',context);
const {payrollFactsFor,DEFAULT_PROFILE}=context.api;
import {buildSapCalendarProposal} from "../../lib/sap-calendar-import.js";

const DAY=86400000;
const odataDate=(date)=>"/Date("+Date.parse(date+"T00:00:00Z")+")/";
function makeDocument(year=2026){
  const days=Array.from({length:new Date(Date.UTC(year,1,29)).getUTCMonth()===1?366:365},(_,i)=>{
    const date=new Date(Date.UTC(year,0,1)+i*DAY).toISOString().slice(0,10);
    return {Date:odataDate(date),DayType:"0",Teorico:"18:46 a 24:50",Phtd:"AGCG",Type:"Type10"};
  });
  return {ano:year,origen:"fixture sintético",extraido:year+"-11-12T10:00:00Z",
    anuales:{calendario:days,actividades:[],contingentes:[],leyenda:[{Awart:"FM14",Atext:"VACACIONES",Colorfu:"Type10",Type:"Type04"}]},
    valoraciones:{}};
}
function day(doc,date){return doc.yearPlan[Number(date.slice(5,7))].days.find(item=>item.day===Number(date.slice(8,10)));}
function segment(Campo1,Campo2,Campo3,Campo4="Trabajo"){return {Campo1,Campo2,Campo3,Campo4};}
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const src=pathToFileURL(resolve(process.argv[2],'src')+'/');
const {parseComputoFacts}=await import(new URL('economics-v2.js',src));
const {calculateStrike}=await import(new URL('strike-deductions.js',src));
const doc=makeDocument(2028);
doc.anuales.actividades=[
  segment('02.05.2028','18:46','19:15'),
  segment('02.05.2028','19:35','24:50','Huelga Legal'),
];
const imported=day(buildSapCalendarProposal(doc),'2028-05-02');
assert.equal(imported.status,'HUELGA_PARCIAL');
const facts=JSON.parse(JSON.stringify(payrollFactsFor({5:{days:[imported]}},2028,DEFAULT_PROFILE).months[5]));
const received=parseComputoFacts(facts).days[0];
const result=calculateStrike({facts,period:facts.period});
console.log({incident:facts.days[0].activity.sapIncident,conveni:received.metrics.plusConveniDays,
 status:received.activity.status,retainsIncident:!!received.activity.sapIncident,
 visible:result.visible,state:result.state,expected:result.expected});

// Compare the same serialized export with the archived experimental parser.
const candidate=await import('../auditoria-v3/v3/real/nomina/candidate/strike-deductions.mjs');
const projected=candidate.calculateStrike({facts,period:facts.period});
assert.equal(received.metrics.plusConveniDays.state,'pending');
assert.equal(facts.days[0].activity.strike.minutes,315);
assert.equal(projected.state,'pending');
assert.equal(projected.expected,null);
assert.equal(projected.partialDays[0].minutes,315);
console.log({candidate:projected.state,minutes:projected.partialDays[0].minutes});
