// ==UserScript==
// @name         Còmput · Laboratori iOS (prova de viabilitat)
// @namespace    https://github.com/roberfernandez/computo-aac
// @version      0.2.1
// @description  Prova experimental amb dades sintètiques: emmagatzematge GM compartit entre dos orígens. Sense SAP, sense credencials, sense dades personals.
// @match        https://lab.invalid/computo-aac/ios-lab/*
// @match        https://backend.invalid/rest/v1/*
// @grant        GM.setValue
// @grant        GM.getValue
// @grant        GM.deleteValue
// @grant        GM.listValues
// @inject-into  content
// @run-at       document-end
// @noframes
// @updateURL    https://lab.invalid/computo-aac/ios-lab/computo-ios-lab.meta.js
// @downloadURL  https://lab.invalid/computo-aac/ios-lab/computo-ios-lab.user.js
// ==/UserScript==
(function () {
  'use strict';
  const VERSION = '0.2.1';
  const A_ORIGIN = 'https://lab.invalid', A_PATH = '/computo-aac/ios-lab/', B_ORIGIN = 'https://backend.invalid', B_PATH = '/rest/v1/';
  const CHUNK = 24000, TRANSFER_TTL = 5 * 60 * 1000, ORPHAN_MS = 60 * 1000, RUN_MS = 15 * 60 * 1000;
  const SIZES = [['0,25 MB', 256 * 1024], ['1 MB', 1024 * 1024], ['3 MB', 3 * 1024 * 1024], ['6 MB', 6 * 1024 * 1024]];
  const MODES = ['chunked', 'single'];
  const RUN = 'lab:run', RES = 'lab:results', IDX = 'lab:idx', PERSIST = 'lab:persist', PROBE = 'lab:probe', ACK = 'lab:probe-ack';
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const te = new TextEncoder();

  async function sha256Hex(text) {
    const d = await crypto.subtle.digest('SHA-256', te.encode(text));
    return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
  }
  function prng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function synth(bytes, seed) {
    const r = prng(seed), parts = [];
    let left = bytes;
    while (left > 0) { const n = Math.min(left, 8192); let s = ''; for (let i = 0; i < n; i++) s += ALPHA[(r() * 64) | 0]; parts.push(s); left -= n; }
    return parts.join('');
  }

  // ---- Transport core (pure: takes a GM-like object and a clock) ----
  function core(gm, now) {
    const K = { meta: id => 'lab:m:' + id, chunk: (id, i) => 'lab:c:' + id + ':' + i, single: id => 'lab:s:' + id };
    async function idxGet() { try { return JSON.parse(await gm.getValue(IDX, '{}')) || {}; } catch (_) { return {}; } }
    async function idxPatch(id, patch) {
      const o = await idxGet();
      if (patch === null) delete o[id]; else o[id] = Object.assign({}, o[id] || {}, patch);
      await gm.setValue(IDX, JSON.stringify(o));
    }
    // Journal first, commit (meta) last. Without meta the payload does not exist for readers.
    async function writePayload(id, text, o) {
      o = o || {};
      const mode = o.mode || 'chunked', ttlMs = o.ttlMs === undefined ? TRANSFER_TTL : o.ttlMs;
      const t0 = now(), sha = await sha256Hex(text), hashMs = now() - t0;
      const count = mode === 'single' ? 1 : Math.ceil(text.length / CHUNK);
      await idxPatch(id, { count, mode, startedAt: now(), committed: false });
      const w0 = now();
      if (mode === 'single') await gm.setValue(K.single(id), text);
      else {
        for (let i = 0; i < count; i++) {
          if (o.stopAfter !== undefined && o.stopAfter !== null && i >= o.stopAfter) return { interrupted: true, written: i, count, sha };
          if (o.skipChunk === i) continue;
          let piece = text.slice(i * CHUNK, (i + 1) * CHUNK);
          if (o.corruptAt === i) piece = (piece[0] === 'A' ? 'B' : 'A') + piece.slice(1);
          await gm.setValue(K.chunk(id, i), piece);
          if (o.delayMs) await sleep(o.delayMs);
          if (o.onProgress) o.onProgress(i + 1, count);
        }
      }
      const writeMs = now() - w0;
      const meta = { v: 1, id, mode, length: text.length, count, chunk: CHUNK, sha256: sha, createdAt: now(), expiresAt: now() + ttlMs };
      await gm.setValue(K.meta(id), JSON.stringify(meta));
      await idxPatch(id, { committed: true, expiresAt: meta.expiresAt });
      return { ok: true, meta, writeMs, hashMs };
    }
    async function readPayload(id) {
      const raw = await gm.getValue(K.meta(id));
      if (!raw) return { ok: false, reason: 'no-commit' };
      let meta; try { meta = JSON.parse(raw); } catch (_) { return { ok: false, reason: 'bad-meta' }; }
      if (!(meta.expiresAt > now())) return { ok: false, reason: 'expired' };
      const r0 = now(), parts = [];
      if (meta.mode === 'single') {
        const s = await gm.getValue(K.single(id));
        if (typeof s !== 'string' || !s.length) return { ok: false, reason: 'missing-chunk:0' };
        parts.push(s);
      } else {
        for (let i = 0; i < meta.count; i++) {
          const p = await gm.getValue(K.chunk(id, i));
          if (typeof p !== 'string' || !p.length) return { ok: false, reason: 'missing-chunk:' + i };
          parts.push(p);
        }
      }
      const text = parts.join(''), readMs = now() - r0;
      if (text.length !== meta.length) return { ok: false, reason: 'length-mismatch' };
      const h0 = now(), sha = await sha256Hex(text), hashMs = now() - h0;
      if (sha !== meta.sha256) return { ok: false, reason: 'sha-mismatch' };
      return { ok: true, meta, text, readMs, hashMs };
    }
    async function remove(id) {
      const o = await idxGet(), e = o[id], count = e ? e.count : 0;
      let n = 0;
      const del = async k => { await gm.deleteValue(k); n++; };
      await del(K.meta(id)); await del(K.single(id));
      for (let i = 0; i < count; i++) await del(K.chunk(id, i));
      await idxPatch(id, null);
      return n;
    }
    // Never calls listValues: Userscripts implements it as storage.local.get() of EVERYTHING.
    async function sweep(orphanMs) {
      const o = await idxGet(), removed = [], t = now();
      for (const id of Object.keys(o)) {
        const e = o[id];
        const dead = e.committed ? !(e.expiresAt > t) : (t - e.startedAt >= orphanMs);
        if (dead) { await remove(id); removed.push(id); }
      }
      return removed;
    }
    return { writePayload, readPayload, remove, sweep, idxGet };
  }

  try { globalThis.__computoLabCore = { core, synth, sha256Hex, CHUNK, SIZES, TRANSFER_TTL }; } catch (_) {}

  // ---- Everything below only runs on the two lab origins ----
  const hasGM = typeof GM !== 'undefined' && GM && typeof GM.setValue === 'function';
  const isA = typeof location !== 'undefined' && location.origin === A_ORIGIN && location.pathname.indexOf(A_PATH) === 0;
  const isB = typeof location !== 'undefined' && location.origin === B_ORIGIN && location.pathname.indexOf(B_PATH) === 0;
  if (!hasGM || (!isA && !isB)) return;
  document.documentElement.dataset.computoLab = VERSION;

  const now = Date.now, lab = core(GM, now);
  const loadJ = async (k, d) => { try { const v = await GM.getValue(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } };
  const saveJ = (k, v) => GM.setValue(k, JSON.stringify(v));
  const aUrl = id => A_ORIGIN + A_PATH + '#lab=' + id;
  const bUrl = id => B_ORIGIN + B_PATH + '#lab=' + id;
  let R = {}, ui = null;
  const rec = async (id, status, detail, m) => { R[id] = { status, detail: detail || '', m: m || {}, at: now() }; await saveJ(RES, R); ui && ui.render(); };
  const xid = (mode, label, dir) => 'xfer|' + mode + '|' + label + '|' + dir;
  const fmt = ms => ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(1) + ' s';
  const seedOf = (run, i, dir) => (run.seed + i * 31 + (dir === 'AtoB' ? 1 : 2)) >>> 0;

  function nav(url) {
    setTimeout(() => { location.href = url; }, 60);
    setTimeout(() => { ui && ui.link(url, 'La redirección automática no se ha producido: toca aquí'); }, 6000);
  }

  // ---- UI ----
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) { if (k === 'text') e.textContent = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    for (const c of kids) e.append(c);
    return e;
  }
  const ICON = { pass: '✅', fail: '❌', pending: '⏳', skip: '⏭️', warn: '⚠️' };
  function createUI() {
    const root = (isA && document.getElementById('lab-root')) || document.body.appendChild(h('div', { id: 'lab-root-b' }));
    const st = h('style', { text: '#lab-root,#lab-root-b{font:15px/1.4 system-ui;color:#10202e;background:#fff;border:2px solid #0a6;border-radius:14px;padding:12px;margin:12px auto;max-width:640px;box-sizing:border-box}#lab-root-b{position:fixed;left:8px;right:8px;bottom:8px;z-index:2147483647;margin:0}.lab-banner{font-weight:700;font-size:18px;padding:8px;border-radius:10px;margin-bottom:8px}.ok{background:#d8f5e3}.ko{background:#fbdada}.wip{background:#fff3c4}table.lab{width:100%;border-collapse:collapse;margin:6px 0}table.lab td,table.lab th{border-bottom:1px solid #ddd;padding:4px;text-align:left;font-size:13px;vertical-align:top}.lab button,.lab a.btn{display:block;width:100%;margin:6px 0;padding:12px;border-radius:10px;border:0;background:#0a6;color:#fff;font:inherit;font-weight:650;text-align:center;text-decoration:none}.lab button[disabled]{opacity:.5}.lab small{color:#456}' });
    document.head.append(st);
    root.classList.add('lab');
    const view = h('div'); root.append(view);
    const api = {
      logLine: '', actions: null, linkEl: null,
      note(t) { api.logLine = t; api.render(); },
      link(url, label) { api.linkEl = h('a', { class: 'btn', href: url, text: label }); api.render(); },
      render() { renderPanel(view, api); }
    };
    return api;
  }
  const TESTS_SIMPLE = [
    ['install', 'Instalación / versión del script'],
    ['shared-storage', 'GM compartido entre github.io y supabase.co'],
    ['redirect-ab', 'Redirección automática A → B'],
    ['redirect-ba', 'Redirección automática B → A'],
    ['int-nocommit', 'Interrupción: sin commit → rechazado'],
    ['int-missing', 'Interrupción: fragmento ausente → rechazado'],
    ['int-corrupt', 'Fragmento alterado → SHA-256 lo rechaza'],
    ['int-sweep', 'Huérfanos de escritura interrumpida → limpiados'],
    ['cleanup-all', 'Sin datos residuales tras la tanda'],
    ['ttl-expired', 'Caducidad: datos caducados no se leen y se eliminan'],
    ['ttl-timed', 'Caducidad: expira a los 8 s'],
    ['persist-reload', 'Persistencia tras recargar / cerrar Safari'],
    ['app-switch', 'Recuperación tras cambiar de app']
  ];
  function cell(r) {
    if (!r) return ICON.pending;
    const m = r.m || {};
    let t = ICON[r.status] || '?';
    if (m.writeMs !== undefined) t += ' E ' + fmt(m.writeMs);
    if (m.readMs !== undefined) t += ' L ' + fmt(m.readMs);
    if (m.hashMs !== undefined) t += ' H ' + fmt(m.hashMs);
    if (m.totalMs !== undefined) t += ' ∑ ' + fmt(m.totalMs);
    if (r.status === 'fail' && r.detail) t += ' (' + r.detail + ')';
    return t;
  }
  function overall() {
    const ids = TESTS_SIMPLE.map(t => t[0]).concat(Object.keys(R).filter(k => k.startsWith('xfer|')));
    const req = ids.filter(i => i !== 'ttl-timed' || true);
    const fails = req.filter(i => R[i] && R[i].status === 'fail').length;
    const done = req.filter(i => R[i] && R[i].status === 'pass').length;
    const skipped = req.filter(i => R[i] && R[i].status === 'skip').length;
    const total = TESTS_SIMPLE.length + SIZES.length * MODES.length * 2;
    return { fails, done, skipped, total };
  }
  function renderPanel(view, api) {
    const o = overall(), cls = o.fails ? 'ko' : (o.done >= o.total ? 'ok' : 'wip');
    const kids = [h('div', { class: 'lab-banner ' + cls, text: (o.fails ? '❌ ' + o.fails + ' fallo(s)' : o.done >= o.total ? '✅ Todo superado' : '⏳ En curso') + ' · ' + o.done + '/' + o.total + (o.skipped ? ' · ' + o.skipped + ' omitida(s)' : '') })];
    kids.push(h('small', { text: 'Laboratorio iOS v' + VERSION + ' · ' + (isA ? 'origen A (github.io)' : 'origen B (REST de Supabase)') + ' · datos sintéticos, sin SAP' }));
    if (api.logLine) kids.push(h('p', { text: api.logLine }));
    if (api.linkEl) kids.push(api.linkEl);
    if (isA && api.actions) kids.push(api.actions);
    const tb = h('table', { class: 'lab' });
    for (const [id, label] of TESTS_SIMPLE) {
      const r = R[id];
      tb.append(h('tr', {}, h('td', { text: label }), h('td', { text: r ? (ICON[r.status] + (r.detail ? ' ' + r.detail : '')) : ICON.pending })));
    }
    kids.push(tb);
    const tx = h('table', { class: 'lab' });
    tx.append(h('tr', {}, h('th', { text: 'Transferencia' }), h('th', { text: 'A → B' }), h('th', { text: 'B → A' })));
    for (const mode of MODES) for (const [label] of SIZES)
      tx.append(h('tr', {}, h('td', { text: (mode === 'chunked' ? 'Fragmentos ' : 'Clave única ') + label }), h('td', { text: cell(R[xid(mode, label, 'AtoB')]) }), h('td', { text: cell(R[xid(mode, label, 'BtoA')]) })));
    kids.push(tx, h('small', { text: 'E = escritura, L = lectura, H = SHA-256, ∑ = extremo a extremo con redirección.' }));
    view.replaceChildren(...kids);
  }

  // ---- Orchestration ----
  async function writeJob(run, job, dir) {
    const label = SIZES.find(s => s[1] === job.size)[0], i = run.idx;
    const id = run.id + '-' + i + '-' + dir, text = synth(job.size, seedOf(run, i, dir));
    try {
      const w = await lab.writePayload(id, text, { mode: job.mode, onProgress: (n, c) => { if (n % 20 === 0) ui.note('Escribiendo ' + label + ' (' + job.mode + '): ' + n + '/' + c); } });
      run.cur = { id, sha: w.meta.sha256, t0: now(), label, mode: job.mode };
      run.last = { writeMs: w.writeMs, hashMs: w.hashMs };
      return true;
    } catch (e) {
      await lab.remove(id).catch(() => {});
      await rec(xid(job.mode, label, dir), 'fail', 'escritura: ' + String(e && e.message || e).slice(0, 80));
      return false;
    }
  }
  async function readJob(run, job, dir) {
    const label = run.cur.label, mode = job.mode;
    const res = await lab.readPayload(run.cur.id);
    const ok = res.ok && res.meta.sha256 === run.cur.sha;
    await rec(xid(mode, label, dir), ok ? 'pass' : 'fail', ok ? '' : (res.ok ? 'sha distinto del esperado' : res.reason),
      { writeMs: run.last.writeMs, readMs: res.readMs, hashMs: res.hashMs, totalMs: now() - run.cur.t0 });
    await lab.remove(run.cur.id);
  }
  const saveRun = run => saveJ(RUN, run);

  async function driveA(run) {
    for (;;) {
      if (run.phase === 'A-write') {
        const job = run.queue[run.idx];
        if (!job) return finish(run);
        if (job.kind === 'interrupt') { await interruptWrite(run); run.phase = 'B-intr'; run.navAt = now(); await saveRun(run); return nav(bUrl(run.id)); }
        ui.note('Prueba ' + (run.idx + 1) + '/' + run.queue.length);
        if (!(await writeJob(run, job, 'AtoB'))) { await rec(xid(job.mode, SIZES.find(x => x[1] === job.size)[0], 'BtoA'), 'skip', 'no se probó'); run.idx++; await saveRun(run); continue; }
        run.phase = 'B-turn'; run.navAt = now(); await saveRun(run); return nav(bUrl(run.id));
      }
      if (run.phase === 'A-read') {
        await rec('redirect-ba', 'pass', fmt(now() - run.navAt));
        const job = run.queue[run.idx];
        await readJob(run, job, 'BtoA');
        run.idx++; run.phase = 'A-write'; await saveRun(run); continue;
      }
      return;
    }
  }
  async function driveB(run) {
    if (run.phase === 'B-turn') {
      await rec('redirect-ab', 'pass', fmt(now() - run.navAt));
      const probe = await loadJ(PROBE, null);
      await rec('shared-storage', probe && probe.runId === run.id && probe.origin === A_ORIGIN ? 'pass' : 'fail', probe ? 'B lee lo escrito en A' : 'B no ve lo escrito en A');
      await saveJ(ACK, { runId: run.id, origin: location.origin, at: now() });
      const job = run.queue[run.idx];
      await readJob(run, job, 'AtoB');
      ui.note('Escribiendo respuesta B → A…');
      if (!(await writeJob(run, job, 'BtoA'))) { run.idx++; run.phase = 'A-write'; await saveRun(run); run.navAt = now(); return nav(aUrl(run.id)); }
      run.phase = 'A-read'; run.navAt = now(); await saveRun(run); return nav(aUrl(run.id));
    }
    if (run.phase === 'B-intr') {
      const expect = [['int-nocommit', run.id + '-i1', 'no-commit'], ['int-missing', run.id + '-i2', 'missing-chunk:3'], ['int-corrupt', run.id + '-i3', 'sha-mismatch']];
      for (const [tid, id, reason] of expect) {
        const r = await lab.readPayload(id);
        await rec(tid, !r.ok && r.reason === reason ? 'pass' : 'fail', r.ok ? 'aceptado indebidamente' : r.reason);
        if (tid !== 'int-nocommit') await lab.remove(id);
      }
      run.phase = 'A-final'; run.navAt = now(); await saveRun(run); return nav(aUrl(run.id));
    }
    if (run.phase === 'B-app') return appB(run);
  }
  async function interruptWrite(run) {
    const text = synth(256 * 1024, run.seed + 99), count = Math.ceil(text.length / CHUNK);
    await lab.writePayload(run.id + '-i1', text, { mode: 'chunked', stopAfter: Math.floor(count / 2) });
    await lab.writePayload(run.id + '-i2', text, { mode: 'chunked', skipChunk: 3 });
    await lab.writePayload(run.id + '-i3', text, { mode: 'chunked', corruptAt: 5 });
  }
  async function finish(run) {
    const removed = await lab.sweep(0);
    const t0 = now(), keys = await GM.listValues(), listMs = now() - t0;
    const stray = keys.filter(k => k.startsWith('lab:c:') || k.startsWith('lab:s:') || k.startsWith('lab:m:'));
    await rec('int-sweep', removed.indexOf(run.id + '-i1') >= 0 && !stray.some(k => k.indexOf(run.id + '-i1') >= 0) ? 'pass' : 'fail', removed.length + ' eliminados');
    await rec('cleanup-all', stray.length === 0 ? 'pass' : 'fail', stray.length ? stray.length + ' claves residuales' : 'listValues ' + fmt(listMs));
    const ack = await loadJ(ACK, null);
    if (!ack || ack.runId !== run.id) await rec('shared-storage', 'fail', 'A no ve la respuesta de B');
    await GM.deleteValue(PROBE); await GM.deleteValue(ACK); await GM.deleteValue(RUN);
    ui.note('Tanda terminada.');
    ui.render();
  }

  // ---- Individual tests ----
  async function ttlTest() {
    const a = 'ttl-' + now() + '-a', b = 'ttl-' + now() + '-b';
    await lab.writePayload(a, synth(48000, 7), { mode: 'chunked', ttlMs: -1000 });
    const r1 = await lab.readPayload(a); await lab.sweep(ORPHAN_MS);
    let keys = await GM.listValues();
    await rec('ttl-expired', r1.reason === 'expired' && !keys.some(k => k.indexOf(a) >= 0) ? 'pass' : 'fail', r1.reason || 'leído indebidamente');
    await lab.writePayload(b, synth(48000, 8), { mode: 'chunked', ttlMs: 8000 });
    const r2 = await lab.readPayload(b);
    for (let s = 9; s > 0; s--) { ui.note('Esperando caducidad… ' + s + ' s'); await sleep(1000); }
    const r3 = await lab.readPayload(b); await lab.sweep(ORPHAN_MS); keys = await GM.listValues();
    await rec('ttl-timed', r2.ok && r3.reason === 'expired' && !keys.some(k => k.indexOf(b) >= 0) ? 'pass' : 'fail', 'antes ' + (r2.ok ? 'ok' : r2.reason) + ' · después ' + (r3.reason || 'ok'));
    ui.note('');
  }
  async function persistArm() { await saveJ(PERSIST, { state: 'armed', at: now(), v: VERSION }); await rec('persist-reload', 'pending', 'Cierra Safari por completo y vuelve a abrir esta página'); }
  async function persistCheck() {
    const p = await loadJ(PERSIST, null);
    if (p && p.state === 'armed' && now() - p.at > 4000) { p.state = 'done'; await saveJ(PERSIST, p); await rec('persist-reload', 'pass', 'dato intacto tras ' + fmt(now() - p.at)); }
  }
  async function appStart() {
    const run = { id: now().toString(36) + Math.random().toString(36).slice(2, 8), type: 'app', phase: 'B-app', seed: 4242, deadline: now() + RUN_MS };
    const text = synth(1024 * 1024, run.seed);
    ui.note('Preparando 1 MB…');
    const w = await lab.writePayload(run.id + '-app', text, { mode: 'chunked', ttlMs: 10 * 60 * 1000 });
    run.sha = w.meta.sha256; run.navAt = now(); await saveRun(run); nav(bUrl(run.id));
  }
  async function appB(run) {
    ui.note('Cambia a otra app (p. ej. Ajustes), espera 10 s o más y vuelve a Safari.');
    ui.actions = h('div', {}, h('button', { text: 'Saltar esta prueba', onclick: async () => { await rec('app-switch', 'skip', 'omitida'); run.phase = 'A-app'; await saveRun(run); nav(aUrl(run.id)); } }));
    ui.render();
    let hiddenAt = null;
    document.addEventListener('visibilitychange', async () => {
      if (document.hidden) { hiddenAt = now(); return; }
      if (!hiddenAt) return;
      const ms = now() - hiddenAt; hiddenAt = null;
      if (ms < 10000) { ui.note('Solo estuviste fuera ' + fmt(ms) + '. Repite con ≥10 s.'); return; }
      const r = await lab.readPayload(run.id + '-app');
      run.hiddenMs = ms; run.bOk = r.ok && r.meta.sha256 === run.sha;
      run.phase = 'A-app'; run.navAt = now(); await saveRun(run);
      ui.note('Datos ' + (run.bOk ? 'intactos' : 'DAÑADOS') + ' tras ' + fmt(ms) + '. Volviendo…');
      nav(aUrl(run.id));
    });
  }
  async function appA(run) {
    const r = await lab.readPayload(run.id + '-app');
    const aOk = r.ok && r.meta.sha256 === run.sha;
    await rec('app-switch', run.bOk && aOk ? 'pass' : 'fail', 'fuera ' + fmt(run.hiddenMs || 0) + ' · B ' + (run.bOk ? 'ok' : 'fallo') + ' · A ' + (aOk ? 'ok' : r.reason || 'fallo'));
    await lab.remove(run.id + '-app'); await GM.deleteValue(RUN);
  }
  async function resetAll() {
    const keys = await GM.listValues();
    for (const k of keys) if (k.startsWith('lab:')) await GM.deleteValue(k);
    R = {}; ui.note('Todo borrado.'); ui.render();
  }
  async function startRun() {
    const run = { id: now().toString(36) + Math.random().toString(36).slice(2, 8), type: 'main', phase: 'A-write', idx: 0, seed: (now() & 0xffff) + 1, deadline: now() + RUN_MS, queue: [] };
    for (const mode of MODES) for (const s of SIZES) run.queue.push({ kind: 'xfer', mode, size: s[1] });
    run.queue.push({ kind: 'interrupt' });
    for (const k of Object.keys(R)) if (k.startsWith('xfer|') || k.startsWith('redirect') || k.startsWith('int-') || k === 'shared-storage' || k === 'cleanup-all') delete R[k];
    await saveJ(RES, R);
    await saveJ(PROBE, { runId: run.id, origin: location.origin, at: now() });
    await saveRun(run); driveA(run);
  }
  function buildActions() {
    const mk = (t, fn) => h('button', { text: t, onclick: async ev => { const b = ev.currentTarget; b.disabled = true; try { await fn(); } finally { b.disabled = false; } } });
    return h('div', {},
      mk('1 · Ejecutar tanda completa (≈2–4 min)', startRun),
      mk('2 · Prueba de caducidad (≈12 s)', ttlTest),
      mk('3 · Armar persistencia (luego cierra Safari)', persistArm),
      mk('4 · Prueba de cambio de app', appStart),
      mk('Copiar informe', async () => { try { await navigator.clipboard.writeText(JSON.stringify({ v: VERSION, ua: navigator.userAgent, results: R }, null, 1)); ui.note('Informe copiado.'); } catch (e) { ui.note('No se pudo copiar: ' + e.message); } }),
      mk('Borrar todo el laboratorio', resetAll));
  }

  async function main() {
    R = await loadJ(RES, {});
    ui = createUI();
    if (isA) ui.actions = buildActions();
    const swept = await lab.sweep(ORPHAN_MS);
    let latest = null; const meta = document.querySelector('meta[name="lab-latest"]');
    if (meta) latest = meta.content;
    const vcmp = (x, y) => { const a = x.split('.').map(Number), b = y.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); } return 0; };
    if (latest) await rec('install', vcmp(VERSION, latest) >= 0 ? 'pass' : 'fail', 'instalada ' + VERSION + ' · última ' + latest + ' · gestor ' + ((GM.info && GM.info.scriptHandler) || '?') + ' ' + ((GM.info && GM.info.scriptHandlerVersion) || ''));
    if (swept.length) ui.note('Limpieza al arrancar: ' + swept.length + ' elemento(s) caducado(s) o huérfano(s).');
    if (isA) await persistCheck();
    let run = await loadJ(RUN, null);
    if (run && now() > run.deadline) { await rec('run-timeout', 'fail', 'la tanda caducó'); await GM.deleteValue(RUN); run = null; }
    ui.render();
    if (!run) return;
    const hash = (location.hash.match(/lab=([a-z0-9]+)/) || [])[1];
    if (hash && hash !== run.id) return;
    if (isA && run.phase === 'A-app') return appA(run);
    if (isA && run.phase === 'A-final') return finish(run);
    if (isA && (run.phase === 'A-write' || run.phase === 'A-read')) return driveA(run);
    if (isB && (run.phase === 'B-turn' || run.phase === 'B-intr' || run.phase === 'B-app')) return driveB(run);
    ui.link(isA ? bUrl(run.id) : aUrl(run.id), 'Hay una prueba en curso: toca para continuar');
  }
  main().catch(e => { try { ui && ui.note('Error: ' + (e && e.message || e)); } catch (_) {} });
})();
