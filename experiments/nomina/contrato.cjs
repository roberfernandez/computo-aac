// Desde la raíz de la candidata. Pasar directorios Nòmina 61abe85 y 61abe85 con parcial.patch.
const assert=require('node:assert/strict');
assert.equal(process.argv.length,4,'Pass both consumer directories');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const local=require('node:module').createRequire(path.resolve('package.json')),ts=local('typescript');
const file=fs.readFileSync('app/page.tsx','utf8');
const ast=ts.createSourceFile('page.tsx',file.slice(0,file.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const js=ts.transpileModule(ast.statements.filter(s=>!ts.isImportDeclaration(s)).map(s=>s.getText(ast)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
(async()=>{
 const {calendarContext}=await import(path.resolve('tests/helpers/calendar-context.mjs'));
 const {prepare}=await import(path.resolve('experiments/audit-sync/bundle.mjs'));
 const ctx=await calendarContext();
 ctx.calculateEntitlement=(await import(path.resolve('lib/payroll-entitlements.js'))).calculateEntitlement;
 vm.runInContext(js+'\nglobalThis.exported={normalizeDays,payrollFactsFor,DEFAULT_PROFILE}',ctx);
 const {normalizeDays,payrollFactsFor,DEFAULT_PROFILE}=ctx.exported;
 const days=normalizeDays([{day:1,status:'VAC_ANTERIOR',baseStatus:'AGCG',priorOrigin:'COMPUTO',periodId:'p'}],2021,1);
 const input={plan:{1:{days}},periods:[{id:'p',kind:'VAC_ANTERIOR',priorOrigin:'COMPUTO',start:'2021-01-01',end:'2021-01-02'}]};
 assert.equal(prepare(2021,input,input,input).conflicts,undefined);
 console.log('legacy',days[0].status,days[0].periodId,prepare(2021,input,input,input).conflicts);
 const day={day:2,baseStatus:'AGCG',status:'HUELGA_PARCIAL',special:'NINGUNA',extraHours:0,sapIncident:{label:'Huelga Legal',worked:[[1126,1155]],gaps:[[1155,1175]],strike:[[1175,1490]]}};
 const facts=JSON.parse(JSON.stringify(payrollFactsFor({5:{days:[day]}},2028,DEFAULT_PROFILE).months[5]));
 assert.equal(facts.days[0].activity.strike.kind,'partial');
 assert.equal(facts.days[0].activity.strike.minutes,315);
 assert.equal(facts.days[0].metrics.plusConveniDays.value,null);
 console.log('Export',facts.days[0].activity.strike,facts.days[0].metrics.plusConveniDays);
 for (const dir of process.argv.slice(2)){
  const {calculateStrike}=await import(path.resolve(dir,'src/strike-deductions.js'));
  const r=calculateStrike({facts,period:facts.period});
  if(dir===process.argv[2])assert.deepEqual([r.visible,r.expected,r.state],[false,0,'complete']);
  else assert.deepEqual([r.visible,r.expected,r.state,r.days.map(x=>[x.minutes,x.units])],[true,null,'partial',[[315,null]]]);
  console.log('Consumer',r.visible,r.expected,r.state,r.days.map(x=>[x.minutes,x.units]));
 }
})().catch(e=>{console.error(e);process.exitCode=1});
