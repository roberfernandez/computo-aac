import {isDeepStrictEqual as equal} from 'node:util';

// Normalized JSON: days keyed by ISO date, periods keyed by id.
// An absent key represents deletion. Derived facts must be recomputed.
export function merge(base, local, remote) {
  const conflicts = [];
  function combine(field) {
    const [before, left, right] = [base, local, remote].map(s => new Map(Object.entries(s[field])));
    const merged = new Map();
    for (const id of new Set([...before.keys(), ...left.keys(), ...right.keys()])) {
      const b = before.get(id), l = left.get(id), r = right.get(id);
      if (!equal(l,r) && !equal(b,l) && !equal(b,r)) {
        conflicts.push({field,id,reason:'concurrent'});
        continue;
      }
      const chosen = equal(l,b) ? r : l;
      if (chosen !== undefined) merged.set(id,chosen);
    }
    return merged;
  }
  const days = combine('days'), periods = combine('periods');
  for (const [id,p] of periods) {
    if (!id || id !== p.id || !p.start || !p.end || p.start > p.end)
      conflicts.push({field:'periods',id,reason:'invalid'});
  }
  for (const [id,d] of days) {
    if (d.periodId === undefined) continue;
    const p = periods.get(d.periodId);
    if (!p || id < p.start || id > p.end || d.status !== p.kind)
      conflicts.push({field:'days',id,reason:'reference'});
  }
  if (conflicts.length) return {conflicts};
  return {days:Object.fromEntries(days),periods:Object.fromEntries(periods)};
}
