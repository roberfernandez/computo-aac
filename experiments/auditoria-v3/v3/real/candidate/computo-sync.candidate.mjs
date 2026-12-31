import { authenticatedUserId, readSharedSession, SUPABASE_PUBLIC_KEY, SUPABASE_URL } from "../erased/tmb-session.mjs";

const PREFIXES = ["metro-payroll-facts-v1-", "metro-year-", "metro-periods-", "metro-prior-", "metro-detector-version-", "metro-cycle-phase-", "metro-calendar-backup-"];
const EXACT = new Set(["metro-profile-v1", "metro-profile-v2"]);
const PENDING_KEY = "computo-sync-pending-v1";
const PENDING_DELETE_KEY = "computo-sync-pending-delete-v1";
function pendingKeys(){ try { const v=JSON.parse(localStorage.getItem(PENDING_KEY)||"[]"); return Array.isArray(v)?v.filter((x)=>typeof x==="string"):[]; } catch { return []; } }
function markPending(key){
  // A restored key supersedes any deletion queued while the calendar was absent.
  clearPendingDelete(key);
  localStorage.setItem(PENDING_KEY, JSON.stringify([...new Set([...pendingKeys(),key])]));
}
export function markStorageKeyPending(key){ if(isComputoStorageKey(key)) markPending(key); }
function clearPending(key){ localStorage.setItem(PENDING_KEY, JSON.stringify(pendingKeys().filter(k=>k!==key))); }
function pendingDeletes(){ try { const v=JSON.parse(localStorage.getItem(PENDING_DELETE_KEY)||"[]"); return Array.isArray(v)?v.filter((x)=>typeof x==="string"):[]; } catch { return []; } }
function markPendingDelete(key){ localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify([...new Set([...pendingDeletes(),key])])); clearPending(key); }
function clearPendingDelete(key){ localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify(pendingDeletes().filter(k=>k!==key))); }
export function isComputoStorageKey(key){ return EXACT.has(key) || PREFIXES.some(prefix=>key.startsWith(prefix)); }
function headers(token){ return { apikey:SUPABASE_PUBLIC_KEY, Authorization:`Bearer ${token}`, "Content-Type":"application/json", Prefer:"resolution=merge-duplicates,return=minimal" }; }
function encodePayload(raw){ try { return JSON.parse(raw); } catch { return { __raw: raw }; } }
function isDeletedPayload(payload){
  return !!payload && typeof payload === "object" && !Array.isArray(payload) && (payload).__deleted === true;
}
function decodePayload(payload){
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload;
    if (Object.keys(record).length === 1 && typeof record.__raw === "string") return record.__raw;
  }
  return JSON.stringify(payload);
}
export function sameJson(left,right) {
  if(left===right) return true;
  if(!left || !right || typeof left!=="object" || typeof right!=="object") return false;
  if(Array.isArray(left) || Array.isArray(right))
    return Array.isArray(left) && Array.isArray(right) && left.length===right.length && left.every((v,i)=>sameJson(v,right[i]));
  const a=left,b=right,keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.prototype.hasOwnProperty.call(b,k) && sameJson(a[k],b[k]));
}

// Store metadata first and the calendar last. A failed quota write must never
// leave a new year label paired with the preceding year's calendar.
export function storeCalendarYearSnapshot(year, raw, metadata = {}) {
  const yearKey=`metro-year-${year}`;
  if(!Number.isInteger(year) || Object.keys(metadata).some(key=>
    key!==`metro-detector-version-${year}` && !new RegExp(`^metro-cycle-phase-${year}-[KLMN]$`).test(key)))
    throw new Error("Invalid calendar snapshot keys");
  const previousYear=localStorage.getItem(yearKey), keys=[...Object.keys(metadata),yearKey];
  const write=()=>{
    const entries={
      ...metadata,
      [PENDING_KEY]:JSON.stringify([...new Set([...pendingKeys(),...keys])]),
      [PENDING_DELETE_KEY]:JSON.stringify(pendingDeletes().filter(key=>!keys.includes(key))),
      [yearKey]:raw,
    };
    const before=new Map(Object.keys(entries).map(key=>[key,localStorage.getItem(key)]));
    const written=[];
    try { for(const [key,value] of Object.entries(entries)){localStorage.setItem(key,value);written.push(key);} }
    catch(error){
      // The large year write is last and setItem is atomic on failure.
      for(const key of written)localStorage.removeItem(key);
      for(const key of written){const old=before.get(key);if(old!==null&&old!==undefined)localStorage.setItem(key,old);}
      throw error;
    }
  };
  try { write(); }
  catch(error){
    if(!(error instanceof DOMException && error.name==="QuotaExceededError"))throw error;
    return (async()=>{
      const session=readSharedSession();
      const userId=session?await authenticatedUserId(session):null;
      if(!session||!userId)throw error;
      // Only a derived local payroll cache proven equal to this account's
      // current cloud copy may be released. Calendars and backups stay intact.
      const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload&storage_key=like.metro-payroll-facts-v1-*&user_id=eq.${encodeURIComponent(userId)}`,{
        headers:headers(session.access_token),cache:"no-store"
      });
      if(!response.ok)throw error;
      const remote=await response.json();
      if(localStorage.getItem(yearKey)!==previousYear)throw new Error("Calendar changed while recovering storage");
      const candidates=remote.flatMap(row=>{
        if(!/^metro-payroll-facts-v1-\d{4}$/.test(row.storage_key)||isDeletedPayload(row.payload)||pendingKeys().includes(row.storage_key))return [];
        const cached=localStorage.getItem(row.storage_key),source=localStorage.getItem(`metro-year-${row.storage_key.slice(-4)}`);
        if(cached===null||source===null)return [];
        try { return sameJson(JSON.parse(cached),row.payload)?[{key:row.storage_key,raw:cached}]:[]; } catch {return [];}
      }).sort((a,b)=>b.raw.length-a.raw.length);
      for(const candidate of candidates){
        // Recheck immediately before removal: a newer unsynchronised edit wins.
        if(pendingKeys().includes(candidate.key)||localStorage.getItem(candidate.key)!==candidate.raw)continue;
        localStorage.removeItem(candidate.key);
        try { write();return; }
        catch(retryError){if(!(retryError instanceof DOMException&&retryError.name==="QuotaExceededError"))throw retryError;}
      }
      throw error;
    })();
  }
}


// ===== CANDIDATO (no aplicado): fusión por día + commit atómico año+periodos por sello updated_at =====
const BASE_PREFIX = "computo-sync-base-v1:", CONFLICT_KEY = "computo-sync-conflicts-v1";
const isVersioned = (k) => /^metro-(year|periods)-\d{4}$/.test(k);
function readBase(k){ try { return JSON.parse(localStorage.getItem(BASE_PREFIX+k)||"null"); } catch { return null; } }
function writeBase(k,raw,stamp){ try { localStorage.setItem(BASE_PREFIX+k, JSON.stringify({raw,stamp})); } catch { /* sin cuota: se degrada a la ruta actual */ } }
function appendConflicts(items){
  if(!items.length) return;
  let cur=[]; try { cur=JSON.parse(localStorage.getItem(CONFLICT_KEY)||"[]"); } catch {}
  try { localStorage.setItem(CONFLICT_KEY, JSON.stringify([...cur,...items.map(x=>({...x,at:new Date().toISOString()}))].slice(-200))); } catch {}
}
function pickDay(b,l,r,ctx,log){
  if(sameJson(l,r)) return l;
  if(sameJson(l,b)) return r;
  if(sameJson(r,b)) return l;
  const lm=!!l?.manualEdited, rm=!!r?.manualEdited;
  let keep=l, lost=r, why="local-pending";
  if(rm&&!lm){ keep=r; lost=l; why="remote-manual"; }
  else if(lm&&!rm){ why="local-manual"; }
  else if(l?.editedAt&&r?.editedAt&&r.editedAt>l.editedAt){ keep=r; lost=l; why="newer-editedAt"; }
  log.push({...ctx,why,kept:keep,lost});
  return keep;
}
export function mergeYear(base,local,remote,log){
  const out={}, months=new Set([...Object.keys(base||{}),...Object.keys(local||{}),...Object.keys(remote||{})]);
  for(const m of months){
    const b=base?.[m], l=local?.[m], r=remote?.[m];
    if(sameJson(l,r)){ if(l!==undefined) out[m]=l; continue; }
    if(sameJson(l,b)){ if(r!==undefined) out[m]=r; continue; }
    if(sameJson(r,b)){ if(l!==undefined) out[m]=l; continue; }
    const idx=(p)=>new Map((p?.days||[]).map(d=>[d.day,d]));
    const bd=idx(b), ld=idx(l), rd=idx(r);
    const nums=[...new Set([...bd.keys(),...ld.keys(),...rd.keys()])].sort((x,y)=>x-y);
    const days=nums.map(n=>pickDay(bd.get(n),ld.get(n),rd.get(n),{key:"year",month:m,day:n},log)).filter(Boolean);
    out[m]={...(r||{}),...(l||{}),original:sameJson(l?.original,b?.original)?r?.original:l?.original,confirmed:!!(l?.confirmed||r?.confirmed),days};
  }
  return out;
}
export function mergePeriods(base,local,remote,log){
  const idx=(a)=>new Map((a||[]).map(p=>[p.id,p]));
  const bd=idx(base), ld=idx(local), rd=idx(remote), ids=new Set([...bd.keys(),...ld.keys(),...rd.keys()]), out=[];
  for(const id of ids){
    const b=bd.get(id), l=ld.get(id), r=rd.get(id);
    let pick;
    if(sameJson(l,r)) pick=l; else if(sameJson(l,b)) pick=r; else if(sameJson(r,b)) pick=l;
    else { pick=l; log.push({key:"periods",id,why:"local-pending",kept:l,lost:r}); }
    if(pick!==undefined) out.push(pick);
  }
  return out.sort((a,b)=>String(a.start).localeCompare(String(b.start))||String(a.id).localeCompare(String(b.id)));
}
async function pushBundle(year){
  const yk=`metro-year-${year}`, pk=`metro-periods-${year}`;
  const session=readSharedSession();
  if(!session){ markPending(yk); if(localStorage.getItem(pk)!==null) markPending(pk); return false; }
  const userId=await authenticatedUserId(session);
  if(!userId){ markPending(yk); if(localStorage.getItem(pk)!==null) markPending(pk); return false; }
  for(let attempt=0;attempt<4;attempt++){
    const resp=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload,updated_at&user_id=eq.${encodeURIComponent(userId)}&storage_key=in.(${yk},${pk})`,{headers:headers(session.access_token),cache:"no-store"});
    if(!resp.ok) throw new Error(`sync bundle read ${resp.status}`);
    const rows=await resp.json(), rY=rows.find(r=>r.storage_key===yk), rP=rows.find(r=>r.storage_key===pk);
    const lyRaw=localStorage.getItem(yk), lpRaw=localStorage.getItem(pk);
    const ly=lyRaw===null?undefined:JSON.parse(lyRaw), lp=lpRaw===null?undefined:JSON.parse(lpRaw);
    const bY=readBase(yk), bP=readBase(pk), log=[];
    const ry=rY&&!isDeletedPayload(rY.payload)?rY.payload:undefined, rp=rP&&!isDeletedPayload(rP.payload)?rP.payload:undefined;
    const mY=ly===undefined?ry:ry===undefined?ly:(bY&&rY.updated_at===bY.stamp?ly:mergeYear(bY?JSON.parse(bY.raw):undefined,ly,ry,log));
    const mP=lp===undefined?rp:rp===undefined?lp:(bP&&rP.updated_at===bP.stamp?lp:mergePeriods(bP?JSON.parse(bP.raw):undefined,lp,rp,log));
    if(mY===undefined&&mP===undefined) return false;
    const res=await fetch(`${SUPABASE_URL}/rest/v1/rpc/computo_calendar_commit`,{method:"POST",headers:{...headers(session.access_token),Prefer:"return=representation"},
      body:JSON.stringify({p_year:year,p_expected:{plan:rY?.updated_at??null,periods:rP?.updated_at??null},p_plan:mY??{},p_periods:mP??[]})});
    if(res.status===409) continue;
    if(!res.ok){ markPending(yk); markPending(pk); throw new Error(`sync bundle ${res.status}`); }
    const stamps=await res.json();
    if(mY!==undefined){ const raw=JSON.stringify(mY); localStorage.setItem(yk,raw); writeBase(yk,raw,stamps.plan); clearPending(yk); }
    if(mP!==undefined){ const raw=JSON.stringify(mP); localStorage.setItem(pk,raw); writeBase(pk,raw,stamps.periods); clearPending(pk); }
    appendConflicts(log);
    return true;
  }
  markPending(yk); markPending(pk);
  throw new Error("sync bundle: conflicto sin resolver tras 4 intentos");
}
function applyVersionedPairs(remote){
  let incomplete=false;
  const years=new Set(remote.map(r=>/^metro-(?:year|periods)-(\d{4})$/.exec(r.storage_key)?.[1]).filter(Boolean));
  for(const y of years){
    const items=[`metro-year-${y}`,`metro-periods-${y}`].map(k=>({k,row:remote.find(r=>r.storage_key===k)})).filter(x=>x.row&&!isDeletedPayload(x.row.payload)&&!pendingKeys().includes(x.k));
    const before=items.map(x=>[x.k,localStorage.getItem(x.k)]);
    try{
      for(const x of items){
        const incoming=decodePayload(x.row.payload), cur=localStorage.getItem(x.k);
        if(cur!==null&&cur!==incoming&&!sameJson(JSON.parse(cur),x.row.payload)) localStorage.setItem("computo-sync-backup-v1:"+x.k,cur);
        localStorage.setItem(x.k,incoming);
      }
      for(const x of items) writeBase(x.k,decodePayload(x.row.payload),x.row.updated_at);
    }catch(error){
      for(const [k,v] of before){ if(v===null) localStorage.removeItem(k); else localStorage.setItem(k,v); }
      if(error instanceof DOMException&&error.name==="QuotaExceededError"){ incomplete=true; missingCalendars.add(Number(y)); continue; }
      throw error;
    }
  }
  return incomplete;
}
// ===== fin candidato =====
async function pushStorageKeyNow(key){
  if(!isComputoStorageKey(key)) return false;
  const bundle=/^metro-(?:year|periods)-(\d{4})$/.exec(key);
  if(bundle) return pushBundle(Number(bundle[1]));
  const session=readSharedSession(), raw=localStorage.getItem(key);
  if(raw===null) return false;
  clearPendingDelete(key);
  if(!session){ markPending(key); return false; }
  try {
    const userId=await authenticatedUserId(session); if(!userId){ markPending(key); return false; }
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})});
    if(!response.ok){ markPending(key); throw new Error(`sync push ${response.status}`); }
  } catch(error){ markPending(key); throw error; }
  clearPending(key);
  return true;
}

// Payroll snapshots are whole-year replacements. Serialize their writes so an
// older response cannot overwrite a later manual correction on another device.
const payrollWrites = new Map();
export function pushStorageKey(key) {
  if (!key.startsWith("metro-payroll-facts-v1-")) return pushStorageKeyNow(key);
  const previous = payrollWrites.get(key) || Promise.resolve(false);
  const next = previous.catch(() => false).then(() => pushStorageKeyNow(key));
  payrollWrites.set(key, next);
  void next.finally(() => { if (payrollWrites.get(key) === next) payrollWrites.delete(key); }).catch(() => {});
  return next;
}

// Upload a generated payroll snapshot without requiring another localStorage copy.
export function pushPayrollSnapshot(key, raw) {
  if(!key.startsWith("metro-payroll-facts-v1-")) return Promise.resolve(false);
  const previous = payrollWrites.get(key) || Promise.resolve(false);
  const next = previous.catch(() => false).then(async () => {
    const session = readSharedSession();
    if(!session) return false;
    const userId = await authenticatedUserId(session);
    if(!userId) return false;
    const response = await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`, {
      method: "POST", headers: headers(session.access_token),
      body: JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})
    });
    if(!response.ok) throw new Error(`sync payroll ${response.status}`);
    clearPendingDelete(key);
    clearPending(key);
    return true;
  });
  payrollWrites.set(key,next);
  void next.finally(() => {if(payrollWrites.get(key)===next) payrollWrites.delete(key);}).catch(() => {});
  return next;
}

// Recovery snapshots may exceed the remaining localStorage quota. Preserve
// them directly in the authenticated account, once per revision, before edits.
export async function pushCalendarBackupSnapshot(key, raw) {
  if(!key.startsWith("metro-calendar-backup-")) return false;
  const session=readSharedSession(); if(!session) return false;
  const userId=await authenticatedUserId(session); if(!userId) return false;
  const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{
    method:"POST",headers:{...headers(session.access_token),Prefer:"resolution=ignore-duplicates,return=minimal"},
    body:JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})
  });
  if(!response.ok) throw new Error(`sync calendar backup ${response.status}`);
  return true;
}

export async function deleteStorageKeys(keys){
  const valid=keys.filter(isComputoStorageKey);
  valid.forEach(key=>{ localStorage.removeItem(key); markPendingDelete(key); });
  await Promise.all(valid.map(key => payrollWrites.get(key)?.catch(() => false)));
  const session=readSharedSession(); if(!session) return false;
  const userId=await authenticatedUserId(session); if(!userId) return false;
  for(const key of valid){
    // A calendar restored while the deletion was waiting must not be deleted.
    if(localStorage.getItem(key)!==null || !pendingDeletes().includes(key)) {
      clearPendingDelete(key);
      continue;
    }
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:{__deleted:true},updated_at:new Date().toISOString()})});
    if(!response.ok) throw new Error(`sync delete ${response.status}`);
    clearPendingDelete(key);
    // If restoration happened during the request, its export wins last.
    if(localStorage.getItem(key)!==null) await pushStorageKey(key);
  }
  return true;
}

// Remove only byte-for-byte duplicate backups. Different backups may hold unsynced edits.
function pruneIdenticalBackups(){
  const prefix = "computo-sync-backup-v1:";
  const redundant = [];
  for(let i=0;i<localStorage.length;i++){
    const backupKey=localStorage.key(i);
    if(!backupKey?.startsWith(prefix)) continue;
    const originalKey=backupKey.slice(prefix.length);
    if(!isComputoStorageKey(originalKey)) continue;
    const original=localStorage.getItem(originalKey);
    if(original!==null && original===localStorage.getItem(backupKey)) redundant.push(backupKey);
  }
  for(const key of redundant) localStorage.removeItem(key);
}

const missingCalendars=new Set();
export function calendarDownloadPending(year){return missingCalendars.has(year);}

export async function syncComputoStorage(onState){
  const session=readSharedSession(); if(!session){onState?.("local");return;}
  onState?.("syncing");
  try{
    pruneIdenticalBackups();
    const userId=await authenticatedUserId(session); if(!userId){onState?.("local");return;}
    // Los borrados pendientes se aplican antes de descargar para que la nube no resucite datos eliminados.
    for(const key of pendingDeletes()) if(isComputoStorageKey(key)) {
      if(localStorage.getItem(key)!==null) { clearPendingDelete(key); markPending(key); continue; }
      const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:{__deleted:true},updated_at:new Date().toISOString()})});
      if(!response.ok) throw new Error(`sync delete ${response.status}`);
      clearPendingDelete(key);
      if(localStorage.getItem(key)!==null) await pushStorageKey(key);
    }
    // Los cambios hechos sin conexión se suben antes de descargar la nube.
    for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k&&isVersioned(k)){ const b=readBase(k); if(b&&localStorage.getItem(k)!==b.raw&&!pendingKeys().includes(k)) markPending(k); } }
    for(const key of pendingKeys()) if(isComputoStorageKey(key)) await pushStorageKey(key);
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload,updated_at&storage_key=not.like.private-*&user_id=eq.${encodeURIComponent(userId)}`,{headers:headers(session.access_token),cache:"no-store"});
    if(!response.ok) throw new Error(`sync pull ${response.status}`);
    const remote=await response.json();
    // Conservative first migration: remote wins for keys already in cloud; otherwise upload local keys.
    // Payroll exports are derived data. Remove only backups confirmed equal to
    // the authenticated cloud snapshot; never prune divergent or calendar backups.
    for (const row of remote) {
      if (!/^metro-payroll-facts-v1-\d{4}$/.test(row.storage_key) || isDeletedPayload(row.payload)) continue;
      const backupKey = `computo-sync-backup-v1:${row.storage_key}`;
      const backup = localStorage.getItem(backupKey);
      if (backup === null) continue;
      try {
        if (sameJson(JSON.parse(backup), row.payload)) {
          localStorage.removeItem(backupKey);
        }
      } catch {
        // Preserve backups whose contents cannot be verified.
      }
    }
    // Calendars and their linked periods take precedence over regenerable exports.
    const payroll=(k)=>/^metro-payroll-facts-v1-\d{4}$/.test(k);
    remote.sort((a,b)=>Number(payroll(a.storage_key))-Number(payroll(b.storage_key)));
    const releasable=remote.filter(r=>payroll(r.storage_key)&&!isDeletedPayload(r.payload));
    let incomplete=false;
    function put(key,raw){
      for(;;){
        try{localStorage.setItem(key,raw);return;}
        catch(error){
          if(!(error instanceof DOMException&&error.name==="QuotaExceededError")||key.includes("metro-payroll-facts-v1-"))throw error;
          const row=releasable.pop();
          if(!row)throw error;
          const k=row.storage_key, cached=localStorage.getItem(k);
          if(!cached||pendingKeys().includes(k)||!localStorage.getItem("metro-year-"+k.slice(-4)))continue;
          try{if(sameJson(JSON.parse(cached),row.payload))localStorage.removeItem(k);}catch{/* Keep unverifiable data. */}
        }
      }
    }
    missingCalendars.clear();
    const remoteKeys=new Set(remote.map(r=>r.storage_key));
    if(applyVersionedPairs(remote)) incomplete=true;
    for(const row of remote) if(isComputoStorageKey(row.storage_key)) {
      if(isVersioned(row.storage_key)&&!isDeletedPayload(row.payload)) continue;
      if(isDeletedPayload(row.payload)) {
        localStorage.removeItem(row.storage_key);
        clearPending(row.storage_key);
        continue;
      }
      const incoming=decodePayload(row.payload), current=localStorage.getItem(row.storage_key);
      if(current!==null){
        try{if(sameJson(JSON.parse(current),row.payload)){ if(isVersioned(row.storage_key)) writeBase(row.storage_key,current,row.updated_at); continue; }}catch{/* Raw strings use exact comparison. */}
      }
      // La primera convergencia nunca destruye una copia local distinta: se conserva como respaldo recuperable.
      if(current!==null && current!==incoming) {
        // Keep the original recoverable; if quota is full, do not overwrite it.
        try {
          put(`computo-sync-backup-v1:${row.storage_key}`, current);
        } catch (error) {
          if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
          if(!payroll(row.storage_key))incomplete=true;
          console.warn("[Còmput AAC] Sin espacio para respaldar datos locales; se conserva el original", { key: row.storage_key });
          continue;
        }
      }
      try {
        put(row.storage_key,incoming);
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "QuotaExceededError")) throw error;
        if(!payroll(row.storage_key))incomplete=true;
        if(/^metro-year-\d{4}$/.test(row.storage_key))missingCalendars.add(Number(row.storage_key.slice(-4)));
        console.warn("[Còmput AAC] Sin espacio para descargar datos; se conserva la versión local", { key: row.storage_key });
      }
    }
    const localKeys=[]; for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&isComputoStorageKey(key)&&!remoteKeys.has(key))localKeys.push(key);}
    for(const key of localKeys) await pushStorageKey(key);
    onState?.(incomplete?"error":"synced");
  }catch{ onState?.(navigator.onLine ? "error":"offline"); }
}


