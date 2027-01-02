import assert from "node:assert/strict";
import test from "node:test";
import {buildSapCalendarProposal,compareCalendarDays,resolveSapReviewDays} from "../lib/sap-calendar-import.js";

const DAY=86400000;
const odataDate=(date)=>"/Date("+Date.parse(date+"T00:00:00Z")+")/";
const activityDate=(date)=>date.slice(8,10)+"."+date.slice(5,7)+"."+date.slice(0,4);
function makeDocument(year=2026){
  const days=Array.from({length:new Date(Date.UTC(year,1,29)).getUTCMonth()===1?366:365},(_,i)=>{
    const date=new Date(Date.UTC(year,0,1)+i*DAY).toISOString().slice(0,10);
    return {Date:odataDate(date),DayType:"0",Teorico:"18:46 a 24:50",Phtd:"AGCG",Type:"Type10"};
  });
  return {ano:year,origen:"fixture sintético",extraido:year+"-11-12T10:00:00Z",
    anuales:{calendario:days,actividades:[],contingentes:[],leyenda:[{Awart:"FM14",Atext:"VACACIONES",Colorfu:"Type10",Type:"Type04"}]},
    valoraciones:{}};
}
function day(doc,date){return doc.yearPlan[Number(date.slice(5,7))].days.find(item=>item.day===Number(date.slice(8,10)));}

test("builds a complete but unconfirmed YearPlan without writing or accepting it",()=>{
  const proposal=buildSapCalendarProposal(makeDocument());
  assert.equal(proposal.confirmed,false);
  assert.equal(proposal.kind,"computo-yearplan-sap-proposal");
  assert.equal(proposal.metrics.calendarRows,365);
  assert.equal(Object.keys(proposal.yearPlan).length,12);
  assert.ok(Object.values(proposal.yearPlan).every(month=>month.confirmed===false));
  assert.equal(proposal.metrics.daysWithoutActivity,365);
});

test("keeps rest days inside a vacation interval while linking every date to the period",()=>{
  const doc=makeDocument();
  const statuses={ "2026-01-01":"AGCG","2026-01-02":"DCOM","2026-01-03":"FEST" };
  for(const [date,status] of Object.entries(statuses)){
    const row=doc.anuales.calendario.find(item=>item.Date===odataDate(date));
    row.Phtd=status;
    doc.anuales.actividades.push({Campo1:activityDate(date),Campo2:"",Campo3:"",Campo4:"Vacaciones"});
  }
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(day(proposal,"2026-01-01").status,"VACACIONES");
  assert.equal(day(proposal,"2026-01-02").status,"DCOM");
  assert.equal(day(proposal,"2026-01-03").status,"FEST");
  assert.ok(["2026-01-01","2026-01-02","2026-01-03"].every(date=>day(proposal,date).periodId==="sap-proposal-2026-vac-current"));
  assert.deepEqual(proposal.periods[0],{id:"sap-proposal-2026-vac-current",kind:"VACACIONES",start:"2026-01-01",end:"2026-01-03",periodYear:"ACTUAL"});
});

test("marks prior-year vacation separately and preserves its origin",()=>{
  const doc=makeDocument();
  for(const date of ["2026-02-02","2026-02-03"])doc.anuales.actividades.push({Campo1:activityDate(date),Campo2:"",Campo3:"",Campo4:"Vacación Period. ante."});
  const proposal=buildSapCalendarProposal(doc);
  for(const date of ["2026-02-02","2026-02-03"]){
    assert.equal(day(proposal,date).status,"VAC_ANTERIOR");
    assert.equal(day(proposal,date).priorOrigin,"VACACIONES");
    assert.equal(day(proposal,date).periodId,"sap-proposal-2026-vac-prior");
  }
});

test("maps AGCE only to a personalized schedule and preserves the theoretical times",()=>{
  const doc=makeDocument();
  const row=doc.anuales.calendario[0];
  row.Phtd="AGCE";
  const proposal=buildSapCalendarProposal(doc);
  const imported=day(proposal,"2026-01-01");
  assert.equal(imported.baseStatus,"AGCG");
  assert.equal(imported.special,"MODIFICACION");
  assert.equal(imported.modificationPlacement,"PERSONALIZADO");
  assert.equal(imported.customStart,"18:46");
  assert.equal(imported.customEnd,"00:50");
});

test("associates a cross-midnight compensation with the preceding service only when proven",()=>{
  const doc=makeDocument();
  const segments=[
    ["19.07.2026","18:46","24:08","Trabajo"],
    ["19.07.2026","24:08","25:45","Trabajo"],
    ["19.07.2026","25:45","25:50","Trabajo"],
    ["20.07.2026","00:50","01:50","Comp. Neg. Periodo Act"],
    ["20.07.2026","18:46","24:50","Trabajo"],
  ];
  doc.anuales.actividades=segments.map(([Campo1,Campo2,Campo3,Campo4])=>({Campo1,Campo2,Campo3,Campo4}));
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(day(proposal,"2026-07-19").paidExtensionMinutes,undefined); // Elapsed time alone is not proof of payment.
  assert.equal(proposal.provenance.find(row=>row.date==="2026-07-19").extension.minutes,60);
  assert.equal(day(proposal,"2026-07-19").extraHours,1);
  assert.equal(day(proposal,"2026-07-19").special,"MODIFICACION");
  assert.equal(day(proposal,"2026-07-20").status,"AGCG");
  assert.equal(day(proposal,"2026-07-20").paidExtensionMinutes,undefined);
});

test("does not guess an unknown SAP activity or calendar code",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[{Campo1:"01.01.2026",Campo2:"",Campo3:"",Campo4:"Nueva actividad no catalogada"}];
  doc.anuales.calendario[1].Phtd="ZZZZ";
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(day(proposal,"2026-01-01").status,"REVISAR");
  assert.equal(day(proposal,"2026-01-02").status,"REVISAR");
  assert.ok(proposal.reviewBeforeAcceptance.some(item=>item.includes("Nueva actividad no catalogada")));
  assert.ok(proposal.reviewBeforeAcceptance.some(item=>item.includes("ZZZZ")));
});

test("keeps SAP entitlement, assigned and remaining contingents separate",()=>{
  const doc=makeDocument();
  doc.anuales.contingentes=[{Quotatype:"90",Quotatext:"Vacaciones (2026)",Entitle:"23.00000",Deduct:"22.00000",Ordered:"0.00000",Rest:"1.00000",TimeunitText:"Días",Deductbegin:odataDate("2026-01-01"),Deductend:odataDate("2027-04-30")}];
  const proposal=buildSapCalendarProposal(doc);
  assert.deepEqual(proposal.contingents[0],{code:"90",label:"Vacaciones (2026)",entitlement:23,assigned:22,ordered:0,remaining:1,unit:"Días",start:"2026-01-01",end:"2027-04-30"});
});

test("rejects incomplete or duplicate annual calendar dates",()=>{
  const incomplete=makeDocument();incomplete.anuales.calendario.pop();
  assert.throws(()=>buildSapCalendarProposal(incomplete),/calendario incompleto/);
  const duplicate=makeDocument();duplicate.anuales.calendario[1]={...duplicate.anuales.calendario[0]};
  assert.throws(()=>buildSapCalendarProposal(duplicate),/fecha de calendario duplicada/);
});

test("rejects malformed contingent quantities instead of converting them to zero",()=>{
  const doc=makeDocument();
  doc.anuales.contingentes=[{Quotatype:"90",Quotatext:"Vacaciones",Entitle:"no disponible",Deduct:"0",Ordered:"0",Rest:"0"}];
  assert.throws(()=>buildSapCalendarProposal(doc),/contingente derecho no numérico/);
});

test("retains legend labels and strips SAP identity and metadata from the proposal",()=>{
  const doc=makeDocument();
  doc.anuales.calendario[0].Pernr="00000000";
  doc.anuales.calendario[0].__metadata={id:"private"};
  const proposal=buildSapCalendarProposal(doc);
  assert.deepEqual(proposal.legend,[{code:"FM14",label:"VACACIONES",colour:"Type10",type:"Type04"}]);
  assert.equal(JSON.stringify(proposal).includes("Pernr"),false);
  assert.equal(JSON.stringify(proposal).includes("__metadata"),false);
});

test("rejects missing contingent quantities instead of assuming zero",()=>{
  const doc=makeDocument();
  doc.anuales.contingentes=[{Quotatype:"90",Quotatext:"Vacaciones",Deduct:"0",Ordered:"0",Rest:"0"}];
  assert.throws(()=>buildSapCalendarProposal(doc),/contingente derecho ausente/);
});

test("reconstructs consecutive R.J. days as a period and links their periodId",()=>{
  const doc=makeDocument();
  for(const date of ["2026-01-02","2026-01-03"])doc.anuales.actividades.push({Campo1:activityDate(date),Campo2:"",Campo3:"",Campo4:"R.J."});
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(proposal.periods.length,1);
  assert.deepEqual(proposal.periods[0],{id:"sap-proposal-2026-rj",kind:"RJ",start:"2026-01-02",end:"2026-01-03",periodYear:"ACTUAL"});
  assert.equal(day(proposal,"2026-01-02").status,"RJ");
  assert.equal(day(proposal,"2026-01-02").periodId,"sap-proposal-2026-rj");
});

test("keeps raw SAP activity descriptions in local provenance, not synchronized day notes",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[{Campo1:"02.01.2026",Campo2:"",Campo3:"",Campo4:"R.J."}];
  const proposal=buildSapCalendarProposal(doc);
  const imported=day(proposal,"2026-01-02");
  assert.equal(imported.status,"RJ");
  assert.equal(imported.note.includes("R.J."),false);
  assert.equal(proposal.provenance.find(item=>item.date==="2026-01-02").activityDescriptions.includes("R.J."),true);
});


function segment(Campo1,Campo2,Campo3,Campo4="Trabajo"){return {Campo1,Campo2,Campo3,Campo4};}
test("consecutive late finishes across months stay on the service date without duplicate minutes",()=>{
 const doc=makeDocument(),comp="Comp. Neg. Periodo Act";
 doc.anuales.actividades=[
  segment("30.04.2026","18:46","24:54"),segment("01.05.2026","18:46","24:54"),
  segment("01.05.2026","00:50","00:54",comp),segment("02.05.2026","00:50","00:54",comp),
  segment("02.05.2026","00:50","00:54",comp)];
 const p=buildSapCalendarProposal(doc);
 for(const date of ["2026-04-30","2026-05-01"]){
   assert.equal(day(p,date).extraHours*60,4);
   assert.equal(day(p,date).paidExtensionMinutes,undefined);
   assert.equal(day(p,date).status,"AGCG");
 }
 assert.equal(day(p,"2026-05-02").extraHours,0);
 const plan=structuredClone(p.yearPlan);
 day({yearPlan:plan},"2026-04-30").extraHours=0;
 const before=JSON.stringify(plan),rows=compareCalendarDays(p,plan);
 assert.equal(rows.length,365);
 assert.deepEqual(rows.filter(r=>r.result==="Diferència").map(r=>r.date),["2026-04-30"]);
 assert.equal(JSON.stringify(plan),before);
});
test("same-day exact interval works, gaps and missing adjacent years require review",()=>{
 const doc=makeDocument(),comp="Comp. Neg. Periodo Act";
 doc.anuales.actividades=[segment("01.01.2026","00:50","00:54",comp),
 segment("03.02.2026","18:46","24:54"),segment("03.02.2026","24:50","24:54",comp),
 segment("05.02.2026","18:46","20:00"),segment("05.02.2026","24:50","24:54"),
 segment("06.02.2026","00:50","00:54",comp),segment("31.12.2026","18:46","24:54")];
 const p=buildSapCalendarProposal(doc);
 assert.equal(day(p,"2026-02-03").extraHours*60,4);
 for(const date of ["2026-01-01","2026-02-05","2026-12-31"]){
  assert.equal(day(p,date).status,"REVISAR");assert.equal(day(p,date).extraHours,0);
 }
});
test("strike requires an unambiguous full service without conflicting work",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[segment("03.03.2026","","","Huelga Legal"),
 segment("04.03.2026","18:46","24:50","Huelga Legal"),
 segment("05.03.2026","18:46","19:00","Huelga Legal"),
 segment("06.03.2026","","","Huelga Legal"),segment("06.03.2026","18:46","19:00")];
 const p=buildSapCalendarProposal(doc);
 for(const d of ["03","04"])assert.equal(day(p,"2026-03-"+d).status,"HUELGA_LEGAL");
 for(const d of ["05","06"])assert.equal(day(p,"2026-03-"+d).status,"REVISAR");
});

test("service clock requires a matching autumn schedule and keeps SAP evidence",()=>{
 const doc=makeDocument(2025);
 const date="2025-10-25";
 const row=doc.anuales.calendario.find(r=>r.Date===odataDate(date));
 Object.assign(row,{Phtd:"AGCE",Teorico:"21:10 a 30:00"});
 doc.anuales.actividades=[segment("25.10.2025","21:10","30:00")];
 const schedule={start:"21:10",end:"05:00",minutes:530};
 const build=shift=>buildSapCalendarProposal(doc,{autumnShift:()=>shift});
 const p=build(schedule);
 const d=day(p,date);
 assert.equal(d.special,"NINGUNA");
 assert.equal(d.extraHours,0);
 assert.equal(p.provenance.find(r=>r.date===date).serviceClock.serviceEnd,"06:00");
 for(const other of [undefined,{...schedule,minutes:470},{...schedule,start:"21:00"},{...schedule,end:"04:00"}]){
  assert.equal(day(build(other),date).modificationPlacement,"PERSONALIZADO");
 }
 doc.anuales.actividades[0].Campo3="30:04";
 assert.equal(day(build(schedule),date).customEnd,"06:00");
});
test("MINI is reconstructed from SAP laudo independently of old period identifiers",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.03.2026","","","Laudo"),segment("03.03.2026","","","R.J.")];
 const p=buildSapCalendarProposal(doc), plan=structuredClone(p.yearPlan);
 const [first,second]=plan[3].days.slice(1,3);
 first.periodId="period-a";second.status="MINI";second.periodId="period-b";
 const check=()=>compareCalendarDays(p,plan).find(x=>x.date==="2026-03-03").result;
 assert.equal(check(),"Coincideix");
 second.periodId=first.periodId;
 assert.equal(check(),"Coincideix");
 assert.equal(p.yearPlan[3].days[2].status,"MINI");
 second.extraHours=1;
 assert.equal(check(),"Diferència");
});

test("calendar comparison ignores payment metadata but preserves time and placement differences",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[segment("02.04.2026","18:46","25:20"),
    segment("03.04.2026","00:50","01:20","Comp. Neg. Periodo Act")];
  const proposal=buildSapCalendarProposal(doc);
  const plan=structuredClone(proposal.yearPlan);
  const current=plan[4].days[1];
  current.paidExtensionMinutes=30;
  const compare=()=>compareCalendarDays(proposal,plan).find(row=>row.date==="2026-04-02");
  const before=JSON.stringify(plan);
  assert.equal(compare().result,"Coincideix");
  assert.equal(compare().explanation,"");
  assert.equal(JSON.stringify(plan),before);
  assert.equal(day(proposal,"2026-04-02").paidExtensionMinutes,undefined);
  current.extraHours=29/60;
  assert.equal(compare().result,"Diferència");
  current.extraHours=0.5;
  current.modificationPlacement="INICIO";
  assert.equal(compare().result,"Diferència");
});



test("laudo links MINI across confirmed rests and months, stopping at work",()=>{
 const doc=makeDocument();
 for(const [date,status,activity] of [
 ["2026-03-30","AGCG","Laudo"],["2026-03-31","AGCG","R.J."],
 ["2026-04-01","DCOM","Descanso Semanal"],["2026-04-02","FEST","Descanso Semanal"],
 ["2026-04-03","AGCG","R.J."],["2026-04-04","AGCG","Trabajo"],
 ["2026-04-05","AGCG","R.J."]]){
  doc.anuales.calendario.find(x=>x.Date===odataDate(date)).Phtd=status;
  doc.anuales.actividades.push(segment(activityDate(date),"","",activity));
 }
 const before=JSON.stringify(doc),p=buildSapCalendarProposal(doc);
 assert.equal(JSON.stringify(doc),before);
 assert.equal(day(p,"2026-04-03").status,"MINI");
 assert.equal(day(p,"2026-04-01").status,"DCOM");
 assert.equal(day(p,"2026-04-02").status,"FEST");
 assert.equal(day(p,"2026-04-05").status,"RJ");
 const mini=p.periods.find(x=>x.kind==="MINI");
 assert.deepEqual([mini.start,mini.end],["2026-03-30","2026-04-03"]);
 assert.equal(day(p,"2026-03-30").periodId,mini.id);
 assert.equal(day(p,"2026-04-01").periodId,mini.id);
});
test("uncovered days interrupt MINI without fabricating activity",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.03.2026","","","Laudo"),segment("04.03.2026","","","R.J.")];
 const p=buildSapCalendarProposal(doc);
 assert.equal(day(p,"2026-03-04").status,"RJ");
 assert.equal(p.periods.some(x=>x.kind==="MINI"),false);
});

test("positive compensation uses complete intervals and retains the account and direction",()=>{
 for(const prior of [false,true])for(const start of [false,true]){
  const doc=makeDocument(),label=prior?"Comp. Pos. Per. Anteri":"Comp. Pos. Periodo Act";
  doc.anuales.actividades=[segment("02.04.2026",start?"18:46":"23:50",start?"19:46":"24:50",label)];
  const p=buildSapCalendarProposal(doc),d=day(p,"2026-04-02");
  assert.equal(d.status,"AGCG");
  assert.equal(d.extraHours,-1);
  assert.equal(d.modificationPlacement,start?"INICIO":"FINAL");
  assert.equal(d.modificationAccount,prior?"ANTERIOR":"ACTUAL");
 }
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.04.2026","18:46","24:50","Comp. Pos. Periodo Act")];
 assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,"COMPUTO_POSITIVO_ACTUAL");
 doc.anuales.actividades.push(segment("02.04.2026","18:46","24:50","Trabajo"));
 assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,"REVISAR");
});

test("positive compensation with missing or overlapping evidence remains specifically reviewable",()=>{
 for(const [a,b] of [["",""],["20:00","21:00"],["18:00","19:00"]]){
  const doc=makeDocument();
  doc.anuales.actividades=[segment("02.04.2026",a,b,"Comp. Pos. Periodo Act")];
  const p=buildSapCalendarProposal(doc);
  assert.equal(day(p,"2026-04-02").status,"REVISAR");
  assert.equal(p.provenance.find(x=>x.date==="2026-04-02").reviewFlags.some(x=>x.includes("no reconocida")),false);
 }
});

test("prior RJ retains origin and mixed RJ with work is not silently discarded",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.04.2026","","","R.J. ANY ANTERIOR")];
 let d=day(buildSapCalendarProposal(doc),"2026-04-02");
 assert.equal(d.status,"VAC_ANTERIOR");assert.equal(d.priorOrigin,"RJ");
 doc.anuales.actividades=[segment("02.04.2026","","","R.J."),segment("02.04.2026","18:46","24:50","Trabajo")];
 assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,"REVISAR");
});
test("the literal positive compensation legend label is accepted without fuzzy matching",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.04.2026","18:46","24:50","COMP. POS. PERIODO ACTUAL")];
 assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,"COMPUTO_POSITIVO_ACTUAL");
 doc.anuales.actividades[0].Campo4="COMP. POS. PERIODO DESCONOCIDO";
 assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,"REVISAR");
});

test("daily SAP holiday units distinguish proportional and E modes without changing the shift",()=>{
 for(const [label,mode] of [["Plus Festivo Oficial","PROPORTIONAL"],["P.Festivo Oficial E","E"]]){
  const doc=makeDocument();
  doc.anuales.actividades=[segment("02.02.2026","18:46","24:50","Trabajo")];
  doc.valoraciones={"2026-02":[{Date:odataDate("2026-02-02"),LongText:label,Number:"1.00",Tmtype:"Días"}]};
  const p=buildSapCalendarProposal(doc),d=day(p,"2026-02-02");
  assert.equal(d.officialHolidayMode,mode);assert.equal(d.status,"AGCG");
  assert.equal(d.extraHours,0);
  const previous=structuredClone(p.yearPlan);delete previous[2].days[1].officialHolidayMode;
  assert.equal(compareCalendarDays(p,previous).find(r=>r.date==="2026-02-02").result,"Diferència");
 }
});

test("worked holiday E, zero units, duration and missing valuations never imply official holiday E",()=>{
 for(const entries of [[],[{LongText:"P.Festivo Trabajado E",Number:"1"}],
  [{LongText:"P.Festivo Oficial E",Number:"0"}]]){
  const doc=makeDocument();
  doc.anuales.actividades=[segment("02.02.2026","18:46","30:00","Trabajo")];
  doc.valoraciones={"2026-02":entries.map(x=>({Date:odataDate("2026-02-02"),...x}))};
  assert.equal(day(buildSapCalendarProposal(doc),"2026-02-02").officialHolidayMode,undefined);
 }
});

test("conflicting holiday modalities preserve the day and request review of that detail",()=>{
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.02.2026","18:46","24:50","Trabajo")];
 doc.valoraciones={"2026-02":["Plus Festivo Oficial","P.Festivo Oficial E"].map(LongText=>({
  Date:odataDate("2026-02-02"),LongText,Number:"1"}))};
 const p=buildSapCalendarProposal(doc),d=day(p,"2026-02-02");
 assert.equal(d.officialHolidayMode,undefined);assert.equal(d.status,"AGCG");
 assert.ok(p.reviewBeforeAcceptance.some(x=>x.includes("modalitats de festiu")));
});

test("preserves ordinary SAP theoretical hours separately from manual modifications",()=>{
 for(const year of [2022,2023,2026]){
  const doc=makeDocument(year),date=year+"-01-01";
  assert.equal(day(buildSapCalendarProposal(doc),date).sapSchedule,undefined);
  const p=buildSapCalendarProposal(doc,{sapSchedulePilot:true}),d=day(p,date);
  assert.deepEqual(d.sapSchedule,{start:"18:46",end:"00:50",minutes:364});
  assert.deepEqual(p.yearPlan[1].original[0].sapSchedule,d.sapSchedule);
  assert.equal(d.special,"NINGUNA");
 }
});

test("links early and split late recoveries to the account stated by SAP",()=>{
  for (const year of [2020,2022,2028]) {
    const doc=makeDocument(year);
    const current="Comp. Neg. Periodo Act", previous="Comp. Neg. Per. Anteri";
    doc.anuales.actividades=[
      segment("02.05."+year,"18:36","24:50"),segment("02.05."+year,"18:36","18:46",current),
      segment("03.05."+year,"18:36","24:50"),segment("03.05."+year,"18:36","18:46",previous),
      segment("04.05."+year,"18:46","25:01"),segment("04.05."+year,"24:50","24:56",current),
      segment("04.05."+year,"24:56","25:01",current),
    ];
    const proposal=buildSapCalendarProposal(doc);
    for(const [suffix,account,placement,minutes] of [
      ["02","ACTUAL","INICIO",10],["03","ANTERIOR","INICIO",10],["04","ACTUAL","FINAL",11],
    ]){
      const imported=day(proposal,year+"-05-"+suffix);
      assert.equal(imported.status,"AGCG");
      assert.equal(imported.modificationAccount,account);
      assert.equal(imported.modificationPlacement,placement);
      assert.equal(imported.extraHours*60,minutes);
      assert.equal(imported.sapRecoveryMinutes,minutes);
    }
  }
});

test("does not recover time across a work gap or conflicting accounts",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[
    segment("02.05.2026","18:36","20:00"),segment("02.05.2026","20:05","24:50"),
    segment("02.05.2026","18:36","18:46","Comp. Neg. Per. Anteri"),
    segment("03.05.2026","18:36","24:50"),
    segment("03.05.2026","18:36","18:46","Comp. Neg. Per. Anteri"),
    segment("03.05.2026","18:36","18:46","Comp. Neg. Periodo Act"),
  ];
  const proposal=buildSapCalendarProposal(doc);
  for (const date of ["2026-05-02","2026-05-03"]) {
    assert.equal(day(proposal,date).status,"REVISAR");
    assert.equal(day(proposal,date).sapRecoveryMinutes,undefined);
  }
});

test("counts A disposició as continuous service while preserving the original SAP segment",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[
    segment("02.05.2026","18:46","22:50"),segment("02.05.2026","22:50","24:50","A disposició"),
    segment("03.05.2026","18:36","22:50"),segment("03.05.2026","22:50","24:50","A disposició"),
    segment("03.05.2026","18:36","18:46","Comp. Neg. Periodo Act"),
    segment("04.05.2026","18:46","22:50"),segment("04.05.2026","23:00","24:50","A disposició"),
  ];
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(day(proposal,"2026-05-02").status,"AGCG");
  const source=proposal.provenance.find(x=>x.date==="2026-05-02");
  assert.equal(source.workSpan.minutes,364);
  assert.equal(source.activitySegments[1].description,"A disposició");
  assert.equal(day(proposal,"2026-05-03").sapRecoveryMinutes,10);
  assert.equal(day(proposal,"2026-05-03").modificationAccount,"ACTUAL");
  assert.equal(day(proposal,"2026-05-04").status,"REVISAR");
});

test("preserves summons and partial training as separate service intervals with prior-period recovery",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[
    segment("02.05.2026","18:46","20:30","Citación Empresa"),
    segment("02.05.2026","20:30","24:50"),
    segment("02.05.2026","24:50","25:01","Comp. Neg. Per. Anteri"),
    segment("03.05.2026","18:36","19:15"),
    segment("03.05.2026","18:36","18:46","Comp. Neg. Per. Anteri"),
    segment("03.05.2026","19:15","23:30","Formación Profesional"),
    segment("03.05.2026","23:30","24:50"),
    segment("04.05.2026","","","Formación Profesional"),
  ];
  doc.valoraciones={"2026-05":[{Date:odataDate("2026-05-02"),LongText:"Nocturnidad Variable",Number:"3.02"}]};
  const proposal=buildSapCalendarProposal(doc);
  const summons=day(proposal,"2026-05-02");
  assert.deepEqual(summons.sapMixedService,[{description:"Citación Empresa",start:"18:46",end:"20:30"}]);
  assert.equal(summons.sapRecoveryMinutes,11);
  assert.equal(summons.modificationAccount,"ANTERIOR");
  const source=proposal.provenance.find(x=>x.date==="2026-05-02");
  assert.equal(source.workSpan.endMinutes,1490);
  assert.equal(source.recovery.minutes,11);
  const training=day(proposal,"2026-05-03");
  assert.equal(training.status,"AGCG");
  assert.deepEqual(training.sapMixedService,[{description:"Formación Profesional",start:"19:15",end:"23:30"}]);
  assert.equal(training.sapRecoveryMinutes,10);
  assert.equal(training.modificationAccount,"ANTERIOR");
  assert.equal(day(proposal,"2026-05-04").status,"FORMACION");
  doc.valoraciones={};
  assert.equal(day(buildSapCalendarProposal(doc),"2026-05-02").status,"REVISAR");
});

test("rejects a summons interval that overlaps recorded work",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[
    segment("02.05.2026","18:46","20:30","Citación Empresa"),
    segment("02.05.2026","20:29","24:50"),
  ];
  assert.equal(day(buildSapCalendarProposal(doc),"2026-05-02").status,"REVISAR");
});

test("imports evidenced sick leave across rest days while retaining the calendar and SAP label",()=>{
  for (const [year,label] of [[2020,"Accidente"],[2022,"Especial COVID19"],[2028,"Accidente"]]) {
    const doc=makeDocument(year);
    const date=year+"-05-02";
    doc.anuales.calendario.find(row=>row.Date===odataDate(date)).Phtd="DCOM";
    doc.anuales.actividades=[segment("02.05."+year,"","",label)];
    const p=buildSapCalendarProposal(doc);
    assert.equal(day(p,date).status,"ENFERMEDAD");
    assert.equal(day(p,date).baseStatus,"DCOM");
    assert.equal(day(p,date).sapIncident.label,label);
    assert.equal(day(p,date).sapPlusConvenio,0);
  }
});

test("interprets reduced service using SAP valuations with no inferred presence",()=>{
  const doc=makeDocument();
  const date="2026-05-02";
  doc.anuales.actividades=[segment("02.05.2026","","","Rebajado de Servicio")];
  doc.valoraciones={"2026-05": [
    {Date:odataDate(date),LongText:"Nocturnidad Variable",Number:"2.83"},
    {Date:odataDate(date),LongText:"Cómputo periodo actual",Number:"-0.64"},
    {Date:odataDate(date),LongText:"Plus Convenio",Number:"1.00"},
  ]};
  const p=buildSapCalendarProposal(doc);
  assert.equal(day(p,date).status,"SERVICIO_REBAJADO");
  assert.deepEqual(day(p,date).sapIncident,{label:"Rebajado de Servicio",balance:-0.64,night:2.83,nona:null});
  assert.equal(p.provenance.find(row=>row.date===date).workSpan,null);
});

test("classifies a partial strike with work, strike and uncovered minutes kept separate",()=>{
  const doc=makeDocument(2028);
  const date="2028-05-02";
  doc.anuales.actividades=[
    segment("02.05.2028","18:46","19:15"),
    segment("02.05.2028","19:35","24:50","Huelga Legal"),
  ];
  const p=buildSapCalendarProposal(doc);
  const imported=day(p,date);
  assert.equal(imported.status,"HUELGA_PARCIAL");
  assert.deepEqual(imported.sapIncident.worked,[[1126,1155]]);
  assert.deepEqual(imported.sapIncident.strike,[[1175,1490]]);
  assert.deepEqual(imported.sapIncident.gaps,[[1155,1175]]);
  const row=compareCalendarDays(p,{}).find(row=>row.date===date);
  assert.match(row.explanation,/Treball: 29 min · Vaga: 315 min · Sense activitat identificada: 20 min/);
  doc.anuales.actividades[1].Campo2="19:00";
  const conflicting=buildSapCalendarProposal(doc);
  assert.equal(day(conflicting,date).status,"REVISAR");
  assert.ok(compareCalendarDays(conflicting,{}).find(r=>r.date===date).reviewFlags.length);
});

test("preserves partial medical permission and its observed Plus Convenio",()=>{
  const doc=makeDocument();
  const date="2026-05-02";
  doc.anuales.actividades=[
    segment("02.05.2026","18:46","20:30","Acompanyament mèdic fa"),
    segment("02.05.2026","20:30","24:50"),
  ];
  doc.valoraciones={"2026-05":[{Date:odataDate(date),LongText:"Plus Convenio",Number:"0.50"}]};
  const p=buildSapCalendarProposal(doc), imported=day(p,date);
  assert.equal(imported.status,"AGCG");
  assert.equal(imported.sapPlusConvenio,0.5);
  assert.equal(imported.sapMixedService[0].description,"Acompanyament mèdic fa");
});

test("applies only resolved review dates and preserves notes, month originals and periods",()=>{
  const doc=makeDocument(2020);
  doc.anuales.actividades=[
    segment("01.02.2020","18:46","24:50"),segment("02.02.2020","18:46","24:50"),
    segment("03.02.2020","","","Etiqueta nova"),
    segment("05.02.2020","18:46","24:50"),segment("06.02.2020","18:46","24:50"),
  ];
  const proposal=buildSapCalendarProposal(doc);
  const review = (day,extra={})=>({day,status:"REVISAR",baseStatus:"AGCG",...extra});
  const first=review(1,{note:"SAP CalendarioSet · original\n\nNota personal"});
  const plan={2:{original:[first],confirmed:true,days:[first,
    review(2,{manualEdited:true}),review(3),review(4),{...review(5),status:"AGCG"},review(6,{periodId:"local"})]}};
  const periods=[{id:"local",kind:"MINI"}];
  const before=JSON.stringify(plan);
  const resolved=resolveSapReviewDays(proposal,plan,periods);
  assert.deepEqual(resolved.dates,["2020-02-01"]);
  assert.equal(JSON.stringify(plan),before);
  assert.equal(resolved.plan[2].days[0].status,"AGCG");
  assert.match(resolved.plan[2].days[0].note,/Nota personal$/);
  for(let i=1;i<6;i++)assert.equal(resolved.plan[2].days[i],plan[2].days[i]);
  assert.equal(resolved.plan[2].original,plan[2].original);
  assert.equal(resolved.plan[2].confirmed,true);
  assert.equal(resolved.periods,periods);
  assert.deepEqual(resolveSapReviewDays(proposal,resolved.plan,periods).dates,[]);
});

test("classifies unambiguous family surgical leave across years without inventing payroll valuations",()=>{
  for (const year of [2020,2022,2023,2028]) {
    const doc=makeDocument(year);
    const date=year+"-11-15";
    doc.anuales.actividades=[{Campo1:activityDate(date),Campo2:"",Campo3:"",Campo4:"Intervención"}];
    const proposal=buildSapCalendarProposal(doc);
    assert.equal(day(proposal,date).status,"PERMISO");
    assert.equal(day(proposal,date).permissionKind,undefined);
    assert.match(day(proposal,date).note,/Intervención SAP/);
    const source=proposal.provenance.find(row=>row.date===date);
    assert.deepEqual(source.reviewFlags,[]);
    assert.deepEqual(source.activityDescriptions,["Intervención"]);
    assert.equal(source.valuationCovered,false);
    assert.deepEqual(source.valuations,{});
    const plan=structuredClone(proposal.yearPlan);
    plan[11].days.find(d=>d.day===15).status="REVISAR";
    const result=resolveSapReviewDays(proposal,plan,[]);
    assert.deepEqual(result.dates,[date]);
    assert.equal(result.plan[11].days.find(d=>d.day===15).status,"PERMISO");
    assert.deepEqual(resolveSapReviewDays(proposal,result.plan,[]).dates,[]);
  }
});

test("keeps ambiguous surgical leave in review instead of overriding other activities",()=>{
  const date="2026-01-02";
  for (const scenario of ["rest","partial","mixed","ordinary"]) {
    const doc=makeDocument();
    const row={Campo1:activityDate(date),Campo2:"",Campo3:"",Campo4:"Intervención"};
    doc.anuales.actividades=[row];
    if(scenario==="rest")doc.anuales.calendario[1].Phtd="DCOM";
    if(scenario==="partial")Object.assign(row,{Campo2:"18:46",Campo3:"20:00"});
    if(scenario==="mixed")doc.anuales.actividades.push({Campo1:activityDate(date),Campo2:"20:00",Campo3:"24:50",Campo4:"Trabajo"});
    if(scenario==="ordinary")doc.valoraciones={"2026-01":[{Date:odataDate(date),LongText:"Horas Ordinarias Diurnas",Number:"1.00",Wagetype:"8798"}]};
    const proposal=buildSapCalendarProposal(doc);
    assert.equal(day(proposal,date).status,"REVISAR",scenario);
    assert.ok(proposal.provenance.find(r=>r.date===date).reviewFlags.length);
  }
});

test("selectively adds confirmed recovery, holiday and training details without replacing existing service",()=>{
  for(const year of [2020,2028]){
    const doc=makeDocument(year);
    const date=n=>year+"-02-"+String(n).padStart(2,"0");
    const seg=(n,from,to,description)=>({Campo1:activityDate(date(n)),Campo2:from,Campo3:to,Campo4:description});
    doc.anuales.actividades=[
      seg(1,"18:46","24:54","Trabajo"),seg(1,"24:50","24:54","Comp. Neg. Periodo Act"),
      seg(2,"18:46","24:50","Trabajo"),
      seg(3,"18:46","19:00","Formación Profesional"),seg(3,"19:00","24:50","Trabajo"),
      seg(4,"18:46","24:54","Trabajo"),seg(4,"24:50","24:54","Comp. Neg. Periodo Act"),
      seg(5,"18:46","24:54","Trabajo"),seg(5,"24:50","24:54","Comp. Neg. Periodo Act"),
      seg(6,"18:46","24:50","Trabajo"),
      seg(7,"18:46","19:00","Formación Profesional"),seg(7,"19:00","24:50","Trabajo"),
    ];
    doc.valoraciones={[year+"-02"]:[2,6].map(n=>({Date:odataDate(date(n)),LongText:"Plus Festivo Oficial",Number:"1"}))};
    const p=buildSapCalendarProposal(doc);
    const plan=structuredClone(p.yearPlan);
    const days=plan[2].days;
    for(const n of [1,4,5])delete days[n-1].sapRecoveryMinutes;
    delete days[1].officialHolidayMode;
    delete days[2].sapMixedService;
    days[3].modificationAccount="ANTERIOR";
    days[4].manualEdited=true;
    days[5].officialHolidayMode="E";
    days[6].sapMixedService=[{description:"Formación Profesional",start:"18:46",end:"19:10"}];
    days[0].note="Original personal note";
    const before=JSON.stringify(plan),periods=[];
    const result=resolveSapReviewDays(p,plan,periods);
    assert.deepEqual(result.dates,[date(1),date(2),date(3)]);
    assert.equal(JSON.stringify(plan),before);
    assert.equal(result.plan[2].original,plan[2].original);
    assert.equal(result.periods,periods);
    assert.deepEqual(result.plan[2].days[0],{...days[0],sapRecoveryMinutes:4});
    assert.deepEqual(result.plan[2].days[1],{...days[1],officialHolidayMode:"PROPORTIONAL"});
    assert.deepEqual(result.plan[2].days[2],{...days[2],sapMixedService:[{description:"Formación Profesional",start:"18:46",end:"19:00"}]});
    for(const n of [4,5,6,7])assert.deepEqual(result.plan[2].days[n-1],days[n-1]);
    assert.deepEqual(resolveSapReviewDays(p,result.plan,periods).dates,[]);
    const rows=compareCalendarDays(p,result.plan);
    for(const n of [1,2,3])assert.equal(rows.find(r=>r.date===date(n)).result,"Coincideix");
    for(const n of [4,5,6,7])assert.equal(rows.find(r=>r.date===date(n)).result,"Diferència");
  }
});

test("calendar contrast ignores JSON object key order after storage, but not changed values or segment order",()=>{
  const doc=makeDocument(2028),date="2028-02-01";
  doc.anuales.actividades=[
    {Campo1:activityDate(date),Campo2:"18:46",Campo3:"19:00",Campo4:"Formación Profesional"},
    {Campo1:activityDate(date),Campo2:"19:00",Campo3:"20:00",Campo4:"Trabajo"},
    {Campo1:activityDate(date),Campo2:"20:00",Campo3:"21:00",Campo4:"Formación Profesional"},
    {Campo1:activityDate(date),Campo2:"21:00",Campo3:"24:50",Campo4:"Trabajo"}
  ];
  const p=buildSapCalendarProposal(doc);
  const plan=structuredClone(p.yearPlan);
  const stored=plan[2].days[0];
  assert.equal(stored.sapMixedService.length,2);
  stored.sapMixedService=stored.sapMixedService.map(({description,start,end})=>({end,start,description}));
  const contrast=()=>compareCalendarDays(p,plan).find(row=>row.date===date).result;
  const before=JSON.stringify(plan);
  assert.equal(contrast(),"Coincideix");
  assert.deepEqual(resolveSapReviewDays(p,plan,[]).dates,[]);
  assert.equal(JSON.stringify(plan),before);
  stored.sapMixedService[0].end="19:01";
  assert.equal(contrast(),"Diferència");
  stored.sapMixedService[0].end="19:00";
  stored.sapMixedService.reverse();
  assert.equal(contrast(),"Diferència");
});

// Older personal calendars may have no holiday mode at all. The SAP daily
// unit is a separate fact, not a change to the work/formation or schedule.
test("selective update adds all unambiguous holiday modes to existing working and training days",()=>{
 for(const year of [2020,2025,2028]){
  const doc=makeDocument(year);
  const date=n=>year+"-09-"+String(n).padStart(2,"0");
  doc.anuales.actividades=Array.from({length:10},(_,i)=>({Campo1:activityDate(date(i+1)),Campo2:"18:46",Campo3:"24:50",Campo4:i===1?"Formación Profesional":"Trabajo"}));
  doc.valoraciones={[year+"-09"]:Array.from({length:10},(_,i)=>({Date:odataDate(date(i+1)),LongText:i===2?"P.Festivo Oficial E":"Plus Festivo Oficial",Number:"1.00",Wagetype:i===2?"8799":"8719"}))};
  doc.valoraciones[year+"-09"].push({Date:odataDate(date(10)),LongText:"P.Festivo Oficial E",Number:"1.00",Wagetype:"8799"});
  const proposal=buildSapCalendarProposal(doc);
  const plan=structuredClone(proposal.yearPlan),days=plan[9].days;
  for(let n=0;n<10;n++){delete days[n].officialHolidayMode;days[n].note="Conservar nota "+(n+1);}
  days[3].special="MODIFICACION";days[3].extraHours=0.25;
  days[4].manualEdited=true;
  days[5].officialHolidayMode="E";
  days[6].status="FEST";
  days[7].periodId="local";
  days[8].baseStatus="DCOM";
  assert.equal(days[1].status,"FORMACION");
  const original=JSON.stringify(plan);
  const result=resolveSapReviewDays(proposal,plan,[]);
  assert.deepEqual(result.dates,[date(1),date(2),date(3),date(4)]);
  for(let n=0;n<4;n++)assert.deepEqual(result.plan[9].days[n],{...days[n],officialHolidayMode:n===2?"E":"PROPORTIONAL"});
  for(let n=4;n<10;n++)assert.deepEqual(result.plan[9].days[n],days[n]);
  assert.equal(JSON.stringify(plan),original);
  assert.deepEqual(resolveSapReviewDays(proposal,result.plan,[]).dates,[]);
  const rows=compareCalendarDays(proposal,result.plan);
  for(let n=1;n<=3;n++)assert.equal(rows.find(r=>r.date===date(n)).result,"Coincideix");
  assert.equal(rows.find(r=>r.date===date(4)).result,"Diferència");
 }
});

test("spelling variants and explicit same-export legend codes reuse existing validated activity rules",()=>{
 const date="2026-04-02", labels=["Formacion  profesional","FORMACIÓN PROFESIONAL","FM31"];
 const expectedDoc=makeDocument();
 expectedDoc.anuales.actividades=[segment("02.04.2026","18:46","24:50","Formación Profesional")];
 const expected=day(buildSapCalendarProposal(expectedDoc),date);
 for(const label of labels){
  const doc=makeDocument();
  doc.anuales.leyenda.push({Awart:"FM31",Atext:"FORMACIÓN PROFESIONAL",Type:"Type17"});
  doc.anuales.actividades=[segment("02.04.2026","18:46","24:50",label)];
  const proposal=buildSapCalendarProposal(doc),source=proposal.provenance.find(x=>x.date===date);
  assert.deepEqual(day(proposal,date),expected);
  assert.equal(source.activitySegments[0].description,"Formación Profesional");
  assert.equal(source.activitySegments[0].literalDescription,label);
  assert.deepEqual(source.reviewFlags,[]);
 }
});
test("compensation normalization never confuses direction or current and prior accounts",()=>{
 for(const [label,expected] of [["comp pos periodo actual","COMPUTO_POSITIVO_ACTUAL"],
  ["comp pos periodo anterior","COMPUTO_POSITIVO_ANTERIOR"]]){
  const doc=makeDocument();
  doc.anuales.actividades=[segment("02.04.2026","18:46","24:50",label)];
  assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,expected);
 }
 for(const label of ["COMP. POS. PERIODO DESCONOCIDO","FMCP","FORMACION"]){
  const doc=makeDocument();doc.anuales.actividades=[segment("02.04.2026","18:46","24:50",label)];
  assert.equal(day(buildSapCalendarProposal(doc),"2026-04-02").status,"REVISAR");
 }
});
test("unknown activity retains known intervals and explicit valuations, but never invents category or payroll",()=>{
 const doc=makeDocument(),date="2026-04-02";
 doc.anuales.actividades=[segment("02.04.2026","18:46","20:00","Trabajo"),segment("02.04.2026","20:00","24:50","Nueva circunstancia")];
 doc.valoraciones={"2026-04":[
  {Date:odataDate(date),LongText:"Cómputo periodo actual",Wagetype:"8754",Number:"0",Tmtype:"ZAC"},
  {Date:odataDate(date),LongText:"Plus Festivo Oficial",Wagetype:"8719",Number:"1",Tmtype:""}]};
 const p=buildSapCalendarProposal(doc),source=p.provenance.find(x=>x.date===date);
 assert.equal(day(p,date).status,"REVISAR");
 assert.equal(day(p,date).officialHolidayMode,undefined);
 assert.equal(source.workSpan.minutes,74);
 assert.equal(source.activitySegments[1].description,"Nueva circunstancia");
 assert.equal(source.valuations["Cómputo periodo actual"][0].number,"0");
 assert.equal(source.valuations["Nocturnidad Variable"],undefined);
 assert.deepEqual(source.partialInterpretation,{baseStatus:"AGCG",theoreticalKnown:true,recognizedSegments:1,unresolvedSegments:1,explicitValuations:["Cómputo periodo actual","Plus Festivo Oficial"],officialHolidayMode:"PROPORTIONAL",unresolvedFields:["activity-effects"]});
 assert.match(compareCalendarDays(p,{}).find(x=>x.date===date).explanation,/1 trams reconeguts/);
 const withoutValues=structuredClone(doc);withoutValues.valoraciones={};
 const p2=buildSapCalendarProposal(withoutValues).provenance.find(x=>x.date===date);
 assert.deepEqual(p2.partialInterpretation.explicitValuations,[]);
 assert.equal(p2.partialInterpretation.officialHolidayMode,null);
});
test("legend type and colour are not evidence of an activity equivalence",()=>{
 const doc=makeDocument();
 doc.anuales.leyenda.push({Awart:"NEW1",Atext:"Circunstancia no conocida",Type:"Type17",Colorfu:"Type10"});
 doc.anuales.actividades=[segment("02.04.2026","18:46","24:50","NEW1")];
 const p=buildSapCalendarProposal(doc);
 assert.equal(day(p,"2026-04-02").status,"REVISAR");
 assert.equal(p.provenance.find(x=>x.date==="2026-04-02").partialInterpretation.recognizedSegments,0);
});

test("unresolved days retain explicit typed SAP quantities, never missing or conflicting facts",()=>{
 const date="2026-04-02",doc=makeDocument();
 doc.anuales.actividades=[segment("02.04.2026","18:46","24:50","Nueva circunstancia")];
 const row=(LongText,Wagetype,Tmtype,Number)=>({Date:odataDate(date),LongText,Wagetype,Tmtype,Number});
 doc.valoraciones={"2026-04":[row("Cómputo periodo actual","8754","ZAC","-0.64"),
 row("Horas Ordinarias Diurnas","8754","DIUR","3.23"),
 row("Nocturnidad Variable","8754","","0"),
 row("Prima Hora Nona","8711","","0.25"),row("Prima Hora Nona","8711","","0.25"),
 row("Plus Convenio","8716","DCOM","1")]};
 const p=buildSapCalendarProposal(doc),d=day(p,date);
 assert.equal(d.status,"REVISAR");
 assert.deepEqual(d.sapExplicitValuations,{ordinaryDayHours:3.23,balanceHours:-0.64,nightHours:0});
 const plan=structuredClone(p.yearPlan),existing=day({yearPlan:plan},date);
 delete existing.sapExplicitValuations;
 let result=resolveSapReviewDays(p,plan,[]);
 assert.deepEqual(result.dates,[date]);
 assert.deepEqual(day({yearPlan:result.plan},date).sapExplicitValuations,d.sapExplicitValuations);
 assert.equal(day({yearPlan:result.plan},date).status,"REVISAR");
 assert.deepEqual(resolveSapReviewDays(p,result.plan,[]).dates,[]);
 existing.manualEdited=true;
 assert.deepEqual(resolveSapReviewDays(p,plan,[]).dates,[]);
 delete existing.manualEdited;
 existing.sapExplicitValuations={balanceHours:1};
 assert.deepEqual(resolveSapReviewDays(p,plan,[]).dates,[]);
});

test("masked known activities recover through the same export legend without changing the existing rules",()=>{
 const date="2026-04-02";
 const cases=[
  ["####","TRABAJO","Trabajo","18:46","24:50","AGCG"],
  ["FM14","VACACIONES","Vacaciones","","","VACACIONES"],
  ["FM54","VACACIÓN PERIOD. ANTE.","Vacación Period. ante.","","","VAC_ANTERIOR"],
  ["FM0K","LAUDO","Laudo","","","LAUDO"],
  ["FM77","R.J.","R.J.","","","RJ"],
  ["FM79","R.J. ANY ANTERIOR","R.J. ANY ANTERIOR","","","VAC_ANTERIOR"],
  ["FM31","FORMACIÓN PROFESIONAL","Formación Profesional","18:46","24:50","FORMACION"],
  ["FMCP","COMP. POS. PERIODO ACTUAL","Comp. Pos. Periodo Act","18:46","24:50","COMPUTO_POSITIVO_ACTUAL"]
 ];
 for(const [code,legend,label,from,to,status] of cases){
  const literal=makeDocument();
  literal.anuales.actividades=[segment("02.04.2026",from,to,label)];
  const baseline=buildSapCalendarProposal(literal);
  assert.equal(day(baseline,date).status,status,label);
  for(const masked of [code,"NEW-"+code]){
   const doc=structuredClone(literal);
   doc.anuales.leyenda=doc.anuales.leyenda.filter(x=>x.Awart!==masked);
   doc.anuales.leyenda.push({Awart:masked,Atext:legend,Type:"Type01"});
   doc.anuales.actividades[0].Campo4=masked;
   const proposal=buildSapCalendarProposal(doc);
   assert.deepEqual(day(proposal,date),day(baseline,date),masked);
   assert.deepEqual(proposal.periods,baseline.periods,masked);
   assert.equal(proposal.provenance.find(x=>x.date===date).activitySegments[0].literalDescription,masked);
   doc.anuales.leyenda=doc.anuales.leyenda.filter(x=>x.Awart!==masked);
   assert.equal(day(buildSapCalendarProposal(doc),date).status,"REVISAR",masked);
  }
 }
});

test("unknown activity preserves an explicit half Plus Convenio but does not add ambiguous valuations",()=>{
 const date="2026-04-02";
 const doc=makeDocument();
 doc.anuales.actividades=[segment("02.04.2026","18:46","24:50","Nueva circunstancia")];
 const row=(LongText,Wagetype,Tmtype,Number)=>({Date:odataDate(date),LongText,Wagetype,Tmtype,Number});
 const plus=n=>row("Plus Convenio","8716","",n);
 const read=()=>day(buildSapCalendarProposal(doc),date).sapExplicitValuations;
 for(const n of ["0","0.50","1"]){
  doc.valoraciones={"2026-04":[plus(n)]};
  assert.deepEqual(read(),{plusConvenioDays:Number(n)});
 }
 for(const values of [[plus("0.25")],[plus("0"),plus("1")],[plus("0.5"),plus("0.5")],[plus("-0.5")],
  [row("Cómputo periodo actual","8754","ZAC","-0.64"),row("Cómputo periodo actual","8799","ZAC","0.64")]]){
  doc.valoraciones={"2026-04":values};
  assert.equal(read(),undefined);
 }
});


test("No Presentado is a distinct whole-day activity and not a strike or rest",()=>{
 for(const y of [2025,2028]){
  const doc=makeDocument(y),date=y+"-04-02";
  doc.anuales.actividades=[segment(activityDate(date),"","","No Presentado")];
  const p=buildSapCalendarProposal(doc);
  assert.equal(day(p,date).status,"NO_PRESENTADO");
  assert.equal(day(p,date).baseStatus,"AGCG");
  assert.equal(p.provenance.find(x=>x.date===date).reviewFlags.length,0);
  const old=structuredClone(p.yearPlan);day({yearPlan:old},date).status="REVISAR";
  assert.deepEqual(resolveSapReviewDays(p,old,[]).dates,[date]);
  day({yearPlan:old},date).manualEdited=true;
  assert.deepEqual(resolveSapReviewDays(p,old,[]).dates,[]);
  doc.anuales.actividades.push(segment(activityDate(date),"18:46","24:50","Trabajo"));
  assert.equal(day(buildSapCalendarProposal(doc),date).status,"REVISAR");
  doc.anuales.actividades.pop();
  doc.valoraciones={[y+"-04"]:[{Date:odataDate(date),LongText:"Plus Convenio",Wagetype:"8716",Number:"1"}]};
  assert.equal(day(buildSapCalendarProposal(doc),date).status,"REVISAR");
 }
});
test("an unknown code with a defined but unclassified legend label keeps the label and typed quantities",()=>{
 const doc=makeDocument(),date="2026-04-02";
 doc.anuales.leyenda.push({Awart:"NUEVO",Atext:"Circunstancia aún no clasificada",Type:"Type01"});
 doc.anuales.actividades=[segment(activityDate(date),"18:46","24:50","NUEVO")];
 doc.valoraciones={"2026-04":[{Date:odataDate(date),LongText:"Plus Convenio",Wagetype:"8716",Number:"0.5"}]};
 const p=buildSapCalendarProposal(doc),s=p.provenance.find(x=>x.date===date);
 assert.equal(s.activitySegments[0].literalDescription,"NUEVO");
 assert.equal(s.activitySegments[0].description,"Circunstancia aún no clasificada");
 assert.equal(day(p,date).status,"REVISAR");
 assert.deepEqual(day(p,date).sapExplicitValuations,{plusConvenioDays:0.5});
});


test("partially overlapping early recovery is accepted only with independent matching valuations",()=>{
 const doc=makeDocument(2028),date="2028-04-03",reference="2028-04-04";
 doc.anuales.actividades=[
  segment(activityDate(date),"18:20","18:46","Comp. Neg. Periodo Act"),
  segment(activityDate(date),"18:36","19:14"),segment(activityDate(date),"19:14","24:50"),
  segment(activityDate(reference),"18:46","24:50")
 ];
 const rows=(d,balance)=>[
  {Date:odataDate(d),LongText:"Cómputo periodo actual",Wagetype:"8798",Tmtype:"ZAC",Number:balance},
  {Date:odataDate(d),LongText:"Horas Ordinarias Diurnas",Wagetype:"8798",Tmtype:"DIUR",Number:"3.23"},
  {Date:odataDate(d),LongText:"Horas Ordinarias Nocturna",Wagetype:"8798",Tmtype:"NOCT",Number:"2.83"}
 ];
 doc.valoraciones={"2028-04":[...rows(date,"-0.21"),...rows(reference,"-0.64")]};
 const p=buildSapCalendarProposal(doc),d=day(p,date);
 assert.equal(d.status,"AGCG");assert.equal(d.modificationPlacement,"INICIO");
 assert.equal(d.modificationAccount,"ACTUAL");assert.equal(d.sapRecoveryMinutes,26);
 assert.equal(Math.round(d.extraHours*60),26);
 const old=structuredClone(p.yearPlan);Object.assign(day({yearPlan:old},date),{status:"REVISAR",special:"NINGUNA",extraHours:0});
 assert.deepEqual(resolveSapReviewDays(p,old,[]).dates,[date]);
 for(const scenario of ["missing","wrongBalance","gap","referenceConflict","prior"]){
  const copy=structuredClone(doc);
  if(scenario==="missing")copy.valoraciones={};
  if(scenario==="wrongBalance")copy.valoraciones["2028-04"][0].Number="-0.47";
  if(scenario==="gap")copy.anuales.actividades[2].Campo2="19:15";
  if(scenario==="referenceConflict"){
   copy.anuales.actividades.push(segment("05.04.2028","18:46","24:50"));
   copy.valoraciones["2028-04"].push(...rows("2028-04-05","-0.50"));
  }
  if(scenario==="prior")copy.anuales.actividades[0].Campo4="Comp. Neg. Per. Anteri";
  assert.equal(day(buildSapCalendarProposal(copy),date).status,"REVISAR",scenario);
 }
});

test("prior-year vacation is valid through 31 March and requires review from 1 April",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[
    {Campo1:activityDate("2026-03-31"),Campo2:"",Campo3:"",Campo4:"Vacación Period. ante."},
    {Campo1:activityDate("2026-04-01"),Campo2:"",Campo3:"",Campo4:"Vacación Period. ante."}
  ];
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(day(proposal,"2026-03-31").status,"VAC_ANTERIOR");
  assert.equal(day(proposal,"2026-04-01").status,"REVISAR");
  assert.ok(proposal.reviewBeforeAcceptance.some(item=>item.includes("31/03")));
});

test("previous-year positive computo is valid through 30 April and requires review from 1 May",()=>{
  const doc=makeDocument();
  doc.anuales.actividades=[
    {Campo1:activityDate("2026-04-30"),Campo2:"18:46",Campo3:"24:50",Campo4:"Comp. Pos. Per. Anteri"},
    {Campo1:activityDate("2026-05-01"),Campo2:"18:46",Campo3:"24:50",Campo4:"Comp. Pos. Per. Anteri"}
  ];
  const proposal=buildSapCalendarProposal(doc);
  assert.equal(day(proposal,"2026-04-30").status,"COMPUTO_POSITIVO_ANTERIOR");
  assert.equal(day(proposal,"2026-05-01").status,"REVISAR");
  assert.ok(proposal.reviewBeforeAcceptance.some(item=>item.includes("30/04")));
});
