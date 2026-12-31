// Modelo EXPERIMENTAL de sincronización. NO es el código real de Còmput.
// "CurrentClient" es un port fiel del algoritmo leído en app/computo-sync.ts (main, SHA 566442e):
//   markPending / pushStorageKeyNow (upsert sin condición) / syncComputoStorage (pendientes primero, "remoto gana",
//   copia local en computo-sync-backup-v1:, escritura clave a clave).
// "RevClient" es la PROPUESTA: escritura condicional por revisión (como nomina/src/profile-sync.js) + fusión de 3 vías por día.
export const clone = x => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
export const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export class Clock { constructor() { this.t = Date.parse('2026-12-29T10:00:00Z'); } now() { return this.t; } tick(ms = 1000) { this.t += ms; return this.t; } }

export class Cloud {
  constructor(clock) { this.rows = new Map(); this.clock = clock; this.hist = []; this.authOk = true; this.failPushAfter = Infinity; this.pushes = 0; this.refreshes = 0; }
  _auth() { if (!this.authOk) { const e = new Error('401'); e.status = 401; throw e; } }
  _stamp(old, payload) { return { payload: clone(payload), rev: (old?.rev || 0) + 1, updated_at: new Date(this.clock.tick()).toISOString() }; }
  async select() { this._auth(); return [...this.rows].map(([k, r]) => ({ storage_key: k, payload: clone(r.payload), rev: r.rev, updated_at: r.updated_at })); }
  _gate() { this._auth(); if (++this.pushes > this.failPushAfter) { const e = new Error('network'); e.status = 0; throw e; } }
  async upsert(key, payload) { this._gate(); const old = this.rows.get(key); if (old) this.hist.push({ key, ...old }); this.rows.set(key, this._stamp(old, payload)); }
  async insertIfAbsent(key, payload) { this._gate(); if (this.rows.has(key)) return { conflict: true }; this.rows.set(key, this._stamp(null, payload)); return { ok: true, rev: 1 }; }
  async patchIf(key, payload, rev) { this._gate(); const old = this.rows.get(key); if (!old || old.rev !== rev) return { conflict: true }; this.hist.push({ key, ...old }); const n = this._stamp(old, payload); this.rows.set(key, n); return { ok: true, rev: n.rev }; }
  refresh() { this.refreshes++; this.authOk = true; }
}

const isPayroll = k => k.startsWith('metro-payroll-facts-v1-');
export class CurrentClient {
  constructor(name, cloud, clock) { this.name = name; this.cloud = cloud; this.clock = clock; this.ls = new Map(); this.pending = new Set(); this.online = true; this.crashAfterApplied = undefined; }
  edit(key, fn) { const o = this.ls.has(key) ? JSON.parse(this.ls.get(key)) : { days: {} }; fn(o); this.ls.set(key, JSON.stringify(o)); this.pending.add(key); }
  setRaw(key, obj) { this.ls.set(key, JSON.stringify(obj)); this.pending.add(key); }
  json(key) { return this.ls.has(key) ? JSON.parse(this.ls.get(key)) : undefined; }
  async push(key) {
    const raw = this.ls.get(key); if (raw == null) return false;
    try { if (!this.online) throw new Error('offline'); await this.cloud.upsert(key, JSON.parse(raw)); this.pending.delete(key); return true; }
    catch (e) { this.pending.add(key); throw e; }
  }
  async sync() {
    try {
      if (!this.online) throw new Error('offline');
      for (const key of [...this.pending]) await this.push(key);
      const remote = await this.cloud.select();
      remote.sort((a, b) => Number(isPayroll(a.storage_key)) - Number(isPayroll(b.storage_key)));
      let applied = 0; const remoteKeys = new Set(remote.map(r => r.storage_key));
      for (const row of remote) {
        const current = this.ls.has(row.storage_key) ? this.ls.get(row.storage_key) : null, incoming = JSON.stringify(row.payload);
        if (current !== null && sameJson(JSON.parse(current), row.payload)) continue;
        if (current !== null && current !== incoming) this.ls.set('computo-sync-backup-v1:' + row.storage_key, current);
        this.ls.set(row.storage_key, incoming); this.pending.delete(row.storage_key);
        if (this.crashAfterApplied !== undefined && ++applied >= this.crashAfterApplied) throw new Error('proceso interrumpido');
      }
      for (const key of [...this.ls.keys()]) if (!key.startsWith('computo-sync-backup-v1:') && !remoteKeys.has(key)) await this.push(key);
      return 'synced';
    } catch (e) { return e.status === 0 || e.message === 'offline' ? 'offline' : 'error'; }
  }
}

// ---- Propuesta ----
export function merge3(base, local, remote, log, meta = {}) {
  const out = { ...clone(remote), days: {} }, bd = base?.days || {}, ld = local.days || {}, rd = remote.days || {};
  for (const d of new Set([...Object.keys(bd), ...Object.keys(ld), ...Object.keys(rd)])) {
    const b = bd[d], l = ld[d], r = rd[d];
    let pick;
    if (sameJson(l, r)) pick = l; else if (sameJson(l, b)) pick = r; else if (sameJson(r, b)) pick = l;
    else {
      const lm = l?.m ?? 0, rm = r?.m ?? 0; pick = lm >= rm ? l : r;
      log.push({ day: d, kept: clone(pick), lost: clone(pick === l ? r : l), by: 'last-writer-by-day', ...meta });
    }
    if (pick !== undefined) out.days[d] = clone(pick);
  }
  return out;
}
export class RevClient {
  constructor(name, cloud, clock) { this.name = name; this.cloud = cloud; this.clock = clock; this.ls = new Map(); this.base = new Map(); this.dirty = new Set(); this.log = []; this.needsConfirm = new Set(); this.intent = new Map(); this.online = true; this.crashBeforeCommit = false; }
  edit(key, fn) { const o = this.ls.has(key) ? JSON.parse(this.ls.get(key)) : { days: {} }; fn(o); this.ls.set(key, JSON.stringify(o)); this.dirty.add(key); }
  json(key) { return this.ls.has(key) ? JSON.parse(this.ls.get(key)) : undefined; }
  restore(key, old) { this.ls.set(key, JSON.stringify(old)); this.dirty.add(key); this.intent.set(key, 'restore'); }
  async _call(fn) { try { return await fn(); } catch (e) { if (e.status === 401 && !this._retried) { this._retried = true; this.cloud.refresh(); try { return await fn(); } finally { this._retried = false; } } throw e; } }
  async sync({ confirmRestore = false } = {}) {
    try {
      if (!this.online) throw Object.assign(new Error('offline'), { status: 0 });
      let rows = new Map((await this._call(() => this.cloud.select())).map(r => [r.storage_key, r]));
      for (const key of [...this.dirty]) {
        for (let i = 0; i < 4; i++) {
          const remote = rows.get(key), base = this.base.get(key), local = this.json(key);
          if (!remote) { const r = await this._call(() => this.cloud.insertIfAbsent(key, local)); if (r.ok) { this.base.set(key, { rev: r.rev, json: clone(local) }); rows.delete(key); this.dirty.delete(key); break; } rows = new Map((await this.cloud.select()).map(x => [x.storage_key, x])); continue; }
          const intent = this.intent.get(key);
          if (!(base && base.rev === remote.rev) && !(intent === 'restore' && confirmRestore)) {
            if (intent === 'restore') { this.needsConfirm.add(key); break; }
            const merged = merge3(base?.json, local, remote.payload, this.log, { device: this.name }); this.ls.set(key, JSON.stringify(merged)); this.base.set(key, { rev: remote.rev, json: clone(remote.payload) });
          }
          const rev = this.base.get(key)?.rev ?? remote.rev, cur = this.json(key);
          const r = await this._call(() => this.cloud.patchIf(key, cur, intent === 'restore' ? remote.rev : rev));
          if (r.ok) { this.base.set(key, { rev: r.rev, json: clone(cur) }); rows.delete(key); this.dirty.delete(key); this.intent.delete(key); this.needsConfirm.delete(key); break; }
          rows = new Map((await this.cloud.select()).map(x => [x.storage_key, x]));
        }
      }
      const staged = [...rows.values()].filter(r => !this.dirty.has(r.storage_key) && !this.needsConfirm.has(r.storage_key) && this.base.get(r.storage_key)?.rev !== r.rev);
      if (this.crashBeforeCommit) throw new Error('proceso interrumpido');
      for (const r of staged) { this.ls.set(r.storage_key, JSON.stringify(r.payload)); this.base.set(r.storage_key, { rev: r.rev, json: clone(r.payload) }); }
      return 'synced';
    } catch (e) { return e.status === 0 ? 'offline' : 'error'; }
  }
}
