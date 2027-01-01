import {calculateEntitlement} from '../lib/payroll-entitlements.js';
import { calendarContext } from './helpers/calendar-context.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';
const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
const parsed=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const body=parsed.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(parsed)).join('\n');
const context=await calendarContext(); context.process={env:{}};context.calculateEntitlement=calculateEntitlement;
vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText+'\nglobalThis.api={payrollFactsFor,calcDay,DEFAULT_PROFILE,retributiveSummaryFor};',context);
const {payrollFactsFor,calcDay,DEFAULT_PROFILE}=context.api;
const day={day:2,status:'AGCG',special:'NINGUNA',extraHours:0};

test('original calendar work dates survive vacation and rest overlays without guessing missing origins',()=>{
 const ds=[{...day,day:1,status:'VACACIONES',baseStatus:'AGCG'},{...day,day:2,status:'DCOM',baseStatus:'DCOM'},{...day,day:3,status:'FEST',baseStatus:'FEST'},{...day,day:4}];
 const out=payrollFactsFor({8:{days:ds}},2026,DEFAULT_PROFILE);
 assert.deepEqual(Array.from(out.months[8].days,d=>d.activity.calendarWorkingDay),[true,false,false,null]);
});
test('export preserves resolved units and strips personal fields',()=>{
 const profile={...DEFAULT_PROFILE,name:'PRIVATE',employeeNumber:'PRIVATE'};
 const d={...day,notes:'PRIVATE'};
 const out=payrollFactsFor({1:{days:[d]}},2026,profile),m=out.months[1],c=calcDay(d,[d],2026,1,profile);
 assert.equal(m.days[0].metrics.horaNonaHours.value,c.horaNona);
 assert.equal(m.days[0].metrics.ordinaryHours.value,c.ordinaryHours);
 assert.equal(m.days[0].metrics.nightPayableMinutes.value,c.nightPayableMinutes);
 assert.equal(m.totals.ordinaryHours.missing,30);
 assert.ok(!JSON.stringify(out).includes('PRIVATE'));
});
test('every contract exports its effective percentage, including ESTIU',()=>{
 for(const contract of ['85.81','85','78.91','78.14','75'])assert.equal(payrollFactsFor({},2026,{...DEFAULT_PROFILE,contract}).profile.percent,Number(contract));
 assert.equal(payrollFactsFor({},2026,{...DEFAULT_PROFILE,turn:'T4'}).profile.percent,100);
 for(const percentage of ['75','100'])assert.equal(payrollFactsFor({},2026,{...DEFAULT_PROFILE,turn:'ESTIU',summer:{2026:{percentage,assignments:[]}}}).profile.percent,Number(percentage));
});
test('unknown situations never export calculated zero and empty plans have no months',()=>{
 const out=payrollFactsFor({1:{days:[{...day,status:'REVISAR'}]}},2026,DEFAULT_PROFILE);
 assert.equal(out.months[1].days[0].metrics.ordinaryHours.value,null);
 assert.equal(Object.keys(payrollFactsFor({},2026,DEFAULT_PROFILE).months).length,0);
});
test('export prefix belongs to sync and annual reset invalidates it',()=>{
 const sync=readFileSync(new URL('../app/computo-sync.ts',import.meta.url),'utf8');
 assert.match(sync,/const PREFIXES = \["metro-payroll-facts-v1-"/);
 assert.match(source,/const keysToDelete = \[[\s\S]*?`metro-payroll-facts-v1-\$\{year\}`/);
});

test('calendar correction, personal schedule and contract regenerate resolved facts',()=>{
 const p={...DEFAULT_PROFILE}, plan={1:{days:[{...day}]}};
 const first=payrollFactsFor(plan,2026,p);
 const fixed={...day,special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'12:00',customEnd:'21:00'};
 const edited=payrollFactsFor({1:{days:[fixed]}},2026,p);
 assert.equal(edited.months[1].days[0].metrics.ordinaryHours.value,9);
 assert.equal(edited.months[1].days[0].metrics.horaNonaHours.value,1);
 assert.notEqual(JSON.stringify(first),JSON.stringify(edited));
 const rest=payrollFactsFor({1:{days:[{...day,status:'DCOM'}]}},2026,p);
 assert.equal(rest.months[1].days[0].metrics.ordinaryHours.value,0);
 assert.equal(payrollFactsFor(plan,2026,{...p,contract:'75'}).profile.percent,75);
 assert.match(source,/function persist\(next: YearPlan\)[\s\S]*?refreshPayrollExports\(\)/);
 assert.match(source,/localStorage.setItem\("metro-profile-v2", JSON.stringify\(next\)\);\s*refreshPayrollExports\(next\)/);
 assert.match(source,/\[profileLoaded, profile, plan, periods, year, officialRevision\]/);
});
test('unconfirmed schedules remain pending without hiding independent day counts',()=>{
 const out=payrollFactsFor({1:{days:[{...day,day:3}]}},2026,{...DEFAULT_PROFILE,turn:'T1'});
 const d=out.months[1].days[0];
 assert.equal(d.metrics.ordinaryHours.value,null);
 assert.equal(d.metrics.horaNonaHours.value,null);
 assert.equal(d.metrics.specialRetributiveDays.value,0);
});

test('payroll activity exports resolved status, rest and vacation without notes or identity',()=>{
 const profile={...DEFAULT_PROFILE,contract:'85.81',name:'PRIVATE'};
 const data=[{...day,day:5,baseStatus:'AGCG'},{...day,day:6,baseStatus:'FEST',status:'FEST'},{...day,day:7,baseStatus:'AGCG',status:'VACACIONES'}];
 const out=payrollFactsFor({1:{days:data}},2026,profile).months[1].days;
 assert.equal(out[0].activity.version,1);assert.equal(out[0].activity.ordinary,true);
 assert.equal(out[1].activity.weeklyRest,true);assert.equal(out[1].activity.working,false);
 assert.equal(out[2].activity.vacation,true);assert.equal(out[2].activity.ordinary,false);
 const unknown=payrollFactsFor({1:{days:[{...day,status:'REVISAR'}]}},2026,profile).months[1].days[0];
 assert.equal(unknown.activity.working,null);assert.equal(unknown.activity.vacation,null);
});

test('editable summary shares Nòmina conditions, includes eve, and keeps resolved nonzero counters',()=>{
 const days=Array.from({length:31},(_,i)=>({...day,day:i+1,baseStatus:'FEST',status:'FEST'}));
 for(const n of [1,5,6,18])Object.assign(days[n-1],{baseStatus:'AGCG',status:'AGCG'});
 const before=payrollFactsFor({12:{days:Array.from({length:31},(_,i)=>({...day,day:i+1,baseStatus:'FEST',status:'FEST'}))}},2025,DEFAULT_PROFILE);
 const rows=context.api.retributiveSummaryFor({1:{days}},2026,DEFAULT_PROFILE,1,before);
 assert.equal(rows.find(r=>r.id==='special-day').value,1);
 assert.equal(rows.find(r=>r.id==='official-holiday').value,2);
 assert.equal(rows.find(r=>r.id==='worked-holiday-e').value,1);
 assert.equal(rows.find(r=>r.id==='vacation-premiums').value,0);
 assert.match(source,/payrollConcepts\.filter\(item => item\.value !== null && Number\.isFinite\(item\.value\) && item\.value !== 0\)/);
});

test('payroll export sends the exact daily-rounded night hours shown in Còmput',()=>{
 const days=[{...day,day:1,baseStatus:'AGCG'},{...day,day:7,baseStatus:'AGCG'}];
 const out=payrollFactsFor({4:{days}},2026,{...DEFAULT_PROFILE,turn:'T8',contract:'85.81',fiestaLetter:'M'}).months[4];
 assert.equal(out.nightHoursMethod,'daily-rounded-2');
 assert.equal(Number(out.totals.nightPayableHours.value.toFixed(2)),5.66);
 assert.equal(out.totals.nightPayableMinutes.value,340);
});


test("historical SAP hours resolve without official calendar and manual calendars are unchanged",()=>{
 const d={...day,day:2,baseStatus:"AGCG",sapSchedule:{start:"18:46",end:"00:50",minutes:364}};
 for(const year of [2022,2023]){
  const c=calcDay(d,[d],year,5,DEFAULT_PROFILE);
  assert.equal(c.scheduleReview,false);assert.equal(c.shift,"18:46–00:50");assert.equal(c.workedMinutes,364);assert.equal(c.ordinaryHours,6.07);assert.equal(c.nightHours,2.83);
  const absent={...d,sapSchedule:undefined};assert.equal(calcDay(absent,[absent],year,5,DEFAULT_PROFILE).scheduleReview,true);
  const rest={...d,status:"FEST"};assert.equal(calcDay(rest,[rest],year,5,DEFAULT_PROFILE).workedMinutes,0);
 }
 const current={...day,day:5};const base=calcDay(current,[current],2026,5,DEFAULT_PROFILE);
 const withSap={...current,sapSchedule:{start:"18:46",end:"00:50",minutes:364}};
 assert.deepEqual(calcDay(withSap,[withSap],2026,5,DEFAULT_PROFILE),base);
});

test("explicit SAP facts remain usable independently of an unknown activity without inventing hours",()=>{
 const d={...day,status:"REVISAR",sapExplicitValuations:{balanceHours:-0.64,ordinaryDayHours:3.23,nightHours:0,plusConvenioDays:1}};
 const c=calcDay(d,[d],2026,1,DEFAULT_PROFILE);
 assert.equal(c.value,-0.64);assert.equal(c.nightHours,0);assert.equal(c.scheduleReview,true);
 assert.ok(Number.isNaN(c.workedMinutes));assert.ok(Number.isNaN(c.horaNona));
 const facts=payrollFactsFor({1:{days:[d]}},2026,DEFAULT_PROFILE).months[1].days[0];
 assert.equal(facts.activity.working,null);
 assert.equal(facts.metrics.ordinarySapDayHours.value,3.23);
 assert.equal(facts.metrics.ordinarySapDayHours.source,"sap-explicit");
 assert.equal(facts.metrics.ordinarySapHours.value,null);
 assert.equal(facts.metrics.ordinarySapNightHours.value,null);
 assert.equal(facts.metrics.ordinaryHours.value,null);
 assert.equal(facts.metrics.nightPayableHours.value,0);
 assert.equal(facts.metrics.nightPayableMinutes.value,null);
 assert.equal(facts.metrics.horaNonaHours.value,null);
 assert.equal(facts.metrics.plusConveniDays.value,1);
 const edited={...d,manualEdited:true};
 assert.equal(payrollFactsFor({1:{days:[edited]}},2026,DEFAULT_PROFILE).months[1].days[0].metrics.nightPayableHours.value,null);
});


test("No Presentado exports zero worked time, balance and service premiums without losing the calendar base",()=>{
 const d={...day,baseStatus:"AGCG",status:"NO_PRESENTADO"};
 for(const profile of [DEFAULT_PROFILE,{...DEFAULT_PROFILE,turn:"T4"}]){
  const c=calcDay(d,[d],2026,1,profile);
  for(const key of ["workedMinutes","ordinaryHours","nightHours","horaNona","value","creditedMinutes"])assert.equal(c[key],0,key);
  const f=payrollFactsFor({1:{days:[d]}},2026,profile).months[1].days[0];
  assert.equal(f.activity.status,"NO_PRESENTADO");
  assert.equal(f.activity.working,false);assert.equal(f.activity.calendarWorkingDay,true);
  for(const key of ["ordinaryHours","ordinarySapHours","ordinarySapDayHours","ordinarySapNightHours","nightPayableHours","nightPayableMinutes","horaNonaHours","plusConveniDays","plusFestiuDays","specialRetributiveDays"]){
   assert.equal(f.metrics[key].state,"known",key);assert.equal(f.metrics[key].value,0,key);
  }
 }
});
