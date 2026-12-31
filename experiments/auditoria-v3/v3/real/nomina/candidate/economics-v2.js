// V2 boundary: labour facts come from Cómputo, never from payroll PDFs.
export const units = Object.freeze({ordinaryHours:'h',nightPayableMinutes:'min',nightPayableHours:'h',horaNonaHours:'h',workedHolidayDays:'day',specialRetributiveDays:'day',plusFestiuDays:'day',plusConveniDays:'day'});
const finite = x => typeof x === 'number' && Number.isFinite(x);
const periodOK = x => typeof x === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
const dateOK = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x+'T12:00:00Z').toISOString().slice(0,10) === x;
const label = x => typeof x === 'string' ? x.slice(0,160) : null;
export function profileFromComputo(raw) {
  // Effective percentage is resolved only by Cómputo.
  const p = raw?.percent;
  const n = p === null || p === undefined || p === '' ? null : Number(p);
  return {percent:finite(n)&&n>0&&n<=100?n:null,turn:label(raw?.turn),subturn:label(raw?.subturn),summerPercentage:finite(raw?.summerPercentage)?raw.summerPercentage:null};
}
export function parseComputoFacts(raw) {
  const x=typeof raw==='string'?JSON.parse(raw):raw;
  if(x?.schema!=='computo-economic-facts-v1'||x?.producer!=='computo-aac'||!periodOK(x.period)||!Array.isArray(x.days)||x.days.length>31||x.version!=='1')throw Error('Hechos de Cómputo incompatibles');
  const dates=new Set();
  const days=x.days.map(d=>{
    if(!dateOK(d.date)||!d.date.startsWith(x.period+'-')||dates.has(d.date))throw Error('Fecha inválida o duplicada');
    dates.add(d.date);
    const metrics={};
    for(const [key,unit] of Object.entries(units)){
      const m=d.metrics?.[key];
      if(m?.state==='known'){
        if(m.unit!==unit||!finite(m.value)||m.value<0)throw Error('Unidad o valor incompatible');
        metrics[key]={state:'known',value:m.value,unit};
      }else metrics[key]={state:'pending',value:null,unit,reason:label(m?.reason)||'Resultado no disponible en Cómputo'};
    }
    const a=d.activity;
    const activity=a?.version===1?{version:1,status:label(a.status),priorOrigin:label(a.priorOrigin),working:typeof a.working==='boolean'?a.working:null,ordinary:typeof a.ordinary==='boolean'?a.ordinary:null,weeklyRest:typeof a.weeklyRest==='boolean'?a.weeklyRest:null,scheduleResolved:a.scheduleResolved===true,vacation:typeof a.vacation==='boolean'?a.vacation:null}:null;
    if(activity){activity.calendarWorkingDay=typeof a.calendarWorkingDay==='boolean'?a.calendarWorkingDay:null;activity.calendarBaseStatus=['AGCG','DCOM','FEST','REVISAR'].includes(a.calendarBaseStatus)?a.calendarBaseStatus:null;activity.officialHolidayMode=['PROPORTIONAL','E'].includes(a.officialHolidayMode)?a.officialHolidayMode:null;activity.permissionKind=a.permissionKind==='FAMILY_MEDICAL_FULL_DAY'?a.permissionKind:null;}
    if(activity&&['HUELGA_LEGAL','HUELGA_PARCIAL'].includes(activity.status)&&a.strike?.version===1){
      const minutes=a.strike.minutes;
      activity.strike={version:1,minutes:Number.isInteger(minutes)&&minutes>=0&&minutes<=1440?minutes:null,schedule:label(a.strike.schedule)};
    }
    return {date:d.date,activity,schedule:label(d.schedule),profile:profileFromComputo(d.profile||x.profile),metrics};
  });
  return {schema:x.schema,producer:x.producer,version:label(x.version),period:x.period,nightHoursMethod:x.nightHoursMethod==='daily-rounded-2'?x.nightHoursMethod:null,profile:profileFromComputo(x.profile),days};
}
