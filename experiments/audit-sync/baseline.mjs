import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';
import {calendarContext,fixtures} from '../../tests/helpers/calendar-context.mjs';

// Compare all dates and profiles with the start of this audit. Preserve the
// older historical comparisons separately, including any unresolved failures.
const ref='31716005e27ceb6db96d10eb23070b9076f17468';
async function calculator(source){
 const ast=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n');
 const context=await calendarContext();
 const js=ts.transpileModule(body,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText;
 vm.runInContext(js,context);
 return context.calcDay;
}
const old=await calculator(execFileSync('git',['show',ref+':app/page.tsx'],{encoding:'utf8'}));
const current=await calculator(readFileSync('app/page.tsx','utf8'));
const profiles=['85.81','85','78.91','78.14'].map(contract=>({turn:'T8',contract,fiestaLetter:'M'}));
for(let i=1;i<=5;i++) profiles.push({...profiles[0],contract:'75',subturn:'T8.'+i});
for(const turn of ['T1','T2','T4','T5'])profiles.push({...profiles[0],turn});
let count=0;
// Parity only. Missing historical categories are not filled from a later year.
const historical=Array.from({length:1461},(_,i)=>({fecha:new Date(Date.UTC(2020,0,i+1)).toISOString().slice(0,10)}));
for(const {fecha} of [...historical,...fixtures]){
 const [year,month,day]=fecha.split('-').map(Number);
 for(const profile of profiles){
   const calc=fn=>{
     const d={day,status:'AGCG',baseStatus:'AGCG',special:'NINGUNA',extraHours:0,note:''};
     return structuredClone(fn(d,[d],year,month,{...profile}));
   };
   assert.deepEqual(calc(current),calc(old),fecha+' '+profile.turn+' '+profile.contract);
   count++;
 }
}
assert.equal(count,33241);
console.log(count,'daily calculations match the audit baseline');
