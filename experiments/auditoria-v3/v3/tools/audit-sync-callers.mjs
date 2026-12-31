#!/usr/bin/env node
// Uso: node tools/audit-sync-callers.mjs ruta/a/app/page.tsx [otros.tsx ...]
// Lista cada llamada a pushStorageKey / pushPayrollSnapshot / storeCalendarYearSnapshot / localStorage.setItem de claves sincronizadas
// y comprueba, de forma heurística, si markStorageKeyPending(<misma clave>) aparece ANTES dentro de la misma función.
// Es un análisis de texto (no un AST): los «NO MARCA» y «DINÁMICA» deben revisarse a mano. Pensado para ejecutarse sobre el código real.
import fs from 'node:fs';
const SYNCED = /(metro-year-|metro-periods-|metro-prior-|metro-detector-version-|metro-cycle-phase-|metro-calendar-backup-|metro-payroll-facts-v1-|metro-profile-v[12])/;
export function auditText(text, file = 'input') {
  const lines = text.split('\n'), out = [];
  const fnStart = i => { for (let k = i; k >= 0; k--) if (/^\s*(export\s+)?(async\s+)?function\s|=>\s*\{\s*$|^\s*(const|let)\s+\w+\s*=\s*(async\s*)?\(/.test(lines[k]) && /\{\s*$|\)\s*=>/.test(lines[k])) return k; return 0; };
  lines.forEach((ln, i) => {
    const m = /\b(pushStorageKey|pushPayrollSnapshot|storeCalendarYearSnapshot|pushCalendarBackupSnapshot)\s*\(([^)]*)/.exec(ln);
    const s = /localStorage\.setItem\(\s*([^,)]+)/.exec(ln);
    if (!m && !(s && (SYNCED.test(s[1]) || /(yearKey|storageKey|key)\b/.test(s[1])))) return;
    const kind = m ? m[1] : 'localStorage.setItem', arg = (m ? m[2] : s[1]).trim();
    if (kind === 'storeCalendarYearSnapshot') return out.push({ file, line: i + 1, kind, arg, verdict: 'MARCA INTERNAMENTE (computo-sync.ts lo hace en write())' });
    const from = fnStart(i), scope = lines.slice(from, kind === 'localStorage.setItem' ? Math.min(lines.length, i + 16) : i + 1).join('\n');
    const marks = [...scope.matchAll(/markStorageKeyPending\(([^)]*)\)/g)].map(x => x[1].trim());
    const dynamic = !/^["'`]/.test(arg) && !SYNCED.test(arg);
    const verdict = marks.some(x => x === arg || (SYNCED.test(arg) && SYNCED.test(x)) || (dynamic && x)) ? (dynamic ? 'MARCA (clave dinámica: verificar)' : 'MARCA ANTES') : 'NO MARCA ANTES';
    out.push({ file, line: i + 1, kind, arg, verdict });
  });
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = process.argv.slice(2).flatMap(f => auditText(fs.readFileSync(f, 'utf8'), f));
  for (const r of rows) console.log(`${r.file}:${r.line}\t${r.kind}\t${r.arg}\t${r.verdict}`);
  const bad = rows.filter(r => r.verdict.startsWith('NO MARCA'));
  console.log(`\n${rows.length} llamadas; ${bad.length} sin marca previa detectada`); process.exit(0);
}
