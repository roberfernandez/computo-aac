import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import ts from 'typescript';
import {calendarContext,fixtures} from './helpers/calendar-context.mjs';
import {compareSapToComputo,validateSapExport} from '../lib/sap-comparison.js';

const root=new URL('../',import.meta.url);
const source=readFileSync(new URL('app/page.tsx',root),'utf8');
const baseline=execFileSync('git',['show','4e889f5da958bda3905848fe29cbe32655138e1c:app/page.tsx'],{cwd:root,encoding:'utf8'});
class ReferenceDate extends Date {
  constructor(...args){super(...(args.length?args:['2026-12-15T12:00:00Z']));}
}
async function helpers(source){
  // Freeze both the calculator and the separately evaluated calendar module.
  const context=await calendarContext(ReferenceDate);
  const ast=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n');
  vm.runInContext(ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\nglobalThis.api={calcDay,primaHoraNonaFor,payrollFactsFor};',context);
  return context.api;
}
const api=await helpers(source),old=await helpers(baseline);
const profiles=[...['85.81','85','78.91','78.14'].map(contract=>({turn:'T8',contract})),...['T8.1','T8.2','T8.3','T8.4','T8.5'].map(subturn=>({turn:'T8',contract:'75',subturn}))];
const day=(n,extra={})=>({day:n,baseStatus:'AGCG',status:'AGCG',special:'NINGUNA',extraHours:0,...extra});
const custom=minutes=>({special:'MODIFICACION',modificationPlacement:'PERSONALIZADO',customStart:'08:00',customEnd:`${String(8+Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`});
const calc=(date,p=profiles[0],change={})=>{const [y,m,n]=date.split('-').map(Number),d=day(n,change);return api.calcDay(d,[d],y,m,{...p,fiestaLetter:p.fiestaLetter||'M'});};

test('the four queried weekdays generate no Hora Nona for all nine T8 profiles and K/L/M/N',()=>{
  for(const fiestaLetter of 'KLMN')for(const p of profiles)for(const date of ['2026-01-05','2026-04-02','2026-04-30','2026-09-23']){
    const c=calc(date,{...p,fiestaLetter});
    assert.equal(c.horaNona,0,`${date} ${fiestaLetter}/${p.contract}/${p.subturn}`);
    if(p.contract==='85.81')assert.equal(c.workedMinutes,date==='2026-09-23'?510:484);
  }
});

test('eligibility follows the service date and official holiday, independently of operational labels',()=>{
  // Eight hours four minutes on every civil weekday; Tuesday is Epiphany.
  for(const [date,expected] of [['2026-01-05',0],['2026-01-06',.25],['2026-01-07',0],['2026-01-08',0],['2026-01-09',.25],['2026-01-10',.25],['2026-01-11',.25]]){
    assert.equal(calc(date,profiles[0],custom(484)).horaNona,expected,date);
  }
  for(const special of ['FESTIVO_ESPECIAL','VISPERA_MANUAL','NON_STOP_PACTADO','NON_STOP_EXTRA']){
    assert.equal(calc('2026-09-21',profiles[0],{special,officialHoliday:true}).horaNona,0,special);
  }
  assert.equal(calc('2026-09-21',profiles[0],{status:'VISPERA_FESTIVO'}).horaNona,0);
  // The shift crosses midnight into a holiday; that does not make the eve eligible.
  assert.equal(calc('2026-04-02').shift,'18:46–02:50');
  assert.equal(calc('2026-04-03').horaNona,.25);
  assert.equal(calc('2026-09-24',profiles[0],custom(510)).horaNona,.5);
  assert.equal(calc('2027-01-05').horaNona,0);
  assert.equal(calc('2027-03-28').horaNona,.25); // Sunday eve still qualifies.
  assert.equal(calc('2027-10-12',profiles[0],custom(510)).horaNona,.5);
});

test('started quarters are retained inside the eighth-to-ninth-hour window, capped at one hour',()=>{
  for(const p of profiles)for(const [minutes,expected] of [[479,0],[480,0],[481,.25],[484,.25],[495,.25],[496,.5],[510,.5],[511,.75],[525,.75],[526,1],[540,1],[541,1],[600,1]]){
    assert.equal(calc('2026-01-09',p,custom(minutes)).horaNona,expected,`${p.contract}/${p.subturn}/${minutes}`);
    assert.equal(calc('2026-01-08',p,custom(minutes)).horaNona,0);
  }
});

test('rest, leave and unresolved schedules retain their safeguards, including the missing-category path',()=>{
  for(const status of ['DCOM','FEST','VACACIONES','MINI','LAUDO','HUELGA_LEGAL'])assert.equal(calc('2026-01-09',profiles[0],{status,...custom(510)}).horaNona,0,status);
  assert.equal(calc('2025-03-31').horaNona,0);
  assert.equal(calc('2025-03-31',profiles[0],custom(510)).horaNona,0); // Ordinary Monday.
  assert.equal(calc('2023-01-06',profiles[0],custom(510)).horaNona,.5); // Known Friday, unavailable category.
  for(const turn of ['T1','T2','T4','T5'])assert.equal(calc('2026-01-09',{...profiles[0],turn},custom(510)).horaNona,0);
  const summer={turn:'ESTIU',contract:'75',summer:{2026:{percentage:'75',assignments:[{month:7,fiestaLetter:'M',shift:'AT86'}]}}};
  // Explicit schedules keep the same rule for temporary summer profiles.
  assert.equal(calc('2026-07-17',summer,custom(510)).horaNona,.5);
  assert.equal(calc('2026-07-16',summer,custom(510)).horaNona,0);
});

test('every official fixture and T8 profile preserves all calculation fields apart from Hora Nona',()=>{
  const holidayKeys={2024:['01-01','01-06','03-29','04-01','05-01','05-20','06-24','08-15','09-11','09-24','10-12','11-01','12-06','12-25','12-26'],2025:['01-01','01-06','04-18','04-21','05-01','06-09','06-24','08-15','09-11','09-24','11-01','12-06','12-08','12-25','12-26'],2026:['01-01','01-06','04-03','04-06','05-01','05-25','06-24','08-15','09-11','09-24','10-12','12-08','12-25','12-26']};
  for(const row of fixtures)for(const p of profiles){
    const [y,m,n]=row.fecha.split('-').map(Number),d=day(n),a=api.calcDay(d,[d],y,m,p),b=old.calcDay(d,[d],y,m,p);
    const {horaNona:before,...oldFields}=b,{horaNona:after,...newFields}=a;
    if(m===10 && row.categoria_codigo==='DISSABTE_CANVI_HORA'){
      const reference=old.calcDay(day(24),[day(24)],2026,10,p);
      for(const field of ['shift','workedMinutes','ordinaryHours','nightPayableMinutes','value']){
        assert.equal(a[field],reference[field],row.fecha+'/'+field);
      }
      assert.equal(after,reference.workedMinutes>480?1:0,row.fecha);
      continue;
    }
    assert.deepEqual(newFields,oldFields,`${row.fecha}/${p.contract}/${p.subturn}`);
    if(!row.categoria_codigo)assert.equal(after,0);
    else {
      const eligible=[0,5,6].includes(new Date(`${row.fecha}T00:00:00Z`).getUTCDay())||holidayKeys[y].includes(row.fecha.slice(5));
      assert.equal(after,eligible?Math.min(1,before):0,row.fecha);
    }
  }
});

test('daily/monthly exports remove the false alerts while real eligible discrepancies still appear',()=>{
  const dates=['2026-01-05','2026-04-02','2026-04-30','2026-09-23'];
  const plan={};for(const date of [...dates,'2026-04-03']){const [,m,n]=date.split('-').map(Number);(plan[m]??={days:[]}).days.push(day(n));}
  const facts=JSON.parse(JSON.stringify(api.payrollFactsFor(plan,2026,{...profiles[0],fiestaLetter:'M'})));
  for(const date of dates){const m=+date.slice(5,7);assert.equal(facts.months[m].days.find(d=>d.date===date).metrics.horaNonaHours.value,0);}
  assert.equal(api.primaHoraNonaFor(plan[4].days,2026,4,profiles[0]),.25);
  const valoraciones=Object.fromEntries(Array.from({length:12},(_,i)=>[`2026-${String(i+1).padStart(2,'0')}`,[]]));
  for(const date of [...dates,'2026-04-03'])valoraciones[date.slice(0,7)].push({Date:date,LongText:'Plus Convenio',Number:'1'});
  const doc={origen:'Consultes Bàsiques TMB - SAP',ano:2026,extraido:'2026-12-15T12:00:00Z',anuales:{actividades:[],contingentes:[],leyenda:[],calendario:Array.from({length:365},(_,i)=>({Date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),Phtd:'AGCG'}))},valoraciones};
  const before=JSON.stringify(doc),report=compareSapToComputo(validateSapExport(doc),facts);
  assert.deepEqual(report.rows.filter(r=>r.id==='horaNonaHours').flatMap(r=>r.days.map(d=>d.date)),[]);
  assert.deepEqual(report.unrated.filter(r=>r.id==='horaNonaHours').flatMap(r=>r.dates),['2026-04-03']);
  assert.equal(JSON.stringify(doc),before);
  valoraciones['2026-04'].push({Date:'2026-04-03',LongText:'Prima Hora Nona',Number:'0'});
  const explicit=compareSapToComputo(validateSapExport(doc),facts);
  assert.deepEqual(explicit.rows.filter(r=>r.id==='horaNonaHours').flatMap(r=>r.days.map(d=>d.date)),['2026-04-03']);
});

test('historical imported SAP shifts use the verified Barcelona holiday list',()=>{
  const sapSchedule={start:'08:00',end:'16:04',minutes:484};
  const eve=calc('2021-12-07',profiles[0],{sapSchedule});
  const holiday=calc('2021-12-08',profiles[0],{sapSchedule});
  const unknownYear=calc('2019-12-10',profiles[0],{sapSchedule});
  assert.equal(eve.horaNona,0,'Tuesday 7 December 2021 is not an official holiday');
  assert.equal(holiday.horaNona,.25,'Wednesday 8 December 2021 is an official holiday');
  assert.ok(Number.isNaN(unknownYear.horaNona),'years without a verified holiday list remain pending');
});
