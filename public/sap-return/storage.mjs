import {sapAccountApproved} from './access.mjs';
export const AUTH_URL='https://hhenkvendzengggrgook.supabase.co';
export const PUBLIC_KEY='sb_publishable_QSPDTmh3fd0FH-VvAjH5KQ_Rfvzr2x_';
export function openDb(){return new Promise((resolve,reject)=>{const r=indexedDB.open('computo-sap-private-v1',2);r.onupgradeneeded=()=>{for(const name of ['exports','pending','tests'])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:'key'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('storage-unavailable'));});}
export async function transaction(stores,mode,work){const db=await openDb();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(stores,mode);let result;work(tx,x=>{result=x;});tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error||Error('storage-failed'));tx.onabort=()=>reject(Error('operation-rejected'));});}finally{db.close();}}
export const readPending=id=>transaction(['pending'],'readonly',(tx,done)=>{const r=tx.objectStore('pending').get(id);r.onsuccess=()=>done(r.result);});
export const storePending=grant=>transaction(['pending'],'readwrite',tx=>{tx.objectStore('pending').put({...grant,key:grant.nonce});});
export async function verifiedSapIdentity(){let session;try{session=JSON.parse(localStorage.getItem('sb-hhenkvendzengggrgook-auth-token')||'null');}catch{}if(!session?.access_token)throw Error('authentication-required');const r=await fetch(AUTH_URL+'/auth/v1/user',{headers:{apikey:PUBLIC_KEY,Authorization:'Bearer '+session.access_token},cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('authentication-required');const user=await r.json();if(!await sapAccountApproved(user,'Bearer '+session.access_token,{url:AUTH_URL,key:PUBLIC_KEY}))throw Error('approved-account-required');return {id:user.id,admin:user.app_metadata?.computo_sap_admin===true};}
export async function verifiedOwner(){return (await verifiedSapIdentity()).id;}

