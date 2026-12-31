import test from 'node:test';
import assert from 'node:assert/strict';
import {sapAccountApproved} from '../public/sap-return/access.mjs';
import {verifiedOwner,verifiedSapIdentity} from '../public/sap-return/storage.mjs';
import {ticketHandler,WEB} from '../supabase/functions/sap-admin-ticket/core.mjs';
import {webcrypto} from 'node:crypto';
globalThis.crypto??=webcrypto;
const url='https://example.test', key='public-test-key';
const check=(user,rows,status=200)=>sapAccountApproved(user,'Bearer caller',{url,key,fetcher:async(input,opts)=>{
 assert.match(input,/user_id=eq\.colleague/);assert.equal(opts.headers.Authorization,'Bearer caller');
 return Response.json(rows,{status});
}});
test('approved colleagues get access without receiving administrator permissions',async()=>{
 assert.equal(await check({id:'colleague'},[{user_id:'colleague',estado:'aprobado'}]),true);
 for(const rows of [[],[{user_id:'other',estado:'aprobado'}],[{user_id:'colleague',estado:'pendiente'}]])
  assert.equal(await check({id:'colleague',user_metadata:{computo_sap_admin:true}},rows),false);
 assert.equal(await check({id:'colleague'},[],403),false);
 assert.equal(await check({id:'colleague',is_anonymous:true},[]),false);
 assert.equal(await check(null,[]),false);
 assert.equal(await check({id:'admin',app_metadata:{computo_sap_admin:true}},[]),true);
});
test('browser and return receiver verify approval with the current bearer identity',async()=>{
 const oldFetch=globalThis.fetch, oldStorage=globalThis.localStorage;
 try {
  globalThis.localStorage={getItem:()=>JSON.stringify({access_token:'caller'})};
  for(const approved of [true,false]) {
   globalThis.fetch=async input=>input.includes('/auth/v1/user')?Response.json({id:'colleague'}):Response.json(approved?[{user_id:'colleague',estado:'aprobado'}]:[]);
   if(approved)assert.equal(await verifiedOwner(),'colleague');
   else await assert.rejects(verifiedOwner(),/approved-account-required/);
  }
 } finally {globalThis.fetch=oldFetch;globalThis.localStorage=oldStorage;}
});
test('approved non-admin tickets are bound to their own user; pending colleagues are refused',async()=>{
 for(const approved of [true,false]) {
  const h=ticketHandler({secret:'synthetic-secret',authenticate:async()=>({id:'colleague'}),
   authorize:(user,auth)=>sapAccountApproved(user,auth,{url,key,fetcher:async()=>Response.json(approved?[{user_id:'colleague',estado:'aprobado'}]:[])}),now:()=>Date.UTC(2026,11,24)});
  const r=await h(new Request(url,{method:'POST',headers:{Origin:WEB,Authorization:'Bearer caller'},body:JSON.stringify({action:'issue',year:2026,scope:'year',uid:'other'})}));
  assert.equal(r.status,approved?200:403);
  if(approved)assert.equal((await r.json()).grant.uid,'colleague');
 }
});

test('private candidate is enabled only by verified administrator app metadata, not approval or user metadata',async()=>{
 const oldFetch=globalThis.fetch,oldStorage=globalThis.localStorage;
 try{
 globalThis.localStorage={getItem:()=>JSON.stringify({access_token:'caller'})};
 for(const user of [{id:'admin',app_metadata:{computo_sap_admin:true}},{id:'colleague',user_metadata:{computo_sap_admin:true}},{id:'colleague'}]){
 globalThis.fetch=async input=>input.includes('/auth/v1/user')?Response.json(user):Response.json([{user_id:user.id,estado:'aprobado'}]);
 assert.equal((await verifiedSapIdentity()).admin,user.id==='admin');
 }
 }finally{globalThis.fetch=oldFetch;globalThis.localStorage=oldStorage;}
});
