import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {computoText} from '../lib/computo-language.js';

test('generated calendar descriptions use Catalan without changing interpolated hours or years',()=>{
 assert.equal(computoText('Descanso por cómputo positivo · 8 h aplicadas a 2026'),'Descans per còmput positiu · 8 h aplicades a 2026');
 assert.equal(computoText('Trabajo · AGCG'),'Treball · AGCG');
 assert.equal(computoText('Pendiente: duración nocturna en cambio de hora'),'Pendent: durada nocturna durant el canvi d’hora');
 assert.equal(computoText('Día 23: indica entrada y salida válidas.'),'Dia 23: indica una entrada i una sortida vàlides.');
 assert.equal(computoText('HUELGA_LEGAL'),'VAGA LEGAL');
 assert.equal(computoText('18:46–00:50'),'18:46–00:50');
 assert.equal(computoText(8.04),8.04);
});

test('app and install metadata declare Catalan for native controls and accessibility',()=>{
 const layout=readFileSync(new URL('../app/layout.tsx',import.meta.url),'utf8');
 const manifest=readFileSync(new URL('../app/manifest.ts',import.meta.url),'utf8');
 assert.match(layout,/<html lang="ca">/);
 assert.match(manifest,/lang: "ca"/);
 assert.match(layout,/Còmput AAC/);
});
