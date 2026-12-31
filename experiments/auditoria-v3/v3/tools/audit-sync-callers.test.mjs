// node --test tools/audit-sync-callers.test.mjs  (comprueba la herramienta con fragmentos sintéticos; NO es el análisis de page.tsx)
import test from 'node:test'; import assert from 'node:assert/strict';
import { auditText } from './audit-sync-callers.mjs';
const v = t => auditText(t).map(x => x.verdict);
test('detecta push con marca previa', () => assert.equal(v(`function save(){\n  localStorage.setItem("metro-year-2026", raw);\n  markStorageKeyPending("metro-year-2026");\n  void pushStorageKey("metro-year-2026");\n}`).every(x => x.startsWith('MARCA')), true));
test('detecta push SIN marca previa', () => assert.equal(v(`function save(){\n  localStorage.setItem("metro-year-2026", raw);\n  void pushStorageKey("metro-year-2026");\n}`).some(x => x === 'NO MARCA ANTES'), true));
test('storeCalendarYearSnapshot se considera interno', () => assert.match(v(`function a(){ storeCalendarYearSnapshot(2026, raw); }`)[0], /INTERNAMENTE/));
test('clave dinámica se señala para revisión manual', () => assert.match(v(`function a(key){\n markStorageKeyPending(key);\n pushStorageKey(key);\n}`).at(-1), /dinámica|MARCA/));
