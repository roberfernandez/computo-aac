// node --test audit/calc-audit.test.mjs
// Los fragmentos marcados "PORT" son copia literal de funciones de nomina@main (SHA 61abe85) para reproducir un comportamiento.
// Ejecutarlos contra el código real en CI es el paso siguiente. "ACTUAL" = documenta el comportamiento observado en el código leído.
import test from 'node:test';
import assert from 'node:assert/strict';

// PORT payroll-rates.js
const INCREASE_2027 = 1.045;
const increase2027 = (value, decimals = 2) => Math.round((value * INCREASE_2027 + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;
// PORT resolved-rules-v3.js
const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
const validDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
function anniversary(birth, years) { const y = +birth.slice(0, 4) + years, m = +birth.slice(5, 7), day = Math.min(+birth.slice(8), new Date(Date.UTC(y, m, 0)).getUTCDate()); return `${y}-${birth.slice(5, 7)}-${String(day).padStart(2, '0')}`; }
function seniorityAt(joined, date) { if (!validDate(joined) || !validDate(date)) return null; let years = +date.slice(0, 4) - +joined.slice(0, 4); if (anniversary(joined, years) > date) years--; return { quarters: Math.max(0, Math.floor(years / 4)), initialBiennium: years >= 2 && years < 4 }; }
function payableSeniority(joined, period) { const date = joined?.endsWith('-01') ? period + '-01' : new Date(Date.UTC(+period.slice(0, 4), +period.slice(5) - 1, 0)).toISOString().slice(0, 10); return seniorityAt(joined, date); }
// PORT month-model-v3.js
function payableSeniorityForExtra(joined, period) {
  if (!joined || !/^\d{4}-\d{2}-\d{2}$/.test(joined)) return null;
  const y = +period.slice(0, 4), m = +period.slice(5);
  const effectDate = joined.endsWith('-01') ? `${period}-01` : new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10);
  let years = +effectDate.slice(0, 4) - +joined.slice(0, 4);
  const ann = `${+joined.slice(0, 4) + years}-${joined.slice(5)}`;
  if (ann > effectDate) years--;
  return { quarters: Math.max(0, Math.floor(years / 4)), initialBiennium: years >= 2 && years < 4 };
}

test('C-01 · antigüedad: dos implementaciones duplicadas divergen (fuzz sobre fechas de alta y periodos)', () => {
  const diffs = [];
  for (let y = 1998; y <= 2024; y++) for (const md of ['01-01', '02-28', '02-29', '03-01', '06-15', '12-31']) {
    const joined = `${y}-${md}`; if (!validDate(joined)) continue;
    for (let py = 2024; py <= 2027; py++) for (let pm = 1; pm <= 12; pm++) {
      const period = `${py}-${String(pm).padStart(2, '0')}`;
      const a = payableSeniority(joined, period), b = payableSeniorityForExtra(joined, period);
      if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ joined, period, a, b });
    }
  }
  console.log('C-01 divergencias:', diffs.length, JSON.stringify(diffs.slice(0, 3)));
  assert.ok(diffs.length > 0, 'las dos funciones deberían ser equivalentes; si este test falla, la divergencia ya no existe');
  assert.ok(diffs.every(d => d.joined.endsWith('-02-29')));
});

test('C-02 · tarifas 2027: redondeo a céntimos tras +4,5 % frente a conservar decimales (la nocturnidad sí los conserva)', () => {
  const rows = [['Hora Nona', 10.35], ['Plus Convenio', 3.81], ['Festivo Trabajado E', 60], ['Dia Especial', 202.39], ['Festivo Oficial', 90]]
    .map(([n, r]) => ({ n, exact: r * INCREASE_2027, cents: increase2027(r), diffPerUnit: +(increase2027(r) - r * INCREASE_2027).toFixed(5) }));
  console.table(rows);
  assert.ok(rows.some(r => Math.abs(r.diffPerUnit) >= 0.004));
  assert.equal(increase2027(2.8358, 4), 2.9634);
});

test('C-03 · huelga: redondear la tarifa horaria a céntimos antes de multiplicar (strike-deductions.js)', () => {
  const bases = [1485.15, 167.03, 287.51, 133.10, 75.14], units = round(8 * 1.4);
  const rounded = bases.reduce((s, b) => s + round(units * round(b / 228)), 0);
  const exact = bases.reduce((s, b) => s + round(units * (b / 228)), 0);
  console.log('C-03 jornada 8 h:', { units, rounded: round(rounded), exact: round(exact), diff: round(rounded - exact) });
  assert.notEqual(round(rounded), round(exact));
});

test('C-04 · huelga: sin días de huelga y con jornadas sin resolver devuelve "complete" con 0 €', () => {
  // PORT literal de la rama de calculateStrike
  const checked = { days: Array.from({ length: 31 }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, activity: { status: 'REVISAR' } })) };
  const strikes = checked.days.filter(d => d.activity?.status === 'HUELGA_LEGAL');
  const out = !strikes.length ? { visible: false, expected: 0, state: 'complete' } : null;
  assert.deepEqual(out, { visible: false, expected: 0, state: 'complete' });
  assert.equal(checked.days.every(d => d.activity.status === 'REVISAR'), true);   // todos los días pendientes de revisar y aun así "completo"
});

test('C-05 · enumeraciones nuevas del contrato se degradan a null sin avisar (parseComputoFacts)', () => {
  const map = a => ({ mode: ['PROPORTIONAL', 'E'].includes(a) ? a : null, base: ['AGCG', 'DCOM', 'FEST', 'REVISAR'].includes(a) ? a : null });
  assert.deepEqual(map('E2'), { mode: null, base: null });
});

test('C-06 · suma en coma flotante en aggregateFacts (salvo nightPayableHours, que usa céntimos)', () => {
  const sum = [0.1, 0.2].reduce((a, b) => a + b, 0);
  assert.notEqual(sum, 0.3); assert.ok(Math.abs(sum - 0.3) < 1e-12);
  const quarters = [0.25, 0.5, 1.75].reduce((a, b) => a + b, 0); assert.equal(quarters, 2.5);   // Hora Nona en cuartos: exacta en binario
});

test('C-07 · paga de diciembre: factor 1,3333 frente a 4/3 y base sin redondear a céntimos', () => {
  const base = 1485.15, a = base * 1.3333, b = base * 4 / 3;
  console.log('C-07', { a, b, diff: round(b - a) });
  assert.ok(Math.abs(b - a) > 0.04);
});
