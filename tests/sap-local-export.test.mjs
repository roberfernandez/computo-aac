import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareLocalSapExport } from '../lib/sap-local-export.js';

test('local SAP export downloads only the original document, not IndexedDB metadata', () => {
  const doc = {
    ano: 2021,
    extraido: '2026-12-30T09:00:00.000Z',
    valoraciones: { '2021-01': [{ Date: '2021-01-01', LongText: 'AGCG', Number: '1' }] },
    anuales: { calendario: Array.from({ length: 365 }, (_, i) => ({ day: i + 1 })), actividades: [], contingentes: [], leyenda: [] },
  };
  const record = {
    key: 'private-user:2021',
    doc,
    history: [{ extraido: doc.extraido, cambios: 0 }],
    sha256: 'private-digest',
  };
  const result = prepareLocalSapExport(record, 2021);
  assert.equal(result.filename, 'tmb-consultes-2021.json');
  assert.equal(result.hasAnnualData, true);
  assert.deepEqual(JSON.parse(result.json), doc);
  assert.doesNotMatch(result.json, /private-user|private-digest|"history"/);
});

test('local SAP export reports when annual calendar sections are missing', () => {
  const result = prepareLocalSapExport({
    doc: { ano: 2021, extraido: '2026-12-30T09:00:00.000Z', valoraciones: {} },
  }, 2021);
  assert.equal(result.hasAnnualData, false);
  const incomplete = prepareLocalSapExport({
    doc: { ano: 2021, extraido: '2026-12-30T09:00:00.000Z', valoraciones: {},
      anuales: { calendario: [], actividades: [], contingentes: [], leyenda: [] } },
  }, 2021);
  assert.equal(incomplete.hasAnnualData, false);
});

test('local SAP export refuses missing, wrong-year or malformed records', () => {
  assert.throws(() => prepareLocalSapExport(null, 2021), /No hay una extracción SAP local válida/);
  assert.throws(() => prepareLocalSapExport({ doc: { ano: 2020, extraido: 'x', valoraciones: {} } }, 2021), /No hay una extracción SAP local válida/);
  assert.throws(() => prepareLocalSapExport({ doc: { ano: 2021, extraido: 'x', valoraciones: [] } }, 2021), /No hay una extracción SAP local válida/);
});

test('local SAP export uses the selected historical year and leap-year calendar length', () => {
  for (const [year,days] of [[2020,366],[2021,365],[2022,365],[2023,365],[2024,366],[2025,365],[2026,365]]) {
    const doc = {
      ano: year,
      extraido: '2026-12-30T09:00:00.000Z',
      valoraciones: {},
      anuales: {
        calendario: Array.from({ length: days }, (_, i) => ({ day: i + 1 })),
        actividades: [],
        contingentes: [],
        leyenda: [],
      },
    };
    const result = prepareLocalSapExport({ doc }, year);
    assert.equal(result.filename, `tmb-consultes-${year}.json`);
    assert.equal(result.hasAnnualData, true);
    assert.deepEqual(JSON.parse(result.json), doc);
  }
});
