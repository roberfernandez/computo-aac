import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {calendarContext,calendarModule} from './helpers/calendar-context.mjs';
const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
const ast=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const context=await calendarContext();
vm.runInContext(ts.transpileModule(ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nglobalThis.api={calcDay,nightHoursFor,totalFor,ordinaryHoursFor,payrollFactsFor};',context);
const {calcDay,nightHoursFor,totalFor}=context.api;
const base={turn:'T8',contract:'75',fiestaLetter:'M'};
const day=(extra={})=>({day:24,status:'AGCG',baseStatus:'AGCG',special:'NINGUNA',extraHours:0,...extra});
const calc=(p=base,d=day(),m=10,y=2026)=>calcDay(d,[d],y,m,p);
test('TMB repeated 02:40 labels have explicit distinct durations; AT82 earns exactly one hour',()=>{
 for(const [subturn,shift,minutes,value,overlap] of [
  ['T8.1','21:10–02:40',390,0,340],
  ['T8.2','23:30–05:00',390,1,390],
  ['T8.3','21:10–02:40',330,0,280]]){
  const p={...base,subturn},c=calc(p);
  assert.equal(c.shift,shift);assert.equal(c.workedMinutes,minutes);
  assert.equal(c.ordinaryHours,minutes/60);assert.equal(c.value,value);
  assert.equal(c.nightOverlapMinutes,overlap);assert.equal(c.nightPayableMinutes,minutes);
  assert.equal(c.nightReason,'');assert.equal(c.horaNona,0);
  assert.equal(totalFor([day()],2026,10,p),value);
  assert.equal(nightHoursFor([day()],2026,10,p),minutes/60);
 }
});
test('T8 keeps published official endpoints and counts the repeated hour only once',()=>{
 for(const p of [
  ...['85.81','85','78.91','78.14'].map(contract=>({...base,contract})),
  ...['T8.4','T8.5'].map(subturn=>({...base,subturn}))]){
  const c=calc(p);assert.equal(c.shift,'21:10–05:00');assert.equal(c.workedMinutes,530);
  assert.equal(c.ordinaryHours,8.83);assert.equal(c.nightHours,8.83);assert.equal(c.nightOverlapMinutes,480);
  assert.equal(c.horaNona,1);assert.equal(c.scheduleReview,false);
 }
});
test('confirmed T1/T2 schedules no longer require historical schedule review; T4/T5 unchanged',()=>{
 for(const [turn,shift,minutes] of [['T1','04:30–13:20',530],['T2','12:50–21:40',530],['T4','06:11–14:00',469],['T5','13:45–21:34',469]]){
  const c=calc({...base,turn});assert.equal(c.shift,shift);assert.equal(c.workedMinutes,minutes);
  assert.equal(c.scheduleReview,false);assert.equal(c.compensationPending,true);
 }
});
test('summer AT86/AT87 use the same confirmed service, but missing assignments stay pending',()=>{
 for(const shift of ['AT86','AT87']){
  const p={...base,turn:'ESTIU',summer:{2026:{percentage:'75',assignments:[{month:10,fiestaLetter:'M',shift}]}}};
  const c=calc(p);assert.equal(c.shift,'21:10–05:00');assert.equal(c.workedMinutes,530);assert.equal(c.nightHours,8.83);
 }
 assert.ok(Number.isNaN(calc({...base,turn:'ESTIU'}).workedMinutes));
});
test('Sunday evening no longer stays pending for a clock change that happened before its shift',()=>{
 const p={...base,contract:'85.81'},d=day({day:25});
 const c=calc(p,d);assert.equal(c.shift,'18:46–00:50');assert.equal(c.nightHours,2.83);
 assert.ok(Number.isFinite(nightHoursFor([day(),d],2026,10,p)));
});
test('ordinary Saturdays and spring stay unchanged, autumn follows the service calendar',()=>{
 const p={...base,subturn:'T8.1'};
 assert.equal(calc(p,day({day:31})).shift,'20:30–03:00');
 assert.equal(calc(p,day({day:28}),3).shift,'20:30–03:00');
 assert.equal(calc(p,day({day:25}),10,2025).workedMinutes,390);
 for(const [year,date] of [[2024,26],[2025,25],[2026,24],[2027,30]]){
   const service=calc({...base,contract:'85.81'},day({day:date}),10,year);
   assert.equal(service.shift,'21:10–05:00');
   assert.equal(service.workedMinutes,530);
 }
});
test('rest, reduced-day absence and explicit personal overrides are preserved',()=>{
 for(const status of ['DCOM','VACACIONES','RJ','ENFERMEDAD']){
  const c=calc(base,day({status}));assert.equal(c.workedMinutes,0);assert.equal(c.value,0);
 }
 const c=calc(base,day({special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'22:00',customEnd:'02:40'}));
 assert.equal(c.shift,'22:00–02:40');assert.equal(c.workedMinutes,280);assert.ok(Number.isNaN(c.nightHours));
 assert.match(c.nightReason,/cambio de hora/);
 const modified=calc({...base,subturn:'T8.2'},day({special:'MODIFICACION',modificationPlacement:'FINAL',extraHours:1}));
 assert.equal(modified.shift,'23:30–06:00');assert.equal(modified.workedMinutes,450);assert.equal(modified.value,2);assert.equal(modified.nightHours,7.5);
});
test('credit allocation retains source journey without doubling AT82 compensation',()=>{
 for(const [status,value,worked] of [['COMPUTO_ANTERIOR',0,0],['COMPUTO_ACTUAL',6.5,390]]){
  const c=calc({...base,subturn:'T8.2'},day({status}));
  assert.equal(c.creditedMinutes,390);assert.equal(c.value,value);assert.equal(c.workedMinutes,worked);assert.equal(c.nightHours,6.5);
 }
});
test('all other official dates and profiles preserve existing journey, balance and payroll results',async()=>{
 const {execFileSync}=await import('node:child_process');
 const original=execFileSync('git',['show','cf961dc60630268afdc2e3d09012c0993c2a7269:app/page.tsx'],{cwd:new URL('../',import.meta.url),encoding:'utf8'});
 const ast=ts.createSourceFile('page.tsx',original.slice(0,original.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const old=await calendarContext();
 vm.runInContext(ts.transpileModule(ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nglobalThis.api={calcDay};',old);
 const {fixtures}=await import('./helpers/calendar-context.mjs');
 const profiles=[...['85.81','85','78.91','78.14'].map(contract=>({...base,contract})),...['T8.1','T8.2','T8.3','T8.4','T8.5'].map(subturn=>({...base,subturn})),...['T1','T2','T4','T5'].map(turn=>({...base,turn}))];
 for(const row of fixtures){
  const [y,m,n]=row.fecha.split('-').map(Number);
  if(m===10&&row.categoria_codigo==='DISSABTE_CANVI_HORA')continue;
  for(const p of profiles){
   const d=day({day:n}),before=old.api.calcDay(d,[d],y,m,p),after=calcDay(d,[d],y,m,p);
   for(const key of Object.keys(before)){
    assert.equal(after[key],before[key],`${row.fecha}/${p.turn}/${p.contract}/${p.subturn}/${key}`);
   }
  }
 }
});


test('historical 30 October 2021 clock-change Saturday applies the long-shift balance to SAP 8h50',()=>{
 const category=context.calendarCategory(2021,10,30);
 assert.equal(category.code,'DISSABTE_CANVI_HORA');
 assert.equal(category.source,'derived');
 assert.equal(context.calendarCategory(2021,10,23).code,null);
 const p={...base,contract:'85.81'};
 const sapSchedule={start:'21:10',end:'06:00',minutes:530};
 const c=calc(p,day({day:30,sapSchedule}),10,2021);
 assert.equal(c.shift,'21:10–05:00');
 assert.equal(c.hours,'8:50');
 assert.equal(c.workedMinutes,530);
 assert.equal(c.ordinaryHours,8.83);
 assert.equal(c.nightHours,8.83);
 assert.equal(c.horaNona,1);
 assert.equal(c.value,2.12);
 assert.equal(c.scheduleReview,false);
});

test('verified Barcelona holiday markers cover 2020-2027 without estimating unverified years',()=>{
 const mod=calendarModule();
 const localDates={
  2020:[[6,1],[9,24]],2021:[[5,24],[9,24]],2022:[[9,24],[9,26]],
  2023:[[6,5],[9,25]],2024:[[5,20],[9,24]],2025:[[6,9],[9,24]],
  2026:[[5,25],[9,24]],2027:[[5,17],[9,24]]
 };
 const generalDates={2020:[4,10],2021:[12,8],2022:[4,15],2023:[4,7],
  2024:[3,29],2025:[4,18],2026:[4,3],2027:[3,26]};
 for(const [year,dates] of Object.entries(localDates)){
  assert.equal(mod.hasOfficialHolidayList(Number(year)),true,year);
  for(const [month,day] of dates)
   assert.equal(mod.officialHolidayFor(Number(year),month,day),true,year+'-'+month+'-'+day);
  const [month,day]=generalDates[year];
  assert.equal(mod.officialHolidayFor(Number(year),month,day),true,year+'-national');
 }
 assert.equal(mod.officialHolidayFor(2028,9,24),false);
 assert.equal(mod.officialHolidayFor(2019,9,24),false);
});

test('SAP AGCE custom interval on 30 October 2021 receives 8.83 h night variable when it exactly matches the autumn service',()=>{
 const p={...base,contract:'85.81'};
 const imported=day({day:30,special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'21:10',customEnd:'06:00'});
 const c=calc(p,imported,10,2021);
 assert.equal(c.shift,'21:10–06:00');
 assert.equal(c.workedMinutes,530);
 assert.equal(c.ordinaryHours,8.83);
 assert.equal(c.nightOverlapMinutes,480);
 assert.equal(c.nightPayableMinutes,530);
 assert.equal(c.nightHours,8.83);
 assert.equal(c.nightReason,'');
 const facts=context.api.payrollFactsFor({10:{days:[imported]}},2021,p);
 const fact=facts.months[10].days.find(x=>x.date==='2021-10-30');
 assert.equal(fact.metrics.nightPayableHours.state,'known');
 assert.equal(fact.metrics.nightPayableHours.value,8.83);
});

test('a non-matching custom interval on the autumn clock-change date remains pending',()=>{
 const p={...base,contract:'85.81'};
 const imported=day({day:30,special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'21:20',customEnd:'06:00'});
 const c=calc(p,imported,10,2021);
 assert.ok(Number.isNaN(c.nightHours));
 assert.match(c.nightReason,/cambio de hora/);
 const facts=context.api.payrollFactsFor({10:{days:[imported]}},2021,p);
 const fact=facts.months[10].days.find(x=>x.date==='2021-10-30');
 assert.equal(fact.metrics.nightPayableHours.state,'pending');
});
