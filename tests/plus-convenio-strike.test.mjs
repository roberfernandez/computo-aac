import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { calculateEntitlement } from "../lib/payroll-entitlements.js";
import { compareSapToComputo } from "../lib/sap-comparison.js";
import { calendarContext } from "./helpers/calendar-context.mjs";

const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const parsed = ts.createSourceFile("page.tsx", source.slice(0, source.indexOf("export default function Home")), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const body = parsed.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(parsed)).join("\n");
const context = await calendarContext();
context.calculateEntitlement = calculateEntitlement;
vm.runInContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText + "\nglobalThis.api = { plusConvenioCount, payrollFactsFor, DEFAULT_PROFILE };", context);
const { plusConvenioCount, payrollFactsFor, DEFAULT_PROFILE } = context.api;

test("legal strike contributes no Plus Convenio in the monthly count and payroll export", () => {
  for (const turn of ["T8", "T4"]) {
    const profile = { ...DEFAULT_PROFILE, turn };
    const days = Array.from({ length: 30 }, (_, i) => ({ day: i + 1, status: "AGCG", baseStatus: "AGCG", special: "NINGUNA", extraHours: 0 }));
    const before = payrollFactsFor({ 11: { days } }, 2026, profile);
    const changed = days.map(d => d.day === 7 ? { ...d, status: "HUELGA_LEGAL" } : d);
    const after = payrollFactsFor({ 11: { days: changed } }, 2026, profile);
    assert.equal(plusConvenioCount(changed), 29);
    assert.equal(after.months[11].totals.plusConveniDays.value, before.months[11].totals.plusConveniDays.value - 1);
    const strike = after.months[11].days[6];
    assert.equal(strike.activity.status, "HUELGA_LEGAL");
    assert.equal(strike.metrics.plusConveniDays.state, "known");
    assert.equal(strike.metrics.plusConveniDays.value, 0);
    assert.equal(strike.metrics.ordinaryHours.value, 0);

    const valoraciones = { "2026-11": after.months[11].days.filter(d => d.activity.status !== "HUELGA_LEGAL").map(d => ({ Date: d.date, LongText: "Plus Convenio", Number: "1" })) };
    const row = compareSapToComputo({ ano: 2026, valoraciones }, after).rows.find(r => r.period === "2026-11" && r.concept === "Plus Convenio");
    assert.equal(row.status, "match");
    assert.equal(row.computed, 29);
    assert.equal(row.pendingDates.length, 0);
  }
});

test("legal strike exclusion preserves existing rest and permission rules", () => {
  const statuses = ["AGCG", "DCOM", "VACACIONES", "PERMISO", "FEST", "HUELGA_LEGAL"];
  const days = statuses.map(status => ({ status }));
  days.push({ status: "PERMISO", permissionKind: "FAMILY_MEDICAL_FULL_DAY" });
  assert.equal(plusConvenioCount(days), 4);
  assert.equal(plusConvenioCount([{ status: "HUELGA_LEGAL" }]), 0);
});
