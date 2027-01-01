// Account-scoped checkpoint for the annual SAP import sequence. No payroll or credentials.
export function sapBatchYears(currentYear) {
  if (!Number.isInteger(currentYear) || currentYear < 2020 || currentYear > 2100) throw Error("invalid year");
  return Array.from({length:currentYear-2019},(_,i)=>2020+i);
}
export function createSapBatch(years,currentYear) {
  const allowed=new Set(sapBatchYears(currentYear));
  if (!Array.isArray(years)||!years.length||years.some(y=>!allowed.has(y))) throw Error("invalid selection");
  return {years:[...new Set(years)].sort((a,b)=>a-b),completed:[]};
}
export function nextSapBatchYear(batch) {
  return batch.years.find(y=>!batch.completed.includes(y))??null;
}
export function completeSapBatchYear(batch,year) {
  if(nextSapBatchYear(batch)!==year) throw Error("unexpected completion");
  return {...batch,completed:[...batch.completed,year]};
}
const key=uid=>"computo-sap-batch-v1:"+uid;
export function saveSapBatch(storage,uid,batch) {
  if(!uid) throw Error("missing account");
  storage.setItem(key(uid),JSON.stringify(batch));
}
export function readSapBatch(storage,uid,currentYear) {
  if(!uid)return null;
  try {
    const raw=JSON.parse(storage.getItem(key(uid))||"null");
    if(!raw)return null;
    let batch=createSapBatch(raw.years,currentYear);
    if(!Array.isArray(raw.completed))return null;
    for(const year of raw.completed)batch=completeSapBatchYear(batch,year);
    return batch;
  }catch{return null;}
}
export function clearSapBatch(storage,uid) {
  if(uid)storage.removeItem(key(uid));
}
