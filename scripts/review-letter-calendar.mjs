// Compare the extracted PDF fixture with the actual application's base cycle.
// Review output before editing the annual registry; never writes app data.
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {calendarContext} from '../tests/helpers/calendar-context.mjs';
const input=process.argv[2];
if(!input) throw new Error('Usage: node scripts/review-letter-calendar.mjs EXTRACTED.json');
const fixture=JSON.parse(readFileSync(input,'utf8'));
const source=readFileSync(new URL('../app/page.tsx',import.meta.url),'utf8');
const ast=ts.createSourceFile('page.tsx',source.slice(0,source.indexOf('export default function Home')),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const c=await calendarContext();
vm.runInContext(ts.transpileModule(ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getText(ast)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText,c);
for(const letter of 'KLMN'){
  const changes=[];
  for(let m=1;m<=12;m++){
    const values=fixture.months[letter][m-1];
    if(values.length!==new Date(Date.UTC(fixture.year,m,0)).getUTCDate()) throw new Error('Incomplete month');
    [...values].forEach((value,i)=>{
      const observed=fixture.legend[value];
      if(!['AGCG','DCOM','FEST'].includes(observed)) throw new Error('Unknown status');
      const cycle=c.phaseStatus(fixture.year,m,i+1,c.cyclePhaseForLetter(fixture.year,letter));
      if(cycle!==observed) changes.push({date:`${fixture.year}-${String(m).padStart(2,'0')}-${String(i+1).padStart(2,'0')}`,cycle,published:observed});
    });
  }
  console.log(letter,JSON.stringify(changes));
}
