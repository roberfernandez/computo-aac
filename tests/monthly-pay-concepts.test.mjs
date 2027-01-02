import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {calculateEntitlement} from "../lib/payroll-entitlements.js";

function month(year,month){
  const period=year+"-"+String(month).padStart(2,"0");
  return {period,profile:{percent:85.81},days:Array.from({length:new Date(Date.UTC(year,month,0)).getUTCDate()},(_,i)=>({
    date:period+"-"+String(i+1).padStart(2,"0"),
    schedule:"—",
    activity:{working:false,ordinary:false,weeklyRest:false,scheduleResolved:true,officialHolidayMode:null,status:"DCOM"}
  }))};
}

test("all twelve completed months without a confirmed E are zero, not pending",()=>{
  for(let m=1;m<=12;m++){
    const facts=month(2026,m);
    const result=calculateEntitlement("official-holiday-e",{facts,profile:facts.profile,period:facts.period,history:[facts]});
    assert.equal(result.state,"component",facts.period);
    assert.equal(result.expected,0,facts.period);
    assert.equal(result.labour.value,0,facts.period);
    assert.equal(result.labour.state,"complete",facts.period);
  }
});

test("confirmed Festivo Oficial E in September is still counted and shown",()=>{
  const facts=month(2026,9),day=facts.days[10];
  day.schedule="08:00–14:00";
  day.activity={...day.activity,working:true,ordinary:true,officialHolidayMode:"E",status:"AGCG"};
  const result=calculateEntitlement("official-holiday-e",{facts,profile:facts.profile,period:facts.period,history:[facts]});
  assert.equal(result.state,"component");
  assert.equal(result.labour.value,1);
  assert.equal(result.expected,90);
  assert.deepEqual(result.dates,["2026-09-11"]);
});

test("months with incomplete or unresolved calendar remain pending, not false zero",()=>{
  const incomplete=month(2026,8);incomplete.days.pop();
  const a=calculateEntitlement("official-holiday-e",{facts:incomplete,profile:incomplete.profile,period:incomplete.period,history:[incomplete]});
  assert.equal(a.state,"pending");
  assert.equal(a.labour,null);
  const unknown=month(2026,8);unknown.days[0].activity.working=null;
  const b=calculateEntitlement("official-holiday-e",{facts:unknown,profile:unknown.profile,period:unknown.period,history:[unknown]});
  assert.equal(b.state,"pending");
});

test("monthly pay tiles render after the calendar and omit zero or unknown concepts",()=>{
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
  const monthStart=page.indexOf("function MonthView(");
  assert.ok(monthStart>0);
  const calendar=page.indexOf('        <TabsContent value="calendar">',monthStart);
  const grid=page.indexOf('          <div className="calendar-grid">',calendar);
  const cards=page.indexOf('          <section className="mt-5 border-t border-white/10 pt-4" aria-label="Resum retributiu del mes">',grid);
  const selection=page.indexOf('          {multiSelectActive && (',grid);
  assert.ok(calendar>monthStart && grid>calendar && cards>grid && selection>cards);
  assert.ok(!page.slice(monthStart,calendar).includes('className="month-kpis"'));
  assert.match(page,/payrollConcepts\.filter\(item => item\.value !== null && Number\.isFinite\(item\.value\) && item\.value !== 0\)/);
  assert.match(page,/showMonthlyConcept\(monthOrdinaryHours\) && <div className="month-kpi"/);
  assert.match(page,/showMonthlyConcept\(monthPlusConvenio\) && <div className="month-kpi payroll"/);
  assert.match(page,/className="month-kpis month-kpis-below"/);
  assert.match(page,/Unitats estimades segons les condicions/);
});



test('2027 projected festive rates preserve units and historical 2026 rates',async()=>{
 const {officialHolidayRate,calculateEntitlement}=await import('../lib/payroll-entitlements.js');
 assert.equal(officialHolidayRate(2026,100,'E'),90);
 assert.equal(officialHolidayRate(2027,100,'E'),94.05);
 assert.equal(officialHolidayRate(2027,85.81),80.70);
 assert.equal(officialHolidayRate(2028,100),null);
 const facts=month(2027,9),day=facts.days[10];
 day.activity={...day.activity,working:true,ordinary:true,weeklyRest:false,scheduleResolved:true,officialHolidayMode:'E'};
 day.schedule='10:00–16:00';
 const r=calculateEntitlement('official-holiday-e',{facts,profile:{percent:85.81},period:facts.period});
 assert.equal(r.labour.value,1);assert.equal(r.expected,94.05);assert.match(r.message,/4,5 %/);
});


import {vacationQuotaEvidence,vacationYearSummary,previousCreditWindow,previousBalanceSummary} from "../lib/vacation-balances.js";
const vacationPlan=year=>Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,{days:Array.from({length:new Date(Date.UTC(year,i+1,0)).getUTCDate()},(_,j)=>({day:j+1,status:"AGCG",baseStatus:"AGCG"}))}]));
const priorLeave=(d)=>Object.assign(d,{status:"VAC_ANTERIOR",priorOrigin:"VACACIONES"});
const quotaDoc=(year,extraido,rows)=>({ano:year,extraido,anuales:{contingentes:rows,calendario:[],actividades:[]}});
const quota=(year,entitlement,assigned,remaining)=>({Quotatext:"Vacaciones ("+year+")",Entitle:String(entitlement),Deduct:String(assigned),Rest:String(remaining)});
test("vacation quota matches origin, not extraction year or first row; no unidentified quota",()=>{
 const doc=quotaDoc(2026,"2026-12-31T12:00:00Z",[quota(2025,22,22,0),quota(2026,23,22,1),quota(2027,22,0,22)]);
 const result=vacationQuotaEvidence([doc],2026);
 assert.equal(result.remaining,1);assert.equal(result.entitlement,23);assert.equal(result.assigned,22);
 assert.equal(vacationQuotaEvidence([quotaDoc(2026,doc.extraido,[{...quota(2026,23,22,1),Quotatext:"Vacaciones"}])],2026),null);
 assert.equal(vacationQuotaEvidence([quotaDoc(2026,doc.extraido,[quota(2026,23,22,1),quota(2026,23,21,2)])],2026),null);
});
test("vacation balance respects SAP discrepancy and consumes only valid previous vacation days",()=>{
 const origin=vacationPlan(2026),next=vacationPlan(2027);
 for(let i=0;i<21;i++)origin[7].days[i].status="VACACIONES";
 const q=vacationQuotaEvidence([quotaDoc(2026,"2026-12-31T12:00:00Z",[quota(2026,23,22,1)])],2026);
 assert.equal(vacationYearSummary(2026,origin,next,q,"2027-01-02").remaining,1);
 priorLeave(next[1].days[2]);next[1].days[2].priorOrigin="RJ";
 priorLeave(next[2].days[0]);next[2].days[0].baseStatus="FEST";
 priorLeave(next[4].days[0]);
 assert.equal(vacationYearSummary(2026,origin,next,q,"2027-01-02").remaining,1);
 priorLeave(next[3].days[30]);
 const resolved=vacationYearSummary(2026,origin,next,q,"2027-03-31");
 assert.equal(resolved.remaining,0);assert.equal(resolved.usedFollowing,1);assert.equal(resolved.late,1);
 next[3].days[30].status="AGCG";
 assert.equal(vacationYearSummary(2026,origin,next,q,"2027-03-31").available,1);
 const expired=vacationYearSummary(2026,origin,next,q,"2027-04-01");
 assert.equal(expired.available,0);assert.equal(expired.remaining,1);
});
test("SAP-recorded previous vacation is not subtracted twice; absent source is not zero",()=>{
 const origin=vacationPlan(2026),next=vacationPlan(2027);
 priorLeave(next[1].days[9]);
 const doc=quotaDoc(2027,"2027-01-15T12:00:00Z",[quota(2026,23,23,0)]);
 doc.anuales.calendario=[{Date:"2027-01-10",Phtd:"AGCG"}];
 doc.anuales.actividades=[{Campo1:"10.01.2027",Campo4:"Vacación Period. ante."}];
 const q=vacationQuotaEvidence([doc],2026);
 assert.deepEqual(q.priorDates,["2027-01-10"]);
 assert.equal(vacationYearSummary(2026,origin,next,q,"2027-01-15").remaining,0);
 assert.equal(vacationYearSummary(2026,{},next,null,"2027-01-15").available,null);
});
test("previous-year balance preserves positive and negative signs and expires after April 30",()=>{
 const plan=vacationPlan(2027);
 plan[4].days[29].status="COMPUTO_POSITIVO_ANTERIOR";
 plan[5].days[0].status="COMPUTO_POSITIVO_ANTERIOR";
 priorLeave(plan[3].days[0]);
 const result=previousCreditWindow(plan,2027,()=>-364);
 assert.deepEqual(result,{credit:-364,late:1,pending:false});
 assert.equal(previousBalanceSummary(14,result,2027,"2027-04-30").available,7.93);
 assert.equal(previousBalanceSummary(2,result,2027,"2027-04-30").available,-4.07);
 assert.equal(previousBalanceSummary(2,result,2027,"2027-04-30").remaining,-4.07);
 assert.equal(previousBalanceSummary(2,result,2027,"2027-05-01").available,0);
 assert.equal(previousBalanceSummary(2,result,2027,"2027-05-01").remaining,-4.07);
 assert.equal(previousBalanceSummary(NaN,result,2027,"2027-01-01").available,null);
});
test("daily table retains its seven columns and adds seven always-present payroll cells",()=>{
 const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
 const table=page.slice(page.indexOf('<TabsContent value="table"'),page.indexOf('<TabsContent value="weeks"'));
 assert.equal((table.match(/<TableHead(?:\s|>)/g)||[]).length,8); // seven original heads and one mapped head
 assert.match(table,/DAILY_PAY_COLUMNS\.map\(\(\[id, label\]\)/);
 assert.match(table,/value === null \? "Pendent" : value/);
 assert.match(page,/showMonthlyConcept\(monthPlusFestiu\)/);
 assert.doesNotMatch(page,/<Stat label="Mesos confirmats"/);
 assert.doesNotMatch(page,/id="prior-entitlement"/);
});
