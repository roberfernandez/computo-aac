// Safe reconciliation and counting for period overlays (vacation / MINI / other).
// The caller resolves the true underlying cycle status from the official cycle
// phase or the preserved original calendar. Unknown dates are never guessed.
export function reconcilePeriodAssignments(plan, resolveBaseStatus) {
  const next = {};
  let restored = 0, unresolved = 0;
  for (const [monthKey, monthPlan] of Object.entries(plan || {})) {
    const month = Number(monthKey);
    const originals = new Map((monthPlan?.original || []).map(day => [day.day, day]));
    const days = (monthPlan?.days || []).map(day => {
      if (!day.periodId) return day;
      if (day.manualEdited) { unresolved++; return day; }
      const original = originals.get(day.day);
      const base = resolveBaseStatus(day, original, month);
      if (base === "DCOM" || base === "FEST") {
        restored++;
        const restoredDay = original ? { ...original } : { ...day };
        return {
          ...restoredDay,
          baseStatus: base,
          status: base,
          periodId: undefined,
          priorOrigin: undefined,
          note: base === "DCOM" ? "Descans · DCOM" : "Festa del cicle · FEST",
        };
      }
      if (base !== "AGCG") unresolved++;
      return day;
    });
    next[month] = { ...monthPlan, days };
  }
  return { plan: next, restored, unresolved };
}

export function countPeriodAssignments(plan, periodId, resolveBaseStatus) {
  let count = 0, pending = 0;
  for (const [monthKey, monthPlan] of Object.entries(plan || {})) {
    const month = Number(monthKey);
    const originals = new Map((monthPlan?.original || []).map(day => [day.day, day]));
    for (const day of monthPlan?.days || []) {
      if (day.periodId !== periodId) continue;
      if (day.manualEdited) { pending++; continue; }
      const base = resolveBaseStatus(day, originals.get(day.day), month);
      if (base === "AGCG") count++;
      else if (base !== "DCOM" && base !== "FEST") pending++;
    }
  }
  return { count, pending };
}
