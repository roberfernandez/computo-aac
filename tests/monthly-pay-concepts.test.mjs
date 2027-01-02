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

test("daily official holiday entitlement is attributed to the originating shift date",()=>{
  const facts=month(2026,9);
  const eve=facts.days[9],holiday=facts.days[10];
  eve.schedule="18:46–26:50";
  eve.activity={...eve.activity,working:true,ordinary:true,weeklyRest:false,scheduleResolved:true,status:"AGCG"};
  holiday.activity={...holiday.activity,working:false,ordinary:false,weeklyRest:true,scheduleResolved:true,status:"FEST"};
  facts.days[19].activity.working=null; // An unrelated unresolved day must not hide this row's result.
  const source=calculateEntitlement("official-holiday",{
    facts,profile:facts.profile,period:facts.period,history:[facts],targetDate:"2026-09-10"
  });
  assert.equal(source.state,"component");
  assert.deepEqual(source.dates,["2026-09-10"]);
  const event=calculateEntitlement("official-holiday",{
    facts,profile:facts.profile,period:facts.period,history:[facts],targetDate:"2026-09-11"
  });
  assert.equal(event.dates.includes("2026-09-11"),false);
});

test("daily Sunday worked-holiday entitlement is shown on the qualifying Sunday",()=>{
  const facts=month(2026,9),sunday=facts.days[12];
  sunday.schedule="18:46–26:50";
  sunday.activity={...sunday.activity,working:true,ordinary:true,weeklyRest:false,scheduleResolved:true,status:"AGCG"};
  const result=calculateEntitlement("worked-holiday-e",{
    facts,profile:facts.profile,period:facts.period,history:[facts],targetDate:"2026-09-13"
  });
  assert.equal(result.state,"component");
  assert.deepEqual(result.dates,["2026-09-13"]);
});

test("daily official holiday calculation includes the next month and next year",()=>{
  const december=month(2026,12),january=month(2027,1);
  const eve=december.days[30],holiday=january.days[0];
  eve.schedule="18:46–26:50";
  eve.activity={...eve.activity,working:true,ordinary:true,weeklyRest:false,scheduleResolved:true,status:"AGCG"};
  holiday.activity={...holiday.activity,working:false,ordinary:false,weeklyRest:true,scheduleResolved:true,status:"FEST"};
  const result=calculateEntitlement("official-holiday",{
    facts:december,profile:december.profile,period:december.period,history:[december,january],targetDate:"2026-12-31"
  });
  assert.equal(result.state,"component");
  assert.deepEqual(result.dates,["2026-12-31"]);
});

test("daily table has fourteen columns, shows zeros, and removes obsolete month confirmation",()=>{
  const page=readFileSync(new URL("../app/page.tsx",import.meta.url),"utf8");
  const monthStart=page.indexOf("function MonthView(");
  const tableStart=page.indexOf('<Table className="min-w-[1650px]">',monthStart);
  const headerEnd=page.indexOf("</TableHeader>",tableStart);
  const header=page.slice(tableStart,headerEnd);
  assert.equal((header.match(/<TableHead/g)||[]).length,14);
  assert.doesNotMatch(header,/Hores ordinàries/);
  for(const label of ["Plus Conveni","Diumenges treballats (Plus Festiu)","Plus Festivo Oficial","P. Festivo Oficial E","P. Festivo Trabajado E","Plus día Especial","Primas en Vacaciones"])
    assert.ok(header.includes(label),label);
  assert.match(page,/function dailyConceptValueLabel\(value:number\|null\|undefined\)/);
  assert.match(page,/value==null\|\|!Number\.isFinite\(value\)\?"—":value\.toLocaleString/);
  assert.match(page,/showMonthlyConcept\(monthPlusFestiu\)/);
  const annual=page.slice(page.indexOf("function AnnualView("),page.indexOf("function AnnualStat("));
  assert.doesNotMatch(annual,/Confirmat|Previst|Checkbox/);
  assert.doesNotMatch(page,/label="Mesos confirmats"|Pendents en començar|id="prior-entitlement"/);
  assert.match(page,/Saldos anteriors/);
});
