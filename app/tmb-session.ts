export const SESSION_KEY = "sb-hhenkvendzengggrgook-auth-token";
export const SUPABASE_URL = "https://hhenkvendzengggrgook.supabase.co";
export const SUPABASE_PUBLIC_KEY = "sb_publishable_QSPDTmh3fd0FH-VvAjH5KQ_Rfvzr2x_";

export type SharedSession = { access_token: string; expires_at: number; user?: { id?: string } };

function currentSession(): SharedSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null") as SharedSession | null;
    if (!session?.access_token || !Number.isFinite(session.expires_at) || session.expires_at * 1000 <= Date.now()) return null;
    return session;
  } catch { return null; }
}

export async function authenticatedUserId(session = readSharedSession()) {
  if (!session) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const user = await response.json();
  return typeof user?.id === "string" ? user.id : null;
}

// One immutable owner per document. Never adopt an unscoped legacy queue.
let binding: { token:string|null; prefix:string } | undefined;
export function accountCurrent(){
  if(retired||!binding)return false;
  return binding.token===null ? localStorage.getItem(SESSION_KEY)===null :
    currentSession()?.access_token===binding.token;
}
export function readSharedSession():SharedSession|null {
  const session=currentSession();
  return !retired&&session&&session.access_token===binding?.token?session:null;
}
export async function openAccount(){
  if(binding){if(!accountCurrent())throw Error("Reload required");return;}
  const session=currentSession();
  const uid=session?await authenticatedUserId(session):null;
  if(session ? (!uid||currentSession()?.access_token!==session.access_token) :
     localStorage.getItem(SESSION_KEY)!==null)throw Error("Unverified account");
  if(retired)throw Error("Reload required");
  binding??={token:session?.access_token??null,prefix:uid?'aac:uid:'+encodeURIComponent(uid)+':':'aac:guest:'};
  if(!accountCurrent())throw Error("Session changed");
}
function scope(){
  if(!binding||!accountCurrent())throw Error("Session changed");
  return binding.prefix;
}
function keys(){
  const prefix=scope(), own:string[]=[];
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k?.startsWith(prefix))own.push(k.slice(prefix.length));
  }
  return own;
}
export const accountStorage:Storage={
  get length(){return keys().length},
  key:i=>keys()[i]??null,
  getItem:k=>localStorage.getItem(scope()+k),
  setItem:(k,v)=>localStorage.setItem(scope()+k,v),
  removeItem:k=>localStorage.removeItem(scope()+k),
  clear(){throw Error("Bulk deletion disabled")}
};

// A document keeps the writer lease until pagehide, including React remounts.
// Never resurrect an old editor from the back-forward cache.
let retired=false;
let opening:Promise<void>|undefined;
let release:(()=>void)|undefined;
export function closeExclusive(){
  retired=true;
  binding=undefined;
  release?.();
}
export function openExclusive(){
  if(retired)return Promise.reject(Error("Reload required"));
  if(!navigator.locks)return Promise.reject(Error("Web Locks unavailable"));
  return opening??=new Promise<void>((resolve,reject)=>{
    navigator.locks.request("computo-aac:editor:v1",{ifAvailable:true},async lock=>{
      if(!lock)throw Error("Editor busy");
      await openAccount();
      if(retired)throw Error("Reload required");
      await new Promise<void>(done=>{release=done;resolve()});
    }).catch(error=>{opening=undefined;reject(error)});
  });
}

// Examine key names only. A shared browser does not prove ownership.
export function hasLegacyStorage(){
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(key&&/^(metro-(year-|periods-|profile-|prior-|calendar-backup-|payroll-facts-)|computo-sync-(pending|backup))/.test(key))return true;
  }
  return false;
}
