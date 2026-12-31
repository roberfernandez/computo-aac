// node --test real/sap-ports.test.mjs
// Funciones copiadas literalmente de computo-aac@main (lib/sap-calendar-import.js, blob a0f937b; la herramienta de lectura
// truncó el archivo después de compareCalendarDays, por lo que NO se puede verificar su SHA completo) y de nomina@main.
import test from 'node:test';
import assert from 'node:assert/strict';

function parseClock(value) { if (value == null || value === '') return null; const m = /^(\d{1,3}):([0-5]\d)$/.exec(String(value).trim()); if (!m) throw new Error('hora'); return Number(m[1]) * 60 + Number(m[2]); }
function sapUnits(rows, label) {
  const values = rows.filter(row => row.longText === label).map(row => Number(row.number.replace(',', '.')));
  return values.length && values.every(Number.isFinite) ? Math.round(values.reduce((t, v) => t + v, 0) * 100) / 100 : null;
}
function recordPartialStrike(day, segments, theoretical, valuations) {
  if (!theoretical || day.baseStatus !== 'AGCG') return false;
  const ordered = [...segments].sort((a, b) => a.startMinutes - b.startMinutes);
  const worked = [], strike = [], gaps = [];
  let cursor = theoretical.startMinutes;
  for (const { description, startMinutes: start, endMinutes: end } of ordered) {
    if (start == null || start < cursor || end > theoretical.endMinutes) return false;
    if (start > cursor) gaps.push([cursor, start]);
    const target = description === 'Huelga Legal' ? strike : worked;
    target.push([start, end]);
    cursor = end;
  }
  if (cursor < theoretical.endMinutes) gaps.push([cursor, theoretical.endMinutes]);
  if (!worked.length || !strike.length) return false;
  day.status = 'HUELGA_PARCIAL';
  day.sapIncident = { label: 'Huelga Legal', worked, strike, gaps,
    balance: sapUnits(valuations, 'Cómputo periodo actual'), night: sapUnits(valuations, 'Nocturnidad Variable'),
    nona: sapUnits(valuations, 'Prima Hora Nona'), workedFestiu: sapUnits(valuations, 'Plus Festivo Trabajado') ?? 0 };
  day.sapPlusConvenio = sapUnits(valuations, 'Plus Convenio') ?? 0;
  return true;
}
export function resolveSapReviewDays(proposal, plan, periods = []) {
  const target = { ...plan };
  const pending = new Map(proposal.provenance.filter(source =>
    source.activityCovered && !source.reviewFlags.length).map(source => [source.date, source]));
  const dates = [];
  for (const [month, part] of Object.entries(plan ?? {})) {
    const proposedDays = proposal.yearPlan[month]?.days;
    if (!Array.isArray(part?.days) || !proposedDays) continue;
    const proposals = new Map(proposedDays.map(day => [day.day, day]));
    const days = part.days.map(day => {
      if (day.status !== 'REVISAR' || day.manualEdited) return day;
      const date = `${proposal.year}-${String(month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;
      const proposed = proposals.get(day.day);
      if (!pending.has(date) || !proposed || proposed.status === 'REVISAR') return day;
      let periodId = day.periodId;
      if (proposed.periodId) {
        const period = proposal.periods.find(item => item.id === proposed.periodId);
        const samePeriod = period && periods.find(item =>
          item.kind === period.kind && item.start === period.start && item.end === period.end &&
          (item.periodYear ?? 'ACTUAL') === (period.periodYear ?? 'ACTUAL') &&
          (item.priorOrigin ?? null) === (period.priorOrigin ?? null));
        if (!samePeriod || (periodId && periodId !== samePeriod.id)) return day;
        periodId = samePeriod.id;
      } else if (periodId) return day;
      const note = typeof day.note === 'string' ? day.note : '';
      const personal = note.startsWith('SAP CalendarioSet ·') ? note.split('\n\n').slice(1).join('\n\n') : note;
      dates.push(date);
      return { ...proposed, ...(periodId ? { periodId } : {}), ...(personal ? { note: `${proposed.note}\n\n${personal}` } : {}) };
    });
    if (days.some((day, index) => day !== part.days[index])) target[month] = { ...part, days };
  }
  return { plan: target, periods, dates };
}

const seg = (description, a, b) => ({ description, startMinutes: parseClock(a), endMinutes: parseClock(b) });
test('SAP-01 · 02/05/2028: trabajo 18:46–19:15 + huelga 19:35–24:50 se reconoce con intervalos exactos y el hueco NO se asigna a huelga (si el horario teórico lo cubre)', () => {
  const day = { baseStatus: 'AGCG' }, th = { startMinutes: parseClock('18:46'), endMinutes: parseClock('24:50') };
  assert.equal(recordPartialStrike(day, [seg('Trabajo', '18:46', '19:15'), seg('Huelga Legal', '19:35', '24:50')], th, []), true);
  assert.deepEqual(JSON.parse(JSON.stringify(day.sapIncident)).worked, [[1126, 1155]]);
  assert.deepEqual(JSON.parse(JSON.stringify(day.sapIncident)).strike, [[1175, 1490]]);
  assert.deepEqual(JSON.parse(JSON.stringify(day.sapIncident)).gaps, [[1155, 1175]]);
});
test('SAP-02 · si el horario teórico termina antes que la huelga (p. ej. 24:30), el día queda en REVISAR: la hipótesis depende de CalendarioSet', () => {
  const day = { baseStatus: 'AGCG' }, th = { startMinutes: parseClock('18:46'), endMinutes: parseClock('24:30') };
  assert.equal(recordPartialStrike(day, [seg('Trabajo', '18:46', '19:15'), seg('Huelga Legal', '19:35', '24:50')], th, []), false);
});
test('SAP-03 · sin horario teórico interpretable o base distinta de AGCG, se rechaza (REVISAR) en lugar de inventar', () => {
  assert.equal(recordPartialStrike({ baseStatus: 'AGCG' }, [seg('Trabajo', '18:46', '19:15'), seg('Huelga Legal', '19:35', '24:50')], null, []), false);
  assert.equal(recordPartialStrike({ baseStatus: 'DCOM' }, [seg('Trabajo', '18:46', '19:15'), seg('Huelga Legal', '19:35', '24:50')], { startMinutes: 1126, endMinutes: 1490 }, []), false);
});
test('SAP-04 · solapamiento entre trabajo y huelga → REVISAR', () => {
  assert.equal(recordPartialStrike({ baseStatus: 'AGCG' }, [seg('Trabajo', '18:46', '19:40'), seg('Huelga Legal', '19:35', '24:50')], { startMinutes: 1126, endMinutes: 1490 }, []), false);
});

// PORT nomina/src/strike-deductions.js (rama inicial)
function strikeBranch(checkedDays) {
  const strikes = checkedDays.filter(d => d.activity?.status === 'HUELGA_LEGAL');
  if (!strikes.length) return { visible: false, expected: 0, state: 'complete', rows: [], days: [] };
  return null;
}
test('N-01 · Nómina ignora «HUELGA_PARCIAL»: un mes con solo huelga parcial devuelve «completo, 0 €» (si Còmput exporta ese estado tal cual)', () => {
  const days = [{ date: '2028-05-02', activity: { status: 'HUELGA_PARCIAL' } }];
  assert.deepEqual(strikeBranch(days), { visible: false, expected: 0, state: 'complete', rows: [], days: [] });
});

const proposalFor = (over = {}) => ({ year: 2020, provenance: [{ date: '2020-02-03', activityCovered: true, reviewFlags: [] }, { date: '2020-02-04', activityCovered: true, reviewFlags: ['x'] }],
  yearPlan: { 2: { days: [{ day: 3, status: 'AGCG', note: 'SAP CalendarioSet · AGCG' }, { day: 4, status: 'AGCG', note: 'SAP CalendarioSet · AGCG' }] } }, periods: [], ...over });
const planFor = days => ({ 2: { days } });
test('R-01 · resolveSapReviewDays: solo cambia REVISAR resolubles; conserva nota personal; no muta la entrada', () => {
  const plan = planFor([{ day: 3, status: 'REVISAR', note: 'SAP CalendarioSet · REVISAR\n\nmi nota' }, { day: 4, status: 'REVISAR', note: '' }, { day: 5, status: 'RJ', note: 'x' }]);
  const snap = JSON.stringify(plan), r = resolveSapReviewDays(proposalFor(), plan);
  assert.equal(JSON.stringify(plan), snap);
  assert.deepEqual(r.dates, ['2020-02-03']); assert.equal(r.plan[2].days[0].status, 'AGCG'); assert.match(r.plan[2].days[0].note, /mi nota$/);
  assert.equal(r.plan[2].days[1].status, 'REVISAR'); assert.equal(r.plan[2].days[2].status, 'RJ');
});
test('R-02 · un día con manualEdited no se toca', () => {
  const r = resolveSapReviewDays(proposalFor(), planFor([{ day: 3, status: 'REVISAR', manualEdited: true, note: 'a' }]));
  assert.deepEqual(r.dates, []);
});
test('R-03 · nota sin prefijo SAP se trata como personal completa (podría duplicar una nota automática antigua)', () => {
  const r = resolveSapReviewDays(proposalFor(), planFor([{ day: 3, status: 'REVISAR', note: 'SAP CalendarioSet v0 · REVISAR (formato antiguo)' }]));
  assert.match(r.plan[2].days[0].note, /formato antiguo\)$/); assert.equal(r.plan[2].days[0].note.split('SAP CalendarioSet').length - 1, 2);
});
test('R-04 · periodo propuesto que no existe en el calendario guardado: el día se queda en REVISAR (no se crea periodo)', () => {
  const p = proposalFor({ periods: [{ id: 'n', kind: 'VACACIONES', start: '2020-02-03', end: '2020-02-09' }] }); p.yearPlan[2].days[0].periodId = 'n';
  const r = resolveSapReviewDays(p, planFor([{ day: 3, status: 'REVISAR', note: '' }]), []);
  assert.deepEqual(r.dates, []);
});
