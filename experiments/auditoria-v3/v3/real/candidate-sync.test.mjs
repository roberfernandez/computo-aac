// node --test real/candidate-sync.test.mjs
// Prueba la modificación CANDIDATA de computo-sync (real/candidate/*.diff sobre el código real) contra el mismo emulador.
// «Cliente antiguo» = módulo real sin tocar; «cliente nuevo» = candidato. La RPC es emulada (supabase-candidate/*.sql), no probada en Postgres.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as OLD from './erased/computo-sync.mjs';
import * as NEW from './candidate/computo-sync.candidate.mjs';
import { Backend, Device, mkPlan } from './harness.mjs';
const Y = 'metro-year-2026', P = 'metro-periods-2026';
const day = (dev, d, key = Y) => JSON.parse(dev.ls.getItem(key))[1].days.find(x => x.day === d);
const cday = (be, d) => be.get(Y)[1].days.find(x => x.day === d);
async function edit(dev, M, d, patch, { mark = true } = {}) {
  await dev.use(async () => {
    const o = JSON.parse(dev.ls.getItem(Y)); Object.assign(o[1].days.find(x => x.day === d), patch); dev.ls.setItem(Y, JSON.stringify(o));
    if (mark) M.markStorageKeyPending(Y);
    try { await M.pushStorageKey(Y); } catch { /* offline */ }
  });
}
const sync = (dev, M) => dev.use(async () => { let s; await M.syncComputoStorage(x => { s = x; }); return s; });
async function world(MA = NEW, MB = NEW) {
  const be = new Backend(), A = new Device('A', be, 'tokA'), B = new Device('B', be, 'tokB');
  A.ls.setItem(Y, JSON.stringify(mkPlan())); A.ls.setItem(P, '[]'); await A.use(async () => { MA.markStorageKeyPending(Y); MA.markStorageKeyPending(P); });
  assert.equal(await sync(A, MA), 'synced'); assert.equal(await sync(B, MB), 'synced');
  return { be, A, B };
}
const conflicts = d => JSON.parse(d.ls.getItem('computo-sync-conflicts-v1') || '[]');

test('CAND 1: días distintos sin conexión (nuevo+nuevo) → se conservan ambas ediciones', async () => {
  const { be, A, B } = await world(); A.online = B.online = false;
  await edit(A, NEW, 10, { status: 'VACACIONES' }); await edit(B, NEW, 20, { status: 'RJ' }); A.online = B.online = true;
  await sync(A, NEW); await sync(B, NEW); await sync(A, NEW);
  assert.equal(cday(be, 10).status, 'VACACIONES'); assert.equal(cday(be, 20).status, 'RJ');
  assert.equal(day(A, 20).status, 'RJ'); assert.equal(day(B, 10).status, 'VACACIONES'); assert.equal(conflicts(A).length + conflicts(B).length, 0);
});
test('CAND 2: mismo día, una edición manual y otra no → se conserva la manual y el descarte queda registrado', async () => {
  const { be, A, B } = await world(); A.online = B.online = false;
  await edit(A, NEW, 5, { status: 'PERMISO', manualEdited: true, note: 'cita médica' }); await edit(B, NEW, 5, { status: 'VACACIONES' }); A.online = B.online = true;
  await sync(B, NEW); await sync(A, NEW); await sync(B, NEW);
  assert.equal(cday(be, 5).status, 'PERMISO'); assert.equal(cday(be, 5).note, 'cita médica');
  const c = conflicts(A).concat(conflicts(B)); assert.equal(c.length >= 1, true); assert.equal(c[0].lost.status, 'VACACIONES');
});
test('CAND 3: correcciones SAP aplicadas en N no las pisa una copia antigua de un cliente NUEVO (aunque tenga una edición propia en otro día)', async () => {
  const { be, A, B } = await world(); A.online = B.online = false;
  for (const d of [3, 4, 5]) await edit(A, NEW, d, { status: 'AGCG', note: 'SAP CalendarioSet · AGCG' });   // correcciones SAP «aplicadas» en A
  await edit(B, NEW, 20, { status: 'RJ' });                                                                 // B, con copia antigua, edita otro día
  A.online = true; await sync(A, NEW); B.online = true; await sync(B, NEW); await sync(A, NEW);
  for (const d of [3, 4, 5]) assert.equal(cday(be, d).note, 'SAP CalendarioSet · AGCG');
  assert.equal(cday(be, 20).status, 'RJ');
});
test('CAND 4 (limitación): un cliente ANTIGUO con copia vieja sigue pudiendo pisar las correcciones; queda copia local en el nuevo', async () => {
  const { be, A, B } = await world(NEW, OLD); B.online = false;
  await edit(B, OLD, 20, { status: 'RJ' });                                       // B antiguo, sin conexión, copia vieja
  for (const d of [3, 4]) await edit(A, NEW, d, { status: 'AGCG', note: 'SAP CalendarioSet · AGCG' });
  B.online = true; await sync(B, OLD);                                             // el antiguo sube el año completo sin condición
  assert.equal(cday(be, 3).note, undefined);                                              // las correcciones desaparecen de la nube
  await sync(A, NEW);
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-backup-v1:' + Y))[1].days[2].note, 'SAP CalendarioSet · AGCG');   // pero A conserva una copia recuperable
});
test('CAND 5: restaurar «copia antigua» por la vía genérica ya no pisa lo posterior (no-op seguro); la restauración explícita debe seguir usando la RPC', async () => {
  const { be, A, B } = await world(); const old = A.ls.getItem(Y);
  await edit(B, NEW, 25, { status: 'RJ' }); await sync(B, NEW);
  await A.use(async () => { A.ls.setItem(Y, old); NEW.markStorageKeyPending(Y); }); await sync(A, NEW);
  assert.equal(cday(be, 25).status, 'RJ'); assert.equal(day(A, 25).status, 'RJ');
});
test('CAND 6: edición local NO marcada como pendiente (llamante olvidadizo) se detecta por la base y no se pierde', async () => {
  const { be, A } = await world();
  await edit(A, NEW, 9, { status: 'RJ' }, { mark: false });
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-pending-v1') || '[]').includes(Y), false);   // sin marcar
  await sync(A, NEW); assert.equal(cday(be, 9).status, 'RJ');
});
test('CAND 7: token inválido en /auth/v1/user → la edición queda pendiente (SYNC-06 corregido)', async () => {
  const { be, A } = await world(); be.expired.add('tokA');
  await A.use(async () => { const o = JSON.parse(A.ls.getItem(Y)); o[1].days[8].status = 'RJ'; A.ls.setItem(Y, JSON.stringify(o)); return NEW.pushStorageKey(Y); });
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-pending-v1')).includes(Y), true);
  be.expired.delete('tokA'); await sync(A, NEW); assert.equal(cday(be, 9).status, 'RJ');
});
test('CAND 8: sin conexión durante la subida (fetch lanza) → queda pendiente en claves no versionadas (SYNC-06)', async () => {
  const { A } = await world(); A.online = false;
  await A.use(async () => { A.ls.setItem('metro-profile-v2', '{"x":1}'); try { await NEW.pushStorageKey('metro-profile-v2'); } catch {} });
  assert.equal(JSON.parse(A.ls.getItem('computo-sync-pending-v1')).includes('metro-profile-v2'), true);
});
test('CAND 9: corte durante la descarga → año y periodos vuelven al estado anterior, coherentes', async () => {
  const { be, A, B } = await world();
  await A.use(async () => { A.ls.setItem(P, JSON.stringify([{ id: 'p1', kind: 'VACACIONES', start: '2026-01-05', end: '2026-01-09' }])); NEW.markStorageKeyPending(P); const o = JSON.parse(A.ls.getItem(Y)); o[1].days[2].periodId = 'p1'; o[1].days[2].status = 'VACACIONES'; A.ls.setItem(Y, JSON.stringify(o)); NEW.markStorageKeyPending(Y); });
  await sync(A, NEW);
  let n = 0; B.ls.hook = k => { if ((k === Y || k === P) && ++n === 2) throw new Error('proceso interrumpido'); };
  const st = await sync(B, NEW); B.ls.hook = null; assert.equal(st, 'error');
  assert.equal(JSON.parse(B.ls.getItem(P)).length, 0); assert.equal(day(B, 3).periodId, undefined);       // coherente: nada aplicado
  assert.equal(await sync(B, NEW), 'synced'); assert.equal(JSON.parse(B.ls.getItem(P)).length, 1); assert.equal(day(B, 3).periodId, 'p1');
});
test('CAND 10: importación SAP por RPC en A y B (nuevo) sin conexión con edición en día no importado → se conservan ambas', async () => {
  const { be, A, B } = await world(); B.online = false; await edit(B, NEW, 29, { status: 'RJ', manualEdited: true });
  be.rpcSwap('u1', { plan: be.get(Y), periods: be.get(P) ?? [] }, { plan: mkPlan({ 1: 'SAP', 2: 'SAP', 3: 'SAP' }), periods: [] });
  B.online = true; await sync(B, NEW);
  assert.equal(cday(be, 1).status, 'SAP'); assert.equal(cday(be, 29).status, 'RJ');
});
