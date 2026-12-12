// Read-only audit: reproduce the 2027 forecast as of 2026-12-12.
// Does not write calendars, storage, database rows or production code.
// node scripts/audit-calendar-eves.mjs [--live] [--output REPORT.json]
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const root=new URL('../',import.meta.url),nativeDate=Date;
class AuditDate extends nativeDate {
  constructor(...args){super(...(args.length?args:['2026-12-12T12:00:00Z']));}
  static now(){return nativeDate.parse('2026-12-12T12:00:00Z');}
}
const fixture=JSON.parse(fs.readFileSync(new URL('tests/fixtures/official-calendar.json',root),'utf8'));
const moduleSource=fs.readFileSync(new URL('lib/official-calendar.ts',root),'utf8');
const calendar=vm.createContext({exports:{},Date:AuditDate,AbortController,setTimeout,clearTimeout,fetch:async url=>({ok:true,json:async()=>fixture.filter(row=>row.fecha.startsWith(new URL(url).searchParams.get('anio').slice(3)))})});
vm.runInContext(ts.transpileModule(moduleSource,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText+'\nglobalThis.audit={estimatedCategory,BARCELONA_HOLIDAYS};',calendar);
await Promise.all([2024,2025,2026].map(y=>calendar.exports.officialCalendar.load(y)));
const letter=vm.createContext({exports:{}});
vm.runInContext(ts.transpileModule(fs.readFileSync(new URL('lib/letter-calendar.ts',root),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,letter);
const pageSource=fs.readFileSync(new URL('app/page.tsx',root),'utf8');
const ast=ts.createSourceFile('page.tsx',pageSource.slice(0,pageSource.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const c=vm.createContext({...calendar.exports,...letter.exports,Date:AuditDate,process:{env:{}}});
vm.runInContext(ts.transpileModule(ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText,c);
const profiles=[...['85.81','85','78.91','78.14'].map(contract=>({turn:'T8',contract,fiestaLetter:'M'})),...['T8.1','T8.2','T8.3','T8.4','T8.5'].map(subturn=>({turn:'T8',contract:'75',subturn,fiestaLetter:'M'}))];
const day=n=>({day:n,status:'AGCG',baseStatus:'AGCG',special:'NINGUNA',extraHours:0,officialHoliday:false,note:''});
const key=(y,m,d)=>new nativeDate(nativeDate.UTC(y,m-1,d)).toISOString().slice(0,10);
const estimated=calendar.audit.estimatedCategory;
const categoryFor=c.calendarCategory;
function calc(date,profile,forcedCode){
  const [y,m,d]=date.split('-').map(Number);
  c.calendarCategory=forcedCode ? ()=>({code:forcedCode,source:'estimated'}) : categoryFor;
  try {return c.calcDay(day(d),[day(d)],y,m,profile);} finally {c.calendarCategory=categoryFor;}
}
function brief(result){return {shift:result.shift,workedMinutes:result.workedMinutes,balance:result.value,ordinaryHours:result.ordinaryHours,nightHours:result.nightHours,horaNona:result.horaNona};}
const personal=JSON.parse(fs.readFileSync(new URL('tests/fixtures/letter-calendar-2027.json',root),'utf8'));
function lettersWorking(m,d){return [...'KLMN'].filter(letter=>personal.months[letter][m-1][d-1]==='A');}
const eves=[],collisions=[];
for(const holiday of calendar.audit.BARCELONA_HOLIDAYS[2027]){
  const date=new nativeDate(`2027-${holiday}T12:00:00Z`);date.setUTCDate(date.getUTCDate()-1);
  const y=date.getUTCFullYear(),m=date.getUTCMonth()+1,d=date.getUTCDate(),code=estimated(y,m,d);
  if(y!==2027)continue;
  const entry={date:key(y,m,d),holiday:`2027-${holiday}`,code,lettersWorking:lettersWorking(m,d)};
  eves.push(entry);
  if(code==='DIUMENGE_CANVI_HORA' || code==='DISSABTE_CANVI_HORA') collisions.push({...entry,
    profiles:profiles.map(profile=>({contract:profile.contract,subturn:profile.subturn,...brief(calc(entry.date,profile)),
      eveReference:brief(calc(entry.date,profile,'FESTIU_ESPECIAL'))})),
    fixedTurns:['T1','T2','T4','T5'].map(turn=>({turn,current:brief(calc(entry.date,{...profiles[0],turn})),eveReference:brief(calc(entry.date,{...profiles[0],turn},'FESTIU_ESPECIAL'))}))});
}
const history=[];
for(const row of fixture){
  if(!row.categoria_codigo)continue;
  const [y,m,d]=row.fecha.split('-').map(Number),prediction=estimated(y,m,d);
  const differences=profiles.map(profile=>({contract:profile.contract,subturn:profile.subturn,
    official:brief(calc(row.fecha,profile,row.categoria_codigo)),estimated:brief(calc(row.fecha,profile,prediction))}))
    .filter(r=>JSON.stringify(r.official)!==JSON.stringify(r.estimated));
  if(differences.length)history.push({date:row.fecha,officialCode:row.categoria_codigo,estimatedCode:prediction,differences});
}
const holidayWeekendRisks=[...calendar.audit.BARCELONA_HOLIDAYS[2027]].map(date=>`2027-${date}`)
  .filter(date=>[5,6].includes(new nativeDate(`${date}T12:00:00Z`).getUTCDay()))
  .map(date=>{const [y,m,d]=date.split('-').map(Number);return {date,code:estimated(y,m,d),lettersWorking:lettersWorking(m,d),reason:'Friday/Saturday public holidays: generic FESTIU fallback differs from several known operational examples; 2027 schedule requires the official service calendar.'};});
const boundaryClockRisks=[];
for(const year of [2027,2028,2029,2030]) for(const month of [3,10]){
  for(let d=1;d<=new nativeDate(nativeDate.UTC(year,month,0)).getUTCDate();d++){
    if(estimated(year,month,d)!=='DISSABTE_CANVI_HORA')continue;
    const tomorrow=new nativeDate(nativeDate.UTC(year,month-1,d+1));
    if(tomorrow.getUTCMonth()!==month-1)boundaryClockRisks.push({date:key(year,month,d),code:'DISSABTE_CANVI_HORA',reason:'The Sunday used by isLastSunday has overflowed into the next month.'});
  }
}
const report={asOf:'2026-12-12',year:2027,scope:'Standard unmodified AGCG schedules; personal work/rest from the four official KLMN pages. Eve reference is a counterfactual, not a production correction.',
  example:{date:'2027-03-28',holidayKnown:calendar.exports.officialHolidayFor(2027,3,29),category:categoryFor(2027,3,28),result:brief(calc('2027-03-28',profiles[0]))},
  eves,collisions,holidayWeekendRisks,boundaryClockRisks,historicalScheduleDifferences:history};
if(process.argv.includes('--live')){
  report.live={};
  for(const year of [2024,2025,2026,2027]){
    const response=await fetch(`${calendar.exports.CALENDAR_URL}/rest/v1/calendario_oficial_tmb?select=fecha,categoria_codigo&anio=eq.${year}&order=fecha.asc&limit=366`,{headers:{apikey:calendar.exports.CALENDAR_PUBLISHABLE_KEY}});
    if(!response.ok)throw new Error(`Public calendar request: ${response.status}`);
    const rows=await response.json();
    report.live[year]={rows:rows.length,...(year<2027?{fixtureMatches:JSON.stringify(rows)===JSON.stringify(fixture.filter(r=>r.fecha.startsWith(String(year))))}:{})};
  }
}
const output=process.argv.indexOf('--output');
if(output>=0)fs.writeFileSync(process.argv[output+1],JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({example:report.example,collisions:report.collisions.map(x=>({date:x.date,letters:x.lettersWorking})),holidayWeekendRisks,boundaryClockRisks,historicalDifferenceDates:history.map(x=>({date:x.date,actual:x.officialCode,predicted:x.estimatedCode,contracts:x.differences.length})),live:report.live},null,2));
