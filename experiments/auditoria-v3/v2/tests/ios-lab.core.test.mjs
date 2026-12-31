// node --test tests/ios-lab.core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';

function load() {
  const store = new Map();
  const GM = {
    async setValue(k, v) { store.set(k, v); },
    async getValue(k, d) { return store.has(k) ? store.get(k) : d; },
    async deleteValue(k) { store.delete(k); },
    async listValues() { return [...store.keys()]; }
  };
  const sandbox = { GM, crypto: globalThis.crypto, TextEncoder, setTimeout, Math, Date, JSON, Promise, Object, Array, String, Number, Error, console,
    location: { origin: 'https://not-a-lab-origin.invalid', pathname: '/' }, document: { documentElement: { dataset: {} } }, navigator: {} };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(new URL('../ios-lab/computo-ios-lab.user.js', import.meta.url), 'utf8'), sandbox);
  return { store, api: sandbox.__computoLabCore, GM };
}
const mk = () => { const { store, api, GM } = load(); let t = 1_000_000; const clock = { now: () => t, tick: ms => { t += ms; } }; return { store, api, GM, clock, lab: api.core(GM, clock.now) }; };

test('el script no hace nada fuera de los orígenes del laboratorio', () => {
  const { store } = load();
  assert.equal(store.size, 0);
});
for (const mode of ['chunked', 'single']) {
  test('ida y vuelta íntegra · ' + mode, async () => {
    const { lab, api } = mk(); const text = api.synth(300 * 1024, 1);
    const w = await lab.writePayload('a', text, { mode });
    assert.ok(w.ok);
    const r = await lab.readPayload('a');
    assert.ok(r.ok); assert.equal(r.text, text);
  });
}
test('fragmentos de 24.000 caracteres como el Receiver; 6 MB = 263 fragmentos', async () => {
  const { lab, api, store } = mk();
  await lab.writePayload('big', api.synth(6 * 1024 * 1024, 2), { mode: 'chunked' });
  const meta = JSON.parse(store.get('lab:m:big'));
  assert.equal(meta.count, 263); assert.equal(meta.chunk, 24000);
  for (let i = 0; i < meta.count; i++) assert.ok(store.get('lab:c:big:' + i).length <= 24000);
});
test('sin commit: el lector rechaza', async () => {
  const { lab, api } = mk();
  await lab.writePayload('i1', api.synth(256 * 1024, 3), { stopAfter: 5 });
  assert.equal(JSON.stringify(await lab.readPayload('i1')), JSON.stringify({ ok: false, reason: 'no-commit' }));
});
test('fragmento ausente: el lector rechaza indicando cuál', async () => {
  const { lab, api } = mk();
  await lab.writePayload('i2', api.synth(256 * 1024, 3), { skipChunk: 3 });
  assert.equal((await lab.readPayload('i2')).reason, 'missing-chunk:3');
});
test('fragmento alterado: SHA-256 lo rechaza', async () => {
  const { lab, api } = mk();
  await lab.writePayload('i3', api.synth(256 * 1024, 3), { corruptAt: 5 });
  assert.equal((await lab.readPayload('i3')).reason, 'sha-mismatch');
});
test('caducidad: no se lee y sweep lo elimina todo', async () => {
  const { lab, api, store, clock } = mk();
  await lab.writePayload('t', api.synth(100000, 4), { ttlMs: 1000 });
  assert.ok((await lab.readPayload('t')).ok);
  clock.tick(1001);
  assert.equal((await lab.readPayload('t')).reason, 'expired');
  assert.equal(JSON.stringify(await lab.sweep(60000)), '["t"]');
  assert.deepEqual([...store.keys()].filter(k => k !== 'lab:idx'), []);
});
test('huérfanos de escritura interrumpida se limpian pasado el umbral, no antes', async () => {
  const { lab, api, store, clock } = mk();
  await lab.writePayload('o', api.synth(256 * 1024, 5), { stopAfter: 4 });
  assert.equal(JSON.stringify(await lab.sweep(60000)), '[]');
  clock.tick(60001);
  assert.equal(JSON.stringify(await lab.sweep(60000)), '["o"]');
  assert.deepEqual([...store.keys()].filter(k => k.startsWith('lab:c:')), []);
});
test('remove no deja claves residuales y sweep no usa listValues', async () => {
  const { api, store, clock } = mk(); let lists = 0;
  const GM2 = { getValue: async (k, d) => store.has(k) ? store.get(k) : d, setValue: async (k, v) => { store.set(k, v); }, deleteValue: async k => { store.delete(k); }, listValues: async () => { lists++; return [...store.keys()]; } };
  const lab = api.core(GM2, clock.now);
  await lab.writePayload('x', api.synth(100000, 6), {});
  await lab.sweep(1); await lab.remove('x');
  assert.equal(lists, 0);
  assert.deepEqual([...store.keys()].filter(k => k !== 'lab:idx'), []);
});
test('no toca claves ajenas al laboratorio', async () => {
  const { lab, api, store, clock } = mk();
  store.set('otra', 'valor');
  await lab.writePayload('y', api.synth(50000, 7), { ttlMs: 10 }); clock.tick(20); await lab.sweep(1);
  assert.equal(store.get('otra'), 'valor');
});
