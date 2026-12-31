import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareLocalSapExport, prepareManualSapImport } from '../lib/sap-local-export.js';
import { minimalSapRecord } from '../lib/sap-cloud-sync.js';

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

function fullExport(year) {
  const days = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
  const valoraciones = Object.fromEntries(Array.from({length:12},(_,i)=>[`${year}-${String(i+1).padStart(2,"0")}`,[]]));
  valoraciones[`${year}-01`].push({Date:`/Date(${Date.UTC(year,0,1)})/`,LongText:"Trabajo",Number:"1",Wagetype:"TEST",Tmtype:"TEST"});
  return {ano:year,extraido:"2020-01-01T00:00:00.000Z",valoraciones,
    anuales:{calendario:Array.from({length:days},(_,i)=>({Date:`/Date(${Date.UTC(year,0,i+1)})/`,DayType:"",Teorico:"",Phtd:"",Type:""})),
      actividades:[{Campo1:`01.01.${year}`,Campo2:"18:46",Campo3:"24:50",Campo4:"Trabajo",Campo5:"",Campo6:"",Campo7:"",Extra1:""}],contingentes:[],leyenda:[]}};
}

test("manual import round trips own local exports without dropping annual data",()=>{
  for (const year of [2020,2021,2022,2023,2024,2025,2026]) {
    const input=fullExport(year);
    const saved=prepareManualSapImport(JSON.parse(prepareLocalSapExport({doc:input},year).json),year);
    assert.deepEqual(saved,input);
    assert.equal(prepareLocalSapExport({doc:saved},year).hasAnnualData,true);
    assert.deepEqual(prepareManualSapImport({...input,origen:"Consultes Bàsiques TMB - SAP"},year),saved);
    const cloud=minimalSapRecord({doc:saved,history:[]},year);
    assert.equal(Object.hasOwn(cloud.doc,"anuales"),false);
    assert.equal(Object.hasOwn(cloud.doc,"origen"),false);
  }
});

test("manual recovery rejects other years, incomplete calendars, and unexpected annual fields",()=>{
  const input=fullExport(2020);
  assert.throws(()=>prepareManualSapImport(input,2021),/corresponde a 2020/);
  assert.throws(()=>prepareManualSapImport({...input,origen:"otro"},2020));
  assert.throws(()=>prepareManualSapImport({...input,token:"PRIVATE"},2020));
  const bad=structuredClone(input);
  bad.anuales.calendario.pop();
  assert.throws(()=>prepareManualSapImport(bad,2020));
  const privateField=structuredClone(input);
  privateField.anuales.actividades[0].Pernr="PRIVATE";
  assert.throws(()=>prepareManualSapImport(privateField,2020),/unexpected-field/);
});
