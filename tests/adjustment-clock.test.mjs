import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { calendarContext } from './helpers/calendar-context.mjs';
const source = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
const ast = ts.createSourceFile('page.tsx', source.slice(0, source.indexOf('export default function Home')), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const c = await calendarContext();
vm.runInContext(ts.transpileModule(ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(ast)).join('\n'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, c);
const profile = { turn: 'T8', contract: '85.81', fiestaLetter: 'M' };
const base = { day: 23, baseStatus: 'AGCG', status: 'AGCG', special: 'NINGUNA', extraHours: 0, officialHoliday: false, note: '' };
const calculate = day => c.calcDay(day, [day], 2026, 7, profile);

test('00:55 and 24:55 both mean five extra minutes after a 00:50 finish', () => {
  assert.equal(calculate(base).shift, '18:46–00:50');
  for (const [time, delta, shift] of [['00:55', 5, '18:46–00:55'], ['24:55', 5, '18:46–00:55'], ['03:00', 130, '18:46–03:00'], ['27:00', 130, '18:46–03:00'], ['00:45', -5, '18:46–00:45'], ['24:45', -5, '18:46–00:45']]) {
    const minutes = c.adjustmentClockDelta(time, 1490, false);
    assert.equal(minutes, delta);
    for (const account of ['ACTUAL', 'ANTERIOR']) {
      const day = {...base, special:'MODIFICACION', modificationPlacement:'FINAL', modificationAccount:account, extraHours:minutes/60};
      const result = calculate(day);
      assert.equal(result.shift, shift);
      assert.equal(result.workedMinutes, calculate(base).workedMinutes + delta);
      assert.equal(result.creditedMinutes, account === 'ANTERIOR' ? delta : 0);
      assert.equal(c.modificationError(day, [day], 2026, 7, profile), '');
      assert.equal(result.nightMinutes, calculate({...day, extraHours:delta/60}).nightMinutes);
    }
  }
});
test('entry signs and clock crossings use the planned endpoint, preserving explicit extended hours', () => {
  assert.equal(c.adjustmentClockDelta('18:41', 1126, true), 5);
  assert.equal(c.adjustmentClockDelta('18:51', 1126, true), -5);
  assert.equal(c.adjustmentClockDelta('00:05', 1435, false), 10);
  assert.equal(c.adjustmentClockDelta('24:05', 1435, false), 10);
  assert.equal(c.adjustmentClockDelta('23:55', 5, true), 10);
  assert.equal(c.adjustmentClockDelta('27:00', 180, false), 1440);
});
test('invalid clock drafts cannot save a previously valid adjustment', () => {
  for (const value of ['', '00:60', '48:00', '24:99', '-1:00', '2', '03:', '3:1', '03:00oops']) assert.equal(c.adjustmentClockDelta(value,1490,false),null,value);
  assert.equal(c.adjustmentClockDelta('3:00',1490,false),130);
  const day = {...base, special:'MODIFICACION', extraHours:5/60, modificationInputErrors:{end:'Hora incompleta'}};
  assert.match(c.modificationError(day,[day],2026,7,profile), /Hora incompleta/);
});
test('personal notes remain separate from the original SAP provenance across edits', () => {
  const technical = 'SAP CalendarioSet · Phtd=AGCG · 20:30–29:00; Activitat importada des de SAP.';
  assert.equal(c.personalDayNote(technical), '');
  const note = c.withPersonalDayNote(technical, 'Retard de 5 minuts');
  assert.equal(c.personalDayNote(note), 'Retard de 5 minuts');
  assert.ok(note.startsWith(technical));
  assert.equal(c.withPersonalDayNote(note, ''), technical);
  assert.equal(c.personalDayNote('Comentari propi'), 'Comentari propi');
  assert.equal(c.withPersonalDayNote('Comentari propi','Nou comentari'), 'Nou comentari');
});

// Exercise the real component handlers with persistent hook state, without a DOM.
const fullAst = ts.createSourceFile('page.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const components = fullAst.statements.filter(n => ts.isFunctionDeclaration(n) && ['EndpointAdjustment','ModificationFields'].includes(n.name?.text));
Object.assign(c, {React:{createElement:(type, props, ...children)=>({type,props:{...props,children}})}, Input:'input',Label:'label',Select:'select',SelectTrigger:'trigger',SelectValue:'value',SelectContent:'content',SelectItem:'option'});
vm.runInContext(ts.transpileModule(components.map(n=>n.getText(fullAst)).join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React}}).outputText,c);
function hookHarness(render) {
  const states=[];let cursor=0;
  c.useState=initial=>{const index=cursor++;if(!(index in states))states[index]=initial;return [states[index],value=>states[index]=value];};
  return ()=>{cursor=0;return render();};
}
function nodes(node, predicate) {
  if(!node || typeof node!=='object')return [];
  if(Array.isArray(node))return node.flatMap(item=>nodes(item,predicate));
  return [...(predicate(node)?[node]:[]),...nodes(node.props?.children,predicate)];
}
test('real clock input handlers update minutes, retain incomplete drafts, and reject saving them', () => {
  let minutes=0,error;
  const render=hookHarness(()=>c.EndpointAdjustment({label:'Hora real de sortida',entry:false,minutes,reference:1490,mode:'CLOCK',onChange:(value,invalid)=>{if(value!==null)minutes=value;error=invalid;}}));
  const input=()=>nodes(render(),n=>n.type==='input')[0];
  for(const [text,expected] of [['24:55',5],['00:55',5],['27:00',130],['03:00',130]]) {
    input().props.onChange({target:{value:text}});
    assert.equal(minutes,expected);assert.equal(error,undefined);
    assert.equal(input().props.value,text);
  }
  input().props.onChange({target:{value:'27:'}});
  assert.equal(minutes,130);assert.ok(error);assert.equal(input().props.value,'27:');
  input().props.onChange({target:{value:'24:45'}});
  assert.equal(minutes,-5);assert.equal(error,undefined);
});
test('real duration handlers accept 2 hours 10 minutes and switch sign without manual conversion', () => {
  let minutes=0,error;
  const render=hookHarness(()=>c.EndpointAdjustment({label:'Variació',entry:false,minutes,mode:'DURATION',onChange:(value,invalid)=>{if(value!==null)minutes=value;error=invalid;}}));
  const field=label=>nodes(render(),n=>n.props?.['aria-label']===label)[0];
  field('Hores · Variació').props.onChange({target:{value:'2'}});
  field('Minuts · Variació').props.onChange({target:{value:'10'}});
  assert.equal(minutes,130);assert.equal(error,undefined);
  field('Signe · Variació').props.onChange({target:{value:'-'}});
  assert.equal(minutes,-130);
  field('Minuts · Variació').props.onChange({target:{value:'60'}});
  assert.ok(error);assert.equal(minutes,-130);
});
test('editor mode changes preserve the canonical adjustment and wire both endpoints to the existing model', () => {
  let day={...base,special:'MODIFICACION',modificationPlacement:'FINAL',extraHours:5/60};
  const render=hookHarness(()=>c.ModificationFields({day,year:2026,baseShift:'18:46–00:50',onChange:next=>day=next}));
  const mode=()=>nodes(render(),n=>n.props?.['aria-label']==='Introdueix l’ajust')[0];
  mode().props.onChange({target:{value:'CLOCK'}});
  let endpoint=nodes(render(),n=>n.type===c.EndpointAdjustment)[0];
  assert.equal(endpoint.props.minutes,5);assert.equal(endpoint.props.reference,1490);
  endpoint.props.onChange(130);
  assert.equal(day.extraHours,130/60);
  mode().props.onChange({target:{value:'MINUTES'}});
  assert.equal(nodes(render(),n=>n.type===c.EndpointAdjustment)[0].props.minutes,130);
  day={...day,modificationPlacement:'AMBOS',startExtraMinutes:5,endExtraMinutes:10};
  const endpoints=nodes(render(),n=>n.type===c.EndpointAdjustment);
  endpoints[0].props.onChange(15);
  assert.equal(day.startExtraMinutes,15);assert.equal(day.endExtraMinutes,10);
  nodes(render(),n=>n.type===c.EndpointAdjustment)[1].props.onChange(20);
  assert.equal(day.startExtraMinutes,15);assert.equal(day.endExtraMinutes,20);
});
