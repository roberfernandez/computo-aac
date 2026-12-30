import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateDocument} from "../experiments/sap-windows-extension/protocol.mjs";

const base="experiments/sap-windows-extension/";
const read=name=>readFileSync(base+name,"utf8");
test("Windows extension is a narrow-scoped MV3 extension",()=>{
  const m=JSON.parse(read("manifest.json"));
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.permissions,["scripting","storage"]);
  assert.equal(m.background.type,"module");
  assert.ok(m.host_permissions.every(value=>value.startsWith("https://")));
  assert.equal(m.content_scripts.length,2);
  assert.equal(m.externally_connectable,undefined);
  assert.ok(!m.permissions.includes("cookies")&&!m.permissions.includes("webRequest"));
});
test("Windows and Android reuse the identical SAP extractor and validation protocol",()=>{
  const extensionProbe=read("probe.js");
  assert.equal(extensionProbe,readFileSync("experiments/sap-admin/android/assets/probe.js","utf8"));
  assert.match(extensionProbe,/schema:"tmb-computo-bridge-v2"/);
  assert.match(extensionProbe,/employeeNumber:identity/);
  assert.equal(read("protocol.mjs"),readFileSync("public/sap-return/protocol.mjs","utf8"));
});
test("extension does not hardcode personal employee IDs or private credentials",()=>{
  for(const file of ["manifest.json","background.mjs","computo-bridge.js","portal-monitor.js"]){
    const source=read(file);
    assert.doesNotMatch(source,/service_role|JSESSIONID|password\s*:/i);
    assert.doesNotMatch(source,/\bPernr\s*[:=]\s*["']\d{8}["']/);
  }
  assert.match(read("background.mjs"),/verifyTicket\(ticket\)/);
  assert.match(read("background.mjs"),/verifyBrowserIdentity/);
  assert.match(read("background.mjs"),/employee-mismatch/);
  assert.ok(read("background.mjs").split("\n").map(line=>line.trim()).join("\n").includes(read("protocol.mjs").split("export function matchesProfile")[1].split("export class Receiver")[0].trim().split("\n").map(line=>line.trim()).join("\n")));
  assert.match(read("background.mjs"),/transaction\(\["pending","exports"\],"readwrite"\)/);
  assert.match(read("background.mjs"),/anuales\?\{anuales:doc\.anuales\}/);
  const receiver=readFileSync("public/sap-return/receiver.mjs","utf8");
  assert.match(receiver,/matchesProfile\(profile,doc.employeeNumber\)/);
  assert.match(receiver,/throw Error\('employee-mismatch'\)/);
  assert.match(receiver,/throw Error\('missing-annual-data'\)/);
  assert.match(receiver,/tx\.abort\(\)/);
  assert.match(receiver,/anuales:doc\.anuales/);
  assert.match(readFileSync("app/sap-review-panel.tsx","utf8"),/anuales\?:SapAnnualData/);
});
test("annual v2 document accepts full calendar sections and strips identity from section rows",()=>{
  const date=x=>"/Date("+Date.UTC(2026,0,x)+")/";
  const doc={schema:"tmb-computo-bridge-v2",period:"2026",extractedAt:"2026-11-13T18:00:00Z",employeeNumber:"00000001",
    rows:[{Date:date(1),LongText:"Nocturnidad Variable",Number:"1.00",Wagetype:"8754",Tmtype:"H"}],
    anuales:{
      calendario:Array.from({length:365},(_,i)=>({Date:"/Date("+(Date.UTC(2026,0,1)+i*86400000)+")/",DayType:"0",Teorico:"18:46 a 24:50",Phtd:"AGCG",Type:"Type10"})),
      actividades:[{Campo1:"01.01.2026",Campo2:"18:46",Campo3:"24:50",Campo4:"Trabajo",Campo5:"",Campo6:"",Campo7:"",Extra1:""}],
      contingentes:[{Quotatype:"90",Quotatext:"Vacaciones",Entitle:"23",Deduct:"22",Ordered:"0",Rest:"1",TimeunitText:"Días"}],
      leyenda:[{Awart:"FM14",Colorfu:"Type10",Atext:"VACACIONES",Type:"Type04"}]
    },
    completedPeriods:Array.from({length:12},(_,i)=>"2026-"+String(i+1).padStart(2,"0"))};
  const verified=validateDocument(doc,1,"2026");
  assert.equal(verified.employeeNumber,"00000001");
  assert.equal(verified.anuales.calendario.length,365);
  assert.equal(verified.anuales.actividades.length,1);
  assert.equal(verified.rows[0].Tmtype,"H");
  assert.throws(()=>validateDocument({...doc,anuales:{...doc.anuales,actividades:[{...doc.anuales.actividades[0],Pernr:"00000001"}]}},1,"2026"),/unexpected-field/);
  assert.throws(()=>validateDocument({...doc,employeeNumber:""},1,"2026"),/invalid-employee/);
});


test("Windows accepts historical SAP years from 2020, aligned with the signed-ticket server",()=>{
  const background=read("background.mjs");
  assert.ok(background.includes('Number.isInteger(g.year)&&g.year>=2020&&g.scope==="year"'));
  assert.ok(!background.includes("g.year>=2024"));
  const server=readFileSync("supabase/functions/sap-admin-ticket/core.mjs","utf8");
  assert.ok(server.includes("body.year<2020"));
});
test("Windows extension, installer and workflow use the same release version",()=>{
  assert.equal(JSON.parse(read("manifest.json")).version,"0.2.1");
  assert.ok(readFileSync("experiments/sap-windows-installer/main.go","utf8").includes('const version = "0.2.1"'));
  assert.ok(readFileSync(".github/workflows/publish-sap-windows-pilot.yml","utf8").includes('test "$VERSION" = "0.2.1"'));
});
