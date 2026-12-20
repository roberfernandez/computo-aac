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
