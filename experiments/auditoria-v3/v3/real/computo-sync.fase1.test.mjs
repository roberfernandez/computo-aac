// RECONSTRUCCIÓN DERIVADA (fase 1): solo protección de pendientes ante errores de autenticación y de red.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as OLD from './erased/computo-sync.mjs'; import * as F1 from './candidate/computo-sync.fase1.mjs';
import { Backend, Device, mkPlan } from './harness.mjs';
const Y='metro-year-2026';
async function world(){const be=new Backend(),A=new Device('A',be,'tokA');A.ls.setItem(Y,JSON.stringify(mkPlan()));await A.use(async()=>OLD.markStorageKeyPending(Y));await A.use(()=>OLD.syncComputoStorage());return{be,A};}
const pend=A=>JSON.parse(A.ls.getItem('computo-sync-pending-v1')||'[]');
const raw=async(A,M)=>A.use(async()=>{const o=JSON.parse(A.ls.getItem(Y));o[1].days[8].status='RJ';A.ls.setItem(Y,JSON.stringify(o));try{return await M.pushStorageKey(Y);}catch{return 'threw';}});
test('ORIGINAL: token inválido → no queda pendiente (defecto)',async()=>{const{be,A}=await world();be.expired.add('tokA');await raw(A,OLD);assert.equal(pend(A).includes(Y),false);});
test('ORIGINAL: sin red → no queda pendiente (defecto)',async()=>{const{A}=await world();A.online=false;await raw(A,OLD);assert.equal(pend(A).includes(Y),false);});
test('FASE1: token inválido → queda pendiente',async()=>{const{be,A}=await world();be.expired.add('tokA');await raw(A,F1);assert.equal(pend(A).includes(Y),true);});
test('FASE1: sin red → queda pendiente',async()=>{const{A}=await world();A.online=false;await raw(A,F1);assert.equal(pend(A).includes(Y),true);});
test('FASE1: HTTP 401 en la subida → pendiente y error propagado',async()=>{const{be,A}=await world();be.reject401AfterPosts=0;be.posts=0;const r=await raw(A,F1);assert.equal(r,'threw');assert.equal(pend(A).includes(Y),true);});
test('FASE1: éxito → se limpia el pendiente',async()=>{const{A}=await world();await raw(A,F1);assert.equal(pend(A).includes(Y),false);});
test('FASE1: tras recuperar la sesión, sync sube la edición y no la pierde',async()=>{const{be,A}=await world();be.expired.add('tokA');await raw(A,F1);be.expired.delete('tokA');await A.use(()=>F1.syncComputoStorage());assert.equal(be.get(Y)[1].days[8].status,'RJ');});
