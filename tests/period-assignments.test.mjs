import assert from "node:assert/strict";
import test from "node:test";
import { reconcilePeriodAssignments, countPeriodAssignments } from "../lib/period-assignments.js";

const resolveOriginal = (_day, original) => original?.baseStatus ?? null;

test("legacy vacation and MINI overlays restore DCOM/FEST and count only workdays", () => {
  const plan = {
    8: {
      original: [
        {day:1,baseStatus:"AGCG",status:"AGCG",note:""},
        {day:2,baseStatus:"DCOM",status:"DCOM",note:"Descans · DCOM"},
        {day:3,baseStatus:"FEST",status:"FEST",note:"Festa del cicle · FEST"},
      ],
      days: [
        {day:1,baseStatus:"AGCG",status:"VACACIONES",periodId:"vac"},
        {day:2,baseStatus:"AGCG",status:"VACACIONES",periodId:"vac"},
        {day:3,baseStatus:"AGCG",status:"MINI",periodId:"mini"},
      ],
    },
  };
  const repaired = reconcilePeriodAssignments(plan, resolveOriginal);
  assert.equal(repaired.restored, 2);
  assert.equal(repaired.unresolved, 0);
  assert.equal(repaired.plan[8].days[0].status, "VACACIONES");
  assert.equal(repaired.plan[8].days[1].status, "DCOM");
  assert.equal(repaired.plan[8].days[1].periodId, undefined);
  assert.equal(repaired.plan[8].days[2].status, "FEST");
  assert.equal(repaired.plan[8].days[2].periodId, undefined);
  assert.deepEqual(countPeriodAssignments(repaired.plan, "vac", resolveOriginal), {count:1,pending:0});
  assert.deepEqual(countPeriodAssignments(repaired.plan, "mini", resolveOriginal), {count:0,pending:0});
});

test("official cycle resolution overrides a conflicting colour snapshot", () => {
  const plan = {
    1: {
      original: [{day:1,baseStatus:"DCOM",status:"DCOM"}],
      days: [{day:1,baseStatus:"AGCG",status:"MINI",periodId:"mini"}],
    },
  };
  const authoritativeCycle = () => "AGCG";
  const repaired = reconcilePeriodAssignments(plan, authoritativeCycle);
  assert.equal(repaired.restored, 0);
  assert.equal(repaired.plan[1].days[0].status, "MINI");
  assert.deepEqual(countPeriodAssignments(repaired.plan, "mini", authoritativeCycle), {count:1,pending:0});
});

test("unknown original schedule is not guessed or counted as a working day", () => {
  const plan = {
    1: { original: [], days: [{day:1,baseStatus:"AGCG",status:"VACACIONES",periodId:"vac"}] },
  };
  const repaired = reconcilePeriodAssignments(plan, () => null);
  assert.equal(repaired.restored, 0);
  assert.equal(repaired.unresolved, 1);
  assert.deepEqual(countPeriodAssignments(repaired.plan, "vac", () => null), {count:0,pending:1});
});


test("manually edited period dates are preserved and reported for verification", () => {
  const plan = {
    1: {
      original: [{day:1,baseStatus:"FEST",status:"FEST"}],
      days: [{day:1,baseStatus:"AGCG",status:"MINI",periodId:"mini",manualEdited:true}],
    },
  };
  const repaired = reconcilePeriodAssignments(plan, resolveOriginal);
  assert.equal(repaired.restored, 0);
  assert.equal(repaired.unresolved, 1);
  assert.equal(repaired.plan[1].days[0].status, "MINI");
  assert.deepEqual(countPeriodAssignments(repaired.plan, "mini", resolveOriginal), {count:0,pending:1});
});
