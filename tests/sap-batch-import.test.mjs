import test from "node:test";
import assert from "node:assert/strict";
import {sapBatchYears,createSapBatch,nextSapBatchYear,completeSapBatchYear,saveSapBatch,readSapBatch,clearSapBatch} from "../lib/sap-batch-import.js";
function storage() {
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
}
test("years extend from 2020 to current exercise",()=>{
  assert.deepEqual(sapBatchYears(2027),[2020,2021,2022,2023,2024,2025,2026,2027]);
  assert.equal(sapBatchYears(2028).at(-1),2028);
});
test("only selected unique years, oldest first",()=>{
  const b=createSapBatch([2027,2020,2027,2024],2027);
  assert.deepEqual(b.years,[2020,2024,2027]);
  assert.throws(()=>createSapBatch([2019],2027));
  assert.throws(()=>createSapBatch([2028],2027));
  assert.throws(()=>createSapBatch([],2027));
});
test("checkpoint survives reload without repeating completed years",()=>{
  const s=storage();
  let b=createSapBatch([2020,2023,2027],2027);
  b=completeSapBatchYear(b,2020);
  saveSapBatch(s,"a",b);
  b=readSapBatch(s,"a",2027);
  assert.equal(nextSapBatchYear(b),2023);
  assert.equal(readSapBatch(s,"b",2027),null);
  assert.throws(()=>completeSapBatchYear(b,2027));
  assert.throws(()=>completeSapBatchYear(b,2020));
  b=completeSapBatchYear(completeSapBatchYear(b,2023),2027);
  assert.equal(nextSapBatchYear(b),null);
  clearSapBatch(s,"a");
  assert.equal(readSapBatch(s,"a",2027),null);
});
test("invalid stored checkpoint cannot skip years",()=>{
  const s=storage();
  saveSapBatch(s,"a",{years:[2020,2021],completed:[2021]});
  assert.equal(readSapBatch(s,"a",2027),null);
});

import {beginSapImportIntent,readSapImportIntent,sapImportExtractionReady} from "../lib/sap-import-intent.js";
test("batch create requires a new extraction, unlike a single create",()=>{
  const s=storage(),stamp="2027-01-01T18:00:00.000Z",now=Date.parse(stamp);
  beginSapImportIntent(s,"a",2020,stamp,now,"create",true);
  const intent=readSapImportIntent(s,"a",2020,now);
  assert.equal(intent.batch,true);
  assert.equal(sapImportExtractionReady(intent,"2026-12-31T18:00:00.000Z"),false);
  assert.equal(sapImportExtractionReady(intent,stamp),false);
  assert.equal(sapImportExtractionReady(intent,"2027-01-01T18:01:00.000Z"),true);
  beginSapImportIntent(s,"a",2020,"",now,"create");
  assert.equal(readSapImportIntent(s,"a",2020,now).batch,undefined);
});
