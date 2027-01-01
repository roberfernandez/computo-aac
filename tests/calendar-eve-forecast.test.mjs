import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {calendarContext,fixtures} from './helpers/calendar-context.mjs';

const calendarSource=readFileSync(new URL('../lib/official-calendar.ts',import.meta.url),'utf8');
const pageSource=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
class ForecastDate extends Date {
  constructor(...args){super(...(args.length?args:['2026-12-12T12:00:00Z']));}
  static now(){return Date.parse('2026-12-12T12:00:00Z');}
}
function calendar(rows=fixtures,Clock=ForecastDate){
  const c=vm.createContext({exports:{},Date:Clock,AbortController,setTimeout,clearTimeout,URL,
    fetch:async url=>({ok:true,json:async()=>rows.filter(r=>r.fecha.startsWith(new URL(url).searchParams.get('anio').slice(3)))})});
  vm.runInContext(ts.transpileModule(calendarSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,c);
  return c.exports;
}
const mod=calendar();
await Promise.all([2024,2025,2026].map(y=>mod.officialCalendar.load(y)));
const c=await calendarContext();Object.assign(c,mod,{Date:ForecastDate});
const ast=ts.createSourceFile('page.tsx',pageSource.slice(0,pageSource.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
vm.runInContext(ts.transpileModule(ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);
const profiles=[...['85.81','85','78.91','78.14'].map(contract=>({turn:'T8',contract,fiestaLetter:'M'})),...['T8.1','T8.2','T8.3','T8.4','T8.5'].map(subturn=>({turn:'T8',contract:'75',subturn,fiestaLetter:'M'}))];
const workday=day=>({day,status:'AGCG',baseStatus:'AGCG',special:'NINGUNA',extraHours:0,officialHoliday:false,note:''});
const calculate=(m,d,p=profiles[0],change={})=>c.calcDay({...workday(d),...change},[workday(d)],2027,m,p);

test('holiday eves win over the Sunday marker, while both clock-change days remain visible',()=>{
  for(const [m,d] of [[3,28],[10,31]]){
    assert.equal(mod.calendarCategory(2027,m,d).code,'FESTIU_ESPECIAL');
    assert.equal(mod.calendarCategory(2027,m,d).source,'estimated');
    assert.equal(mod.calendarClockChange(2027,m,d),true);
    const result=calculate(m,d);
    assert.equal(result.shift,'18:46–02:50');assert.equal(result.workedMinutes,484);assert.equal(result.value,1.36);
    assert.equal(result.ordinaryHours,8.07);assert.equal(result.nightHours,8.07);
  }
  assert.equal(mod.calendarCategory(2027,3,27).code,'DISSABTE_CANVI_HORA');
  assert.equal(mod.calendarCategory(2027,10,30).code,'DISSABTE_CANVI_HORA');
  assert.equal(mod.calendarClockChange(2027,3,27),true);
  assert.equal(mod.calendarClockChange(2027,10,30),true);
});

test('the first Sunday of April cannot mark the last Saturday of March as a clock change',()=>{
  assert.equal(mod.calendarCategory(2029,3,31).code,'DISSABTE');
  assert.equal(mod.calendarClockChange(2029,3,31),false);
  assert.equal(mod.calendarCategory(2029,3,24).code,'DISSABTE_CANVI_HORA');
  assert.equal(mod.calendarCategory(2029,3,25).code,'DIUMENGE_CANVI_HORA');
  assert.equal(mod.calendarClockChange(2029,3,24),true);
});

test('calendar views mark only the Saturday service, preserving Sunday calculation metadata',()=>{
  for(const [year,month,saturday] of [[2024,3,30],[2024,10,26],[2025,3,29],[2025,10,25],[2026,3,28],[2026,10,24],[2027,3,27],[2027,10,30]]){
    assert.equal(mod.calendarServiceClockChange(year,month,saturday),true);
    assert.equal(mod.calendarServiceClockChange(year,month,saturday+1),false);
  }
  assert.equal(mod.calendarClockChange(2027,3,28),true);
  assert.equal(mod.calendarClockChange(2027,10,31),true);
  assert.equal(mod.calendarCategory(2027,3,28).code,'FESTIU_ESPECIAL');
  assert.equal(calculate(3,28).workedMinutes,484);
  assert.equal(calculate(3,28).value,1.36);
  assert.equal(mod.calendarServiceClockChange(2029,3,31),false);
  assert.equal(mod.calendarServiceLabel('DIUMENGE CANVI HORA'),'DIUMENGE');
  assert.equal(mod.calendarServiceLabel('DISSABTE_CANVI_HORA'),'DISSABTE');
  assert.equal(mod.calendarServiceLabel('T4 · DIUMENGE CANVI HORA · còmput pendent'),'T4 · DIUMENGE · còmput pendent');
  assert.equal(mod.calendarServiceLabel('FESTIU ESPECIAL'),'FESTIU ESPECIAL');
  assert.equal(mod.calendarServiceLabel(undefined),undefined);
});

test('non-stop, Christmas Eve, ordinary Sundays, other holiday eves and unresolved weekend holidays retain their rules',()=>{
  const cases=[
    [6,23,'VIGILIA_NON_STOP'],[9,23,'VIGILIA_NON_STOP'],[12,31,'VIGILIA_NON_STOP'],
    [12,24,'DIVENDRES_NO_LECTIU_FINS_23H'],[3,14,'DIUMENGE'],[10,24,'DIUMENGE'],
    [1,5,'DIVENDRES_VIG_FESTIU'],[5,16,'FESTIU_ESPECIAL'],[10,11,'DIVENDRES_VIG_FESTIU'],[12,5,'FESTIU_ESPECIAL'],
    [1,1,'FESTIU'],[3,26,'FESTIU'],[5,1,'FESTIU'],[9,11,'FESTIU'],[9,24,'FESTIU'],[12,25,'FESTIU'],
  ];
  for(const [m,d,code] of cases)assert.equal(mod.calendarCategory(2027,m,d).code,code,`${m}/${d}`);
  assert.equal(mod.calendarClockChange(2027,3,14),false);
});

test('all official 2024–2026 rows and a future official category take precedence over estimates',async()=>{
  for(const row of fixtures){
    const [y,m,d]=row.fecha.split('-').map(Number),result=mod.calendarCategory(y,m,d);
    assert.equal(result.code,row.categoria_codigo??"FEINER",row.fecha);
    assert.equal(result.source,row.categoria_codigo?'official':'corrected',row.fecha);
  }
  const future=Array.from({length:365},(_,i)=>({fecha:new Date(Date.UTC(2027,0,i+1)).toISOString().slice(0,10),categoria_codigo:'FEINER'}));
  const official=calendar(future);await official.officialCalendar.load(2027);
  assert.equal(official.calendarCategory(2027,3,28).code,'FEINER');
  assert.equal(official.calendarCategory(2027,3,28).source,'official');
});

test('all nine T8 profiles use their own eve schedule for the affected working dates of each letter',()=>{
  for(const p of profiles) for(const [letter,m,d] of [['K',3,28],['M',3,28],['L',10,31],['N',10,31]]){
    const plan=c.makeCycleYearPlan(2027,c.cyclePhaseForLetter(2027,letter),letter);
    assert.equal(plan[m].days[d-1].status,'AGCG');
    const actual=calculate(m,d,{...p,fiestaLetter:letter}),reference=c.shiftFor(p,'FRIDAY_EVE',4,2027,m);
    assert.equal(actual.workedMinutes,reference.minutes,`${letter}/${p.contract}/${p.subturn}`);
    assert.equal(actual.value,reference.value);
    const normal=c.shiftFor(p,'NORMAL',6,2027,m);
    assert.equal(actual.workedMinutes-normal.minutes,120);
    assert.ok(Math.abs(actual.value-normal.value-2)<1e-10);
  }
});

test('manual schedules and absences are preserved; the rounding adapter keeps its clock-change exclusion',()=>{
  const manual=calculate(3,28,profiles[0],{special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'19:00',customEnd:'01:00'});
  assert.equal(manual.shift,'19:00–01:00');assert.equal(manual.workedMinutes,360);
  for(const status of ['DCOM','FEST','VACACIONES','HUELGA_LEGAL'])assert.equal(calculate(3,28,profiles[0],{status}).workedMinutes,0,status);
  const plan={3:{days:[workday(28)],confirmed:false}},output=c.roundingFactsFor(plan,2027,profiles[0]);
  assert.equal(output.days[0].balanceEligible,false);
  assert.equal(output.days[0].workedMinutes,484);
});

test('KLMN base calendars, annual rest exceptions and fixed full-time schedules remain unchanged',()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/letter-calendar-2027.json',import.meta.url),'utf8'));
  for(const letter of 'KLMN'){
    const plan=c.makeCycleYearPlan(2027,c.cyclePhaseForLetter(2027,letter),letter);
    for(let m=1;m<=12;m++)assert.deepEqual(Array.from(plan[m].days,d=>d.status),[...fixture.months[letter][m-1]].map(code=>fixture.legend[code]));
  }
  for(const turn of ['T1','T2','T4','T5']){
    const p={...profiles[0],turn};
    assert.equal(calculate(3,28,p).workedMinutes,c.shiftFor(p,'NORMAL',6,2027,3).minutes);
  }
});


test('corrected weekdays use the normal schedule, preserve rests and yield to official updates',async()=>{
  const updated=calendar(fixtures.map(r=>r.categoria_codigo===null?{...r,categoria_codigo:'FESTIU'}:r));
  assert.equal(updated.calendarCategory(2025,3,31).source,'unavailable');
  await updated.officialCalendar.load(2025);
  for(const [m,d] of [[3,31],[6,30]]){
    assert.equal(updated.calendarCategory(2025,m,d).code,'FESTIU');
    const base=workday(d);
    const result=c.calcDay(base,[base],2025,m,profiles[0]);
    assert.equal(result.workedMinutes,364);
    assert.equal(result.value,-0.64);
    for(const status of ['MINI','DCOM','FEST']){
      const day={...base,status};
      const rest=c.calcDay(day,[day],2025,m,profiles[0]);
      assert.equal(rest.workedMinutes,0);
      assert.equal(rest.value,0);
    }
  }
});

// Regression: 2027 forecasts must not disappear at midnight on 1 January.
function frozenDate(iso){
 return class extends Date{
   constructor(...args){super(...(args.length?args:[iso]));}
   static now(){return Date.parse(iso);}
 };
}
test('current year retains every forecast category and T8 balance across New Year',async()=>{
 const current=calendar(fixtures,frozenDate('2027-01-01T12:00:00Z'));
 // Compare pre-load forecasts; the verified workbook takes over on load.
 const before=mod;
 for(let i=0;i<365;i++){
   const date=new Date(Date.UTC(2027,0,i+1)),m=date.getUTCMonth()+1,d=date.getUTCDate();
   assert.deepEqual(JSON.parse(JSON.stringify(current.calendarCategory(2027,m,d))),JSON.parse(JSON.stringify(before.calendarCategory(2027,m,d))),date.toISOString());
   assert.equal(current.calendarClockChange(2027,m,d),before.calendarClockChange(2027,m,d));
 }
 const plan=c.makeCycleYearPlan(2027,c.cyclePhaseForLetter(2027,'M'),'M');
 const totals=()=>Object.entries(plan).map(([m,part])=>c.totalFor(part.days,2027,Number(m),profiles[0]));
 const expected=totals();
 try{
   Object.assign(c,current);
   assert.ok(expected.every(Number.isFinite));
   assert.deepEqual(totals(),expected);
 }finally{Object.assign(c,mod);}
 assert.equal(current.calendarCategory(2023,1,2).source,'unavailable');
 const nextYear=calendar(fixtures,frozenDate('2028-01-01T12:00:00Z'));
 assert.equal(nextYear.calendarCategory(2027,1,5).source,'unavailable');
 assert.equal(nextYear.calendarCategory(2028,1,5).source,'estimated');
});
test('loaded official categories replace current-year estimates; nulls use the verified workbook',async()=>{
 const rows=Array.from({length:365},(_,i)=>({fecha:new Date(Date.UTC(2027,0,i+1)).toISOString().slice(0,10),categoria_codigo:i===4?null:'FEINER'}));
 const current=calendar(rows,frozenDate('2027-01-01T12:00:00Z'));
 assert.equal(current.calendarCategory(2027,1,1).source,'estimated');
 await current.officialCalendar.load(2027);
 assert.equal(current.calendarCategory(2027,1,1).source,'official');
 assert.equal(current.calendarCategory(2027,1,1).code,'FEINER');
 assert.equal(current.calendarCategory(2027,1,5).source,'official');
 assert.equal(current.calendarCategory(2027,1,5).code,'DIVENDRES_NO_LECTIU');
 assert.match(pageSource,/calendarCategory\(y,m,d\)\.source==="estimated"/);
 assert.match(pageSource,/dates amb categoria estimada/);
});

test('verified 2027 workbook is usable without remote access and covers all dates',async()=>{
 const expected=JSON.parse(readFileSync(new URL('./fixtures/official-calendar-2027.json',import.meta.url),'utf8'));
 const current=calendar([],frozenDate('2027-01-01T12:00:00Z'));
 const loading=current.officialCalendar.load(2027);
 assert.equal(current.calendarCategory(2027,1,1).code,'FESTIU_ESPECIAL');
 const loaded=await loading;
 assert.equal(loaded.size,365);
 for(const row of expected){
  assert.equal(loaded.get(row.fecha),row.categoria_codigo,row.fecha);
  assert.equal(current.calendarCategory(...row.fecha.split('-').map(Number)).source,'official');
 }
 assert.equal(current.calendarCategory(2027,9,23).code,'FEINER');
 assert.equal(current.calendarCategory(2027,9,24).code,'FESTIU_ESPECIAL');
 assert.equal(current.calendarCategory(2027,10,31).code,'FESTIU_ESPECIAL_CANVI_HORA');
 assert.equal(current.calendarClockChange(2027,10,31),true);
 assert.equal(current.calendarServiceClockChange(2027,10,30),true);
 assert.equal(current.calendarClockChange(2027,3,28),true);
 assert.equal(current.calendarCategory(2027,3,27).code,'DISSABTE');
 assert.equal(current.calendarServiceLabel('FESTIU ESPECIAL CANVI HORA'),'FESTIU ESPECIAL');
 try{
  Object.assign(c,current);
  assert.equal(calculate(1,1).workedMinutes,484);
  assert.equal(calculate(9,23).workedMinutes,364);
  assert.equal(calculate(10,31).workedMinutes,484);
  for(const letter of 'KLMN')for(const p of profiles){
   const plan=c.makeCycleYearPlan(2027,c.cyclePhaseForLetter(2027,letter),letter);
   assert.ok(Object.entries(plan).every(([m,part])=>Number.isFinite(c.totalFor(part.days,2027,Number(m),{...p,fiestaLetter:letter}))),letter);
  }
 }finally{Object.assign(c,mod);}
});
test('remote complete official data still overrides the workbook and legacy eve retains its clock-change marker',async()=>{
 const rows=JSON.parse(readFileSync(new URL('./fixtures/official-calendar-2027.json',import.meta.url),'utf8')).map(row=>({...row,categoria_codigo:row.fecha==='2027-10-31'?'FESTIU_ESPECIAL':row.fecha==='2027-01-01'?'FESTIU':row.categoria_codigo}));
 const current=calendar(rows,frozenDate('2027-01-01T12:00:00Z'));
 await current.officialCalendar.load(2027);
 assert.equal(current.calendarCategory(2027,1,1).code,'FESTIU');
 assert.equal(current.calendarCategory(2027,10,31).code,'FESTIU_ESPECIAL_CANVI_HORA');
});
