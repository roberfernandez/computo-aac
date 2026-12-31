// node --test audit/sync-scenarios.test.mjs
// ACTUAL = reproduce el comportamiento del algoritmo leído (modelo). PROPUESTA = comportamiento esperado con revisión + fusión por día.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Cloud, Clock, CurrentClient, RevClient, clone } from './sync-model.mjs';
const Y = 'metro-year-2026', P = 'metro-periods-2026', F = 'metro-payroll-facts-v1-2026';
const day = (v, m) => ({ v, m });
const setDay = (d, v, m) => o => { o.days[d] = day(v, m); };
const days = j => Object.fromEntries(Object.entries(j.days).map(([k, x]) => [k, x.v]));
function world(Client) { const clock = new Clock(), cloud = new Cloud(clock), A = new Client('A', cloud, clock), B = new Client('B', cloud, clock); return { clock, cloud, A, B }; }
async function seed(w) { w.A.edit(Y, setDay('2026-03-01', 'T1', 1)); w.A.edit(Y, setDay('2026-03-02', 'T1', 1)); assert.equal(await w.A.sync(), 'synced'); assert.equal(await w.B.sync(), 'synced'); }

// ---------- 1. Días distintos, ambos sin conexión ----------
test('ACTUAL 1: dos dispositivos editan días distintos sin conexión → se pierde una edición', async () => {
  const w = world(CurrentClient); await seed(w);
  w.A.online = w.B.online = false;
  w.A.edit(Y, setDay('2026-03-10', 'VAC', 10)); w.clock.tick(); w.B.edit(Y, setDay('2026-03-20', 'RJ', 20));
  w.A.online = w.B.online = true;
  await w.A.sync(); await w.B.sync(); await w.A.sync();
  const cloud = days(w.cloud.rows.get(Y).payload);
  assert.equal(cloud['2026-03-20'], 'RJ'); assert.equal(cloud['2026-03-10'], undefined);          // la edición de A desaparece de la nube
  assert.equal(days(w.A.json(Y))['2026-03-10'], undefined);                                         // y del calendario activo de A
  assert.ok(days(JSON.parse(w.A.ls.get('computo-sync-backup-v1:' + Y)))['2026-03-10']);            // solo queda en una copia local de A, sin avisar ni fusionar
});
test('PROPUESTA 1: se conservan ambas ediciones', async () => {
  const w = world(RevClient); await seed(w);
  w.A.online = w.B.online = false;
  w.A.edit(Y, setDay('2026-03-10', 'VAC', 10)); w.clock.tick(); w.B.edit(Y, setDay('2026-03-20', 'RJ', 20));
  w.A.online = w.B.online = true;
  await w.A.sync(); await w.B.sync(); await w.A.sync();
  for (const j of [w.cloud.rows.get(Y).payload, w.A.json(Y), w.B.json(Y)]) { const d = days(j); assert.equal(d['2026-03-10'], 'VAC'); assert.equal(d['2026-03-20'], 'RJ'); }
  assert.equal(w.A.log.length + w.B.log.length, 0);
});

// ---------- 2. Mismo día ----------
test('ACTUAL 2: mismo día en dos dispositivos → gana el último en subir, sin aviso', async () => {
  const w = world(CurrentClient); await seed(w);
  w.A.online = w.B.online = false;
  w.A.edit(Y, setDay('2026-03-05', 'PERM', 100)); w.clock.tick(); w.B.edit(Y, setDay('2026-03-05', 'VAC', 200));
  w.A.online = w.B.online = true;
  await w.B.sync(); await w.A.sync();      // B (más reciente) sube primero; A sube después y lo pisa
  assert.equal(days(w.cloud.rows.get(Y).payload)['2026-03-05'], 'PERM');   // gana A aunque su edición es más antigua
});
test('PROPUESTA 2: gana la edición más reciente por día y la otra queda registrada', async () => {
  const w = world(RevClient); await seed(w);
  w.A.online = w.B.online = false;
  w.A.edit(Y, setDay('2026-03-05', 'PERM', 100)); w.clock.tick(); w.B.edit(Y, setDay('2026-03-05', 'VAC', 200));
  w.A.online = w.B.online = true;
  await w.B.sync(); await w.A.sync(); await w.B.sync();
  assert.equal(days(w.cloud.rows.get(Y).payload)['2026-03-05'], 'VAC');
  assert.equal(w.A.log.length, 1); assert.equal(w.A.log[0].lost.v, 'PERM');
  assert.equal(days(w.B.json(Y))['2026-03-05'], 'VAC');
});

// ---------- 3. Importación SAP en A mientras B edita manualmente ----------
const sapYear = () => { const o = { days: {}, epoch: 2 }; for (let d = 1; d <= 28; d++) o.days['2026-03-' + String(d).padStart(2, '0')] = day('SAP', 1000); return o; };
test('ACTUAL 3: B (sin conexión) pisa la importación SAP al sincronizar', async () => {
  const w = world(CurrentClient); await seed(w);
  w.B.online = false; w.B.edit(Y, setDay('2026-03-15', 'MANUAL', 50));
  await w.cloud.upsert(Y, sapYear());                  // A importa (RPC de intercambio) y la nube queda con el calendario SAP
  w.B.online = true; await w.B.sync();
  const c = w.cloud.rows.get(Y).payload;
  assert.equal(c.epoch, undefined);                    // la importación ha desaparecido de la nube
  assert.notEqual(days(c)['2026-03-20'], 'SAP');       // el resto de días SAP se ha perdido
});
test('PROPUESTA 3: la edición manual se conserva sobre la importación y nada se pisa', async () => {
  const w = world(RevClient); await seed(w);
  w.B.online = false; w.B.edit(Y, setDay('2026-03-29', 'MANUAL', 2000));   // día que la importación SAP (1–28) no toca
  await w.A.sync(); w.A.ls.set(Y, JSON.stringify(sapYear())); w.A.dirty.add(Y); await w.A.sync();
  w.B.online = true; await w.B.sync(); await w.A.sync();
  const c = w.cloud.rows.get(Y).payload;
  assert.equal(c.epoch, 2); assert.equal(days(c)['2026-03-20'], 'SAP'); assert.equal(days(c)['2026-03-29'], 'MANUAL');
  assert.equal(w.B.log.length, 0);
});
test('PROPUESTA 3b: mismo día SAP vs manual → decisión determinista registrada (regla pendiente de confirmar)', async () => {
  const w = world(RevClient); await seed(w);
  w.B.online = false; w.B.edit(Y, setDay('2026-03-15', 'MANUAL', 500));
  await w.A.sync(); w.A.ls.set(Y, JSON.stringify(sapYear())); w.A.dirty.add(Y); await w.A.sync();
  w.B.online = true; await w.B.sync();
  assert.equal(w.B.log.length, 1); assert.equal(w.B.log[0].lost.v, 'MANUAL');   // SAP (m=1000) más reciente que la edición manual (m=500)
});

// ---------- 4. Restaurar copia anterior ----------
test('ACTUAL 4: restaurar una copia antigua pisa en silencio lo posterior de la nube', async () => {
  const w = world(CurrentClient); await seed(w);
  const old = clone(w.A.json(Y));
  w.B.edit(Y, setDay('2026-03-25', 'RJ', 300)); await w.B.sync();
  w.A.setRaw(Y, old); await w.A.sync();
  assert.equal(days(w.cloud.rows.get(Y).payload)['2026-03-25'], undefined);   // edición de B perdida de la nube
  assert.equal(w.cloud.hist.length >= 1, true);                                 // el modelo guarda historial; el código real no se ha comprobado que lo haga
});
test('PROPUESTA 4: restaurar exige confirmar si la nube cambió y conserva la revisión previa', async () => {
  const w = world(RevClient); await seed(w);
  const old = clone(w.A.json(Y));
  w.B.edit(Y, setDay('2026-03-25', 'RJ', 300)); await w.B.sync();
  w.A.restore(Y, old); await w.A.sync();
  assert.equal(days(w.cloud.rows.get(Y).payload)['2026-03-25'], 'RJ'); assert.ok(w.A.needsConfirm.has(Y));
  await w.A.sync({ confirmRestore: true });
  assert.equal(days(w.cloud.rows.get(Y).payload)['2026-03-25'], undefined);
  assert.ok(w.cloud.hist.some(h => h.key === Y && days(h.payload)['2026-03-25'] === 'RJ'));
});

// ---------- 5. Sincronización interrumpida ----------
const pair = (c, rev) => ({ year: { days: {}, bundleRev: rev }, periods: { bundleRev: rev } });
test('ACTUAL 5a: corte entre dos subidas deja año nuevo con periodos antiguos en la nube', async () => {
  const w = world(CurrentClient);
  w.A.setRaw(Y, { days: {}, bundleRev: 1 }); w.A.setRaw(P, { bundleRev: 1 }); await w.A.sync();
  w.A.setRaw(Y, { days: {}, bundleRev: 2 }); w.A.setRaw(P, { bundleRev: 2 });
  w.cloud.pushes = 0; w.cloud.failPushAfter = 1; await w.A.sync();
  assert.equal(w.cloud.rows.get(Y).payload.bundleRev, 2); assert.equal(w.cloud.rows.get(P).payload.bundleRev, 1);   // par incoherente
  assert.ok(w.A.pending.has(P));                                                                                       // sí queda pendiente: no se pierde, pero B puede leer el par roto
  await w.B.sync(); assert.notEqual(w.B.json(Y).bundleRev, w.B.json(P).bundleRev);
});
test('ACTUAL 5b: corte a mitad de descarga deja calendario y periodos de revisiones distintas en el dispositivo', async () => {
  const w = world(CurrentClient);
  w.A.setRaw(Y, { days: {}, bundleRev: 1 }); w.A.setRaw(P, { bundleRev: 1 }); await w.A.sync(); await w.B.sync();
  w.A.setRaw(Y, { days: {}, bundleRev: 2 }); w.A.setRaw(P, { bundleRev: 2 }); await w.A.sync();
  w.B.crashAfterApplied = 1; await w.B.sync();
  assert.notEqual(w.B.json(Y).bundleRev, w.B.json(P).bundleRev);
});
test('PROPUESTA 5: un solo registro por año (calendario+periodos) y descarga con confirmación al final', async () => {
  const w = world(RevClient);
  w.A.edit('year-bundle-2026', o => { o.days = {}; o.periods = { bundleRev: 1 }; o.bundleRev = 1; }); await w.A.sync(); await w.B.sync();
  w.A.edit('year-bundle-2026', o => { o.bundleRev = 2; o.periods = { bundleRev: 2 }; }); await w.A.sync();
  w.B.crashBeforeCommit = true; await w.B.sync();
  const b = w.B.json('year-bundle-2026'); assert.equal(b.bundleRev, b.periods.bundleRev);    // sigue coherente (revisión 1)
  w.B.crashBeforeCommit = false; await w.B.sync(); assert.equal(w.B.json('year-bundle-2026').bundleRev, 2);
});

// ---------- 6. Caducidad de sesión ----------
test('ACTUAL 6: sesión caducada a mitad de subida → no se pierde nada, pero queda en estado de error', async () => {
  const w = world(CurrentClient);
  w.A.edit(Y, setDay('2026-04-01', 'T1', 1)); w.A.edit(P, o => { o.x = 1; });
  w.cloud.pushes = 0; const orig = w.cloud.upsert.bind(w.cloud); let n = 0;
  w.cloud.upsert = async (k, p) => { if (++n === 2) w.cloud.authOk = false; return orig(k, p); };
  assert.equal(await w.A.sync(), 'error');
  assert.ok(w.A.pending.size >= 1); assert.ok(w.A.json(Y).days['2026-04-01']);
  w.cloud.authOk = true; w.cloud.upsert = orig; assert.equal(await w.A.sync(), 'synced');
  assert.ok(w.cloud.rows.get(Y).payload.days['2026-04-01']);
});
test('PROPUESTA 6: renueva el token una vez y reintenta sin intervención', async () => {
  const w = world(RevClient);
  w.A.edit(Y, setDay('2026-04-01', 'T1', 1)); w.cloud.authOk = false;
  assert.equal(await w.A.sync(), 'synced'); assert.equal(w.cloud.refreshes, 1);
  assert.ok(w.cloud.rows.get(Y).payload.days['2026-04-01']);
});
test('ACTUAL 6b (Nómina): token vencido → "pendiente" aunque existiera refresh_token (condición de computo-cloud-v2.js / profile-sync.js)', () => {
  const session = { access_token: 'x', refresh_token: 'r', expires_at: Math.floor(Date.parse('2026-12-29T09:00:00Z') / 1000) };
  const now = Date.parse('2026-12-29T10:30:00Z');
  const pendingAsInCode = !session?.access_token || !Number.isFinite(session.expires_at) || session.expires_at * 1000 <= now;
  assert.equal(pendingAsInCode, true); assert.ok(session.refresh_token);
});

// ---------- 7. Nómina recibe una exportación anterior ----------
const facts = (cal, rev) => ({ sourceRev: rev, totalT1: Object.values(cal.days).filter(d => d.v === 'T1').length });
test('ACTUAL 7: un dispositivo con calendario viejo regenera y sube hechos más antiguos; Nómina no puede detectarlo', async () => {
  const w = world(CurrentClient); await seed(w);
  w.A.edit(Y, setDay('2026-03-03', 'T1', 3)); await w.A.sync();
  w.A.setRaw(F, facts(w.A.json(Y), 2)); await w.A.sync();                       // hechos nuevos (3 T1)
  const staleCal = { days: { '2026-03-01': day('T1', 1), '2026-03-02': day('T1', 1) } };
  w.B.ls.set(Y, JSON.stringify(staleCal)); w.B.setRaw(F, facts(staleCal, 1));    // B regenera con su copia vieja
  await w.cloud.upsert(F, w.B.json(F));                                            // subida sin condición
  const cloudFacts = w.cloud.rows.get(F).payload;
  assert.equal(cloudFacts.totalT1, 2);                                              // Nómina leería 2 días T1 frente a los 3 del calendario
  assert.equal(w.cloud.rows.get(Y).payload.days['2026-03-03'].v, 'T1');
  assert.equal('sourceRev' in cloudFacts, true);                                    // (en el modelo se añade el campo; en el contrato real v1 no existe)
});
test('PROPUESTA 7: los hechos llevan sourceRev; la nube rechaza los anteriores y Nómina avisa si van por detrás', async () => {
  const w = world(RevClient); await seed(w);
  const calRev = w.cloud.rows.get(Y).rev;
  const accept = (f) => f.sourceRev >= w.cloud.rows.get(Y).rev;                      // comprobación del lado servidor (RPC/trigger)
  assert.equal(accept({ sourceRev: calRev - 1 }), false); assert.equal(accept({ sourceRev: calRev }), true);
  const nominaStale = (f) => f.sourceRev < w.cloud.rows.get(Y).rev;
  w.A.edit(Y, setDay('2026-03-09', 'T1', 9)); await w.A.sync();
  assert.equal(nominaStale({ sourceRev: calRev }), true);
});
