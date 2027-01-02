import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {calendarContext} from './helpers/calendar-context.mjs';

const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
const ast=ts.createSourceFile('page.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const home=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='Home');
const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)&&n.pos<home.pos).map(n=>n.getText(ast)).join('\n');
const functions=['loadYear','applyPeriod'].map(name=>home.body.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name).getText(ast)).join('\n');
const c=await calendarContext();
const periodHelpers=readFileSync(new URL("../lib/period-assignments.js",import.meta.url),"utf8").replaceAll("export function ","function ");
vm.runInContext(periodHelpers,c);
vm.runInContext(ts.transpileModule(body+'\n'+functions,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText+'\nglobalThis.api={DEFAULT_PROFILE,LETTER_CYCLE_PHASE_2027};',c);
const clone=x=>JSON.parse(JSON.stringify(x));
const forecast=(letter,year=2027)=>c.makeCycleYearPlan(year,c.cyclePhaseForLetter(year,letter),letter);
function legacy(letter){
  const plan=clone(forecast(letter)),phase=c.cyclePhaseForLetter(2027,letter);
  for(const [m,month] of Object.entries(plan)) for(const collection of ['original','days'])
    for(const day of month[collection]) day.status=day.baseStatus=c.phaseStatus(2027,+m,day.day,phase);
  return plan;
}
function load(year,letter,saved,{quota=false,remoteOk=true}={}){
  const storage=new Map([['metro-profile-v2',JSON.stringify({...c.api.DEFAULT_PROFILE,fiestaLetter:letter})]]);
  if(saved) storage.set(`metro-year-${year}`,JSON.stringify(saved));
  Object.assign(c,{
    year:2026,month:1,profile:c.api.DEFAULT_PROFILE,
    localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>{
      if(quota && key.startsWith('metro-calendar-backup-')) throw new DOMException('Full','QuotaExceededError');
      storage.set(key,value);
    }},
    yearLoadRequest:{current:0},DOMException,
    pushCalendarBackupSnapshot:async(key,raw)=>{if(remoteOk) storage.set('synthetic-cloud-backup',raw);return remoteOk;},
    navigator:{onLine:true},markStorageKeyPending(){},pushStorageKey:async()=>true,
    storeCalendarYearSnapshot:(y,raw,metadata={})=>{for(const [key,value] of Object.entries(metadata))storage.set(key,value);storage.set(`metro-year-${y}`,raw);},
  });
  for(const name of ['Year','SapLoadedYear','Month','MultiSelectActive','MultiSelectedDays','BulkSituation','EditingPeriodId','PeriodKind','PeriodYear','PeriodStart','PeriodEnd','AnnualFile','AnnualPreview','CloudAnnualPreview','Periods','PriorEntitlement','DetectorVersion','Plan','Days','Message','SyncState']) c[`set${name}`]=()=>{};
  const completion=c.loadYear(year,1);
  return {storage,completion,plan:JSON.parse(storage.get(`metro-year-${year}`))};
}

test('every published annual registry matches all four extracted official KLMN pages, including every D/F',()=>{
  for(const year of Object.keys(c.LETTER_CALENDARS).map(Number)) {
  const fixture=JSON.parse(readFileSync(new URL(`./fixtures/letter-calendar-${year}.json`,import.meta.url),'utf8'));
  assert.equal(fixture.year,year);
  assert.equal(fixture.source.sha256,c.LETTER_CALENDARS[year].source.sha256);
  for(const letter of 'KLMN'){
    const plan=forecast(letter,year);
    for(let m=1;m<=12;m++){
      assert.deepEqual(Array.from(plan[m].days,d=>d.status),[...fixture.months[letter][m-1]].map(code=>fixture.legend[code]),`${letter}/${m}`);
      assert.equal(plan[m].confirmed,false);
    }
    assert.equal(Object.values(plan).flatMap(m=>m.days).length,(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000);
  }
  }
});

test('only the eleven published accompaniment dates change; the cycle and other years stay intact',()=>{
  const expected={K:[],L:['01-06','05-17','06-24','09-24','11-01','12-08'],M:['03-29','10-12','12-06'],N:['01-01','03-26']};
  assert.deepEqual(clone(c.api.LETTER_CYCLE_PHASE_2027),{K:4,L:25,M:18,N:11});
  for(const letter of 'KLMN'){
    const plan=forecast(letter),changed=[];
    for(let m=1;m<=12;m++) for(const d of plan[m].days) if(d.status!==c.phaseStatus(2027,m,d.day,c.cyclePhaseForLetter(2027,letter))){
      changed.push(`${String(m).padStart(2,'0')}-${String(d.day).padStart(2,'0')}`);
      assert.equal(d.status,'FEST');
    }
    assert.deepEqual(changed,expected[letter]);
    for(const year of [2026,2028,2029]){
      const phase=c.cyclePhaseForLetter(year,letter),other=c.makeCycleYearPlan(year,phase,letter);
      for(const [m,month] of Object.entries(other)) for(const d of month.days)
        assert.equal(d.status,c.phaseStatus(year,+m,d.day,phase));
    }
  }
  assert.equal(c.hasOfficialLetterCalendar(2028),false);
});

test('first hydration uses the saved letter for both an existing and a new forecast',()=>{
  for(const letter of 'KLMN') for(const saved of [undefined,legacy(letter)]){
    const {plan,storage}=load(2027,letter,saved);
    assert.deepEqual(plan,clone(forecast(letter)));
    assert.equal(storage.get(`metro-cycle-phase-2027-${letter}`),String(c.cyclePhaseForLetter(2027,letter)));
    if(saved && letter!=='K') assert.deepEqual(JSON.parse(storage.get(`metro-calendar-backup-2027-2027-klmn-1-${letter}`)),saved);
    const again=load(2027,letter,plan).plan;
    assert.deepEqual(again,plan,'reload must be idempotent');
  }
});

test('migration preserves manual work, notes, hours, confirmations and uploaded months',()=>{
  const old=legacy('M');old[3].confirmed=true;
  Object.assign(old[3].days[28],{manualEdited:true,calendarOriginalStatus:'AGCG',note:'servei canviat',customStart:'12:00',customEnd:'20:00',extraHours:1});
  Object.assign(old[10].days[11],{status:'PERMISO',permissionKind:'FAMILY_MEDICAL_FULL_DAY',note:'permís'});
  Object.assign(old[1].days[0],{paidExtensionMinutes:12});
  const uploaded=clone(old[12]);uploaded.original.forEach(d=>d.note='');old[12]=uploaded;
  delete old[8];
  const before=clone(old),updated=c.reconcileGeneratedYearPlan(old,forecast('M'));
  assert.deepEqual(old,before,'source must not be mutated');
  const day=updated[3].days[28];
  assert.equal(day.status,'AGCG');assert.equal(day.baseStatus,'FEST');assert.equal(day.calendarOriginalStatus,'FEST');
  for(const key of ['note','customStart','customEnd','extraHours','manualEdited']) assert.equal(day[key],before[3].days[28][key]);
  assert.equal(updated[3].confirmed,true);
  assert.equal(updated[10].days[11].status,'PERMISO');
  assert.equal(updated[10].days[11].baseStatus,'FEST');
  assert.equal(updated[1].days[0].paidExtensionMinutes,12);
  assert.deepEqual(updated[12],uploaded);assert.equal(updated[8],undefined);
  assert.deepEqual(c.reconcileGeneratedYearPlan(updated,forecast('M')),updated);
});

test('a paid extension without a legacy manual flag is still retained on a new official rest',()=>{
  const old=legacy('M');old[3].days[28].paidExtensionMinutes=12;
  old[10].days[11].note='Anotació personal';
  const updated=load(2027,'M',old).plan;
  assert.equal(updated[3].days[28].status,'AGCG');
  assert.equal(updated[3].days[28].baseStatus,'FEST');
  assert.equal(updated[3].days[28].paidExtensionMinutes,12);
  assert.equal(updated[10].days[11].note,'Anotació personal');
  assert.equal(updated[10].days[11].status,'AGCG');
});

test('an automatic vacation allocation on a new rest is released; the other period days remain',()=>{
  const old=legacy('M');
  for(const d of old[3].days.filter(d=>[29,30].includes(d.day))) Object.assign(d,{status:'VACACIONES',periodId:'p1',note:'Vacances'});
  const result=c.reconcileGeneratedYearPlan(old,forecast('M'));
  assert.equal(result[3].days[28].status,'FEST');assert.equal(result[3].days[28].periodId,undefined);
  assert.equal(result[3].days[29].status,'VACACIONES');assert.equal(result[3].days[29].periodId,'p1');
});

test('a displaced automatic Laudo moves to the next MINI in the same period',()=>{
  const old=legacy('M');
  Object.assign(old[3].days[28],{status:'LAUDO',periodId:'mini1',note:'Laude vinculat al miniperíode'});
  Object.assign(old[3].days[29],{status:'MINI',periodId:'mini1',note:'Miniperíode'});
  const before=clone(old),updated=c.reconcileGeneratedYearPlan(old,forecast('M'));
  assert.equal(updated[3].days[28].status,'FEST');
  assert.equal(updated[3].days[29].status,'LAUDO');
  assert.equal(updated[3].days[29].periodId,'mini1');
  assert.deepEqual(old,before);
});

test('full local storage backs up before removing DCOM/FEST period days and keeps valid workday periods',async()=>{
  const old=legacy('M');
  const invalid=old[8].days.find(d=>d.baseStatus==='DCOM'||d.baseStatus==='FEST');
  const workday=old[8].days.find(d=>d.baseStatus==='AGCG');
  assert.ok(invalid);assert.ok(workday);
  Object.assign(invalid,{status:'VACACIONES',periodId:'p1',note:'Vacances'});
  Object.assign(workday,{status:'VACACIONES',periodId:'p2',note:'Vacances'});
  const {storage,completion}=load(2027,'M',old,{quota:true});
  await completion;
  assert.deepEqual(JSON.parse(storage.get('synthetic-cloud-backup')),old);
  const result=JSON.parse(storage.get('metro-year-2027'));
  assert.equal(result[8].days[invalid.day-1].periodId,undefined);
  assert.equal(result[8].days[invalid.day-1].status,invalid.baseStatus);
  assert.equal(result[8].days[workday.day-1].periodId,'p2');
  assert.equal(result[8].days[workday.day-1].status,'VACACIONES');
  assert.equal(result[3].days[28].status,'FEST');
});

test('failed backup never falls through to a fresh forecast or removes existing period allocations',async()=>{
  const old=legacy('M');Object.assign(old[8].days[2],{status:'VACACIONES',periodId:'p1',note:'Vacances'});
  const {storage,completion}=load(2027,'M',old,{quota:true,remoteOk:false});
  await completion;
  assert.deepEqual(JSON.parse(storage.get('metro-year-2027')),old);
});

test('new periods skip accompaniment rests, for every standard letter',()=>{
  for(const letter of ['L','M','N']){
    const plan=forecast(letter),phase=c.cyclePhaseForLetter(2027,letter);
    let result;
    Object.assign(c,{
      year:2027,month:1,profile:{...c.api.DEFAULT_PROFILE,fiestaLetter:letter},plan,
      periods:[],editingPeriodId:null,periodStart:'2027-01-01',periodEnd:'2027-12-31',periodKind:'VACACIONES',periodYear:'ACTUAL',
      periodFormRef:{current:{open:true}},localStorage:{getItem:()=>String(phase)},persist:x=>{result=x;},persistPeriods(){},
    });
    c.applyPeriod();
    for(const date of c.LETTER_CALENDARS[2027].rests[letter]){
      const [m,d]=date.split('-').map(Number);
      assert.equal(result[m].days[d-1].status,'FEST',`${letter}/${date}`);
      assert.equal(result[m].days[d-1].periodId,undefined);
    }
    assert.ok(Object.values(result).flatMap(m=>m.days).some(d=>d.status==='VACACIONES'));
  }
});

test('new letter rests contribute no ordinary work, nocturnity or Plus Convenio across supported contracts',()=>{
  const plan=forecast('M'),d=plan[3].days[28];
  for(const turn of ['T1','T2','T4','T5','T8']) for(const contract of ['85.81','85','78.91','78.14','75']) for(const subturn of ['T8.1','T8.2','T8.3','T8.4','T8.5']){
    const result=c.calcDay(d,plan[3].days,2027,3,{...c.api.DEFAULT_PROFILE,turn,contract,subturn});
    assert.equal(result.workedMinutes,0);assert.equal(result.nightHours,0);assert.equal(result.ordinaryHours,0);
    assert.equal(c.plusConvenioCount([d]),0);
  }
});

test('all four letter rotations continue across December and January, including leap years, against the official PDF cycle',()=>{
  const fixture=JSON.parse(readFileSync(new URL('./fixtures/letter-calendar-2027.json',import.meta.url),'utf8'));
  const anchor=Date.UTC(2027,6,1);
  for(const letter of 'KLMN'){
    // July has no accompaniment additions. These 28 independently extracted
    // PDF dates are the reference, not a second copy of the production phase.
    const cycle=[...fixture.months[letter][6]].slice(0,28).map(code=>fixture.legend[code]);
    for(let year=2028;year<=2035;year++){
      const plan=forecast(letter,year);
      for(const [month,data] of Object.entries(plan))for(const day of data.days){
        const index=Math.round((Date.UTC(year,+month-1,day.day)-anchor)/86400000)%28;
        assert.equal(day.status,cycle[index],`${letter} ${year}-${month}-${day.day}`);
      }
    }
  }
  const january=forecast('M',2028)[1].days;
  assert.deepEqual(Array.from(january.filter(d=>d.status==='DCOM'),d=>d.day),[7,8,17,22,26]);
  assert.deepEqual(Array.from(january.filter(d=>d.status==='FEST'),d=>d.day),[9,18,23,27]);
});

test('failed new-year persistence keeps year, month, periods and visible calendar together',async()=>{
  for(const asynchronous of [false,true]){
    load(2027,'M',forecast('M'));
    const state={year:2027,month:12,plan:clone(forecast('M')),periods:[{id:'keep'}],days:null};
    Object.assign(c,{year:2027,month:12,plan:state.plan});
    for(const name of ['Year','Month','Plan','Periods','Days'])c[`set${name}`]=value=>{state[name.toLowerCase()]=value;};
    c.storeCalendarYearSnapshot=()=>{const error=new DOMException('Full','QuotaExceededError');if(asynchronous)return Promise.reject(error);throw error;};
    await c.loadYear(2028,1);
    assert.equal(state.year,2027);assert.equal(state.month,12);
    assert.deepEqual(state.plan,clone(forecast('M')));
    assert.deepEqual(state.periods,[{id:'keep'}]);assert.equal(state.days,null);
  }
});

test('navigation and reload select the same January of the new year and its own periods',async()=>{
  const {storage}=load(2027,'M',forecast('M'));
  const state={};Object.assign(c,{year:2027,month:12,plan:forecast('M')});
  for(const name of ['Year','SapLoadedYear','Month','Plan','Periods','Days'])c[`set${name}`]=value=>{state[name.toLowerCase()]=value;};
  storage.set('metro-periods-2028',JSON.stringify([{id:'2028-only'}]));
  await c.loadYear(2028,1);
  assert.equal(state.year,2028);assert.equal(state.saploadedyear,2028);assert.equal(state.month,1);
  assert.deepEqual(clone(state.plan),clone(forecast('M',2028)));
  assert.deepEqual(clone(state.days),clone(forecast('M',2028)[1].days));
  assert.deepEqual(clone(state.periods),[{id:'2028-only'}]);
  assert.equal(storage.get('metro-cycle-phase-2028-M'),'19');
  assert.deepEqual(load(2028,'M',JSON.parse(storage.get('metro-year-2028'))).plan,clone(state.plan));
});

test('a late quota recovery cannot replace a more recently selected year',async()=>{
  load(2027,'M',forecast('M'));
  const state={year:2027,month:12,plan:clone(forecast('M'))};
  Object.assign(c,{year:2027,month:12});
  for(const name of ['Year','Month','Plan'])c[`set${name}`]=value=>{state[name.toLowerCase()]=value;};
  let release;
  c.storeCalendarYearSnapshot=()=>new Promise(resolve=>{release=resolve;});
  const loading=c.loadYear(2028,1);
  c.yearLoadRequest.current++;
  Object.assign(state,{year:2029,month:2,plan:clone(forecast('M',2029))});
  release();await loading;
  assert.equal(state.year,2029);assert.equal(state.month,2);
  assert.deepEqual(state.plan,clone(forecast('M',2029)));
});


test('saved year remains navigable if an upgrade cannot be written',async()=>{
 const saved=legacy('M');
 const {storage}=load(2027,'M',saved);
 storage.set('metro-year-2027',JSON.stringify(saved));
 let selected;
 c.setYear=y=>{selected=y};
 c.storeCalendarYearSnapshot=()=>{throw new DOMException('Full','QuotaExceededError')};
 await c.loadYear(2027,1);
 assert.equal(selected,2027);
 assert.deepEqual(JSON.parse(storage.get('metro-year-2027')),saved);
});

test('restore only fully detached linked days from matching backup without overwriting edits',()=>{
 const plan=clone(forecast('K')),backup=clone(plan);
 const work=backup[1].days.filter(d=>d.status==='AGCG');
 for(const [i,d] of work.slice(0,3).entries())Object.assign(d,{periodId:'fixture',status:i?'MINI':'LAUDO'});
 const period={kind:'MINI',id:'fixture',start:'2027-01-01',end:'2027-01-31'};
 const {storage}=load(2027,'K',plan);
 storage.set('metro-calendar-backup-2027-2027-klmn-1-K',JSON.stringify(backup));
 const restore=()=>clone(c.restoreLinkedMini(plan,[period],2027,'K'));
 assert.deepEqual(restore()[1].days.filter(d=>d.periodId).map(d=>d.status),['LAUDO','MINI','MINI']);
 plan[1].days[work[1].day-1].manualEdited=true;
 assert.deepEqual(restore(),plan);
});

test('workday forecasts carry forward the most recent defined year only',()=>{
  assert.equal(c.workdaysForYear(2019),undefined);
  assert.equal(c.workdaysForYear(2025),210);
  assert.equal(c.workdaysForYear(2026),209);
  assert.equal(c.workdaysForYear(2027),207);
  assert.equal(c.workdaysForYear(2028),207);
  assert.equal(c.workdaysForYear(2035),207);
  vm.runInContext('ANNUAL_WORKDAYS[2030]=205',c);
  try{
    assert.equal(c.workdaysForYear(2029),207);
    assert.equal(c.workdaysForYear(2031),205);
  }finally{vm.runInContext('delete ANNUAL_WORKDAYS[2030]',c);}
});
