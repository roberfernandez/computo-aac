import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import ts from 'typescript';import {calendarContext} from './helpers/calendar-context.mjs';import {calculateEntitlement,officialHolidayRate} from '../lib/payroll-entitlements.js';
const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');const parsed=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);const body=parsed.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(parsed)).join('\n');const ctx=await calendarContext();ctx.calculateEntitlement=calculateEntitlement;const periodHelpers=readFileSync(new URL("../lib/period-assignments.js",import.meta.url),"utf8").replaceAll("export function ","function ");vm.runInContext(periodHelpers,ctx);vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText+'\nglobalThis.api={calcDay,sapOrdinaryHoursFor,ordinaryBreakdown,plusConvenioCount,payrollFactsFor,repairStoredPlan,DEFAULT_PROFILE};',ctx);const api=ctx.api;
test('synthetic medical interval removes only ordinary work, preserving credited journey, night and nona',()=>{const before={day:5,baseStatus:'AGCG',status:'REVISION_MEDICA',special:'NINGUNA',extraHours:0};const after={...before,medicalStart:'20:00',medicalEnd:'22:00'};const a=api.calcDay(before,[before],2026,2,api.DEFAULT_PROFILE),b=api.calcDay(after,[after],2026,2,api.DEFAULT_PROFILE);assert.equal(b.ordinaryHours,4.07);for(const k of ['value','workedMinutes','nightMinutes','nightHours','horaNona','creditedMinutes'])assert.equal(b[k],a[k],k);assert.equal(api.ordinaryBreakdown(after,'18:46',364).sapHours,4.06);assert.equal(api.ordinaryBreakdown(before,'18:46',364).sapHours,6.06);});
test('only full-day family medical permission loses convenio; original rest survives recovery',()=>{const base={day:8,baseStatus:'AGCG',status:'PERMISO',special:'NINGUNA',extraHours:0};assert.equal(api.plusConvenioCount([base]),1);assert.equal(api.plusConvenioCount([{...base,permissionKind:'FAMILY_MEDICAL_FULL_DAY'}]),0);const d={...base,day:9,status:'COMPUTO_ANTERIOR',baseStatus:'DCOM'};const facts=api.payrollFactsFor({3:{days:[d]}},2026,api.DEFAULT_PROFILE);assert.equal(facts.months[3].days[0].activity.calendarBaseStatus,'DCOM');});
test('confirmed official rates use each percentage once and distinguish E',()=>{for(const [year,normal,full]of [[2024,68.53,79.86],[2025,72.88,84.93],[2026,77.23,90]]){assert.equal(officialHolidayRate(year,85.81),normal);assert.equal(officialHolidayRate(year,85.81,'E'),full);}assert.equal(officialHolidayRate(2026,50),45);});

test('reload retains explicit holiday modes and recovery classifications on synthetic dates',()=>{
 const d={day:7,status:'AGCG',baseStatus:'AGCG',special:'NINGUNA',extraHours:0,note:''};
 const plan={8:{original:[d],days:[{...d,officialHolidayMode:'E',manualEdited:true}]},6:{original:[d],days:[{...d,status:'COMPUTO_ANTERIOR',calendarOriginalStatus:'DCOM',manualEdited:true}]}};
 const loaded=api.repairStoredPlan(plan,2026,api.DEFAULT_PROFILE).plan;
 const facts=api.payrollFactsFor(loaded,2026,api.DEFAULT_PROFILE);
 assert.equal(facts.months[6].days[0].activity.calendarBaseStatus,'DCOM');assert.equal(facts.months[8].days[0].activity.officialHolidayMode,'E');
});

test('SAP ordinary basis distinguishes prior-year recovery and already paid extension without changing physical minutes',()=>{
 const base={day:7,baseStatus:'AGCG',status:'AGCG',special:'MODIFICACION',modificationPlacement:'FINAL',extraHours:1};
 const paid={...base,paidExtensionMinutes:60};const a=api.calcDay(base,[base],2026,7,api.DEFAULT_PROFILE),b=api.calcDay(paid,[paid],2026,7,api.DEFAULT_PROFILE);
 for(const k of ['workedMinutes','value','creditedMinutes','nightHours','ordinaryHours','horaNona'])assert.equal(a[k],b[k],k);
 assert.equal(api.sapOrdinaryHoursFor(paid,b).sapHours,6.06);const prior={...base,day:9,status:'COMPUTO_ANTERIOR',special:'NINGUNA',extraHours:0};const c=api.calcDay(prior,[prior],2026,3,api.DEFAULT_PROFILE);assert.equal(api.sapOrdinaryHoursFor(prior,c).sapHours,0);assert.ok(c.ordinaryHours>6);
});

test('a late finish exports scheduled hours as an alternative while retaining actual hours and premium',()=>{
 const d={day:16,baseStatus:'AGCG',status:'AGCG',special:'MODIFICACION',modificationPlacement:'FINAL',extraHours:4/60};
 const metrics=day=>api.payrollFactsFor({11:{days:[day]}},2026,api.DEFAULT_PROFILE).months[11].days[0].metrics;
 const actual=metrics(d);
 assert.equal(actual.ordinarySapHours.value,6.13);
 assert.equal(actual.nightPayableHours.value,2.90);
 assert.equal(actual.scheduledOrdinarySapDayHours.value,3.23);
 assert.equal(actual.scheduledOrdinarySapNightHours.value,2.83);
 assert.equal(metrics({...d,modificationPlacement:'INICIO'}).scheduledOrdinarySapDayHours,undefined);
 assert.equal(metrics({...d,extraHours:-4/60}).scheduledOrdinarySapDayHours,undefined);
});
