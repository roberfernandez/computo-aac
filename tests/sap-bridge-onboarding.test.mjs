import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compactSapStatus as run} from "../lib/sap-compact-status.js";

const panel=readFileSync("app/sap-review-panel.tsx","utf8");
test("desktop retrieves the private snapshot without offering an installer",()=>{
 assert.doesNotMatch(panel,/SAP_BRIDGE_WINDOWS|chromewebstore|\.exe|Descarregar instal·lador/i);
 assert.match(panel,/if\(bridgePlatform!=="android"&&!desktopBridge\)\{\s*setSapSyncRetry/);
});
test("empty years prepare a draft and existing calendars compare without overwriting",()=>{
 assert.match(panel,/Actualitzar calendari amb SAP TMB/);
 assert.match(panel,/Contrastar calendari amb SAP/);
 assert.match(panel,/if\(annualReady\)prepareAvailableYear\(\)/);
 assert.match(panel,/saved\?\.key===uid\+":"\+year/);
 assert.match(panel,/busy\|\|changing\|\|directImport\|\|!annualReady/);
 assert.ok(panel.indexOf("Opcions avançades")<panel.lastIndexOf("Contrastar calendari amb SAP"));
 assert.match(panel,/<details id="sap-details" open=\{showDetails\}/);
 assert.ok(panel.indexOf('id="sap-details"')<panel.indexOf('id="sap-annual-result"'));
 assert.ok(panel.indexOf('id="sap-details"')<panel.indexOf("Dades per a Nòmina"));
 assert.match(panel,/const showDetails=welcomeMode==="create"\|\|status.kind==="attention"\|\|status.kind==="error"/);
 assert.doesNotMatch(panel,/onClick=\{requestResolvedChange\}/);
 assert.match(panel,/resolvedCount:resolved\.dates\.length/);
 assert.match(panel,/const update=intent\.mode==="update"/);
 assert.match(panel,/const resolvedCount = calendarExists/);
 assert.match(panel,/if\(auth!=="owner"\)return null/);
 assert.match(panel,/onClick=\{\(\)=>void commitChange\(\)\}/);
});
test("Android installer is offered in-app and appears on Chrome intent fallback",()=>{
 assert.match(panel,/Descarregar pont TMB · Android 0\.3\.6 \(APK\)/);
 assert.match(panel,/downloads\/computo-pont-tmb-v0\.3\.6\.apk/);
 assert.match(panel,/download="computo-pont-tmb-v0\.3\.6\.apk" href=\{SAP_BRIDGE_ANDROID_APK\}/);
 assert.doesNotMatch(panel,/SAP_BRIDGE_ANDROID_CANDIDATE_APK|computo-pont-tmb-v0\.3\.5\.apk/);
 assert.match(panel,/S\.browser_fallback_url=/);
 assert.match(panel,/pont=instala-android/);
 assert.equal(panel.match(/setAndroidGuide\(true\)/g)?.length,1);
 assert.match(panel,/Android\/i\.test\(ua\)&&url\.searchParams\.get\("pont"\)==="instala-android"/);
 assert.match(panel,/url\.searchParams\.delete\("pont"\)/);
 assert.match(panel,/androidGuide&&<div[^>]*>\s*<p[^>]*>[^<]*<\/p>\s*<a download=/);
 assert.match(panel,/setAndroidGuide\(false\);\s*const fallback=/);
 assert.doesNotMatch(panel,/setAndroidGuide\(v=>!v\)/);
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

test("pilot opens above photo upload and keeps the alternative available",()=>{
 assert.match(panel,/<section className="panel !p-0 overflow-hidden"/);
 assert.match(panel,/<details id="sap-pilot" className="group scroll-mt-24" open>\s*<summary className="flex min-h-11/);
 assert.match(panel,/<span className="text-sm font-semibold text-\[#f7ca6e\]">Calendari automàtic · SAP TMB<\/span>/);
 assert.match(panel,/<div className="space-y-3 border-t border-white\/15 p-3 sm:p-4">/);
 const page=readFileSync("app/page.tsx","utf8");
 assert.ok(page.indexOf("<SapReviewPanel")<page.indexOf("Altres mètodes"));
 assert.match(panel,/Començar de zero amb SAP/);
 assert.match(panel,/Crear còpia i restaurar/);
 assert.match(panel,/computo_calendar_swap/);
 assert.match(panel,/if\(!response.ok\)throw Error\(\);\s*committed=true/);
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


test("pilot welcome follows verified access and late session changes",()=>{
 const page=readFileSync("app/page.tsx","utf8");
 assert.doesNotMatch(page,/NOU · SAP/);
 assert.match(panel,/computo-welcome-sap-v1:/);
 assert.match(panel,/localStorage.getItem\(key\)==="seen"/);
 assert.match(panel,/Tornar a veure la benvinguda/);
 assert.match(panel,/welcomeAction\(false\)/);
 assert.match(panel,/welcomeAction\(true\)/);
 assert.doesNotMatch(panel.slice(panel.indexOf("function welcomeAction"),panel.indexOf("const canExtract=")),/commitChange|computo_calendar_swap/);
 assert.match(panel,/window.addEventListener\("storage",changed\)/);
 assert.match(panel,/if\(!active\|\|request!==seq\)return/);
 assert.match(panel,/setAuth\("hidden"\);setUid\(""\);setAdminPilot\(false\);onPilot\(false\)/);
 assert.match(panel,/setAdminPilot\(identity\.admin\);setAuth\("owner"\)/);
});

test("welcome uses the normal import/update action and an optional read-only contrast",()=>{
 const action=panel.slice(panel.indexOf("function welcomeAction"),panel.indexOf("const canExtract=")).replace("compare:boolean","compare").replaceAll(" as HTMLDetailsElement|null","");
 const request=panel.slice(panel.indexOf("function requestChange"),panel.indexOf("async function commitChange"));
 const run=new Function("compare","ready","annualReady","calendarExists=true",`
   let result=null;
   const welcomeDialog={},document={getElementById:()=>null},requestAnimationFrame=()=>{},
     currentPlan={},currentPeriods=[],saved={doc:{extraido:"fresh"}},calendarProposalSource={extraido:"old"},
     cancelDirectImport=()=>{},importCalendar=()=>result="direct",
     setWelcomeMode=()=>{},setSwapError=()=>{},setConfirm=v=>result=v,
     prepareCalendarProposal=()=>ready,launchSap=()=>result="launch";
   ${request}
   ${action}
   welcomeAction(compare);
   return result;
 `);
 assert.equal(run(false,true,true),"direct");
 assert.equal(run(true,true,true),null);
 assert.equal(run(false,false,true),"direct");
 assert.equal(run(false,false,false),"direct");
 assert.equal(run(false,true,true,false),"direct");
 assert.equal(run(false,false,false,false),"direct");
 assert.match(panel,/setCalendarProposalError\(""\);\s*return true;/);
 assert.match(panel,/Veure la proposta completa/);
});

test("compact summary distinguishes successful comparison from pending or failed data",()=>{
 const base={working:false,error:false,saved:true,calendarReady:true,comparableDays:352,labourReady:true,completed:86,calendarIssues:0,labourIssues:0,labourPending:0,theoreticalDays:13,resolvedCount:0};
 assert.equal(run(base).kind,"ok");
 assert.match(run(base).detail,/13 dies només teòrics/);
 for(const patch of [{calendarIssues:1},{labourIssues:2},{resolvedCount:1}])assert.equal(run({...base,...patch}).kind,"attention");
 for(const patch of [{calendarReady:false},{labourReady:false},{comparableDays:0},{completed:0}])assert.equal(run({...base,...patch}).kind,"pending");
 assert.equal(run({...base,error:true}).kind,"error");
 assert.equal(run({...base,working:true}).kind,"working");
 assert.equal(run({...base,saved:false}).kind,"empty");
 assert.match(run({...base,labourPending:2}).detail,/2 comprovacions laborals pendents/);
});


test("annual update opens the shared year selector and resets it to the viewed year",()=>{
 assert.match(panel,/onClick=\{updateSapAction\}/);
 assert.match(panel,/if\(canExtract&&onNavigateYear\)openSapYearSelector\("update"\)/);
 assert.match(panel,/else void importCalendar\(\)/);
 const opener=panel.slice(panel.indexOf("function openSapYearSelector"),panel.indexOf("function updateSapAction"));
 assert.match(opener,/setSelectedYears\(\[Math.min\(currentExercise,Math.max\(2020,year\)\)\]\)/);
 assert.match(opener,/setDialogPurpose\(purpose\)/);
 assert.match(opener,/dialog.showModal\(\)/);
 assert.match(panel,/onClick=\{\(\)=>canExtract&&onNavigateYear\?startBatch\(\):welcomeAction\(false\)\}/);
 assert.match(panel,/onClick=\{\(\)=>openSapYearSelector\("welcome"\)\}/);
});
