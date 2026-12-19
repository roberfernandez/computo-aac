import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const panel=readFileSync("app/sap-review-panel.tsx","utf8");
test("Windows download stays visible even with the bridge installed",()=>{
 assert.match(panel,/bridgePlatform==="desktop"&&!desktopBridge&&/);
 assert.match(panel,/NEXT_PUBLIC_SAP_BRIDGE_CHROME_WEBSTORE_ID/);
 assert.match(panel,/chromewebstore\.google\.com\/detail/);
 assert.match(panel,/Instal·lar Pont SAP a Chrome/);
 assert.match(panel,/onClick=\{\(\)=>window\.location\.reload\(\)\}/);
 assert.match(panel,/isWindows&&bridgePlatform==="desktop"&&<div[^>]*>\s*<a href=\{SAP_BRIDGE_WINDOWS_EXE\}/);
 assert.match(panel,/sap-windows-installer-v0\.2\.0\/PontSAP-Windows-Instalador-Prueba-v0\.2\.0\.exe/);
 assert.match(panel,/Descarregar instal·lador Pont SAP · Windows/);
 assert.match(panel,/Carrega sense empaquetar/);
 assert.doesNotMatch(panel,/SAP_BRIDGE_WINDOWS_ZIP|Descomprimeix el ZIP/);
});
test("Android installer is offered in-app and appears on Chrome intent fallback",()=>{
 assert.match(panel,/Descarregar pont TMB · Android 0\.3\.5/);
 assert.match(panel,/downloads\/computo-pont-tmb-v0\.3\.5\.apk/);
 assert.match(panel,/S\.browser_fallback_url=/);
 assert.match(panel,/pont=instala-android/);
 assert.match(panel,/setAndroidGuide\(true\)/);
});
test("installer guides never replace local SAP comparison or erase accepted reviews",()=>{
 assert.match(panel,/loadPrivateReviews\(uid,year\)/);
 assert.match(panel,/storePending\(result\.grant\)/);
 assert.match(panel,/compareSapToComputo\(/);
 assert.match(panel,/recordReview\(r,true\)/);
 assert.doesNotMatch(panel,/localStorage\.clear\(/);
});
test("Chrome Web Store upload has manifest at the archive root, not a public user ZIP",()=>{
 const workflow=readFileSync(".github/workflows/publish-sap-windows-pilot.yml","utf8");
 assert.match(workflow,/zip -q.*manifest\.json/);
 assert.match(workflow,/actions\/upload-artifact@v4/);
 assert.match(workflow,/GOOS=windows GOARCH=amd64/);
 assert.match(workflow,/gh release upload/);
 assert.match(workflow,/sap-windows-installer-v/);
 assert.match(workflow,/contents: write/);
 assert.doesNotMatch(workflow,/gh release upload.*zip/i);
 const pages=readFileSync(".github/workflows/pages.yml","utf8");
 assert.match(pages,/vars\.SAP_BRIDGE_CHROME_WEBSTORE_ID/);
});

test("SAP panel occupies only one compact expandable row by default",()=>{
 assert.match(panel,/<section className="panel !p-0 overflow-hidden"/);
 assert.match(panel,/<details className="group">\s*<summary className="flex min-h-11/);
 assert.match(panel,/<span className="text-sm font-semibold text-\[#f7ca6e\]">Contrastar dades amb TMB<\/span>/);
 assert.match(panel,/<div className="space-y-3 border-t border-white\/15 p-3 sm:p-4">/);
 assert.doesNotMatch(panel,/<details className="group" open/);
 assert.match(panel,/synchronizePrivateSap\(uid,year\)/);
 assert.match(panel,/Veure detall de les diferències/);
});

test("Android v0.3.4 build reuses the installed signing key and refuses silent key replacement",()=>{
 const build=readFileSync("experiments/sap-admin/android/build-return.mjs","utf8");
 const manifest=readFileSync("experiments/sap-admin/android/AndroidManifest.xml","utf8");
 assert.match(manifest,/android:versionCode="9" android:versionName="0\.3\.4"/);
 assert.match(build,/computo-pont-tmb-v0\.3\.4\.apk/);
 assert.match(build,/TMB_SAP_KEYSTORE/);
 assert.match(build,/TMB_SAP_STORE_PASSWORD/);
 assert.match(build,/TMB_SAP_CREATE_DEBUG_KEYSTORE!=="1"/);
 assert.match(build,/Do not generate a new key for an in-place update/);
});

