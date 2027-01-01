import { authenticatedUserId, readSharedSession, SUPABASE_PUBLIC_KEY, SUPABASE_URL } from "./tmb-session";

export type SyncState = "local" | "syncing" | "synced" | "offline" | "error";
const PREFIXES = ["metro-payroll-facts-v1-", "metro-year-", "metro-periods-", "metro-prior-", "metro-detector-version-", "metro-cycle-phase-", "metro-calendar-backup-"];
const EXACT = new Set(["metro-profile-v1", "metro-profile-v2"]);
const PENDING_KEY = "computo-sync-pending-v1";
const PENDING_DELETE_KEY = "computo-sync-pending-delete-v1";
function pendingKeys(){ try { const v=JSON.parse(localStorage.getItem(PENDING_KEY)||"[]"); return Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[]; } catch { return []; } }
function markPending(key:string){
  // A restored key supersedes any deletion queued while the calendar was absent.
  clearPendingDelete(key);
  localStorage.setItem(PENDING_KEY, JSON.stringify([...new Set([...pendingKeys(),key])]));
}
export function markStorageKeyPending(key:string){ if(isComputoStorageKey(key)) markPending(key); }
function clearPending(key:string){ localStorage.setItem(PENDING_KEY, JSON.stringify(pendingKeys().filter(k=>k!==key))); }
function pendingDeletes(){ try { const v=JSON.parse(localStorage.getItem(PENDING_DELETE_KEY)||"[]"); return Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[]; } catch { return []; } }
function markPendingDelete(key:string){ localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify([...new Set([...pendingDeletes(),key])])); clearPending(key); }
function clearPendingDelete(key:string){ localStorage.setItem(PENDING_DELETE_KEY, JSON.stringify(pendingDeletes().filter(k=>k!==key))); }
export function isComputoStorageKey(key:string){ return EXACT.has(key) || PREFIXES.some(prefix=>key.startsWith(prefix)); }
function headers(token:string){ return { apikey:SUPABASE_PUBLIC_KEY, Authorization:`Bearer ${token}`, "Content-Type":"application/json", Prefer:"resolution=merge-duplicates,return=minimal" }; }
function encodePayload(raw:string){ try { return JSON.parse(raw); } catch { return { __raw: raw }; } }
function isDeletedPayload(payload:unknown){
  return !!payload && typeof payload === "object" && !Array.isArray(payload) && (payload as Record<string,unknown>).__deleted === true;
}
function decodePayload(payload:unknown){
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    if (Object.keys(record).length === 1 && typeof record.__raw === "string") return record.__raw;
  }
  return JSON.stringify(payload);
}
export function sameJson(left:unknown,right:unknown):boolean {
  if(left===right) return true;
  if(!left || !right || typeof left!=="object" || typeof right!=="object") return false;
  if(Array.isArray(left) || Array.isArray(right))
    return Array.isArray(left) && Array.isArray(right) && left.length===right.length && left.every((v,i)=>sameJson(v,right[i]));
  const a=left as Record<string,unknown>,b=right as Record<string,unknown>,keys=Object.keys(a);
  return keys.length===Object.keys(b).length && keys.every(k=>Object.prototype.hasOwnProperty.call(b,k) && sameJson(a[k],b[k]));
}

// Store metadata first and the calendar last. A failed quota write must never
// leave a new year label paired with the preceding year's calendar.
export function storeCalendarYearSnapshot(year:number, raw:string, metadata:Record<string,string> = {}): void | Promise<void> {
  const yearKey=`metro-year-${year}`;
  if(!Number.isInteger(year) || Object.keys(metadata).some(key=>
    key!==`metro-detector-version-${year}` && !new RegExp(`^metro-cycle-phase-${year}-[KLMN]$`).test(key)))
    throw new Error("Invalid calendar snapshot keys");
  const previousYear=localStorage.getItem(yearKey), keys=[...Object.keys(metadata),yearKey];
  const write=()=>{
    const entries:Record<string,string>={
      ...metadata,
      [PENDING_KEY]:JSON.stringify([...new Set([...pendingKeys(),...keys])]),
      [PENDING_DELETE_KEY]:JSON.stringify(pendingDeletes().filter(key=>!keys.includes(key))),
      [yearKey]:raw,
    };
    const before=new Map(Object.keys(entries).map(key=>[key,localStorage.getItem(key)]));
    const written:string[]=[];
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
      const remote=await response.json() as Array<{storage_key:string,payload:unknown}>;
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

// The RPC has already committed calendar and periods together. Cache its result
// without marking it as a new local edit or sending another write to the server.
export async function cacheCommittedSapCalendar(year:number, uid:string, token:string, prior:(string|null)[], target:{plan:unknown;periods:unknown}){
  const keys=[`metro-year-${year}`,`metro-periods-${year}`];
  if(!Number.isInteger(year)||!target.plan||typeof target.plan!=="object"||Array.isArray(target.plan)||!Array.isArray(target.periods))throw Error("Invalid committed calendar");
  const values=[target.plan,target.periods];
  const matches=(raw:string|null,value:unknown)=>raw!==null&&sameJson(JSON.parse(raw),value);
  const check=()=>{
    if(readSharedSession()?.access_token!==token)throw Error("Session changed");
    if([...pendingKeys(),...pendingDeletes()].some(k=>keys.includes(k)))throw Error("Calendar has pending edits");
    const now=keys.map(k=>localStorage.getItem(k));
    for(let i=0;i<keys.length;i++){
      if(now[i]===prior[i]||matches(now[i],values[i]))continue;
      if(prior[i]!==null&&matches(now[i],JSON.parse(prior[i]!)))continue;
      throw Error("Calendar changed after commit");
    }
    return now;
  };
  const write=()=>{
    const now=check(),written:number[]=[];
    try{
      // Periods first; never leave a new calendar linked to stale periods.
      for(const i of [1,0]){
        if(matches(now[i],values[i]))continue;
        localStorage.setItem(keys[i],JSON.stringify(values[i]));written.push(i);
      }
    }catch(error){
      for(const i of written)localStorage.removeItem(keys[i]);
      for(const i of written)if(now[i]!==null)localStorage.setItem(keys[i],now[i]!);
      throw error;
    }
  };
  try{write();return;}
  catch(error){
    if(!(error instanceof DOMException&&error.name==="QuotaExceededError"))throw error;
    const session=readSharedSession();
    if(!session||session.access_token!==token||await authenticatedUserId(session)!==uid)throw error;
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload&storage_key=like.metro-payroll-facts-v1-*&user_id=eq.${encodeURIComponent(uid)}`,{headers:headers(token),cache:"no-store"});
    if(!response.ok)throw error;
    const remote=await response.json() as Array<{storage_key:string;payload:unknown}>;
    check();
    const candidates=remote.flatMap(row=>{
      if(!/^metro-payroll-facts-v1-\d{4}$/.test(row.storage_key)||isDeletedPayload(row.payload)||[...pendingKeys(),...pendingDeletes()].includes(row.storage_key)||!localStorage.getItem("metro-year-"+row.storage_key.slice(-4)))return [];
      return [row.storage_key,`computo-sync-backup-v1:${row.storage_key}`].flatMap(key=>{
        const raw=localStorage.getItem(key);
        try{return raw!==null&&matches(raw,row.payload)?[{key,raw,source:row.storage_key}]:[];}catch{return [];}
      });
    }).sort((a,b)=>b.raw.length-a.raw.length);
    for(const c of candidates){
      check();
      if([...pendingKeys(),...pendingDeletes()].includes(c.source)||localStorage.getItem(c.key)!==c.raw||!localStorage.getItem("metro-year-"+c.source.slice(-4)))continue;
      localStorage.removeItem(c.key);
      try{write();return;}
      catch(retry){if(!(retry instanceof DOMException&&retry.name==="QuotaExceededError"))throw retry;}
    }
    throw error;
  }
}

async function pushStorageKeyNow(key:string){
  if(!isComputoStorageKey(key)) return false;
  const session=readSharedSession(), raw=localStorage.getItem(key);
  if(raw===null) return false;
  clearPendingDelete(key);
  if(!session){ markPending(key); return false; }
  const userId=await authenticatedUserId(session); if(!userId) return false;
  const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})});
  if(!response.ok){ markPending(key); throw new Error(`sync push ${response.status}`); }
  clearPending(key);
  return true;
}

// Payroll snapshots are whole-year replacements. Serialize their writes so an
// older response cannot overwrite a later manual correction on another device.
const payrollWrites = new Map<string, Promise<boolean>>();
export function pushStorageKey(key:string): Promise<boolean> {
  if (!key.startsWith("metro-payroll-facts-v1-")) return pushStorageKeyNow(key);
  const previous = payrollWrites.get(key) || Promise.resolve(false);
  const next = previous.catch(() => false).then(() => pushStorageKeyNow(key));
  payrollWrites.set(key, next);
  void next.finally(() => { if (payrollWrites.get(key) === next) payrollWrites.delete(key); }).catch(() => {});
  return next;
}

// Upload a generated payroll snapshot without requiring another localStorage copy.
export function pushPayrollSnapshot(key:string, raw:string): Promise<boolean> {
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
export async function pushCalendarBackupSnapshot(key:string, raw:string): Promise<boolean> {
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

export async function deleteStorageKeys(keys:string[]){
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
  const redundant: string[] = [];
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

const missingCalendars=new Set<number>();
export function calendarDownloadPending(year:number){return missingCalendars.has(year);}

export async function syncComputoStorage(onState?:(s:SyncState)=>void){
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
    for(const key of pendingKeys()) if(isComputoStorageKey(key)) await pushStorageKey(key);
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload,updated_at&storage_key=not.like.private-*&user_id=eq.${encodeURIComponent(userId)}`,{headers:headers(session.access_token),cache:"no-store"});
    if(!response.ok) throw new Error(`sync pull ${response.status}`);
    const remote=await response.json() as Array<{storage_key:string,payload:unknown}>;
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
    const payroll=(k:string)=>/^metro-payroll-facts-v1-\d{4}$/.test(k);
    remote.sort((a,b)=>Number(payroll(a.storage_key))-Number(payroll(b.storage_key)));
    const releasable=remote.filter(r=>payroll(r.storage_key)&&!isDeletedPayload(r.payload));
    let incomplete=false;
    function put(key:string,raw:string){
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
    for(const row of remote) if(isComputoStorageKey(row.storage_key)) {
      if(isDeletedPayload(row.payload)) {
        localStorage.removeItem(row.storage_key);
        clearPending(row.storage_key);
        continue;
      }
      const incoming=decodePayload(row.payload), current=localStorage.getItem(row.storage_key);
      if(current!==null){
        try{if(sameJson(JSON.parse(current),row.payload))continue;}catch{/* Raw strings use exact comparison. */}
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
    const localKeys:string[]=[]; for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&isComputoStorageKey(key)&&!remoteKeys.has(key))localKeys.push(key);}
    for(const key of localKeys) await pushStorageKey(key);
    onState?.(incomplete?"error":"synced");
  }catch{ onState?.(navigator.onLine ? "error":"offline"); }
}


