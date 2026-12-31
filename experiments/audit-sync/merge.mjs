// Inputs are parsed JSON. Ignore property ordering, retain array order.
function equal(a,b) {
  if (a===b) return true;
  if (!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b)) return false;
  return Object.keys(a).length===Object.keys(b).length &&
    Object.keys(a).every(k=>Object.hasOwn(b,k) && equal(a[k],b[k]));
}

export function validDate(s) {
  if (typeof s!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const time=Date.parse(s);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0,10)===s;
}

function matches(p,d) {
  if (p.kind==='VAC_ANTERIOR' && p.priorOrigin==='COMPUTO' && d.status==='COMPUTO_POSITIVO_ANTERIOR') return true;
  if (p.periodYear==='ANTERIOR' && ['MINI','VACACIONES'].includes(p.kind))
    return d.status==='VAC_ANTERIOR' && d.priorOrigin===p.kind;
  if (p.kind==='MINI' && d.status==='LAUDO') return true;
  return d.status===p.kind && (p.kind!=='VAC_ANTERIOR' || !p.priorOrigin || d.priorOrigin===p.priorOrigin);
}

// Normalized JSON: days keyed by ISO date, periods keyed by id.
// An absent key represents deletion. Derived facts must be recomputed.
export function merge(base, local, remote, decisions = {}) {
  const conflicts = [];
  function combine(field) {
    const [before, left, right] = [base, local, remote].map(s => new Map(Object.entries(s[field])));
    const merged = new Map();
    for (const id of new Set([...before.keys(), ...left.keys(), ...right.keys()])) {
      const b = before.get(id), l = left.get(id), r = right.get(id);
      if (!equal(l,r) && !equal(b,l) && !equal(b,r)) {
        const decision = decisions[JSON.stringify([field,id])];
        if (decision==='local' || decision==='remote') {
          const selected=decision==='local' ? l : r;
          if (selected!==undefined) merged.set(id,selected);
        } else conflicts.push({field,id,reason:'concurrent',local:l,remote:r});
        continue;
      }
      const chosen = equal(l,b) ? r : l;
      if (chosen !== undefined) merged.set(id,chosen);
    }
    return merged;
  }
  const days = combine('days'), periods = combine('periods');
  for (const [id,p] of periods) {
    if (!id || id !== p.id || !validDate(p.start) || !validDate(p.end) || p.start > p.end)
      conflicts.push({field:'periods',id,reason:'invalid'});
  }
  for (const [id,d] of days) {
    if (d.periodId === undefined) continue;
    const p = periods.get(d.periodId);
    if (!p || id < p.start || id > p.end || !matches(p,d))
      conflicts.push({field:'days',id,reason:'reference'});
  }
  const months = base.months ? combine('months') : undefined;
  if (conflicts.length) return {conflicts};
  return {...(months && {months:Object.fromEntries(months)}),days:Object.fromEntries(days),periods:Object.fromEntries(periods)};
}
