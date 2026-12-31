import {accountStorage as localStorage, authenticatedUserId, readSharedSession, SUPABASE_PUBLIC_KEY, SUPABASE_URL } from "./tmb-session";

export type SyncState = "local" | "syncing" | "synced" | "offline" | "error";
const PREFIXES = ["metro-payroll-facts-v1-", "metro-year-", "metro-periods-", "metro-prior-", "metro-detector-version-", "metro-cycle-phase-", "metro-calendar-backup-"];
const EXACT = new Set(["metro-profile-v1", "metro-profile-v2"]);
const PENDING_KEY = "computo-sync-pending-v1";
const PENDING_DELETE_KEY = "computo-sync-pending-delete-v1";
function readQueue(name:string):string[]{
  const entries:unknown=JSON.parse(localStorage.getItem(name)??"[]");
  if(!Array.isArray(entries)||!entries.every(k=>typeof k==="string"&&isComputoStorageKey(k)))
    throw Error("Invalid local sync queue");
  return entries;
}
function pendingKeys(){return readQueue(PENDING_KEY)}
function markPending(key:string){
  // A restored key supersedes any deletion queued while the calendar was absent.
  clearPendingDelete(key);
  localStorage.setItem(PENDING_KEY, JSON.stringify([...new Set([...pendingKeys(),key])]));
}
export function markStorageKeyPending(key:string){ if(isComputoStorageKey(key)) markPending(key); }
function clearPending(key:string){ localStorage.setItem(PENDING_KEY, JSON.stringify(pendingKeys().filter(k=>k!==key))); }
function pendingDeletes(){return readQueue(PENDING_DELETE_KEY)}
const deleteEpoch=new Map<string,number>();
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
      requireSession(session);
      // Only a derived local payroll cache proven equal to this account's
      // current cloud copy may be released. Calendars and backups stay intact.
      const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload&storage_key=like.metro-payroll-facts-v1-*&user_id=eq.${encodeURIComponent(userId)}`,{
        headers:headers(session.access_token),cache:"no-store"
      });
      requireSession(session);
      if(!response.ok)throw error;
      const remote=await response.json() as Array<{storage_key:string,payload:unknown,updated_at?:string}>;
      requireSession(session);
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

function requireSession(session:{access_token:string}){
  if(readSharedSession()?.access_token!==session.access_token) throw new Error("Session changed");
}

const calendarYear=(key:string)=>/^metro-(?:year|periods)-(\d{4})$/.exec(key)?.[1];
const revisionKey=(year:string)=>"computo-pair-rev:"+year;
const writeSlot=(key:string)=>calendarYear(key)?'calendar:'+calendarYear(key):key;

async function commitPair(year:string,session:{access_token:string},remove=false){
  const keys=['metro-year-'+year,'metro-periods-'+year];
  const snapshot=()=>keys.map(k=>localStorage.getItem(k));
  const raw=snapshot();
  const deleting=()=>keys.map(k=>pendingDeletes().includes(k));
  if(remove ? (raw.some(x=>x!==null)||!deleting().every(Boolean)) : deleting().some(Boolean))
    throw Error("Incomplete calendar operation");
  const rev=revisionKey(year), before=localStorage.getItem(rev);
  const expected=before===null?{plan:null,periods:null}:JSON.parse(before);
  requireSession(session);
  const response=await fetch(SUPABASE_URL+'/rest/v1/rpc/computo_calendar_commit',{
    method:'POST',headers:headers(session.access_token),body:JSON.stringify({
      p_year:Number(year),p_expected:expected,
      p_plan:remove?null:JSON.parse(raw[0]??'{}'),
      p_periods:remove?null:JSON.parse(raw[1]??'[]')
    })
  });
  requireSession(session);
  if(!response.ok)throw Error('Calendar conflict or unavailable RPC '+response.status);
  const stamps=await response.json();
  requireSession(session);
  if(!stamps||![stamps.plan,stamps.periods].every(v=>typeof v==='string'&&Number.isFinite(Date.parse(v))))
    throw Error("Missing calendar revisions");
  if(localStorage.getItem(rev)!==before)return false;
  localStorage.setItem(rev,JSON.stringify(stamps));
  if(!sameJson(snapshot(),raw)||deleting().some(v=>v!==remove))return false;
  const queue=remove?PENDING_DELETE_KEY:PENDING_KEY;
  const entries=remove?pendingDeletes():pendingKeys();
  localStorage.setItem(queue,JSON.stringify(entries.filter(k=>!keys.includes(k))));
  return true;
}

async function pushStorageKeyNow(key:string,session:ReturnType<typeof readSharedSession>){
  if(!isComputoStorageKey(key)) return false;
  if(session) requireSession(session);
  const raw=localStorage.getItem(key);
  if(raw===null) return false;
  markPending(key);
  if(!session) return false;
  const userId=await authenticatedUserId(session); if(!userId) return false;
  requireSession(session);
  const year=calendarYear(key);
  if(year)return commitPair(year,session);
  const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})});
  requireSession(session);
  if(!response.ok) throw new Error(`sync push ${response.status}`);
  if(localStorage.getItem(key)!==raw || pendingDeletes().includes(key)) return false;
  clearPending(key);
  return true;
}

// Order writes per key within this tab. Other clients still need server revisions.
const storageWrites = new Map<string, Promise<boolean>>();
export async function pushStorageKey(key:string): Promise<boolean> {
  if (!isComputoStorageKey(key)) return Promise.resolve(false);
  if (localStorage.getItem(key)!==null) markPending(key);
  const session=readSharedSession();
  const previous = storageWrites.get(writeSlot(key)) || Promise.resolve(false);
  const next = previous.catch(() => false).then(() => pushStorageKeyNow(key,session));
  storageWrites.set(writeSlot(key), next);
  void next.finally(() => { if (storageWrites.get(writeSlot(key)) === next) storageWrites.delete(writeSlot(key)); }).catch(() => {});
  return next;
}

// Upload a generated payroll snapshot without requiring another localStorage copy.
export function pushPayrollSnapshot(key:string, raw:string): Promise<boolean> {
  if(!key.startsWith("metro-payroll-facts-v1-")) return Promise.resolve(false);
  const epoch=deleteEpoch.get(key);
  const replacesDelete=pendingDeletes().includes(key);
  const session=readSharedSession();
  const previous = storageWrites.get(writeSlot(key)) || Promise.resolve(false);
  const next = previous.catch(() => false).then(async () => {
    if(!session||deleteEpoch.get(key)!==epoch) return false;
    requireSession(session);
    const userId = await authenticatedUserId(session);
    if(!userId) return false;
    requireSession(session);
    const response = await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`, {
      method: "POST", headers: headers(session.access_token),
      body: JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})
    });
    requireSession(session);
    if(!response.ok) throw new Error(`sync payroll ${response.status}`);
    if(deleteEpoch.get(key)!==epoch)return false;
    if(replacesDelete)clearPendingDelete(key);
    if(pendingDeletes().includes(key)) return false;
    if(localStorage.getItem(key)===raw) clearPending(key);
    return true;
  });
  storageWrites.set(writeSlot(key),next);
  void next.finally(() => {if(storageWrites.get(writeSlot(key))===next) storageWrites.delete(writeSlot(key));}).catch(() => {});
  return next;
}

// Recovery snapshots may exceed the remaining localStorage quota. Preserve
// them directly in the authenticated account, once per revision, before edits.
export async function pushCalendarBackupSnapshot(key:string, raw:string): Promise<boolean> {
  if(!key.startsWith("metro-calendar-backup-")) return false;
  const session=readSharedSession(); if(!session) return false;
  const userId=await authenticatedUserId(session); if(!userId) return false;
  requireSession(session);
  const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{
    method:"POST",headers:{...headers(session.access_token),Prefer:"resolution=ignore-duplicates,return=minimal"},
    body:JSON.stringify({user_id:userId,storage_key:key,payload:encodePayload(raw),updated_at:new Date().toISOString()})
  });
  requireSession(session);
  if(!response.ok) throw new Error(`sync calendar backup ${response.status}`);
  return true;
}

export async function deleteStorageKeys(keys:string[],onLocalDelete?:()=>void){
  const valid=keys.filter(isComputoStorageKey);
  // Reserve the entire queue before removing even the first source.
  localStorage.setItem(PENDING_DELETE_KEY,JSON.stringify([...new Set([...pendingDeletes(),...valid])]));
  localStorage.setItem(PENDING_KEY,JSON.stringify(pendingKeys().filter(k=>!valid.includes(k))));
  for(const key of valid){
    deleteEpoch.set(key,(deleteEpoch.get(key)??0)+1);
    localStorage.removeItem(key);
  }
  onLocalDelete?.();
  const session=readSharedSession();
  await Promise.all(valid.map(key => storageWrites.get(writeSlot(key))?.catch(() => false)));
  if(!session) return false;
  requireSession(session);
  const userId=await authenticatedUserId(session); if(!userId) return false;
  for(const key of valid){
    requireSession(session);
    const year=calendarYear(key);
    if(year){
      if(pendingDeletes().includes(key)&&!await commitPair(year,session,true))return false;
      continue;
    }
    // A calendar restored while the deletion was waiting must not be deleted.
    if(localStorage.getItem(key)!==null || !pendingDeletes().includes(key)) {
      clearPendingDelete(key);
      continue;
    }
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:{__deleted:true},updated_at:new Date().toISOString()})});
    requireSession(session);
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
    pendingKeys();
    pendingDeletes();
    pruneIdenticalBackups();
    const refused=new Set<string>();
    const userId=await authenticatedUserId(session); if(!userId){onState?.("local");return;}
    requireSession(session);
    // Los borrados pendientes se aplican antes de descargar para que la nube no resucite datos eliminados.
    for(const key of pendingDeletes()) if(isComputoStorageKey(key)) {
      await storageWrites.get(writeSlot(key))?.catch(()=>false);
      requireSession(session);
      if(!pendingDeletes().includes(key))continue;
      const year=calendarYear(key);
      if(year){
        if(refused.has(writeSlot(key)))continue;
        try{
          if(!await commitPair(year,session,true))refused.add(writeSlot(key));
        }catch{
          requireSession(session);
          refused.add(writeSlot(key));
        }
        continue;
      }
      if(localStorage.getItem(key)!==null) { clearPendingDelete(key); markPending(key); continue; }
      const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?on_conflict=user_id,storage_key`,{method:"POST",headers:headers(session.access_token),body:JSON.stringify({user_id:userId,storage_key:key,payload:{__deleted:true},updated_at:new Date().toISOString()})});
      requireSession(session);
      if(!response.ok) throw new Error(`sync delete ${response.status}`);
      clearPendingDelete(key);
      if(localStorage.getItem(key)!==null) await pushStorageKey(key);
    }
    // Los cambios hechos sin conexión se suben antes de descargar la nube.
    for(const key of pendingKeys()) if(isComputoStorageKey(key)){
      requireSession(session);
      if(!pendingKeys().includes(key)||refused.has(writeSlot(key)))continue;
      try{
        if(!await pushStorageKey(key))refused.add(writeSlot(key));
      }catch{
        requireSession(session);
        refused.add(writeSlot(key));
      }
    }
    requireSession(session);
    // A GET may finish after a newer local POST has already cleared its marker.
    const beforePull=new Map<string,string|null>();
    for(let i=0;i<localStorage.length;i++){
      const key=localStorage.key(i);
      if(key && (isComputoStorageKey(key)||key.startsWith("computo-pair-rev:"))) beforePull.set(key,localStorage.getItem(key));
    }
    const response=await fetch(`${SUPABASE_URL}/rest/v1/computo_sync?select=storage_key,payload,updated_at&storage_key=not.like.private-*&user_id=eq.${encodeURIComponent(userId)}`,{headers:headers(session.access_token),cache:"no-store"});
    requireSession(session);
    if(!response.ok) throw new Error(`sync pull ${response.status}`);
    const remote=await response.json() as Array<{storage_key:string,payload:unknown,updated_at?:string}>;
    requireSession(session);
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
    let incomplete=refused.size>0;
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
    // Apply each calendar and its linked periods as a group. Keep earlier
    // backups immutable. Roll back synchronous quota failures in reverse order.
    const groups=new Map<string,typeof remote>();
    for(const row of remote){
      const match=/^metro-(?:year|periods)-(\d{4})$/.exec(row.storage_key);
      if(!match) continue;
      const rows=groups.get(match[1])??[];
      rows.push(row);
      groups.set(match[1],rows);
    }
    const blocked=new Set<string>();
    for(const [year,rows] of groups){
      const keys=[`metro-year-${year}`,`metro-periods-${year}`];
      const stale=()=>(beforePull.get(revisionKey(year))??null)!==localStorage.getItem(revisionKey(year))||keys.some(k=>pendingKeys().includes(k)||pendingDeletes().includes(k)||
        (beforePull.get(k)??null)!==localStorage.getItem(k));
      const undo:Array<[string,string|null]>=[];
      try{
        const deleted=rows.filter(row=>isDeletedPayload(row.payload));
        if(deleted.length && (deleted.length!==rows.length ||
            keys.some(k=>!remoteKeys.has(k)&&localStorage.getItem(k)!==null)))
          throw new Error("Partial calendar deletion");
        if(stale() || new Set(rows.map(r=>r.storage_key)).size!==rows.length)
          throw new Error("Changed calendar");
        const changes=rows.flatMap(row=>{
          const k=row.storage_key, old=localStorage.getItem(k);
          const raw=isDeletedPayload(row.payload)?null:decodePayload(row.payload);
          if(raw===old)return [];
          if(old!==null && raw!==null){
            try{if(sameJson(JSON.parse(old),row.payload))return [];}catch{/* preserve raw */}
          }
          return [{k,old,raw}];
        });
        for(const {k,old} of changes){
          if(old===null)continue;
          const prefix=`computo-sync-backup-v1:${k}`;
          let backup=prefix, index=0;
          while(localStorage.getItem(backup)!==null && localStorage.getItem(backup)!==old)
            backup=`${prefix}:${++index}`;
          if(localStorage.getItem(backup)===null){
            put(backup,old);
            undo.push([backup,null]);
          }
        }
        if(stale())throw new Error("Changed calendar");
        for(const {k,old,raw} of changes){
          if(raw===null)localStorage.removeItem(k);
          else put(k,raw);
          undo.push([k,old]);
        }
        const stamp=(k:string)=>rows.find(row=>row.storage_key===k)?.updated_at??null;
        localStorage.setItem(revisionKey(year),JSON.stringify({plan:stamp(keys[0]),periods:stamp(keys[1])}));
      }catch{
        incomplete=true;
        keys.forEach(k=>blocked.add(k));
        if(!beforePull.has(keys[0]))missingCalendars.add(Number(year));
        for(const [k,old] of undo.reverse()){
          if(old===null)localStorage.removeItem(k);
          else localStorage.setItem(k,old);
        }
      }
    }
    for(const row of remote) if(isComputoStorageKey(row.storage_key)) {
      if(/^metro-(?:year|periods)-\d{4}$/.test(row.storage_key))continue;
      const key=row.storage_key;
      if(pendingKeys().includes(key) || pendingDeletes().includes(key) ||
         (beforePull.get(key)??null)!==localStorage.getItem(key)){
        incomplete=true;
        continue;
      }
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
    const localKeys:string[]=[]; for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&isComputoStorageKey(key)&&!remoteKeys.has(key)&&!blocked.has(key))localKeys.push(key);}
    for(const key of localKeys){
      requireSession(session);
      if(refused.has(writeSlot(key)))continue;
      if(!await pushStorageKey(key)) incomplete=true;
    }
    requireSession(session);
    if(pendingKeys().some(isComputoStorageKey)||pendingDeletes().some(isComputoStorageKey))incomplete=true;
    onState?.(incomplete?"error":"synced");
  }catch{ onState?.(navigator.onLine ? "error":"offline"); }
}


