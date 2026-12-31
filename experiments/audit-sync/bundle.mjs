// Laboratory only. No default endpoint or per-key write path.
import {merge,validDate} from './merge.mjs';

function check(value) {
  if (!value) throw new Error('Invalid calendar bundle');
}
function normalize(year,{plan,periods}) {
  check(plan && typeof plan==='object' && !Array.isArray(plan) && Array.isArray(periods));
  const result={months:{},days:{},periods:Object.create(null)};
  for (const [m,{days,...metadata}] of Object.entries(plan)) {
    check(/^([1-9]|1[012])$/.test(m) && Array.isArray(days));
    result.months[m]=metadata;
    for (const day of days) {
      const date=[year,m.padStart(2,'0'),String(day.day).padStart(2,'0')].join('-');
      check(Number.isInteger(day.day) && validDate(date) && !result.days[date]);
      result.days[date]=day;
    }
  }
  for (const p of periods) {
    check(typeof p.id==='string' && p.id && !result.periods[p.id] &&
      ['VACACIONES','MINI','RJ','PATERNIDAD','VAC_ANTERIOR'].includes(p.kind));
    result.periods[p.id]=p;
  }
  return result;
}

export function prepare(year,base,local,remote,decisions={}) {
  check(Number.isInteger(year) && year>=2000 && year<=2100);
  const merged=merge(...[base,local,remote].map(x=>normalize(year,x)),decisions);
  if (merged.conflicts) return merged;
  const plan={};
  for (const [m,metadata] of Object.entries(merged.months)) plan[m]={...metadata,days:[]};
  const linked=new Set(), laudos=new Set();
  for (const date of Object.keys(merged.days).sort()) {
    const month=plan[Number(date.slice(5,7))], day=merged.days[date];
    if (!month) return {conflicts:[{field:'months',id:date,reason:'deleted'}]};
    if (day.periodId) {
      linked.add(day.periodId);
      if (day.status==='LAUDO') {
        if (laudos.has(day.periodId)) return {conflicts:[{field:'days',id:date,reason:'duplicate-laudo'}]};
        laudos.add(day.periodId);
      }
    }
    month.days.push(day);
  }
  const periods=Object.values(merged.periods);
  const conflicts=periods.filter(p=>!linked.has(p.id)).map(p=>({field:'periods',id:p.id,reason:'unlinked'}));
  return conflicts.length ? {conflicts} : {plan,periods};
}

// One atomic local record per authenticated owner and year. Only a trusted
// initial pull can seed base. Never infer absence from a missing local key.
export async function publish({storage,owner,year,read,commit,activeOwner}) {
  check(typeof owner==='string' && owner && activeOwner()===owner);
  const key='audit-bundle:'+encodeURIComponent(owner)+':'+year;
  const before=storage.getItem(key);
  if (!before) return {state:'missing-base'};
  const {base,local,pending}=JSON.parse(before);
  if (!pending) return {state:'idle'};
  const remote=await read(year);
  check(remote.owner===owner && remote.year===year);
  for (const name of ['plan','periods']) {
    const stamp=remote.stamps[name];
    check(stamp===null || (typeof stamp==='string' && Number.isFinite(Date.parse(stamp))));
    if (stamp===null) check(Object.keys(remote[name]).length===0 && Object.keys(base[name]).length===0);
  }
  const next=prepare(year,base,local,remote);
  if (next.conflicts) return {state:'conflict',conflicts:next.conflicts};
  const changed=raw=>activeOwner()!==owner || storage.getItem(key)!==raw;
  if (changed(before)) return {state:'changed'};
  // Preserve the exact proposal across lost responses and post-commit quota failures.
  const staged=JSON.stringify({base,local,pending:true,proposal:next});
  storage.setItem(key,staged);
  const stamps=await commit({p_year:year,p_expected:remote.stamps,p_plan:next.plan,p_periods:next.periods});
  if (changed(staged)) return {state:'changed'};
  for (const name of ['plan','periods'])
    check(typeof stamps?.[name]==='string' && Number.isFinite(Date.parse(stamps[name])) && stamps[name]!==remote.stamps[name]);
  storage.setItem(key,JSON.stringify({base:next,local:next,pending:false}));
  return {state:'saved'};
}
