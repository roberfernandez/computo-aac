import {calculateEntitlement} from "./payroll-entitlements.js";
/**
 * Comparador experimental SAP ↔ Còmput.
 * No interpreta diferencias como errores empresariales ni altera reglas de cálculo.
 * Archivo exclusivamente local: no hay llamadas de red en este módulo.
 */
const LABELS = Object.freeze([
  {id:"horaNonaHours", sap:["Prima Hora Nona"], title:"Prima Hora Nona", unit:"h", metric:"horaNonaHours"},
  {id:"plusConveniDays", sap:["Plus Convenio"], title:"Plus Convenio", unit:"días", metric:"plusConveniDays"},
  {id:"nightPayableHours", sap:["Nocturnidad Variable"], title:"Nocturnidad variable", unit:"h", metric:"nightPayableHours"},
  {id:"ordinaryHours", sap:["Horas Ordinarias Diurnas","Horas Ordinarias Nocturna"], title:"Horas ordinarias (diurnas + nocturnas)", unit:"h", metric:"ordinaryHours"},
  {id:"dcom", sap:["DCOMs"], title:"Descansos DCOM", unit:"días"},
  {id:"fest", sap:["Festivos"], title:"Descansos FEST", unit:"días"}
]);
const ECONOMIC=[
 {id:'official-holiday',sap:['Plus Festivo Oficial'],title:'Plus Festivo Oficial',unit:'días'},
 {id:'official-holiday-e',sap:['P.Festivo Oficial E'],title:'P.Festivo Oficial E',unit:'días'},
 {id:'worked-holiday-e',sap:['P.Festivo Trabajado E'],title:'P.Festivo Trabajado E',unit:'días'},
 // The event date is known, but its SAP settlement allocation is not yet
 // reconciled. A missing annotation on the event date cannot prove zero units.
 {id:'special-day',sap:['Plus día Especial','Plus Dia Especial'],title:'Plus día Especial',unit:'días',compareMissing:false}
];
const DIRECT = new Set(LABELS.flatMap(x=>x.sap));
const ERROR = message=>{throw new Error(message);};
const obj=x=>x!==null && typeof x==="object" && !Array.isArray(x);
const numeric=x=>{
  if(typeof x!=="string" && typeof x!=="number")return null;
  const raw=String(x).trim();
  if(!raw)return null;
  const n=Number(raw.replace(",","."));
  return Number.isFinite(n)?n:null;
};
const round=x=>Math.round((x+Number.EPSILON)*100)/100;
const isLeap=y=>y%4===0&&(y%100!==0||y%400===0);
const isoMonth=(year,m)=>String(year)+String(m).padStart(2,"0");
export function sapDate(raw) {
  if(typeof raw!=="string")return null;
  const match=/^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(raw);
  if(match){ const ms=Number(match[1]); if(!Number.isFinite(ms))return null; return new Date(ms).toISOString().slice(0,10); }
  return /^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:null;
}
export function validateSapExport(doc) {
  if(!obj(doc)||doc.origen!=="Consultes Bàsiques TMB - SAP")ERROR("No es una exportación reconocida de Consultes Bàsiques.");
  const year=doc.ano;
  if(!Number.isInteger(year)||year<2020||year>2100)ERROR("El año SAP no es válido.");
  if(!obj(doc.anuales)||!obj(doc.valoraciones)||!["actividades","calendario","contingentes","leyenda"].every(k=>Array.isArray(doc.anuales[k])))
    ERROR("Faltan secciones obligatorias de SAP.");
  const date=Date.parse(doc.extraido);
  if(!Number.isFinite(date)||date>Date.now()+300000)ERROR("La fecha de extracción no es válida.");
  const days=new Set();
  for(const row of doc.anuales.calendario){
    if(!obj(row)||!sapDate(row.Date)?.startsWith(String(year)))ERROR("El calendario incluye fechas inválidas o de otro año.");
    days.add(sapDate(row.Date));
  }
  if(days.size!==(isLeap(year)?366:365))ERROR("El calendario anual no está completo; conservaremos la extracción anterior.");
  const normalized={};
  for(let month=1;month<=12;month++){
    const key=isoMonth(year,month), short=String(year)+"-"+String(month).padStart(2,"0");
    const data=doc.valoraciones[key]??doc.valoraciones[short];
    if(!Array.isArray(data))ERROR("Faltan las valoraciones de "+short+".");
    for(const row of data) {
      if(!obj(row)||typeof row.LongText!=="string"||numeric(row.Number)===null||!sapDate(row.Date)?.startsWith(short+"-"))
        ERROR("Hay valoraciones inválidas en "+short+".");
    }
    normalized[short]=data;
  }
  return {...doc,valoraciones:normalized};
}
export function compareSapToComputo(doc, facts){
  const year=doc.ano;
  if(!obj(facts)||Number(facts.year)!==year||!obj(facts.months))return {ready:false,reason:"No hay hechos de Còmput sincronizados para "+year+".",rows:[],unmapped:[]};
  const rows=[],unmapped=[],unrated=[], summary={match:0,diff:0,pending:0,temporal:0};
  // This is the latest dated annotation, never a SAP calculation/closing timestamp.
  const latestByConcept=new Map();
  for(const entry of Object.values(doc.valoraciones).flat()){
    const date=sapDate(entry.Date);
    if(date&&(!latestByConcept.has(entry.LongText)||date>latestByConcept.get(entry.LongText)))
      latestByConcept.set(entry.LongText,date);
  }
  const coverage=[...latestByConcept].map(([concept,lastDate])=>({concept,lastDate}))
    .sort((a,b)=>a.concept.localeCompare(b.concept));
  const mappedEconomic=new Set(),history=Object.values(facts.months);
  const allCategories=new Set(Object.values(doc.valoraciones).flat().map(r=>r.LongText));
  for(let month=1;month<=12;month++){
    const period=String(year)+"-"+String(month).padStart(2,"0");
    const sapRows=doc.valoraciones[period]||[];
    // Another concept, another date, the annual calendar and the extraction
    // timestamp cannot establish that an absent valuation is zero.
    if(!sapRows.length)continue;
    for(const r of sapRows)allCategories.add(r.LongText);
    const monthFacts=facts.months[String(month)]||facts.months[period]||facts.months[isoMonth(year,month)];
    const ownDays=Array.isArray(monthFacts?.days)?monthFacts.days:null;
    const expectedDays=new Date(year,month,0).getDate();
    for(const cfg of [...LABELS,...ECONOMIC]){
      const official=sapRows.filter(r=>cfg.sap.includes(r.LongText));
      const dayMap=new Map();
      const ordinaryLabels=new Map();
      for(const r of official){
        const date=sapDate(r.Date);
        dayMap.set(date,round((dayMap.get(date)||0)+numeric(r.Number)));
        if(cfg.id==="ordinaryHours"){
          if(!ordinaryLabels.has(date))ordinaryLabels.set(date,new Map());
          const parts=ordinaryLabels.get(date);
          parts.set(r.LongText,round((parts.get(r.LongText)||0)+numeric(r.Number)));
        }
      }
      let ownTotal=null,ownMap=new Map(),possible=true,economicReason="";
      const economic=ECONOMIC.some(c=>c.id===cfg.id);
      if(economic){
        const result=calculateEntitlement(cfg.id,{facts:monthFacts,profile:monthFacts?.profile||facts.profile,period,history});
        if(result.expected!==null&&result.labour?.state==="complete"){ownTotal=result.labour.value;ownMap=new Map((result.dates||[]).map(date=>[date,1]));for(const name of cfg.sap)mappedEconomic.add(name);}
        else if(
          cfg.id==="official-holiday-e"&&ownDays?.length===expectedDays&&
          ownDays.every(d=>obj(d)&&typeof d.date==="string"&&d.date.startsWith(period)&&obj(d.activity)&&
            typeof d.activity.working==="boolean"&&typeof d.activity.scheduleResolved==="boolean"&&
            d.activity.officialHolidayMode!=="E")
        ){
          // La modalitat E només existeix quan Còmput la té confirmada.
          // Absència d'E en un mes complet = 0 unitats, no "pendent".
          // Si SAP en registra alguna, la comparació mostrarà una diferència real.
          ownTotal=0;
          for(const name of cfg.sap)mappedEconomic.add(name);
        }else {possible=false;economicReason=result.message||"Condicions retributives pendents";}
      }
      if(!economic && ownDays) {
        for(const d of ownDays){
          if(!obj(d)||!sapDate(d.date)?.startsWith(period+"-"))continue;
          let value=null;
          if(cfg.metric){
            const metric=cfg.id==="ordinaryHours"?(d.metrics?.ordinarySapHours||d.metrics?.ordinaryHours):d.metrics?.[cfg.metric];
            if(metric?.state==="known"&&metric.source!=="sap-explicit"&&numeric(metric.value)!==null)value=numeric(metric.value);
          }else if(cfg.id==="dcom"&&d.activity?.scheduleResolved!==false){
            const base=d.activity?.calendarBaseStatus||d.activity?.status;
            if(["DCOM","FEST","AGCG"].includes(base))value=base==="DCOM"?1:0;
          }else if(cfg.id==="fest"&&typeof d.activity?.weeklyRest==="boolean")value=d.activity.weeklyRest?1:0;
          if(value!==null)ownMap.set(d.date,round(value));
        }
      }
      // Missing annotations are not SAP zeroes. Keep forecasted nonzero
      // quantities available separately, without creating discrepancies.
      const missingDates=[...ownMap].filter(([date,value])=>value!==0&&!dayMap.has(date))
        .map(([date])=>date).sort();
      if(missingDates.length)unrated.push({period,id:cfg.id,concept:cfg.title,dates:missingDates});
      if(!dayMap.size)continue;
      const pendingDates=new Set(),sapImportedDates=new Set();
      const days=[];
      const scheduledLateFinishes=[];
      let comparedDates=0, sapSum=0, computedSum=0;
      for(const [date,sap] of dayMap){
        let computed=economic?(possible&&ownTotal!==null?ownMap.get(date)??0:null):ownMap.get(date);
        const labels=ordinaryLabels.get(date);
        const metrics=labels&&ownDays?.find(d=>d?.date===date)?.metrics;
        const importedMetric=cfg.metric&&ownDays?.find(d=>d?.date===date)?.metrics?.[cfg.metric];
        if(importedMetric?.source==="sap-explicit"||
          (cfg.id==="ordinaryHours"&&["ordinarySapHours","ordinarySapDayHours","ordinarySapNightHours"].some(key=>metrics?.[key]?.source==="sap-explicit"))){
          // The value is available for use, but is not an independent check of SAP.
          sapImportedDates.add(date);pendingDates.add(date);continue;
        }
        if(computed==null){pendingDates.add(date);continue;}
        if(labels&&labels.size<cfg.sap.length){
          // A single ordinary-hours component is not a full daily total.
          // Compare only the recorded component if its counterpart is known.
          pendingDates.add(date);
          const label=[...labels.keys()][0];
          const component=label===cfg.sap[0]?"Day":"Night";
          const metric=metrics?.[`ordinarySap${component}Hours`];
          if(metric?.state!=="known"||numeric(metric.value)===null)continue;
          computed=round(numeric(metric.value));
          const scheduled=metrics?.[`scheduledOrdinarySap${component}Hours`];
          if(Math.abs(sap-computed)>0.011&&scheduled?.state==="known"&&numeric(scheduled.value)===sap){
            computed=sap;
            scheduledLateFinishes.push(date);
          }
        }else if(labels&&Math.abs(sap-computed)>0.011&&cfg.sap.every(label=>{
          const scheduled=metrics?.[label===cfg.sap[0]?"scheduledOrdinarySapDayHours":"scheduledOrdinarySapNightHours"];
          return scheduled?.state==="known"&&numeric(scheduled.value)===(labels.get(label)??0);
        })){
          // SAP can retain the scheduled ordinary hours for a late finish.
          // Both scheduled components must agree, including absent zero parts.
          computed=sap;
          scheduledLateFinishes.push(date);
        }
        comparedDates++;
        sapSum+=sap;
        computedSum+=computed;
        if(Math.abs(sap-computed)>0.011)days.push({date,sap,computed,difference:round(computed-sap)});
      }
      days.sort((a,b)=>a.date.localeCompare(b.date));
      const sapTotal=comparedDates?round(sapSum):null;
      ownTotal=comparedDates?round(computedSum):null;
      let status=days.length?"diff":comparedDates&&!pendingDates.size?"match":"pending";
      let note=cfg.note||'';
      if(cfg.id==='ordinaryHours'&&ownDays?.some(d=>d.metrics?.ordinarySapHours))note='Comparació amb arrodoniment separat d’hores ordinàries diürnes i nocturnes. Els minuts reals i els saldos es conserven. Les jornades recuperades per a l’any anterior i les prolongacions abonades a part no es confonen amb hores ordinàries del període actual.';
      if(status==='diff'&&!pendingDates.size&&['nightPayableHours','ordinaryHours'].includes(cfg.id)){
        const residual=new Map(days.map(d=>[d.date,d.difference]));let shifted=false;
        for(const d of days){const next=new Date(Date.parse(d.date+'T00:00:00Z')+86400000).toISOString().slice(0,10),a=residual.get(d.date)||0,b=residual.get(next)||0;if(a*b<0){const amount=Math.min(Math.abs(a),Math.abs(b));residual.set(d.date,round(a-Math.sign(a)*amount));residual.set(next,round(b-Math.sign(b)*amount));shifted=true;}}
        if(shifted&&[...residual.values()].every(v=>Math.abs(v)<=0.011)){status='temporal';note+=' Mateixes unitats totals, amb imputació en dates civils consecutives. No acredita cap import pendent de pagament.';}
        else status='diff';
      }
      if(cfg.id==='nightPayableHours'&&ownDays?.some(d=>d.activity?.paidExtensionMinutes))note+=' La prolongació ja consta abonada; una diferència de nocturnitat exigeix conciliar les unitats de SAP per data, sense crear cap reclamació per les dues compensacions ja pagades.';
      if(cfg.id==='horaNonaHours')note='Criteri I-53 confirmat: tram entre la vuitena i la novena hora en divendres, dissabtes, diumenges o festius oficials. Una vigília o un Non Stop entre setmana no hi dona dret per si sol.';
      if(comparedDates)note+=` Contrast de les dates amb dades comparables de SAP (${comparedDates}).`;
      if(cfg.id==="ordinaryHours"&&[...ordinaryLabels.values()].some(parts=>parts.size<cfg.sap.length))
        note+=' Quan falta una de les parts diürna o nocturna, només es contrasta la part anotada amb la mateixa part de Còmput.';
      if(scheduledLateFinishes.length)note+=` SAP manté les hores ordinàries del torn previst en aquestes sortides amb retard: ${scheduledLateFinishes.sort().join(", ")}.`;
      if(sapImportedDates.size)note+=` Valoracions incorporades de SAP, no contrast independent (${sapImportedDates.size} dates).`;
      const pendingReason=pendingDates.size?"Hi ha dates sense dades comparables per a aquest concepte.":"";
      summary[status]++;
      rows.push({period,id:cfg.id,concept:cfg.title,unit:cfg.unit,sap:sapTotal,computed:ownTotal,difference:ownTotal===null?null:round(ownTotal-sapTotal),status,days,note,pendingDays:pendingDates.size,pendingDates:[...pendingDates].sort(),...(sapImportedDates.size?{sapImportedDates:[...sapImportedDates].sort()}:{}),reason:pendingReason||(status!=="pending"?"":economicReason||(!official.length?"SAP sin valoraciones":!ownDays?"Còmput no disponible":"Hay cálculos pendientes o datos incompletos"))});
    }
  }
  for(const category of [...allCategories].filter(c=>!DIRECT.has(c)&&!mappedEconomic.has(c)).sort()) {
    const perMonth=Object.entries(doc.valoraciones).map(([period,entries])=>({period,value:round(entries.filter(r=>r.LongText===category).reduce((a,r)=>a+numeric(r.Number),0))})).filter(x=>x.value!==0);
    unmapped.push({category,perMonth,classification:"non-equivalent",reason:"No hi ha equivalència confirmada amb les magnituds de Còmput; no es presenta com a discrepància."});
  }
  return {ready:true,rows,unmapped,summary,coverage,unrated};
}
export function sapChangeCount(before,after){
  if(!before)return 0;
  const rows=x=>Object.values(x.valoraciones||{}).flat().map(r=>[sapDate(r.Date),r.Wagetype,r.LongText,r.Number].join("|")).sort();
  const a=rows(before),b=rows(after);
  let i=0,j=0,count=0;
  while(i<a.length||j<b.length){
    if(i===a.length){count+=b.length-j;break;}
    if(j===b.length){count+=a.length-i;break;}
    if(a[i]===b[j]){i++;j++;continue;}
    if(a[i]<b[j]){count++;i++;}else{count++;j++;}
  }
  return count;
}

