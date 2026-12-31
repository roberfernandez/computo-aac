// node --test real/real-sync.test.mjs
// Ejecuta el código REAL de computo-sync.ts (SHA 566442e, tipos borrados mecánicamente) y de nomina/profile-sync.js (SHA 3ee2a86, sin tocar)
// contra un emulador de PostgREST. Asume que la app marca pendiente con markStorageKeyPending y sube con pushStorageKey (sin leer page.tsx).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from './erased/computo-sync.mjs';
import { createProfileSync } from './erased/profile-sync.js';
import { Backend, Device, mkPlan } from './harness.mjs';
const Y = 'metro-year-2026', P = 'metro-periods-2026', F = 'metro-payroll-facts-v1-2026';
const status = (dev, key = Y, d = 10) => JSON.parse(dev.ls.getItem(key))[1].days.find(x => x.day === d).status;
const cloudStatus = (be, d, key = Y) => be.get(key)[1].days.find(x => x.day === d).status;
async function edit(dev, key, day, st) {
  await dev.use(async () => {
    const o = JSON.parse(dev.ls.getItem(key)); o[1].days.find(x => x.day === day).status = st; dev.ls.setItem(key, JSON.stringify(o));
    S.markStorageKeyPending(key);
    try { await S.pushStorageKey(key); } catch { /* sin conexión: queda pendiente */ }
  });
}
const sync = dev => dev.use(async () => { let s; await S.syncComputoStorage(x => { s = x; }); return s; });
async function world() {
  const be = new Backend(), A = new Device('A', be, 'tokA'), B = new Device('B', be, 'tokB');
  A.ls.setItem(Y, JSON.stringify(mkPlan())); await A.use(async () => S.markStorageKeyPending(Y));
  assert.equal(await sync(A), 'synced'); assert.equal(await sync(B), 'synced');
  assert.equal(status(B, Y, 10), 'AGCG'); return { be, A, B };
}

test('REAL 1: días distintos sin conexión → se pierde la edición del primero', async () => {
  const { be, A, B } = await world(); A.online = B.online = false;
  await edit(A, Y, 10, 'VACACIONES'); await edit(B, Y, 20, 'RJ'); A.online = B.online = true;
  await sync(A); await sync(B); await sync(A);
  console.log('R1', { nube10: cloudStatus(be, 10), nube20: cloudStatus(be, 20), A10: status(A, Y, 10), copiaA: !!A.ls.getItem('computo-sync-backup-v1:' + Y) });
  assert.equal(cloudStatus(be, 20), 'RJ'); assert.equal(cloudStatus(be, 10), 'AGCG');
  assert.equal(status(A, Y, 10), 'AGCG');
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-backup-v1:' + Y))[1].days[9].status, 'VACACIONES');
});
test('REAL 2: mismo día → gana quien sube último, aunque editara antes', async () => {
  const { be, A, B } = await world(); A.online = B.online = false;
  await edit(A, Y, 5, 'PERMISO'); await new Promise(r => setTimeout(r, 5)); await edit(B, Y, 5, 'VACACIONES'); A.online = B.online = true;
  await sync(B); await sync(A);
  assert.equal(cloudStatus(be, 5), 'PERMISO');
});
test('REAL 3a: importación SAP (RPC) y luego B sin conexión empuja su copia vieja → la importación se pierde', async () => {
  const { be, A, B } = await world(); B.online = false; await edit(B, Y, 15, 'RJ');
  const exp = { plan: be.get(Y), periods: be.get(P) ?? [] }; be.rpcSwap('u1', exp, { plan: mkPlan({ 1: 'SAP', 2: 'SAP', 3: 'SAP' }), periods: [] });
  assert.equal(cloudStatus(be, 1), 'SAP'); B.online = true; await sync(B);
  console.log('R3a', { nube1: cloudStatus(be, 1), nube15: cloudStatus(be, 15) });
  assert.equal(cloudStatus(be, 1), 'AGCG'); assert.equal(cloudStatus(be, 15), 'RJ');
});
test('REAL 3b: B ya había sincronizado antes → la RPC rechaza la importación de A (seguro)', async () => {
  const { be, A, B } = await world(); await edit(B, Y, 15, 'RJ');
  assert.throws(() => be.rpcSwap('u1', { plan: mkPlan(), periods: [] }, { plan: mkPlan({ 1: 'SAP' }), periods: [] }), /calendar changed/);
});
test('REAL 4: restaurar una copia antigua por la vía genérica (marcar pendiente + sync) pisa lo posterior', async () => {
  const { be, A, B } = await world(); const old = A.ls.getItem(Y);
  await edit(B, Y, 25, 'RJ'); await sync(A);                          // A recibe la edición de B
  await A.use(async () => { A.ls.setItem(Y, old); S.markStorageKeyPending(Y); }); await sync(A);
  assert.equal(cloudStatus(be, 25), 'AGCG');                          // la edición de B desaparece de la nube
});
test('REAL 5a: corte entre dos subidas → año nuevo con periodos antiguos en la nube y en B', async () => {
  const { be, A, B } = await world();
  const per = n => JSON.stringify([{ id: 'p', rev: n }]);
  A.ls.setItem(P, per(1)); await A.use(async () => S.markStorageKeyPending(P)); await sync(A); await sync(B);
  await A.use(async () => { A.ls.setItem(Y, JSON.stringify(mkPlan({ 3: 'RJ' }))); A.ls.setItem(P, per(2)); S.markStorageKeyPending(Y); S.markStorageKeyPending(P); });
  be.posts = 0; be.failPostsAfter = 1; await sync(A);                 // la primera subida llega, la segunda falla
  be.failPostsAfter = Infinity; await sync(B);
  console.log('R5a', { nubeY3: cloudStatus(be, 3), nubePeriodos: be.get(P)[0].rev, B_Y3: status(B, Y, 3), B_periodos: JSON.parse(B.ls.getItem(P))[0].rev });
  assert.equal(cloudStatus(be, 3), 'RJ'); assert.equal(be.get(P)[0].rev, 1);
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-pending-v1')).includes(P), true);   // lo pendiente no se pierde
});
test('REAL 5b: corte a mitad de descarga → calendario y periodos de revisiones distintas', async () => {
  const { be, A, B } = await world();
  const per = n => JSON.stringify([{ id: 'p', rev: n }]);
  A.ls.setItem(P, per(1)); await A.use(async () => S.markStorageKeyPending(P)); await sync(A); await sync(B);
  await A.use(async () => { A.ls.setItem(Y, JSON.stringify(mkPlan({ 3: 'RJ' }))); A.ls.setItem(P, per(2)); S.markStorageKeyPending(Y); S.markStorageKeyPending(P); }); await sync(A);
  let writes = 0; B.ls.hook = (k) => { if (k === Y || k === P) { if (++writes === 2) throw new Error('proceso interrumpido'); } };
  const st = await sync(B); B.ls.hook = null;
  console.log('R5b', { estado: st, B_Y3: status(B, Y, 3), B_periodos: JSON.parse(B.ls.getItem(P))[0].rev });
  assert.equal(st, 'error'); assert.notEqual(status(B, Y, 3) === 'RJ', JSON.parse(B.ls.getItem(P))[0].rev === 2);
});
test('REAL 6a: 401 durante la segunda subida → nada se pierde, estado error, pendiente conservado', async () => {
  const { be, A } = await world(); A.online = false;
  await edit(A, Y, 7, 'RJ'); await A.use(async () => { A.ls.setItem(P, JSON.stringify([{ rev: 9 }])); S.markStorageKeyPending(P); }); A.online = true;
  be.posts = 0; be.reject401AfterPosts = 1; const st = await sync(A);
  assert.equal(st, 'error'); assert.equal(JSON.parse(A.ls.getItem('computo-sync-pending-v1')).length >= 1, true); assert.equal(status(A, Y, 7), 'RJ');
  be.reject401AfterPosts = Infinity; assert.equal(await sync(A), 'synced'); assert.equal(cloudStatus(be, 7), 'RJ');
});
test('REAL 6b: token invalidado en /auth/v1/user: pushStorageKey devuelve false SIN marcar pendiente si el llamante no lo hizo', async () => {
  const { be, A } = await world();
  be.expired.add('tokA');
  await A.use(async () => { const o = JSON.parse(A.ls.getItem(Y)); o[1].days[8].status = 'RJ'; A.ls.setItem(Y, JSON.stringify(o)); return S.pushStorageKey(Y); });
  const pend = JSON.parse(A.ls.getItem('computo-sync-pending-v1') || '[]'); console.log('R6b pendientes', pend);
  assert.equal(pend.includes(Y), false);
  be.expired.delete('tokA'); await sync(A);
  assert.equal(status(A, Y, 9), 'AGCG');                                  // la edición local se sustituye por la nube; solo queda en la copia local
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-backup-v1:' + Y))[1].days[8].status, 'RJ');
});
test('REAL 7: hechos de Nómina: una subida con un calendario viejo sustituye a los nuevos y la descarga pisa los locales recientes', async () => {
  const { be, A, B } = await world();
  const f = n => JSON.stringify({ schema: 'metro-payroll-facts-v1', year: 2026, months: { 1: { gen: n } } });
  await A.use(async () => { A.ls.setItem(F, f(2)); await S.pushPayrollSnapshot(F, f(2)); });
  await B.use(async () => S.pushPayrollSnapshot(F, f(1)));                    // B regenera con calendario antiguo
  assert.equal(be.get(F).months[1].gen, 1);                                      // nube con hechos antiguos
  await sync(A); assert.equal(JSON.parse(A.ls.getItem(F)).months[1].gen, 1);   // A pierde sus hechos recientes (queda copia local)
});
test('REAL 8 (Nómina): profile-sync usa PATCH condicional → el dispositivo con base vieja recibe «conflict» y no sobrescribe', async () => {
  const be = new Backend(), mk = tok => { const d = new Device(tok, be, tok); d.ls.setItem(Y_SESSION, JSON.stringify({ access_token: tok, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1' } })); return d; };
  const Y_SESSION = 'sb-lab-auth-token', today = () => '2026-12-30';
  const A = mk('tokA'), B = mk('tokB');
  const put = (d, p) => d.ls.setItem('nomina-personal-v1-u1', JSON.stringify(p));
  const base = { version: 1, joined: '2020-01-01', children: [] };
  put(A, base); const sa = createProfileSync(A.ls, A.fetch, today); assert.equal((await sa()).state, 'synced');
  put(B, base); const sb = createProfileSync(B.ls, B.fetch, today); assert.equal((await sb()).state, 'synced');
  put(A, { ...base, joined: '2021-01-01' }); A.ls.setItem('nomina-profile-sync-v1-u1', JSON.stringify({ base: JSON.parse(A.ls.getItem('nomina-profile-sync-v1-u1')).base, dirty: true }));
  put(B, { ...base, joined: '2019-01-01' }); B.ls.setItem('nomina-profile-sync-v1-u1', JSON.stringify({ base: JSON.parse(B.ls.getItem('nomina-profile-sync-v1-u1')).base, dirty: true }));
  assert.equal((await sa()).state, 'synced');
  const r = await sb(); console.log('R8', r.state, be.get('nomina-personal-profile-v1').profile.joined);
  assert.equal(r.state, 'conflict'); assert.equal(be.get('nomina-personal-profile-v1').profile.joined, '2021-01-01');
});
test('REAL 9 (Nómina): con el token caducado profile-sync devuelve «pending» sin intentar renovarlo', async () => {
  const be = new Backend(), d = new Device('A', be, 'tokA'); d.ls.setItem('sb-lab-auth-token', JSON.stringify({ access_token: 'tokA', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) - 10, user: { id: 'u1' } }));
  d.ls.setItem('nomina-personal-v1-u1', JSON.stringify({ version: 1, joined: null, children: [] }));
  let calls = 0; const r = await createProfileSync(d.ls, async (...a) => { calls++; return d.fetch(...a); }, () => '2026-12-30')();
  assert.equal(r.state, 'pending'); assert.equal(calls, 0);
});
