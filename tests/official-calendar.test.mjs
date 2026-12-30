import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { calendarContext, calendarModule, fixtures } from './helpers/calendar-context.mjs';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('app/page.tsx', root), 'utf8');
const baseline = execFileSync('git', ['show', 'b345830947778183530abcff5b38975d9eb816e2:app/page.tsx'], {cwd:root,encoding:'utf8'});
function helpers(text, context) {
  const ast = ts.createSourceFile('page.tsx',text.slice(0,text.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const body = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(ast)).join('\n');
  vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText + '\nglobalThis.api={calcDay,totalFor,ordinaryHoursFor,nightHoursFor,previousYearCreditMinutes,dominantStatus,annualBlockEvidence,annualCellEvidence,normalizeDays,formatHours,balanceLabel};',context);
  return {api:context.api,ast};
}
const context = await calendarContext();
const {api,ast} = helpers(source,context);
const old = helpers(baseline,vm.createContext({}));
const profile = {turn:'T8',contract:'85.81',fiestaLetter:'M'};
const day = n => ({day:n,status:'AGCG',baseStatus:'AGCG',special:'NINGUNA',extraHours:0,officialHoliday:false,note:''});
const calc = (date, p=profile, extra={}) => { const [y,m,d]=date.split('-').map(Number); return api.calcDay({...day(d),...extra},[day(d)],y,m,p); };

test('all 1096 official fixture dates and all 16 codes are validated; NULL remains NULL', () => {
  const mod = calendarModule();
  assert.equal(Object.keys(mod.CATEGORY_RULES).length,16);
  for(const [year,count] of [[2024,366],[2025,365],[2026,365]]) {
    const result=mod.validateOfficialYear(year,fixtures.filter(r=>r.fecha.startsWith(String(year))));
    assert.equal(result.size,count);
    for(const [date,code] of result) assert.equal(context.officialCategory(...date.split('-').map(Number)),code);
  }
  assert.deepEqual(fixtures.filter(r=>r.categoria_codigo===null).map(r=>r.fecha),['2025-03-31','2025-06-30']);
});

test('explicit treatment of every category with unchanged 85.81% schedules', () => {
  const expected={DISSABTE:510,DISSABTE_CANVI_HORA:510,DIUMENGE:364,DIUMENGE_CANVI_HORA:364,
    DIVENDRES:484,DIVENDRES_NO_LECTIU:484,DIVENDRES_NO_LECTIU_FINS_23H:364,
    DIVENDRES_VIG_FESTIU:484,DIVENDRES_VIG_FESTIU_NO_LECTIU:484,FEINER:364,
    FEINER_NO_LECTIU:364,FEINER_NO_LECTIU_FINS_23H:364,FEINER_FINS_23H:364,
    FESTIU:364,FESTIU_ESPECIAL:484,VIGILIA_NON_STOP:510};
  for(const row of fixtures) {
    if(row.categoria_codigo===null) continue;
    assert.equal(calc(row.fecha).workedMinutes,row.fecha==='2026-10-24'?530:expected[row.categoria_codigo],row.fecha+' '+row.categoria_codigo);
  }
});

test('known special dates from each original workbook produce explicit expected results', () => {
  for(const [date,shift] of [
    ['2024-03-28','18:46–02:50'],['2024-03-29','18:46–02:50'],['2024-03-30','20:30–05:00'],
    ['2024-08-16','20:30–05:00'],['2024-12-24','18:46–23:50'],
    ['2025-01-05','18:46–02:50'],['2025-01-06','18:46–00:50'],['2025-06-23','20:30–05:00'],['2025-12-24','18:46–23:50'],
    ['2026-01-05','18:46–02:50'],['2026-03-28','20:30–05:00'],['2026-04-03','18:46–02:50'],
    ['2026-06-23','20:30–05:00'],['2026-12-24','18:46–23:50']]) assert.equal(calc(date).shift,shift,date);
});

test('no reconstruction from red digits, fixed Non Stop dates or tomorrow holiday flags', () => {
  for(const row of fixtures) {
    const [y,m,d]=row.fecha.split('-').map(Number);
    const x=day(d), a=api.calcDay(x,[x,day(d+1)],y,m,profile);
    const b=api.calcDay({...x,officialHoliday:true},[x,{...day(d+1),officialHoliday:true}],y,m,profile);
    assert.deepEqual(b,a,row.fecha);
  }
  assert.equal(calc('2024-08-16').workedMinutes,510); // Non Stop outside the old fixed list
});

function simulateMissingCategory(t){
  const original=context.calendarCategory;
  context.calendarCategory=(y,m,d)=>original(y,m,d).source==='corrected'
    ? {code:null,source:'unavailable'} : original(y,m,d);
  t.after(()=>{context.calendarCategory=original;});
}
test('NULL and unavailable years propagate pending instead of zero into hours and balances', (t) => {
  simulateMissingCategory(t);
  for(const [y,m,d] of [[2025,3,31],[2025,6,30],[2023,1,2]]) {
    const x=day(d), c=api.calcDay(x,[x],y,m,profile);
    for(const field of ['value','workedMinutes','ordinaryHours','nightHours','horaNona']) assert.ok(Number.isNaN(c[field]),field);
    assert.match(c.reason,/no disponible/);
    assert.equal(c.creditedMinutes,0); // ordinary work does not generate a cross-year credit
    assert.ok(Number.isNaN(api.totalFor([x],y,m,profile)));
    assert.ok(Number.isNaN(api.ordinaryHoursFor([x],y,m,profile)));
    assert.ok(Number.isNaN(api.nightHoursFor([x],y,m,profile)));
    assert.equal(api.formatHours(c.ordinaryHours),'Pendiente');
    assert.equal(api.balanceLabel(profile,c.value),'Pendiente');
    assert.ok(Number.isNaN(api.calcDay({...x,special:'VISPERA_MANUAL'},[x],y,m,profile).value));
    assert.equal(api.calcDay({...x,status:'DCOM'},[x],y,m,profile).workedMinutes,0);
  }
  assert.doesNotMatch(source,/\?\.c\.value\s*\|\|\s*0/); // weekly totals must not swallow NaN
});

test('use official autumn change dates with the existing long-Saturday shifts', () => {
  for(const date of ['2024-10-26','2025-10-25','2026-10-24']) {
    const [y,m,d]=date.split('-').map(Number);
    for(const subturn of ['T8.1','T8.2','T8.3','T8.4','T8.5']) {
      const p={...profile,contract:'75',subturn};
      const expected=y===2026
        ? {'T8.1':'21:10–02:40','T8.2':'23:30–05:00','T8.3':'21:10–02:40','T8.4':'21:10–05:00','T8.5':'21:10–05:00'}
        : {'T8.1':'21:10–04:00','T8.2':'23:30–05:20','T8.3':'21:10–03:00','T8.4':'21:10–06:00','T8.5':'21:10–06:00'};
      assert.equal(calc(date,p).shift,expected[subturn],date);
      if(y!==2026) assert.equal(calc(date,p).shift,old.api.calcDay(day(d),[day(d)],y,m,p).shift);

    }
  }
});

test('cycle helpers remain unchanged while visual recognition is tested separately', () => {
  for (const name of ['inferCyclePhase','auditCycle']) {
    const get=a=>a.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name.text===name).getText(a);
    assert.equal(get(ast),get(old.ast),name);
  }
  assert.doesNotMatch(source,/containsRedDigit|redDigits|BASE_FIXED_GENERAL_HOLIDAYS|FIXED_NON_STOP/);
});

test('one yearly request is shared in flight and cached; publishable key only', async () => {
  const mod=calendarModule(); let calls=0, release;
  const gate=new Promise(r=>{release=r});
  const client=mod.createOfficialCalendarClient(async (url,opts)=>{
    calls++; assert.match(url,/anio=eq\.2024/); assert.equal(opts.headers.apikey,mod.CALENDAR_PUBLISHABLE_KEY);
    assert.match(opts.headers.apikey,/^sb_publishable_/); assert.equal(opts.headers.Authorization,undefined);
    await gate; return {ok:true,json:async()=>fixtures.filter(r=>r.fecha.startsWith('2024'))};
  });
  const a=client.load(2024),b=client.load(2024); assert.equal(a,b);release();await Promise.all([a,b]);await client.load(2024);
  assert.equal(calls,1); assert.equal(client.get(2024,8,16),'VIGILIA_NON_STOP');
});

test('network errors and malformed responses never populate cache and can be retried', async () => {
  const mod=calendarModule(),year=fixtures.filter(r=>r.fecha.startsWith('2024'));let fail=true,calls=0;
  const client=mod.createOfficialCalendarClient(async()=>{calls++;if(fail)throw new Error('offline');return{ok:true,json:async()=>year}});
  await assert.rejects(client.load(2024),/offline/);assert.equal(client.get(2024,1,1),undefined);
  fail=false;await client.load(2024);assert.equal(calls,2);
  for(const input of [[],year.slice(1),[...year.slice(1),year[1]],year.map((r,i)=>i===0?{...r,categoria_codigo:'INVENTADO'}:r),year.map((r,i)=>i===0?{...r,fecha:'2024-02-30'}:r)]) assert.throws(()=>mod.validateOfficialYear(2024,input));
  const denied=mod.createOfficialCalendarClient(async()=>({ok:false,status:403}));await assert.rejects(denied.load(2024),/403/);
});


test('NULL on personal rest or absence does not invalidate monthly or annual balances', (t) => {
  simulateMissingCategory(t);
  for(const status of ['DCOM','FEST','VACACIONES','VAC_ANTERIOR','MINI','LAUDO','RJ','ENFERMEDAD','PERMISO','HUELGA_LEGAL']) {
    const unknown={...day(31),status}, known=day(28);
    const total=api.totalFor([known,unknown],2025,3,profile);
    assert.equal(total,api.totalFor([known],2025,3,profile),status);
    assert.ok(Number.isFinite(total + api.totalFor([day(2)],2025,4,profile)));
  }
});

test('NULL credit leaves the current balance independent and unknown night hours pending', (t) => {
  simulateMissingCategory(t);
  const unknown={...day(31),status:'COMPUTO_ANTERIOR'}, known=day(28);
  const c=api.calcDay(unknown,[unknown],2025,3,profile);
  for(const field of ['value','workedMinutes']) assert.equal(c[field],0,field);
  assert.ok(Number.isNaN(c.nightHours));
  assert.ok(Number.isNaN(c.ordinaryHours));
  assert.ok(Number.isNaN(c.creditedMinutes));
  assert.equal(api.totalFor([known,unknown],2025,3,profile),api.totalFor([known],2025,3,profile));
  assert.ok(Number.isNaN(api.previousYearCreditMinutes({3:{days:[unknown]}},2025,profile)));
  assert.equal(api.previousYearCreditMinutes({3:{days:[day(31)]}},2025,profile),0);
});

test('NULL preserves fixed T4/T5 hours and complete personal schedules', (t) => {
  simulateMissingCategory(t);
  for(const turn of ['T4','T5']) {
    const p={...profile,turn}; const c=calc('2025-03-31',p);
    assert.equal(c.workedMinutes,469);assert.equal(c.ordinaryHours,7.82);
    assert.equal(c.value,0);assert.equal(c.compensationPending,true);
    assert.equal(c.creditedMinutes,0);
    const modified=calc('2025-03-31',p,{special:'MODIFICACION',extraHours:1});
    assert.equal(modified.workedMinutes,529);
  }
  const custom={special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'20:30',customEnd:'05:00'};
  const c=calc('2025-03-31',profile,custom);
  assert.equal(c.workedMinutes,510);assert.equal(c.ordinaryHours,8.5);
  assert.equal(c.nightHours,8.5);assert.equal(c.horaNona,0); // Monday, not a public holiday; I-53.
  assert.ok(Number.isNaN(c.value)); // compensation needs the unavailable reference shift
  assert.equal(c.creditedMinutes,0);
  const prev=calc('2025-03-31',profile,{...custom,status:'COMPUTO_ANTERIOR'});
  assert.equal(prev.value,0);assert.equal(prev.creditedMinutes,510);assert.equal(prev.workedMinutes,0);
  const current=calc('2025-03-31',profile,{...custom,status:'COMPUTO_ACTUAL'});
  assert.equal(current.value,8.5);assert.equal(current.creditedMinutes,510);
});

test('clock-change event reads only the current Saturday code, never the next date', () => {
  const p={...profile,contract:'75',subturn:'T8.1'};
  const local=vm.createContext({...context, officialCategory:(y,m,d)=>{
    assert.equal(d,24,'must not inspect Sunday');return 'DISSABTE_CANVI_HORA';
  }});
  const current=helpers(source,local).api;
  assert.equal(current.calcDay(day(24),[day(24)],2026,10,p).shift,'21:10–02:40');
  local.officialCategory=()=> 'DISSABTE';
  assert.equal(current.calcDay(day(24),[day(24)],2026,10,p).shift,'20:30–03:00');
  assert.equal(current.calcDay(day(31),[day(31)],2026,10,p).shift,'20:30–03:00');
  local.officialCategory=()=> 'DISSABTE_CANVI_HORA';
  assert.equal(current.calcDay(day(28),[day(28)],2026,3,p).shift,'20:30–03:00');
  assert.doesNotMatch(source,/lastSaturdayOfOctober|officialCategory\(year, month, d.day \+ 1\)/);
});


test('Barcelona public holidays are verified and highlighted for every year from 2020 to 2027', () => {
  const mod=calendarModule();
  const localDates={
    2020:[[6,1],[9,24]],
    2021:[[5,24],[9,24]],
    2022:[[9,24],[9,26]],
    2023:[[6,5],[9,25]],
    2024:[[5,20],[9,24]],
    2025:[[6,9],[9,24]],
    2026:[[5,25],[9,24]],
    2027:[[5,17],[9,24]],
  };
  for(const [year,dates] of Object.entries(localDates)){
    assert.equal(mod.hasOfficialHolidayList(Number(year)),true,year);
    for(const [month,day] of dates)
      assert.equal(mod.officialHolidayFor(Number(year),month,day),true,year+'-'+month+'-'+day);
  }
  assert.equal(mod.officialHolidayFor(2028,9,24),false,'do not colour an unpublished local holiday by estimation');
  assert.equal(mod.officialHolidayFor(2019,9,24),false,'do not colour an unverified historical local holiday');
});

test('historical 30 October 2021 clock-change Saturday applies the long-shift balance to SAP 8h50', () => {
  const category=context.calendarCategory(2021,10,30);
  assert.equal(category.code,'DISSABTE_CANVI_HORA');
  assert.equal(category.source,'derived');
  assert.equal(context.calendarCategory(2021,10,23).code,null,'ordinary Saturday is not inferred as a clock-change Saturday');
  const sapSchedule={start:'21:10',end:'06:00',minutes:530};
  const c=calc('2021-10-30',profile,{sapSchedule});
  assert.equal(c.shift,'21:10–05:00','service-clock display preserves the repeated-hour convention');
  assert.equal(c.hours,'8:50');
  assert.equal(c.workedMinutes,530);
  assert.equal(c.ordinaryHours,8.83);
  assert.equal(c.value,2.12,'1.79 ordinary Saturday balance plus 20 real minutes');
  assert.equal(c.scheduleReview,false);
});
