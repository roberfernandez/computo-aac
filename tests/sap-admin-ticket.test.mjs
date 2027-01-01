import test from 'node:test';import assert from 'node:assert/strict';import {webcrypto} from 'node:crypto';import {ticketHandler,WEB} from '../supabase/functions/sap-admin-ticket/core.mjs';globalThis.crypto??=webcrypto;
const OWNER='synthetic-admin';
const request=(body,auth='Bearer valid',origin=WEB)=>new Request('https://example.test',{method:'POST',headers:{Authorization:auth,...(origin?{Origin:origin}:{} )},body:JSON.stringify(body)});
test('owner receives only scoped ticket; other identities cannot launch SAP',async()=>{for(const id of [null,'another-user',OWNER]){const h=ticketHandler({secret:'test-only-secret',authenticate:async()=>id?{id,app_metadata:{computo_sap_admin:id===OWNER}}:null,now:()=>Date.UTC(2026,10,13)});const r=await h(request({action:'issue',year:2026,scope:'year'}));assert.equal(r.status,id===OWNER?200:id?403:401);}});
test('ticket signature, expiry and callback are enforced without SAP data',async()=>{let clock=Date.UTC(2026,10,13);const h=ticketHandler({secret:'test-only-secret',authenticate:async()=>({id:OWNER,app_metadata:{computo_sap_admin:true}}),now:()=>clock});const issued=await(await h(request({action:'issue',year:2026,scope:'year'}))).json();assert.equal(issued.grant.callback,WEB+'/computo-aac/sap-return/');assert.equal((await h(request({action:'verify',ticket:issued.ticket},'',null))).status,200);assert.equal((await h(request({action:'verify',ticket:issued.ticket.slice(1)},'',null))).status,403);clock+=900001;assert.equal((await h(request({action:'verify',ticket:issued.ticket},'',null))).status,403);});
test('missing auth, invalid periods and other web origins are rejected',async()=>{const h=ticketHandler({secret:'test-only-secret',authenticate:async()=>({id:OWNER,app_metadata:{computo_sap_admin:true}}),now:()=>Date.UTC(2026,10,13)});assert.equal((await h(request({action:'issue',year:2026,scope:'year'},''))).status,401);assert.equal((await h(request({action:'issue',year:2026,scope:'year'},'Bearer valid','https://attacker.example'))).status,403);assert.equal((await h(request({action:'issue',year:2027,scope:'year'}))).status,400);});
test('user-editable metadata cannot grant administrator permission',async()=>{
 const h=ticketHandler({secret:'test-only-secret',authenticate:async()=>({id:'synthetic-user',user_metadata:{computo_sap_admin:true}})});
 assert.equal((await h(request({action:'issue',year:2026,scope:'year'}))).status,403);
});

test('Chrome extension can verify a signed ticket but cannot issue one',async()=>{
 const origin='chrome-extension://'+'a'.repeat(32);
 const h=ticketHandler({secret:'test-only-secret',authenticate:async()=>({id:OWNER,app_metadata:{computo_sap_admin:true}}),now:()=>Date.UTC(2026,10,13)});
 const issued=await(await h(request({action:'issue',year:2026,scope:'year'}))).json();
 const permitted=await h(request({action:'verify',ticket:issued.ticket},'',origin));
 assert.equal(permitted.status,200);
 assert.equal(permitted.headers.get('Access-Control-Allow-Origin'),origin);
 assert.equal((await h(request({action:'issue',year:2026,scope:'year'},'Bearer valid',origin))).status,403);
 assert.equal((await h(request({action:'verify',ticket:issued.ticket},'','https://attacker.example'))).status,403);
 const preflight=await h(new Request('https://example.test',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}}));
 assert.equal(preflight.status,204);
 assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),origin);
});

test('historical SAP years 2020-current retain owner binding and period checks',async()=>{
 const h=ticketHandler({secret:'synthetic-secret',authenticate:async()=>({id:OWNER}),authorize:async()=>true,now:()=>Date.UTC(2026,11,29)});
 for(let year=2020;year<=2026;year++){
  const r=await h(request({action:'issue',year,scope:'year',uid:'other'}));
  assert.equal(r.status,200);
  const {grant,ticket}=await r.json();
  assert.equal(grant.year,year);assert.equal(grant.uid,OWNER);
  assert.equal((await h(request({action:'verify',ticket},'',null))).status,200);
 }
 for(const year of [2019,2027,2023.5,'2023',null])assert.equal((await h(request({action:'issue',year,scope:'year'}))).status,400);
 assert.equal((await h(request({action:'issue',year:2023,scope:'october-test'}))).status,400);
 const denied=ticketHandler({secret:'synthetic-secret',authenticate:async()=>({id:OWNER}),authorize:async()=>false,now:()=>Date.UTC(2026,11,29)});
 assert.equal((await denied(request({action:'issue',year:2023,scope:'year'}))).status,403);
 const next=ticketHandler({secret:'synthetic-secret',authenticate:async()=>({id:OWNER}),authorize:async()=>true,now:()=>Date.UTC(2027,0,1)});
 assert.equal((await next(request({action:'issue',year:2027,scope:'year'}))).status,200);
});
