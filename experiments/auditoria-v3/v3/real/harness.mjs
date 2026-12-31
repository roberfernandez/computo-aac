// Arnés para ejecutar el código REAL (computo-sync.ts con los tipos borrados, profile-sync.js sin tocar)
// contra un emulador de PostgREST/GoTrue. El emulador es nuestro: no sustituye una prueba contra Supabase.
export const SESSION_KEY = 'sb-lab-auth-token';
export class FakeLS {
  constructor() { this.m = new Map(); this.hook = null; }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { if (this.hook) this.hook(k, String(v)); this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) });
export class Backend {
  constructor() { this.rows = new Map(); this.expired = new Set(); this.posts = 0; this.failPostsAfter = Infinity; this.reject401AfterPosts = Infinity; this.uid = 'u1'; this.snapshots = []; this.log = []; }
  tokenOk(h) { const t = (h?.Authorization || '').replace('Bearer ', ''); return !this.expired.has(t); }
  put(uid, key, payload) { this.rows.set(uid + '|' + key, { user_id: uid, storage_key: key, payload: structuredClone(payload), updated_at: new Date().toISOString() }); }
  get(key, uid = this.uid) { return this.rows.get(uid + '|' + key)?.payload; }
  async handle(url, opts = {}) {
    const u = new URL(url), p = u.pathname, q = u.searchParams, h = opts.headers || {}, method = opts.method || 'GET';
    if (p === '/auth/v1/user') return this.tokenOk(h) ? json(200, { id: this.uid }) : json(401, {});
    if (!this.tokenOk(h)) return json(401, {});
    if (p === '/rest/v1/solicitudes_acceso') return json(200, [{ estado: 'aprobado' }]);
    if (p === '/rest/v1/rpc/computo_calendar_commit') {      // emula la RPC candidata (supabase/candidate/…sql): compara sellos y escribe plan+periodos a la vez
      const b = JSON.parse(opts.body), yk = 'metro-year-' + b.p_year, pk = 'metro-periods-' + b.p_year;
      const cur = { plan: this.rows.get(this.uid + '|' + yk)?.updated_at ?? null, periods: this.rows.get(this.uid + '|' + pk)?.updated_at ?? null };
      if (cur.plan !== b.p_expected.plan || cur.periods !== b.p_expected.periods) return json(409, { message: 'calendar changed' });
      this.t = (this.t || Date.parse('2026-12-31T00:00:00Z')) + 1000; const stamp = new Date(this.t).toISOString();
      this.rows.set(this.uid + '|' + yk, { user_id: this.uid, storage_key: yk, payload: structuredClone(b.p_plan), updated_at: stamp });
      this.rows.set(this.uid + '|' + pk, { user_id: this.uid, storage_key: pk, payload: structuredClone(b.p_periods), updated_at: stamp });
      this.log.push(['rpc-commit', b.p_year]); return json(200, { plan: stamp, periods: stamp });
    }
    if (p !== '/rest/v1/computo_sync') return json(404, {});
    const eq = k => (q.get(k) || '').replace(/^eq\./, '');
    if (method === 'POST' && q.has('on_conflict')) {
      this.posts++;
      if (this.posts > this.reject401AfterPosts) return json(401, {});
      if (this.posts > this.failPostsAfter) throw new TypeError('fetch failed');
      const b = JSON.parse(opts.body), k = b.user_id + '|' + b.storage_key;
      if (/ignore-duplicates/.test(h.Prefer || '') && this.rows.has(k)) return json(201, []);
      this.rows.set(k, { ...b, payload: structuredClone(b.payload) }); this.log.push(['upsert', b.storage_key]); return json(201, []);
    }
    if (method === 'POST') {            // INSERT sin upsert (profile-sync)
      const b = JSON.parse(opts.body), k = b.user_id + '|' + b.storage_key;
      if (this.rows.has(k)) return json(409, {}); this.rows.set(k, { ...b }); return json(201, [b]);
    }
    if (method === 'PATCH') {           // filtros PostgREST: user_id, storage_key, payload->>revision
      const b = JSON.parse(opts.body), hit = [...this.rows.values()].filter(r => r.user_id === eq('user_id') && r.storage_key === eq('storage_key') && (!q.has('payload->>revision') || r.payload?.revision === eq('payload->>revision')));
      for (const r of hit) { r.payload = b.payload; r.updated_at = b.updated_at; } return json(200, hit.map(r => ({ payload: r.payload })));
    }
    // GET
    let rows = [...this.rows.values()].filter(r => r.user_id === eq('user_id'));
    if (q.has('storage_key')) { const f = q.get('storage_key'); if (f.startsWith('eq.')) rows = rows.filter(r => r.storage_key === f.slice(3)); else if (f.startsWith('in.(')) { const set = f.slice(4, -1).split(','); rows = rows.filter(r => set.includes(r.storage_key)); } else if (f.startsWith('not.like.')) rows = rows.filter(r => !r.storage_key.startsWith(f.slice(9, -1))); else if (f.startsWith('like.')) rows = rows.filter(r => r.storage_key.startsWith(f.slice(5, -1))); }
    return json(200, rows.map(r => ({ storage_key: r.storage_key, payload: r.payload, updated_at: r.updated_at })));
  }
  // Emula public.computo_calendar_swap (20261224190104): compara snapshot esperado y escribe plan+periodos a la vez
  rpcSwap(uid, expected, next) {
    const cur = { plan: this.get('metro-year-2026', uid) ?? {}, periods: this.get('metro-periods-2026', uid) ?? [] };
    if (JSON.stringify(cur) !== JSON.stringify(expected)) throw new Error('calendar changed');
    this.snapshots.push({ ...cur });
    this.put(uid, 'metro-year-2026', next.plan); this.put(uid, 'metro-periods-2026', next.periods);
  }
}
export class Device {
  constructor(name, backend, token) { this.name = name; this.ls = new FakeLS(); this.backend = backend; this.token = token; this.online = true; this.ls.setItem(SESSION_KEY, JSON.stringify({ access_token: token, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1' } })); }
  fetch = async (url, opts = {}) => { if (!this.online) throw new TypeError('fetch failed'); return this.backend.handle(url, opts); };
  async use(fn) { const g = globalThis, prev = { ls: g.localStorage, f: g.fetch, n: g.navigator }; g.localStorage = this.ls; g.fetch = this.fetch; Object.defineProperty(g, 'navigator', { value: { onLine: this.online }, configurable: true }); try { return await fn(); } finally { g.localStorage = prev.ls; g.fetch = prev.f; if (prev.n) Object.defineProperty(g, 'navigator', { value: prev.n, configurable: true }); } }
}
export const mkPlan = (over = {}) => { const days = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, status: over[i + 1] ?? 'AGCG' })); return { 1: { days } }; };
