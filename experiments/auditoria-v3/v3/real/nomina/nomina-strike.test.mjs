// node --test real/nomina/nomina-strike.test.mjs
// strike-deductions.js (SHA 4c7fa05 verificado) y parseComputoFacts (extracto literal de economics-v2.js) reales; month-model-v3/resolved-rules-v3 sustituidos por stubs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as O from './original/strike-deductions.mjs';
import * as C from './candidate/strike-deductions.mjs';
import { parseComputoFacts as parseO } from './original/economics-v2.js';
import { parseComputoFacts as parseC } from './candidate/economics-v2.js';
const metrics = () => ({});
const day = (n, activity) => ({ date: `2026-10-${String(n).padStart(2, '0')}`, schedule: '18:46–00:50', metrics: metrics(), ...(activity ? { activity: { version: 1, working: true, ordinary: true, weeklyRest: false, scheduleResolved: true, vacation: false, ...activity } } : {}) });
const month = (over = {}, fill = 'AGCG') => ({ schema: 'computo-economic-facts-v1', producer: 'computo-aac', version: '1', period: '2026-10', profile: { percent: 85.81 },
  days: Array.from({ length: 31 }, (_, i) => over[i + 1] ?? day(i + 1, { status: fill })) });
const strikeDay = (n, status, minutes) => day(n, { status, strike: { version: 1, minutes, schedule: '18:46–00:50' } });

test('N1 · Nómina descarta el desglose de huelga cuando el estado es HUELGA_PARCIAL (parseComputoFacts real)', () => {
  const f = month({ 28: strikeDay(28, 'HUELGA_PARCIAL', 315) });
  const d = parseO(f).days[27].activity; assert.equal(d.status, 'HUELGA_PARCIAL'); assert.equal(d.strike, undefined);
});
test('N2 · mes con una huelga parcial → «completo, 0 €» (calculateStrike real)', () => {
  const r = O.calculateStrike({ facts: month({ 28: strikeDay(28, 'HUELGA_PARCIAL', 315) }), period: '2026-10' });
  assert.deepEqual([r.state, r.expected, r.visible], ['complete', 0, false]);
});
test('N3 · mes con todos los días REVISAR y sin huelga → «completo, 0 €» (real): ausencia de huelga = falta de información', () => {
  const r = O.calculateStrike({ facts: month({}, 'REVISAR'), period: '2026-10' });
  assert.deepEqual([r.state, r.expected], ['complete', 0]);
});
test('N4 · huelga completa con minutos conocidos: la fórmula actual produce un importe (referencia de regresión)', () => {
  const r = O.calculateStrike({ facts: month({ 28: strikeDay(28, 'HUELGA_LEGAL', 480) }), period: '2026-10' });
  assert.equal(r.units, 11.2); assert.equal(r.state, 'complete'); assert.equal(typeof r.expected, 'number');
});
test('N5 · huelga completa sin minutos → pendiente (no cero): el tratamiento actual es correcto', () => {
  const r = O.calculateStrike({ facts: month({ 28: strikeDay(28, 'HUELGA_LEGAL', null) }), period: '2026-10' });
  assert.equal(r.expected, null); assert.equal(r.state, 'partial');
});
// ---- candidato ----
test('C1 · candidato: huelga parcial → pendiente con motivo y minutos conservados; nunca 0 €', () => {
  const r = C.calculateStrike({ facts: month({ 28: strikeDay(28, 'HUELGA_PARCIAL', 315) }), period: '2026-10' });
  assert.deepEqual([r.state, r.expected, r.visible], ['pending', null, true]); assert.equal(r.partialDays[0].minutes, 315);
});
test('C2 · candidato: sin huelga pero con días sin resolver → parcial, no «completo 0 €»', () => {
  const r = C.calculateStrike({ facts: month({}, 'REVISAR'), period: '2026-10' }); assert.deepEqual([r.state, r.expected], ['partial', null]);
});
test('C3 · candidato: mes completo y resuelto sin huelga → completo 0 € (se conserva)', () => {
  const r = C.calculateStrike({ facts: month({}), period: '2026-10' }); assert.deepEqual([r.state, r.expected, r.visible], ['complete', 0, false]);
});
test('C4 · regresión: con huelga completa el candidato devuelve exactamente lo mismo que el original', () => {
  for (const minutes of [480, 364, 510, null]) {
    const f = month({ 28: strikeDay(28, 'HUELGA_LEGAL', minutes) });
    assert.equal(JSON.stringify(C.calculateStrike({ facts: f, period: '2026-10' })), JSON.stringify(O.calculateStrike({ facts: f, period: '2026-10' })));
  }
});
test('C5 · candidato: parseComputoFacts conserva strike.minutes también en HUELGA_PARCIAL', () => {
  assert.equal(parseC(month({ 28: strikeDay(28, 'HUELGA_PARCIAL', 315) })).days[27].activity.strike.minutes, 315);
});
