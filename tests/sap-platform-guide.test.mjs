import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const guide=readFileSync('app/sap-windows-guide.tsx','utf8');
// Render the actual component with a minimal JSX runtime, no browser or SAP session.
const compiled=ts.transpileModule(guide,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS}}).outputText;
const jsx=(type,props)=>({type,props});
const fixture={exports:{}};
vm.runInNewContext(compiled,{exports:fixture.exports,require:()=>({jsx,jsxs:jsx})});
const render=fixture.exports.default;
function text(node){if(node==null)return '';if(typeof node==='string')return node;if(Array.isArray(node))return node.map(text).join(' ');return text(node.props?.children);}
function links(node){if(!node||typeof node!=='object')return [];if(Array.isArray(node))return node.flatMap(links);return [...(node.type==='a'?[node.props.href]:[]),...links(node.props?.children)];}
test('detected Windows bridge keeps extraction available without reinstall download',()=>{
 const view=render({detected:true,chrome:true});
 assert.match(text(view),/Pont de Chrome detectat/);assert.equal(links(view).length,0);
});
test('missing Windows bridge offers a fixed pilot release and the complete manual requirements',()=>{
 const view=render({detected:false,chrome:true}),copy=text(view);
 assert.equal(links(view).length,1);assert.match(links(view)[0],/sap-windows-installer-v0\.2\.1\/PontSAP-Windows-Instalador-Prueba-v0\.2\.1\.exe$/);
 for(const term of [/pendent de prova amb SAP real/,/sense signatura digital/,/Mode de desenvolupador/,/Carrega sense empaquetar/,/no desactivis proteccions/,/Chrome Web Store verificada/])assert.match(copy,term);
 assert.doesNotMatch(copy,/altres navegadors no estan comprovats/);
});
test('other Windows browsers are directed to Chrome without claiming compatibility',()=>{
 assert.match(text(render({detected:false,chrome:false})),/altres navegadors no estan comprovats/);
});
test('iPad desktop user agent is unsupported and iOS extraction is explicitly pending',()=>{
 const panel=readFileSync('app/sap-review-panel.tsx','utf8');
 assert.match(panel,/Macintosh\/i\.test\(ua\)&&navigator.maxTouchPoints>1/);
 assert.match(panel,/setBridgePlatform\(ios\?"unsupported"/);
 assert.match(panel,/iPhone\/iPad no disposen de pont SAP/);
});

test('Windows guide links the installer version that matches the extension source',()=>{
 const version=JSON.parse(readFileSync('experiments/sap-windows-extension/manifest.json','utf8')).version;
 assert.ok(links(render({detected:false,chrome:true}))[0].endsWith('-v'+version+'.exe'));
});
test('October check is admin and Android only, and never requests or replaces a full year',()=>{
 const panel=readFileSync('app/sap-review-panel.tsx','utf8'),receiver=readFileSync('public/sap-return/receiver.mjs','utf8');
 assert.match(panel,/octoberTest\?\{action:"issue",year:2026,scope:"october-test"\}:\{action:"issue",year,scope:"year"\}/);
 const android=panel.slice(panel.indexOf('{bridgePlatform==="android"&&\n'),panel.indexOf('Descargas de extracciones SAP'));
 assert.match(android,/\{adminPilot&&[\s\S]*launchSap\(true\)/);
 assert.equal(panel.split('launchSap(true)').length,2);
 assert.match(receiver,/store=annual\?'exports':'tests'/);
});
test('a bridge ping cannot establish which Windows package is installed',()=>{
 const copy=text(render({detected:true,chrome:true}));
 assert.match(copy,/no confirma la versió/);
 assert.match(copy,/chrome:\/\/extensions/);
 assert.match(copy,/0.2.1/);
});
