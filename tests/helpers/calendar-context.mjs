import vm from 'node:vm';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
const letterContext = vm.createContext({exports:{}});
vm.runInContext(ts.transpileModule(readFileSync(new URL('../../lib/letter-calendar.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,letterContext);
export const fixtures = JSON.parse(readFileSync(new URL('../fixtures/official-calendar.json', import.meta.url), 'utf8'));
export function calendarModule(request = async url => ({ok:true, json:async () => fixtures.filter(r => r.fecha.startsWith(new URL(url).searchParams.get('anio').slice(3)))}), DateClass = Date) {
  const context = vm.createContext({exports:{}, fetch:request, AbortController, setTimeout, clearTimeout, URL, Date:DateClass});
  const source = readFileSync(new URL('../../lib/official-calendar.ts',import.meta.url),'utf8');
  vm.runInContext(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,context);
  return context.exports;
}
export async function calendarContext(DateClass = Date) {
  const module = calendarModule(undefined, DateClass);
  await Promise.all([2024,2025,2026].map(y => module.officialCalendar.load(y)));
  return vm.createContext({...module, ...letterContext.exports, process:{env:{}}, Date:DateClass});
}

