import test from "node:test";
import assert from "node:assert/strict";
import {validateSapExport,compareSapToComputo,sapDate,sapChangeCount} from "../lib/sap-comparison.js";
import {comparisonFingerprint,isAcceptedReview} from "../lib/sap-difference-reviews.js";
import {calculateEntitlement} from "../lib/payroll-entitlements.js";

function fixture(){
  const year=2026, calendario=[];
  for(let day=1;day<=365;day++){
    const d=new Date(Date.UTC(year,0,day));
    calendario.push({Date:"/Date("+d.valueOf()+")/",Phtd:"AGCG"});
  }
  const valoraciones={};
  for(let m=1;m<=12;m++)valoraciones["2026-"+String(m).padStart(2,"0")]=[];
  valoraciones["2026-10"]=[
    {Date:"/Date("+Date.UTC(2026,9,1)+")/",LongText:"Prima Hora Nona",Number:"0.25",Wagetype:"8711"},
    {Date:"/Date("+Date.UTC(2026,9,1)+")/",LongText:"Plus Convenio",Number:"1.00",Wagetype:"8716"}
  ];
  return {origen:"Consultes Bàsiques TMB - SAP",ano:2026,extraido:"2026-11-12T12:51:44.729Z",
    anuales:{actividades:[{Campo1:"01.01.2026"}],calendario,contingentes:[],leyenda:[]},valoraciones};
}
function facts(){
  const days=Array.from({length:31},(_,i)=>({
    date:"2026-10-"+String(i+1).padStart(2,"0"),
    activity:{status:"AGCG",weeklyRest:false},
    metrics:{
      horaNonaHours:{state:"known",value:i===0?0.5:0},
      plusConveniDays:{state:"known",value:i===0?1:0},
      nightPayableHours:{state:"known",value:0},
      ordinaryHours:{state:"known",value:0},
      plusFestiuDays:{state:"known",value:0}
    }
  }));
  return {year:2026,months:{"10":{days}}};
}
test("SAP dates preserve original workday across midnight",()=>{
  assert.equal(sapDate("/Date("+Date.UTC(2026,9,11)+")/"),"2026-10-11");
  assert.equal(sapDate("garbage"),null);
});
test("validates full year before replacing a stored export",()=>{
  assert.equal(validateSapExport(fixture()).anuales.calendario.length,365);
  const incomplete=fixture();incomplete.anuales.calendario.pop();
  assert.throws(()=>validateSapExport(incomplete),/calendario anual no está completo/);
  const missing=fixture();delete missing.valoraciones["2026-07"];
  assert.throws(()=>validateSapExport(missing),/Faltan las valoraciones/);
  const alternate=fixture();alternate.valoraciones["202610"]=alternate.valoraciones["2026-10"];delete alternate.valoraciones["2026-10"];
  assert.ok(Array.isArray(validateSapExport(alternate).valoraciones["2026-10"]));
});
test("compares dated values without presuming SAP is correct",()=>{
  const report=compareSapToComputo(validateSapExport(fixture()),facts());
  assert.equal(report.ready,true);
  const a=report.rows.find(x=>x.period==="2026-10"&&x.concept==="Prima Hora Nona");
  assert.equal(a.status,"diff");
  assert.equal(a.sap,0.25);assert.equal(a.computed,0.5);
  assert.equal(a.days[0].date,"2026-10-01");
  const b=report.rows.find(x=>x.period==="2026-10"&&x.concept==="Plus Convenio");
  assert.equal(b.status,"match");
  const future=report.rows.find(x=>x.period==="2026-11"&&x.concept==="Prima Hora Nona");
  assert.equal(future,undefined);
});
test("keeps extra SAP concepts separate until interpretation is established",()=>{
  const doc=fixture();
  doc.valoraciones["2026-10"].push({Date:"/Date("+Date.UTC(2026,9,11)+")/",LongText:"Plus Festivo Oficial",Number:"1.00"});
  const report=compareSapToComputo(validateSapExport(doc),facts());
  assert.ok(report.unmapped.some(x=>x.category==="Plus Festivo Oficial"));
  // Son conceptos distintos: el plus por domingo de Còmput no prueba
  // el derecho al plus SAP P. Festivo Trabajado E.
  doc.valoraciones["2026-10"].push({Date:"/Date("+Date.UTC(2026,9,17)+")/",LongText:"P.Festivo Trabajado E",Number:"1.00"});
  const rest=compareSapToComputo(validateSapExport(doc),facts());
  assert.ok(rest.unmapped.some(x=>x.category==="P.Festivo Trabajado E"));
  assert.equal(rest.rows.some(x=>x.concept==="Festivo trabajado, variante E"),false);
});
test("detects retroactive official changes without overwriting previous evidence",()=>{
  const before=fixture(),after=fixture();
  after.valoraciones["2026-10"][0].Number="0.50";
  assert.equal(sapChangeCount(before,after),2);
});

test('night units assigned to the next civil date are temporal, not an invented unpaid claim',()=>{
 const doc=fixture(),f=facts();doc.valoraciones['2026-10']=[{Date:'2026-10-19',LongText:'Nocturnidad Variable',Number:'0'},{Date:'2026-10-20',LongText:'Nocturnidad Variable',Number:'1.00'}];f.months[10].days[18].metrics.nightPayableHours.value=1;const r=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==='2026-10'&&r.concept==='Nocturnidad variable');assert.equal(r.status,'temporal');assert.equal(r.sap,1);assert.equal(r.computed,1);assert.equal(r.difference,0);
});
test('worked-holiday E uses actual entitlement conditions instead of raw Sunday metric',()=>{
 const doc=fixture(),f=facts(),m=f.months[10];m.period='2026-10';m.profile={percent:85.81};for(const d of m.days){d.schedule='—';d.activity={version:1,status:'FEST',working:false,ordinary:false,weeklyRest:true,scheduleResolved:true,vacation:false};d.metrics.plusFestiuDays.value=1;}
 const d=m.days[10];d.schedule='18:00–19:00';d.activity={...d.activity,status:'AGCG',working:true,ordinary:true,weeklyRest:false};doc.valoraciones['2026-10'].push({Date:'/Date('+Date.UTC(2026,9,11)+')/',LongText:'P.Festivo Trabajado E',Number:'1'});let row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==='2026-10'&&r.concept==='P.Festivo Trabajado E');assert.equal(row.computed,0);assert.equal(row.status,'diff');d.schedule='18:00–20:00';row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==='2026-10'&&r.concept==='P.Festivo Trabajado E');assert.equal(row.computed,1);assert.equal(row.status,'match');
});

test("an absent official E is excluded and an explicit SAP zero can match",()=>{
 const doc=fixture(),f=facts(),m=f.months[10];
 // Un altre mes té la modalitat E: el comparador coneix el concepte.
 doc.valoraciones["2026-09"].push({Date:"/Date("+Date.UTC(2026,8,11)+")/",LongText:"P.Festivo Oficial E",Number:"1"});
 m.period="2026-10";m.profile={percent:85.81};
 for(const d of m.days)d.activity={...d.activity,working:true,scheduleResolved:true,officialHolidayMode:null};
 const compare=()=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==="2026-10"&&r.id==="official-holiday-e");
 assert.equal(compare(),undefined);
 doc.valoraciones["2026-10"].push({Date:"2026-10-12",LongText:"P.Festivo Oficial E",Number:"0"});
 const row=compare();
 assert.equal(row.status,"match");assert.equal(row.sap,0);assert.equal(row.computed,0);
});

test("partial November and missing December keep forecasted Hora Nona outside discrepancies",()=>{
 const doc=fixture(),f=facts();
 doc.extraido="2026-12-01T10:00:00Z";
 f.months={
   11:{days:[7,20,21,27].map((day,i)=>({date:`2026-11-${String(day).padStart(2,"0")}`,metrics:{horaNonaHours:{state:"known",value:[.75,.25,.5,.25][i]}}}))},
   12:{days:[{date:"2026-12-04",metrics:{horaNonaHours:{state:"known",value:.25}}}]},
 };
 doc.valoraciones["2026-11"]=[
   {Date:"2026-11-07",LongText:"Prima Hora Nona",Number:"0.75"},
   {Date:"2026-11-18",LongText:"Plus Convenio",Number:"1"},
 ];
 const find=month=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period===`2026-${month}`&&r.id==="horaNonaHours");
 assert.deepEqual([find(11).status,find(11).sap,find(11).computed,find(11).pendingDays],["match",.75,.75,0]);
 assert.equal(find(12),undefined);
 doc.valoraciones["2026-11"].push({Date:"2026-11-20",LongText:"Prima Hora Nona",Number:"0"});
 assert.equal(find(11).status,"diff");
 assert.equal(find(11).pendingDays,0);
 assert.deepEqual(find(11).days,[{date:"2026-11-20",sap:0,computed:.25,difference:.25}]);
});

test("ordinary hours include an omitted nonzero part on a day SAP has already qualified",()=>{
 const doc=fixture(),f=facts(),d=f.months[10].days[0];
 d.metrics.ordinaryHours.value=6;
 doc.valoraciones["2026-10"]=[{Date:d.date,LongText:"Horas Ordinarias Diurnas",Number:"3"}];
 const compare=()=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==="2026-10"&&r.id==="ordinaryHours");
 assert.deepEqual([compare().status,compare().sap,compare().computed],["diff",3,6]);
 d.metrics.ordinarySapDayHours={state:"known",value:3};
 assert.deepEqual([compare().status,compare().sap,compare().computed,compare().pendingDays],["diff",3,6,0]);
 doc.valoraciones["2026-10"].push({Date:d.date,LongText:"Horas Ordinarias Nocturna",Number:"3"});
 assert.deepEqual([compare().status,compare().sap,compare().computed],["match",6,6]);
});

test("a late finish matches scheduled ordinary hours only when SAP confirms the supplied components",()=>{
 const doc=fixture(),f=facts(),d=f.months[10].days[0];
 const known=value=>({state:"known",value});
 Object.assign(d.metrics,{
   ordinarySapHours:known(6.13),ordinarySapDayHours:known(3.23),ordinarySapNightHours:known(2.90),
   scheduledOrdinarySapDayHours:known(3.23),scheduledOrdinarySapNightHours:known(2.83),
   nightPayableHours:known(2.90),
 });
 const day={Date:d.date,LongText:"Horas Ordinarias Diurnas",Number:"3.23"};
 const night={Date:d.date,LongText:"Horas Ordinarias Nocturna",Number:"2.83"};
 const premium={Date:d.date,LongText:"Nocturnidad Variable",Number:"2.90"};
 doc.valoraciones["2026-10"]=[day,night,premium];
 const compare=id=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==="2026-10"&&r.id===id);
 assert.deepEqual([compare("ordinaryHours").status,compare("ordinaryHours").computed],["match",6.06]);
 assert.equal(compare("nightPayableHours").computed,2.90);
 night.Number="2.90";
 assert.deepEqual([compare("ordinaryHours").status,compare("ordinaryHours").computed],["match",6.13]);
 day.Number="3.21";night.Number="2.85"; // Same scheduled total, different components.
 assert.equal(compare("ordinaryHours").status,"diff");
 day.Number="3.23";night.Number="2.83";
 delete d.metrics.scheduledOrdinarySapNightHours;
 assert.equal(compare("ordinaryHours").status,"diff");
});
test("official E in SAP but no confirmed Còmput E is a difference requiring review",()=>{
 const doc=fixture(),f=facts(),m=f.months[10];
 m.period="2026-10";m.profile={percent:85.81};
 for(const d of m.days)d.activity={...d.activity,working:true,scheduleResolved:true,officialHolidayMode:null};
 doc.valoraciones["2026-10"].push({Date:"/Date("+Date.UTC(2026,9,12)+")/",LongText:"P.Festivo Oficial E",Number:"1"});
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==="2026-10"&&r.id==="official-holiday-e");
 assert.equal(row.status,"diff");assert.equal(row.sap,1);assert.equal(row.computed,0);
});
test("old or incomplete Còmput activity data never turns missing E into a false match",()=>{
 const doc=fixture(),f=facts();
 doc.valoraciones["2026-10"].push({Date:"/Date("+Date.UTC(2026,9,12)+")/",LongText:"P.Festivo Oficial E",Number:"1"});
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.period==="2026-10"&&r.id==="official-holiday-e");
 assert.equal(row.status,"pending");
});

test("an annual calendar and successful extraction without valuations create no comparison incidents",()=>{
 const doc=fixture(),f=facts();
 for(const month of Object.keys(doc.valoraciones))doc.valoraciones[month]=[];
 for(const d of f.months[10].days){d.metrics.horaNonaHours.value=.5;d.metrics.plusConveniDays.value=1;}
 const before=JSON.stringify({doc,f});
 const report=compareSapToComputo(validateSapExport(doc),f);
 assert.deepEqual(report.rows,[]);
 assert.deepEqual(report.summary,{match:0,diff:0,pending:0,temporal:0});
 assert.equal(JSON.stringify({doc,f}),before);
});

test("an omitted concept stays pending on a rated day and an unrated day is excluded",()=>{
 const doc=fixture(),f=facts();
 doc.valoraciones['2026-10']=doc.valoraciones['2026-10'].filter(r=>r.LongText==='Plus Convenio');
 f.months[10].days[1].metrics.plusConveniDays.value=1;
 const report=compareSapToComputo(validateSapExport(doc),f);
 const nona=report.rows.find(r=>r.id==='horaNonaHours');
 assert.equal(nona.status,'pending');assert.equal(nona.pendingDays,1);
 assert.deepEqual(nona.days,[]);assert.deepEqual(nona.missingSapDates,['2026-10-01']);assert.equal(nona.sap,null);
 const row=report.rows.find(r=>r.id==='plusConveniDays');
 assert.equal(row.status,'match');assert.equal(row.pendingDays,0);
 assert.equal(row.sap,1);assert.equal(row.computed,1);
});

test("an explicit SAP zero can reveal a difference on a previously excluded date",()=>{
 const doc=fixture(),f=facts();
 doc.valoraciones['2026-10']=[];
 assert.equal(compareSapToComputo(validateSapExport(doc),f).rows.length,0);
 doc.valoraciones['2026-10'].push({Date:'2026-10-01',LongText:'Prima Hora Nona',Number:'0'});
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='horaNonaHours');
 assert.equal(row.status,'diff');assert.equal(row.sap,0);assert.equal(row.computed,.5);
 assert.deepEqual(row.days,[{date:'2026-10-01',sap:0,computed:.5,difference:.5}]);
});

test("a rated SAP date with unknown Còmput values never becomes a fabricated difference",()=>{
 const doc=fixture(),f=facts();
 f.months[10].days[0].metrics.horaNonaHours={state:'pending',value:null};
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='horaNonaHours');
 assert.equal(row.status,'pending');assert.equal(row.computed,null);assert.deepEqual(row.days,[]);
 assert.deepEqual(row.pendingDates,['2026-10-01']);
});

test("the rated ordinary-hours total includes both parts of the known Còmput amount",()=>{
 const doc=fixture(),f=facts(),d=f.months[10].days[0];
 Object.assign(d.metrics,{ordinaryHours:{state:'known',value:6},ordinarySapDayHours:{state:'known',value:3}});
 doc.valoraciones['2026-10']=[{Date:d.date,LongText:'Horas Ordinarias Diurnas',Number:'3.5'}];
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='ordinaryHours');
 assert.equal(row.status,'diff');assert.equal(row.sap,3.5);assert.equal(row.computed,6);
 assert.equal(row.pendingDays,0);assert.deepEqual(row.days,[{date:d.date,sap:3.5,computed:6,difference:2.5}]);
});

test("unrated forecasts do not reopen an accepted difference; a new rated difference does",()=>{
 const doc=fixture(),f=facts();
 const compare=()=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='horaNonaHours');
 const accepted={fingerprint:comparisonFingerprint(compare()),note:'Reviewed'};
 f.months[10].days[1].metrics.horaNonaHours.value=4;
 assert.equal(isAcceptedReview(compare(),accepted),true);
 assert.equal(compare().pendingDays,0);
 doc.valoraciones['2026-10'].push({Date:'2026-10-02',LongText:'Prima Hora Nona',Number:'0'});
 assert.equal(isAcceptedReview(compare(),accepted),false);
 assert.equal(compare().days.length,2);
});

test("qualification is per day for every directly comparable concept, without month or extraction cutoffs",()=>{
 const cases=[['horaNonaHours',.5],['plusConveniDays',1],['nightPayableHours',4.2],['ordinaryHours',6.06],['dcom',1],['fest',1]];
 for(const [id,value] of cases){
   const doc=fixture(),f=facts(),[rated,unrated]=f.months[10].days;
   doc.extraido='2026-12-01T10:00:00Z';
   doc.valoraciones['2026-10']=[{Date:rated.date,LongText:'Valoració diària SAP',Number:'1'}];
   for(const d of f.months[10].days)for(const metric of Object.values(d.metrics))metric.value=0;
   for(const d of [rated,unrated]){
     if(id==='dcom')d.activity.calendarBaseStatus='DCOM';
     else if(id==='fest')d.activity.weeklyRest=true;
     else d.metrics[id].value=value;
   }
   const before=JSON.stringify(doc),report=compareSapToComputo(validateSapExport(doc),f);
   const row=report.rows.find(r=>r.id===id);
   assert.equal(row.status,'pending',id);assert.equal(row.pendingDays,1,id);
   assert.deepEqual(row.days,[],id);assert.deepEqual(row.missingSapDates,[rated.date],id);
   assert.equal(JSON.stringify(doc),before);
   // Calendar, past date and a rated neighbour never qualify the other date.
   assert.equal(report.rows.some(r=>r.days.some(d=>d.date===unrated.date)),false,id);
 }
});

test("eligible Hora Nona omissions remain visible by the general SAP qualified-day rule for all profiles",()=>{
 const dates=['2026-01-09','2026-04-03','2026-04-05','2026-09-25'];
 for(const letter of ['K','L','M','N'])for(const [turn,percent] of [['T8',85.81],['T8',75],['T8',50],['T4',100]]){
   const doc=fixture(),f={year:2026,profile:{letter,turn,percent},months:{}};
   for(const period of Object.keys(doc.valoraciones))doc.valoraciones[period]=[];
   for(const date of [...dates,'2026-11-20','2026-12-04']){
     const month=Number(date.slice(5,7)),period=date.slice(0,7);
     f.months[month]??={days:[]};
     f.months[month].days.push({date,schedule:'18:46–02:50',activity:{working:true},metrics:{horaNonaHours:{state:'known',value:.25}}});
     if(dates.includes(date))doc.valoraciones[period].push({Date:date,LongText:'Plus Convenio',Number:'1'});
   }
   const rows=compareSapToComputo(validateSapExport(doc),f).rows.filter(r=>r.id==='horaNonaHours');
   assert.deepEqual(rows.flatMap(r=>r.missingSapDates),dates,`${letter} ${turn} ${percent}`);
   assert.equal(rows.every(r=>r.status==='pending'&&r.pendingDays>0),true);
   assert.equal(rows.every(r=>!r.days.length&&r.sap===null),true);
 }
});

test("only explicit contradiction reopens a review when another concept arrives first",()=>{
 const doc=fixture(),f=facts();
 const compare=()=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='horaNonaHours');
 const entry={fingerprint:comparisonFingerprint(compare()),note:'Reviewed'};
 f.months[10].days[1].metrics.horaNonaHours.value=.75;
 assert.equal(isAcceptedReview(compare(),entry),true);
 doc.valoraciones['2026-10'].push({Date:'2026-10-02',LongText:'Plus Convenio',Number:'1'});
 assert.equal(isAcceptedReview(compare(),entry),true);assert.deepEqual(compare().missingSapDates,['2026-10-02']);
 doc.valoraciones['2026-10'].push({Date:'2026-10-02',LongText:'Prima Hora Nona',Number:'0'});
 assert.equal(isAcceptedReview(compare(),entry),false);assert.deepEqual(compare().days[1],{date:'2026-10-02',sap:0,computed:.75,difference:.75});
});

test("an omitted economic entitlement stays visible as pending",()=>{
 const doc=fixture(),f=facts(),m=f.months[10];
 m.period='2026-10';m.profile={percent:85.81};
 for(const d of m.days)d.activity={...d.activity,working:false,scheduleResolved:true,officialHolidayMode:null};
 const d=m.days[0];d.schedule='08:00–14:00';
 d.activity={...d.activity,working:true,ordinary:true,officialHolidayMode:'E'};
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='official-holiday-e');
 assert.equal(row.status,'pending');
 assert.deepEqual(row.days,[]);assert.deepEqual(row.missingSapDates,[d.date]);
});

test("the late-finish exception cannot conceal a missing nonzero scheduled ordinary-hours part",()=>{
 const doc=fixture(),f=facts(),d=f.months[10].days[0],known=value=>({state:'known',value});
 Object.assign(d.metrics,{ordinarySapHours:known(6.13),scheduledOrdinarySapDayHours:known(3.23),scheduledOrdinarySapNightHours:known(2.83)});
 doc.valoraciones['2026-10']=[{Date:d.date,LongText:'Horas Ordinarias Diurnas',Number:'3.23'}];
 const compare=()=>compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='ordinaryHours');
 assert.equal(compare().status,'diff');assert.equal(compare().computed,6.13);
 // A genuinely zero scheduled night part can still reconcile a late finish.
 d.metrics.scheduledOrdinarySapNightHours=known(0);
 assert.equal(compare().status,'match');assert.equal(compare().computed,3.23);
});

test("temporal allocation needs explicit evidence on both dates",()=>{
 const doc=fixture(),f=facts();
 doc.valoraciones['2026-10']=[{Date:'2026-10-19',LongText:'Plus Convenio',Number:'1'},{Date:'2026-10-20',LongText:'Nocturnidad Variable',Number:'1'}];
 f.months[10].days[18].metrics.nightPayableHours.value=1;
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='nightPayableHours');
 assert.equal(row.status,'diff');assert.deepEqual(row.missingSapDates,['2026-10-19']);assert.equal(row.days[0].date,'2026-10-20');
 doc.valoraciones['2026-10'].push({Date:'2026-10-19',LongText:'Nocturnidad Variable',Number:'0'});
 assert.equal(compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='nightPayableHours').status,'temporal');
});

test("a special-day forecast with unreconciled SAP allocation is not turned into a missing-payment difference",()=>{
 const doc=fixture(),f={year:2026,months:{9:{period:'2026-09',profile:{percent:85.81},days:[]}}},m=f.months[9];
 for(let day=1;day<=30;day++)m.days.push({date:`2026-09-${String(day).padStart(2,'0')}`,schedule:'—',activity:{working:false,ordinary:false,weeklyRest:true,scheduleResolved:true}});
 const eve=m.days[22];eve.schedule='18:46–02:50';
 eve.activity={working:true,ordinary:true,weeklyRest:false,scheduleResolved:true};
 const forecast=calculateEntitlement('special-day',{facts:m,profile:m.profile,period:m.period,history:[m]});
 assert.equal(forecast.labour.value,1);assert.deepEqual(forecast.dates,['2026-09-24']);
 doc.valoraciones['2026-09']=[
  {Date:'2026-09-23',LongText:'P.Festivo Trabajado E',Number:'1'},
  {Date:'2026-09-24',LongText:'Festivos',Number:'1'},
  {Date:'2026-09-25',LongText:'P.Festivo Trabajado E',Number:'1'},
 ];
 const before=JSON.stringify(doc),report=compareSapToComputo(validateSapExport(doc),f);
 assert.equal(report.rows.find(r=>r.id==='special-day'),undefined);
 assert.equal(JSON.stringify(doc),before);
 // Original annotations remain comparable; the safeguard does not hide an
 // explicit zero or assert that another premium paid the special-day unit.
 doc.valoraciones['2026-09'].push({Date:'2026-09-24',LongText:'Plus día Especial',Number:'0'});
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==='special-day');
 assert.equal(row.status,'diff');assert.equal(row.sap,0);assert.equal(row.computed,1);
 assert.equal(row.days[0].sapMissing,undefined);
});


test("DCOM distinguishes a missing concept from explicit zero and unrated dates",()=>{
 const doc=fixture(),f=facts(),[match,missing,zero,unrated]=f.months[10].days;
 for(const day of [match,missing,zero,unrated]){
   day.activity.status="FEST";
   day.activity.calendarBaseStatus="DCOM";
 }
 doc.valoraciones["2026-10"]=[
   {Date:match.date,LongText:"DCOMs",Number:"1"},
   {Date:missing.date,LongText:"Plus Convenio",Number:"1"},
   {Date:zero.date,LongText:"DCOMs",Number:"0"}
 ];
 const row=compareSapToComputo(validateSapExport(doc),f).rows.find(r=>r.id==="dcom");
 assert.deepEqual([row.sap,row.computed,row.difference],[1,2,1]);
 assert.deepEqual(row.missingSapDates,[missing.date]);
 const legacy=JSON.stringify([row.period,row.id,row.status,row.sap,row.computed,[[zero.date,0,1,1]]]);
 assert.equal(isAcceptedReview(row,{fingerprint:legacy}),false);
 assert.equal(isAcceptedReview(row,{fingerprint:comparisonFingerprint(row)}),true);
 assert.deepEqual(row.days,[
   {date:zero.date,sap:0,computed:1,difference:1}
 ]);
});

test("official evaluation date includes its own day and defers later explicit zeroes",()=>{
 const doc=fixture(),f=facts();
 doc.evaluatedThrough="2026-10-01";
 doc.valoraciones["2026-10"]=["2026-10-01","2026-10-02"].map(Date=>({Date,LongText:"DCOMs",Number:"0"}));
 for(const day of f.months[10].days.slice(0,2))day.activity.calendarBaseStatus="DCOM";
 const report=()=>compareSapToComputo(validateSapExport(doc),f);
 assert.deepEqual(report().rows.find(r=>r.id==="dcom").days.map(d=>d.date),["2026-10-01"]);
 assert.deepEqual(report().provisionalDates,["2026-10-02"]);
 doc.evaluatedThrough="2026-10-02";
 assert.equal(report().rows.find(r=>r.id==="dcom").days.length,2);
 doc.evaluatedThrough="2026-02-31";
 assert.throws(()=>validateSapExport(doc));
});
