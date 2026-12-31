import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { calendarContext } from "./helpers/calendar-context.mjs";

const source = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const parsed = ts.createSourceFile(
  "page.tsx",
  source.slice(0, source.indexOf("export default function Home")),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const body = parsed.statements
  .filter((node) => !ts.isImportDeclaration(node))
  .map((node) => node.getText(parsed))
  .join("\n");
const fullSource = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const home = fullSource.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "AccountHome");
const applyPeriod = home.body.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "applyPeriod");
const context = await calendarContext();
vm.runInContext(
  ts.transpileModule(body + "\n" + applyPeriod.getText(fullSource), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText +
    "\nglobalThis.api = { applyPeriod, phaseStatus, periodDayAvailable, DEFAULT_PROFILE };",
  context,
);

test("Los periodos se aplican por el ciclo laboral, no por el color detectado", () => {
  const year = 2026, month = 1, phase = 0;
  const makeDay = (cycleStatus, baseStatus, periodId) => {
    const day = Array.from({length:31}, (_, i) => i + 1)
      .find(day => context.api.phaseStatus(year, month, day, phase) === cycleStatus);
    assert.ok(day, `El mes de prueba debe contener ${cycleStatus}`);
    return { day, baseStatus, status: baseStatus, periodId };
  };
  const workday = makeDay("AGCG", "DCOM");
  const rest = makeDay("DCOM", "AGCG");
  const holiday = makeDay("FEST", "AGCG");
  let saved, records;
  const form = { open: true };
  Object.assign(context, {
    year, month, plan: { 1: { days: [workday, rest, holiday] } },
    periods: [], profile: context.api.DEFAULT_PROFILE, editingPeriodId: null,
    periodStart: "2026-01-01", periodEnd: "2026-01-31",
    periodKind: "VACACIONES", periodYear: "ACTUAL",
    periodFormRef: { current: form },
    localStorage: { getItem: () => String(phase) },
    persist: next => { saved = next; },
    persistPeriods: next => { records = next; },
    setDays() {}, setPeriodKind() {}, setPeriodYear() {},
    setPeriodStart() {}, setPeriodEnd() {}, setEditingPeriodId() {}, setMessage() {},
  });
  context.api.applyPeriod();
  const [applied, savedRest, savedHoliday] = saved[month].days;
  assert.equal(applied.status, "VACACIONES");
  assert.equal(applied.periodId, records[0].id);
  assert.equal(savedRest, rest);
  assert.equal(savedHoliday, holiday);
  assert.equal(form.open, false);
});


test("Vacaciones y otros periodos explícitos no dependen del estado detectado", () => {
  const workday = { periodId: undefined };
  const occupied = { periodId: "period-existing" };

  assert.equal(context.api.periodDayAvailable(workday, "AGCG"), true);
  assert.equal(context.api.periodDayAvailable(workday, "DCOM"), false);
  assert.equal(context.api.periodDayAvailable(workday, "FEST"), false);
  assert.equal(context.api.periodDayAvailable(occupied, "AGCG"), false);

});
