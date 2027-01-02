// Read-only vacation balances. Calendar dates and SAP contingents remain separate.
const dateKey=(y,m,d)=>`${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
const monthDays=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
const workBase=d=>!["DCOM","FEST"].includes(d.calendarOriginalStatus||d.baseStatus);
const priorVacation=d=>d.status==="VAC_ANTERIOR"&&d.priorOrigin==="VACACIONES"&&workBase(d);
const currentVacation=d=>d.status==="VACACIONES"&&workBase(d);
const uncertain=d=>["REVISAR","VACACIONES_PENDIENTES"].includes(d.status)||(d.status==="VAC_ANTERIOR"&&!d.priorOrigin);
function entries(plan,year,maxMonth=12){
 return Array.from({length:maxMonth},(_,i)=>i+1).flatMap(m=>(plan?.[m]?.days||[]).map(d=>({d,date:dateKey(year,m,d.day)})));
}
function complete(plan,year,maxMonth=12){
 return Array.from({length:maxMonth},(_,i)=>i+1).every(m=>{
  const days=plan?.[m]?.days;
  return Array.isArray(days)&&days.length===monthDays(year,m)&&new Set(days.map(d=>d.day)).size===days.length&&days.every(d=>Number.isInteger(d.day)&&d.day>=1&&d.day<=days.length&&!uncertain(d));
 });
}
function sapDate(value){
 const match=/^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(String(value??""));
 if(match){const n=Number(match[1]);if(Number.isFinite(n))return new Date(n).toISOString().slice(0,10);}
 return /^\d{4}-\d{2}-\d{2}$/.test(String(value??""))?String(value):"";
}
function activityDate(value){
 const m=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(value??""));
 return m?`${m[3]}-${m[2]}-${m[1]}`:"";
}
function quantity(v){return v==null||String(v).trim()===""?NaN:Number(String(v).trim().replace(",","."));}
function datesInSap(doc,label){
 const calendar=new Map((doc.anuales?.calendario||[]).map(row=>[sapDate(row.Date),row.Phtd]));
 return [...new Set((doc.anuales?.actividades||[]).filter(row=>row.Campo4===label).map(row=>activityDate(row.Campo1)).filter(date=>date&&calendar.get(date)==="AGCG"))].sort();
}
// ContingentesSet is not filtered by exercise: never use the first vacation
// row without evidence of its origin. Reduced legacy snapshots without origin
// are intentionally not treated as an authoritative quota.
export function vacationQuotaEvidence(records,origin){
 const matches=[];
 for(const record of records){
  const doc=record?.doc??record;
  if(!doc?.anuales||!Number.isFinite(Date.parse(doc.extraido)))continue;
  const rows=(doc.anuales.contingentes||[]).filter(row=>{
   const label=String(row.Quotatext??"");
   if(!/^vacaciones\b/i.test(label))return false;
   const years=[...label.matchAll(/\b(20\d{2})\b/g)].map(m=>Number(m[1]));
   if(years.length)return years.length===1&&years[0]===origin;
   return /^vacaciones\s*$/i.test(label)&&sapDate(row.Deductbegin).slice(0,4)===String(origin);
  });
  if(rows.length!==1)continue;
  const row=rows[0],entitlement=quantity(row.Entitle),assigned=quantity(row.Deduct),remaining=quantity(row.Rest);
  if(![entitlement,assigned,remaining].every(n=>Number.isFinite(n)&&n>=0)||remaining>entitlement)continue;
  const asOf=new Date(doc.extraido).toISOString().slice(0,10);
  matches.push({year:origin,entitlement,assigned,remaining,asOf,stamp:Date.parse(doc.extraido),
   currentDates:doc.ano===origin?datesInSap(doc,"Vacaciones"):null,
   priorDates:doc.ano===origin+1?datesInSap(doc,"Vacación Period. ante.").filter(d=>d<=dateKey(origin+1,3,31)):null});
 }
 matches.sort((a,b)=>b.stamp-a.stamp||Number(b.priorDates!==null)-Number(a.priorDates!==null));
 return matches[0]??null;
}
export function vacationYearSummary(origin,plan,following,evidence,today){
 const current=entries(plan,origin).filter(({d})=>currentVacation(d));
 const next=entries(following,origin+1);
 const valid=next.filter(({d,date})=>priorVacation(d)&&date<=dateKey(origin+1,3,31));
 const late=next.filter(({d,date})=>priorVacation(d)&&date>dateKey(origin+1,3,31)).length;
 const known=complete(plan,origin),nextKnown=complete(following,origin+1,3);
 const cutoff=dateKey(origin+1,3,31),expired=today>cutoff;
 let remaining=null,ambiguous=false;
 const entitlement=evidence?.entitlement??22;
 if(evidence?.year===origin){
  // The quota is an observed SAP balance, not entitlement minus inferred
  // calendar days. Never subtract SAP-recorded allocations twice.
  let extra=0;
  for(const entry of current){
   if(evidence.currentDates?.includes(entry.date))continue;
   if(entry.d.manualEdited&&evidence.currentDates!==null)extra++;
   else if(entry.date>evidence.asOf&&entry.d.manualEdited)extra++;
  }
  for(const entry of valid){
   if(evidence.priorDates?.includes(entry.date))continue;
   if(evidence.priorDates!==null||entry.date>evidence.asOf||evidence.asOf<dateKey(origin+1,1,1))extra++;
   else ambiguous=true;
  }
  remaining=Math.max(0,evidence.remaining-extra);
 }else if(known){
  remaining=Math.max(0,entitlement-current.length-valid.length);
 }
 return {entitlement,assigned:current.length,usedFollowing:valid.length,late,remaining,available:remaining===null?null:expired?0:remaining,expired,ambiguous,known,nextKnown,source:evidence?.year===origin?"SAP":"calendar",sapAssigned:evidence?.year===origin?evidence.assigned:null,sapRemaining:evidence?.year===origin?evidence.remaining:null,asOf:evidence?.year===origin?evidence.asOf:null};
}
// Only the preceding exercise is relevant, and the deadline is inclusive.
export function previousCreditWindow(plan,year,calc){
 let credit=0,late=0,pending=false;
 for(const {d,date} of entries(plan,year)){
  const prior=d.status==="COMPUTO_ANTERIOR"||d.status==="COMPUTO_POSITIVO_ANTERIOR"||(d.status==="VAC_ANTERIOR"&&d.priorOrigin==="COMPUTO")||(d.special==="MODIFICACION"&&d.modificationAccount==="ANTERIOR");
  if(!prior)continue;
  if(date>dateKey(year,4,30)){late++;continue;}
  const value=calc(d,Number(date.slice(5,7)));
  if(!Number.isFinite(value))pending=true;else credit+=value;
 }
 return {credit,late,pending};
}
export function previousBalanceSummary(base,window,year,today){
 const expired=today>dateKey(year,4,30);
 // Keep the sign: a previous-year balance can be positive or negative.
 const remaining=Number.isFinite(base)&&!window.pending?Math.round((base+window.credit/60)*100)/100:null;
 return {remaining,available:remaining===null?null:expired?0:remaining,expired,late:window.late};
}
