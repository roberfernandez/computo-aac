const BASE_STATUSES = new Set(["AGCG", "DCOM", "FEST"]);
const KNOWN_ACTIVITY_DESCRIPTIONS = new Set([
  "Trabajo",
  "A disposició",
  "Citación Empresa",
  "Accidente",
  "Especial COVID19",
  "Rebajado de Servicio",
  "Vis.Médic Extern (SOE)",
  "Huelga Legal",
  "Descanso Semanal",
  "Vacaciones",
  "Vacación Period. ante.",
  "R.J.",
  "R.J. ANY ANTERIOR",
  "R.J TRABAJADO",
  "Comp. Pos. Periodo Act",
  "Comp. Pos. Per. Anteri",
  "Formación Profesional",
  "Laudo",
  "Revisión Médica Empres",
  "Acompanyament mèdic fa",
  "Intervención",
  "No Presentado",
  "Comp. Neg. Per. Anteri",
  "Comp. Neg. Periodo Act",
]);

// Only spelling-equivalent tokens, never fuzzy or economic equivalence.
// Keep words distinguishing compensation direction and account.
function activityToken(value) {
  return String(value??"").normalize("NFD").replace(/\p{M}/gu,"")
    .toUpperCase().replace(/\./g,"").replace(/\s+/g," ").trim();
}
const ACTIVITY_ALIASES = new Map([
  ["COMP POS PERIODO ACTUAL","Comp. Pos. Periodo Act"],
  ["COMP POS PERIODO ANTERIOR","Comp. Pos. Per. Anteri"],
  ["COMP NEG PERIODO ACTUAL","Comp. Neg. Periodo Act"],
  ["COMP NEG PERIODO ANTERIOR","Comp. Neg. Per. Anteri"],
]);
function canonicalActivity(value) {
  const text=String(value??"").trim(), token=activityToken(text);
  if(!token)return text;
  const candidates=new Set([...KNOWN_ACTIVITY_DESCRIPTIONS].filter(x=>activityToken(x)===token));
  if(ACTIVITY_ALIASES.has(token))candidates.add(ACTIVITY_ALIASES.get(token));
  return candidates.size===1?[...candidates][0]:text;
}
function recognizeActivity(value,legend) {
  const literal=String(value??"");
  const text=literal.trim(), direct=canonicalActivity(text);
  if(KNOWN_ACTIVITY_DESCRIPTIONS.has(direct))
    return {description:direct,literalDescription:literal,recognition:direct===text?"exact":"orthographic"};
  // Activity exports often contain only Campo4. A code is evidence only when
  // actually present as the whole field and the same export defines its label.
  const entries=legend.filter(x=>text&&text!=="?"&&String(x.Awart??"").trim().toUpperCase()===text.toUpperCase());
  if(entries.length===1){
    const description=canonicalActivity(entries[0].Atext);
    if(KNOWN_ACTIVITY_DESCRIPTIONS.has(description))
      return {description,literalDescription:literal,recognition:"explicit-legend-code"};
    if(description) return {description,literalDescription:literal,recognition:"unresolved"};
  }
  return {description:text,literalDescription:literal,recognition:"unresolved"};
}

const DAY_MS = 24 * 60 * 60 * 1000;

function fail(message) {
  throw new Error(`SAP calendar import: ${message}`);
}

function parseODataDate(value) {
  const match = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(String(value ?? ""));
  if (!match) fail("fecha SAP no válida");
  const date = new Date(Number(match[1]));
  if (!Number.isFinite(date.getTime())) fail("fecha SAP fuera de rango");
  return date.toISOString().slice(0, 10);
}

function parseActivityDate(value) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(value ?? ""));
  if (!match) fail("fecha de actividad no válida");
  const [, dd, mm, yyyy] = match;
  const date = `${yyyy}-${mm}-${dd}`;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) fail("fecha de actividad inexistente");
  return date;
}

function parseClock(value) {
  if (value == null || value === "") return null;
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(String(value).trim());
  if (!match) fail(`hora no válida: ${value}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatClock(minutes) {
  if (!Number.isFinite(minutes)) return null;
  const normalized = ((Math.trunc(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(normalized % 60).padStart(2, "0")}`;
}

function parseTheoretical(value) {
  if (!value) return null;
  const match = /^(\d{1,3}:\d{2})\s+a\s+(\d{1,3}:\d{2})$/i.exec(String(value).trim());
  if (!match) return null;
  const start = parseClock(match[1]);
  const end = parseClock(match[2]);
  if (start == null || end == null || end <= start) return null;
  return { start: match[1], end: match[2], startMinutes: start, endMinutes: end, minutes: end - start };
}

function addDays(date, amount) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + amount * DAY_MS).toISOString().slice(0, 10);
}

function dateParts(date) {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) || [];
  return { year: Number(year), month: Number(month), day: Number(day) };
}

function emptyDay(day, baseStatus, note) {
  return {
    day,
    baseStatus,
    status: baseStatus,
    officialHoliday: false,
    special: "NINGUNA",
    extraHours: 0,
    modificationPlacement: "FINAL",
    note,
  };
}

function groupBy(items, keyOf) {
  const result = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(item);
  }
  return result;
}

function contiguousPeriod(dates, { id, kind, periodYear = "ACTUAL", priorOrigin } = {}) {
  const sorted = [...new Set(dates)].sort();
  if (!sorted.length) return null;
  // One SAP leave type can span rest days; keep the full continuous date range.
  const ranges = [];
  let start = sorted[0], end = sorted[0];
  for (const date of sorted.slice(1)) {
    if (date === addDays(end, 1)) end = date;
    else { ranges.push({ start, end }); start = end = date; }
  }
  ranges.push({ start, end });
  return ranges.map((range, index) => ({
    id: ranges.length === 1 ? id : `${id}-${index + 1}`,
    kind,
    start: range.start,
    end: range.end,
    periodYear,
    ...(priorOrigin ? { priorOrigin } : {}),
  }));
}

function parseValuations(raw, year) {
  const byDate = new Map();
  const rows = [];
  for (const [period, entries] of Object.entries(raw || {})) {
    if (!Array.isArray(entries)) fail(`valoraciones ${period} no es una lista`);
    for (const row of entries) {
      const date = parseODataDate(row.Date);
      if (!date.startsWith(`${year}-`)) fail("valoración fuera del ejercicio solicitado");
      const number = Number(String(row.Number ?? "").replace(",", "."));
      if (!Number.isFinite(number)) fail("valoración con cantidad no numérica");
      const item = {
        date,
        period,
        longText: String(row.LongText ?? ""),
        wagetype: String(row.Wagetype ?? ""),
        number: String(row.Number),
        unit: String(row.Tmtype ?? ""),
      };
      rows.push(item);
      if (!byDate.has(date)) byDate.set(date, []);
      byDate.get(date).push(item);
    }
  }
  return { byDate, rows };
}

// These are daily labour units, not payment amounts or a rule inferred from shift length.
const OFFICIAL_HOLIDAY_WORK_STATUSES = new Set(["AGCG","FORMACION","REVISION_MEDICA","COMPUTO_ANTERIOR","COMPUTO_ACTUAL","SERVICIO_REBAJADO"]);
function officialHolidayEvidence(rows) {
  const relevant=rows.filter(row=>["Plus Festivo Oficial","P.Festivo Oficial E"].includes(row.longText));
  if(!relevant.length)return {};
  const quantity=label=>relevant.filter(row=>row.longText===label)
    .reduce((sum,row)=>sum+Number(row.number.replace(",",".")),0);
  const proportional=quantity("Plus Festivo Oficial"), full=quantity("P.Festivo Oficial E");
  if(proportional===0&&full===0)return {};
  if(proportional===1&&full===0)return {mode:"PROPORTIONAL"};
  if(full===1&&proportional===0)return {mode:"E"};
  return {review:"Modalitat de festiu oficial amb unitats SAP contradictòries o no interpretables."};
}

// Explicit daily quantities, not inferred work status or entitlement.
// Match the entire observed SAP tuple; a missing/invalid quantity is not zero.
const PARTIAL_VALUATION_FIELDS = [
  ["ordinaryDayHours","Horas Ordinarias Diurnas","DIUR",["8754","8798","8799"]],
  ["ordinaryNightHours","Horas Ordinarias Nocturna","NOCT",["8754","8798","8799"]],
  ["balanceHours","Cómputo periodo actual","ZAC",["8754","8798","8799"]],
  ["nightHours","Nocturnidad Variable","",["8754"]],
  ["horaNonaHours","Prima Hora Nona","",["8711"]],
  ["plusConvenioDays","Plus Convenio","",["8716"]],
];
function explicitPartialValuations(rows) {
  const values={};
  for(const [field,label,unit,codes] of PARTIAL_VALUATION_FIELDS){
    const candidates=rows.filter(row=>row.longText===label);
    if(!candidates.length||candidates.some(row=>row.unit!==unit||!codes.includes(row.wagetype)||
      !String(row.number).trim()||!Number.isFinite(Number(String(row.number).replace(",",".")))))continue;
    const numbers=candidates.map(row=>Number(String(row.number).replace(",",".")));
    // Without a known activity, multiple rows for one concept cannot be
    // established as additive rather than duplicate or corrective entries.
    if(candidates.length!==1)continue;
    const total=numbers[0];
    if(field!=="balanceHours"&&total<0)continue;
    if(field==="plusConvenioDays"&&![0,0.5,1].includes(total))continue;
    values[field]=total;
  }
  return values;
}

function isMixedServiceActivity(segment) {
  return ["Citación Empresa","Formación Profesional","Acompanyament mèdic fa","Vis.Médic Extern (SOE)"]
    .includes(segment.description);
}

function sapUnits(rows, label) {
  const values = rows.filter(row => row.longText === label)
    .map(row => Number(row.number.replace(",", ".")));
  return values.length && values.every(Number.isFinite)
    ? Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100 : null;
}

function recordPartialStrike(day, segments, theoretical, valuations) {
  if (!theoretical || day.baseStatus !== "AGCG") return false;
  const ordered = [...segments].sort((a,b) => a.startMinutes - b.startMinutes);
  const worked = [], strike = [], gaps = [];
  let cursor = theoretical.startMinutes;
  for (const {description,startMinutes:start,endMinutes:end} of ordered) {
    if (start == null || start < cursor || end > theoretical.endMinutes) return false;
    if (start > cursor) gaps.push([cursor,start]);
    const target = description === "Huelga Legal" ? strike : worked;
    target.push([start,end]);
    cursor = end;
  }
  if (cursor < theoretical.endMinutes) gaps.push([cursor,theoretical.endMinutes]);
  if (!worked.length || !strike.length) return false;
  day.status = "HUELGA_PARCIAL";
  day.sapIncident = {label:"Huelga Legal",worked,strike,gaps,
    balance:sapUnits(valuations,"Cómputo periodo actual"),
    night:sapUnits(valuations,"Nocturnidad Variable"),
    nona:sapUnits(valuations,"Prima Hora Nona"),
    workedFestiu:sapUnits(valuations,"Plus Festivo Trabajado") ?? 0};
  day.sapPlusConvenio = sapUnits(valuations,"Plus Convenio") ?? 0;
  return true;
}

function isServiceActivity(segment) {
  return segment.description === "Trabajo" || segment.description === "A disposició" ||
    (isMixedServiceActivity(segment) && segment.startMinutes != null);
}

function mapActivityStatus(day, date, descriptions, segments, valuationRows, reviewFlags, sourceNotes, theoretical) {
  const base = day.baseStatus;
  const has = (description) => descriptions.includes(description);
  const hasWork = segments.some(isServiceActivity);
  const recognized = descriptions.filter(description => KNOWN_ACTIVITY_DESCRIPTIONS.has(description));
  const unknown = descriptions.filter(description => !KNOWN_ACTIVITY_DESCRIPTIONS.has(description));

  if (unknown.length) {
    day.status = "REVISAR";
    reviewFlags.push(...unknown.map(description => `Actividad SAP no reconocida: ${description || "(sin descripción)"}`));
    sourceNotes.push("La actividad contiene descripciones que todavía no tienen equivalencia validada en Còmput.");
    return;
  }

  // User-confirmed treatment of an unambiguous full-day No Presentado.
  // This is a rule for this activity, not a general interpretation of missing rows.
  if (has("No Presentado")) {
    const full = segments.every(x => x.startMinutes == null ||
      (theoretical && x.startMinutes === theoretical.startMinutes && x.endMinutes === theoretical.endMinutes));
    if (base === "AGCG" && descriptions.length === 1 && full &&
        valuationRows.every(row => Number(row.number.replace(",", ".")) === 0)) {
      day.status = "NO_PRESENTADO";
      day.special = "NINGUNA";
      day.modificationPlacement = "FINAL";
      delete day.customStart;
      delete day.customEnd;
      day.note += " · No Presentado SAP";
    } else {
      day.status = "REVISAR";
      reviewFlags.push("No Presentado amb activitat, interval o valoracions incompatibles.");
    }
    return;
  }

  // The SAP label is a paid leave for a family member's surgical intervention.
  // Only an unambiguous full-day leave is automatically classified. Do not
  // infer a special payroll entitlement or hours from missing SAP valuations.
  if (has("Intervención")) {
    const span = segments[0];
    const full = segments.length === 1 && (span.startMinutes == null && span.endMinutes == null ||
      theoretical && span.startMinutes === theoretical.startMinutes && span.endMinutes === theoretical.endMinutes);
    const ordinary = valuationRows.some(row => /^Horas Ordinarias /.test(row.longText) &&
      Number(row.number.replace(",", ".")) > 0);
    if (base === "AGCG" && descriptions.length === 1 && full && !ordinary) {
      day.status = "PERMISO";
      day.note += " · Intervención SAP";
      sourceNotes.push("Permiso retribuido por intervención quirúrgica de un familiar. Se conserva la etiqueta SAP; no se infieren valoraciones.");
    } else {
      day.status = "REVISAR";
      reviewFlags.push("Intervención SAP con base, intervalos o valoraciones incompatibles con un permiso de jornada completa.");
    }
    return;
  }

  const mixed = has("Citación Empresa") || has("Vis.Médic Extern (SOE)") ||
    ((has("Formación Profesional") || has("Acompanyament mèdic fa")) && descriptions.length > 1);
  if (has("A disposició") || mixed) {
    const service = segments.filter(isServiceActivity).sort((a,b) => a.startMinutes - b.startMinutes);
    let cursor = theoretical?.startMinutes;
    const complete = theoretical && service.every(x => {
      if (x.startMinutes == null || x.startMinutes > cursor) return false;
      cursor = Math.max(cursor,x.endMinutes);
      return true;
    }) && cursor >= theoretical.endMinutes;
    const mixedSegments = segments.filter(isMixedServiceActivity);
    const validMixed = !mixed || (base === "AGCG" &&
      segments.every(x => isServiceActivity(x) ||
        ["Comp. Neg. Periodo Act","Comp. Neg. Per. Anteri"].includes(x.description)) &&
      mixedSegments.every(x => x.startMinutes >= theoretical?.startMinutes &&
        x.endMinutes <= theoretical?.endMinutes &&
        !service.some(y => x !== y && y.startMinutes < x.endMinutes && y.endMinutes > x.startMinutes)));
    if (!complete || !validMixed) {
      day.status = "REVISAR";
      reviewFlags.push("Activitats sense un interval complet i compatible de servei confirmat.");
      return;
    }
    if (mixed) {
      day.sapMixedService = mixedSegments.map(({description,start,end})=>({description,start,end}));
      if (has("Acompanyament mèdic fa") || has("Vis.Médic Extern (SOE)"))
        day.sapPlusConvenio = sapUnits(valuationRows,"Plus Convenio");
    }
  }

  if (has("Huelga Legal")) {
    const strike = segments.filter(item => item.description === "Huelga Legal");
    const span = strike[0];
    const full = span.startMinutes == null || (span.startMinutes === theoretical?.startMinutes &&
      span.endMinutes === theoretical?.endMinutes);
    if (base === "AGCG" && descriptions.length === 1 && strike.length === 1 && full &&
        !valuationRows.some(row => /^(Plus Convenio|Horas Ordinarias )/.test(row.longText) && Number(row.number.replace(",", ".")) > 0)) {
      day.status = "HUELGA_LEGAL";
    } else if (descriptions.length !== 2 || !has("Trabajo") ||
      !recordPartialStrike(day, segments, theoretical, valuationRows)) {
      day.status = "REVISAR";
      reviewFlags.push("Vaga amb horari parcial, activitat o valoracions incompatibles.");
    }
    return;
  }

  if (["Accidente","Especial COVID19","Rebajado de Servicio"].some(has)) {
    const label = descriptions[0];
    const reduced = label === "Rebajado de Servicio";
    const ordinary = valuationRows.some(row =>
      /^Horas Ordinarias /.test(row.longText) && Number(row.number.replace(",", ".")) > 0);
    if (descriptions.length !== 1 || segments.some(x => x.startMinutes != null) || ordinary ||
      (reduced && base !== "AGCG")) {
      day.status = "REVISAR";
      reviewFlags.push("Incidència de jornada amb trams o valoracions incompatibles.");
      return;
    }
    day.status = reduced ? "SERVICIO_REBAJADO" : "ENFERMEDAD";
    day.sapIncident = reduced ? {label,balance:sapUnits(valuationRows,"Cómputo periodo actual"),
      night:sapUnits(valuationRows,"Nocturnidad Variable"),nona:sapUnits(valuationRows,"Prima Hora Nona")} : {label};
    day.sapPlusConvenio = sapUnits(valuationRows,"Plus Convenio") ?? (reduced ? null : 0);
    return;
  }

  if (has("Revisión Médica Empres")) {
    const interval = segments.find(segment => segment.description === "Revisión Médica Empres" && segment.startMinutes != null && segment.endMinutes != null);
    if (interval && base === "AGCG") {
      day.status = "REVISION_MEDICA";
      day.medicalStart = formatClock(interval.startMinutes);
      day.medicalEnd = formatClock(interval.endMinutes);
      sourceNotes.push(`Actividad SAP: ${descriptions.join(", ")}`);
    } else {
      day.status = "REVISAR";
      reviewFlags.push("Revisión médica SAP sin intervalo interpretable o fuera de una jornada AGCG.");
    }
  } else if (has("Acompanyament mèdic fa") && !mixed) {
    if (base === "AGCG") {
      day.status = "PERMISO";
      day.permissionKind = "FAMILY_MEDICAL_FULL_DAY";
      sourceNotes.push("Actividad SAP de acompañamiento médico familiar; se aplica el tratamiento de permiso completo validado para este caso.");
    } else {
      day.status = "REVISAR";
      reviewFlags.push("Acompanyament mèdic fa aparece sobre una base distinta de AGCG; revisar su tratamiento.");
    }
  } else if (has("Vacación Period. ante.")) {
    if (date > date.slice(0,4) + "-03-31") {
      day.status = "REVISAR";
      reviewFlags.push("Vacaciones del año anterior fuera del plazo de disfrute (31/03).");
    } else {
      day.status = "VAC_ANTERIOR";
      day.priorOrigin = "VACACIONES";
    }
  } else if (has("Vacaciones")) {
    // SAP marks the whole vacation interval, including weekly rest. Rest days
    // remain DCOM/FEST in the daily calendar and are retained in the period.
    day.status = BASE_STATUSES.has(base) && base !== "AGCG" ? base : "VACACIONES";
  } else if (has("Comp. Neg. Per. Anteri") && hasWork) {
    if (date > date.slice(0,4) + "-04-30") {
      day.status = "REVISAR";
      reviewFlags.push("Cómputo del año anterior fuera del plazo de aplicación (30/04).");
    } else if (base === "DCOM" || base === "FEST") day.status = "COMPUTO_ANTERIOR";
    else if (base === "AGCG" && segments.every(x => isServiceActivity(x) ||
      x.description === "Comp. Neg. Per. Anteri")) day.status = "AGCG";
    else {
      day.status = "REVISAR";
      reviewFlags.push("Compensación negativa de periodo anterior sin base DCOM/FEST inequívoca.");
    }
  } else if (has("Comp. Pos. Periodo Act") || has("Comp. Pos. Per. Anteri")) {
    const previous=has("Comp. Pos. Per. Anteri");
    if (previous && date > date.slice(0,4) + "-04-30") {
      day.status = "REVISAR";
      reviewFlags.push("Cómputo positivo del año anterior fuera del plazo de disfrute (30/04).");
      return;
    }
    const relevant=segments.filter(x=>x.description===(previous?"Comp. Pos. Per. Anteri":"Comp. Pos. Periodo Act"));
    const span=relevant[0];
    if(base!=="AGCG"||relevant.length!==1||!theoretical||
       span.startMinutes==null||span.endMinutes==null||
       span.endMinutes<=span.startMinutes||
       span.startMinutes<theoretical.startMinutes||span.endMinutes>theoretical.endMinutes){
      day.status="REVISAR";
      reviewFlags.push("Compensació positiva identificada; falta un interval inequívoc dins la jornada.");
    }else{
      const full=span.startMinutes===theoretical.startMinutes&&span.endMinutes===theoretical.endMinutes;
      if(full&&!hasWork){
        day.status=previous?"COMPUTO_POSITIVO_ANTERIOR":"COMPUTO_POSITIVO_ACTUAL";
      }else if(!full&&(span.startMinutes===theoretical.startMinutes||span.endMinutes===theoretical.endMinutes)){
        const start=span.startMinutes===theoretical.startMinutes;
        const remainingStart=start?span.endMinutes:theoretical.startMinutes;
        const remainingEnd=start?theoretical.endMinutes:span.startMinutes;
        const work=segments.filter(isServiceActivity);
        if(work.length&&work.some(x=>x.startMinutes==null||x.endMinutes==null||
          x.startMinutes<remainingStart||x.endMinutes>remainingEnd)){
          day.status="REVISAR";
          reviewFlags.push("Treball incompatible amb l’interval de compensació positiva.");
        }else Object.assign(day,{status:"AGCG",special:"MODIFICACION",
          modificationAccount:previous?"ANTERIOR":"ACTUAL",
          modificationPlacement:start?"INICIO":"FINAL",extraHours:-(span.endMinutes-span.startMinutes)/60});
      }else{
        day.status="REVISAR";
        reviewFlags.push("Compensació positiva identificada amb un interval interior o treball incompatible.");
      }
    }
  } else if (has("R.J TRABAJADO")) {
    day.status="REVISAR";
    reviewFlags.push("RJ treballat identificat; falta la imputació del saldo per classificar-lo.");
  } else if (has("R.J. ANY ANTERIOR")) {
    if(base==="AGCG"&&!hasWork){day.status="VAC_ANTERIOR";day.priorOrigin="RJ";}
    else {day.status="REVISAR";reviewFlags.push("RJ anterior amb una activitat incompatible.");}
  } else if (has("R.J.")) {
    if (base === "AGCG" && !hasWork) day.status = "RJ";
    else { day.status = "REVISAR"; reviewFlags.push("R.J. registrada sobre una base distinta de AGCG."); }
  } else if (has("Formación Profesional")) {
    if (base === "AGCG") day.status = mixed ? "AGCG" : "FORMACION";
    else { day.status = "REVISAR"; reviewFlags.push("Formación registrada sobre una base distinta de AGCG."); }
  } else if (has("Laudo")) {
    if (base === "AGCG") day.status = "LAUDO";
    else { day.status = "REVISAR"; reviewFlags.push("Laudo registrado sobre una base distinta de AGCG."); }
  } else if (hasWork && (base === "DCOM" || base === "FEST")) {
    day.status = "REVISAR";
    reviewFlags.push("Trabajo registrado sobre descanso sin código de imputación confirmado.");
  } else if (hasWork || has("Descanso Semanal") || has("Comp. Neg. Periodo Act")) {
    day.status = base;
  } else if (recognized.length) {
    day.status = "REVISAR";
    reviewFlags.push("Combinación de actividades SAP todavía no clasificada.");
  }

  if (has("Comp. Neg. Periodo Act")) {
    const hasInterval = segments.some(segment => segment.description === "Comp. Neg. Periodo Act" && segment.startMinutes != null && segment.endMinutes != null);
    sourceNotes.push("Anotación Comp. Neg. Periodo Act; se comprobará si corresponde a una prolongación del servicio anterior.");
    if (!hasInterval) reviewFlags.push("Comp. Neg. Periodo Act sin intervalo horario interpretable.");
  }
  if (has("Vacaciones") && day.status !== "VACACIONES") {
    sourceNotes.push("El periodo de vacaciones cubre este día, pero se conserva el descanso DCOM/FEST subyacente.");
  }
  if (has("Comp. Neg. Per. Anteri") && hasWork && day.status === "COMPUTO_ANTERIOR") {
    sourceNotes.push("Trabajo superpuesto con Comp. Neg. Per. Anteri; se representa como jornada trabajada imputada al ejercicio anterior.");
  }

  // A positive Plus Convenio valuation conflicts with the full-day mapping.
  // Missing valuation rows are not treated as zero and do not invalidate the activity.
  if (has("Acompanyament mèdic fa") && !mixed && valuationRows.some(row => row.longText === "Plus Convenio")) {
    day.status = "REVISAR";
    delete day.permissionKind;
    reviewFlags.push("El permiso familiar aparece con Plus Convenio; revisar la equivalencia antes de importarlo.");
  }
}

// A recovery annotation may extend before the first recorded Trabajo segment.
// Require the full annotated duration to be independently confirmed by the
// rounded balance against nearby unmodified services with the same theoretical
// interval and same ordinary day/night valuations. Missing or ambiguous
// valuations, conflicting reference balances and gaps are not evidence.
function corroboratedEarlyRecovery(source, sources, minutes) {
  const values = (s,label,unit) => {
    const rows = s.valuations[label];
    if (rows?.length !== 1 || rows[0].unit !== unit ||
        !["8754","8798","8799"].includes(rows[0].wagetype) ||
        !String(rows[0].number).trim()) return null;
    const n = Number(rows[0].number.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  };
  const labels = [["Horas Ordinarias Diurnas","DIUR"],["Horas Ordinarias Nocturna","NOCT"]];
  const ordinary = labels.map(([label,unit])=>values(source,label,unit));
  const balance = values(source,"Cómputo periodo actual","ZAC");
  if (balance===null || ordinary.some(n=>n===null||n<0) ||
      Math.abs(ordinary.reduce((a,b)=>a+b,0)-source.theoretical.minutes/60)>0.02) return false;
  const references = [];
  for (const [date,other] of sources) {
    if (other===source || Math.abs(Date.parse(date)-Date.parse(source.date))>14*DAY_MS ||
        other.phtd!=="AGCG" || other.reviewFlags.length ||
        other.activityDescriptions.length!==1 || other.activityDescriptions[0]!=="Trabajo" ||
        other.theoretical?.startMinutes!==source.theoretical.startMinutes ||
        other.theoretical?.endMinutes!==source.theoretical.endMinutes ||
        other.workSpan?.startMinutes!==other.theoretical.startMinutes ||
        other.workSpan?.endMinutes!==other.theoretical.endMinutes ||
        !labels.every(([label,unit],i)=>values(other,label,unit)===ordinary[i])) continue;
    let edge=other.theoretical.startMinutes;
    if (!other.activitySegments.slice().sort((a,b)=>a.startMinutes-b.startMinutes).every(x=>{
      if(x.startMinutes==null||x.startMinutes>edge)return false;
      edge=Math.max(edge,x.endMinutes);return true;
    }) || edge!==other.theoretical.endMinutes) continue;
    const reference=values(other,"Cómputo periodo actual","ZAC");
    if(reference!==null)references.push(reference);
  }
  return references.length>0 && new Set(references).size===1 &&
    Math.abs(balance-references[0]-minutes/60)<=0.010000001;
}

// A recovery is part of the same continuous worked interval, not a second attendance.
function attachSameDayRecoveries(days, sources) {
  const consumed = new Set();
  for (const [date, source] of sources) {
    const day = days.get(date);
    const recoveries = source.activitySegments.filter(x =>
      x.description === "Comp. Neg. Periodo Act" || x.description === "Comp. Neg. Per. Anteri");
    if (day.status !== "AGCG" || day.special !== "NINGUNA" || !recoveries.length) continue;
    const label = recoveries[0].description;
    const account = label === "Comp. Neg. Per. Anteri" ? "ANTERIOR" : "ACTUAL";
    const planned = source.theoretical;
    const worked = source.workSpan;
    const work = source.activitySegments.filter(isServiceActivity)
      .sort((a,b) => a.startMinutes - b.startMinutes);
    const before = planned && worked && worked.startMinutes < planned.startMinutes &&
      worked.endMinutes === planned.endMinutes;
    const ordered = [...new Map(recoveries.map(x => [
      [x.description,x.startMinutes,x.endMinutes].join("/"), x
    ])).values()].sort((a,b) => a.startMinutes - b.startMinutes);
    const annotatedEnd = ordered.at(-1)?.endMinutes;
    // A prior-period tail can be recorded only as recovery. Use it when the
    // adjoining night-time valuation independently confirms the extension.
    const nightValue = source.valuations["Nocturnidad Variable"];
    const nightMinutes = annotatedEnd - 1320;
    const supportedTail = account === "ANTERIOR" && planned && worked &&
      worked.endMinutes === planned.endMinutes && worked.startMinutes <= 1320 &&
      planned.endMinutes >= 1320 && annotatedEnd > planned.endMinutes && nightMinutes <= 240 &&
      nightValue?.length === 1 && Number(nightValue[0].number.replace(",", ".")) ===
        Number((nightMinutes / 60).toFixed(2));
    const after = planned && worked && worked.startMinutes === planned.startMinutes &&
      (worked.endMinutes > planned.endMinutes || supportedTail);
    const annotationStart = ordered[0]?.startMinutes;
    const partialEarly = before && account === "ACTUAL" && annotationStart != null &&
      annotationStart >= 0 && annotationStart < worked.startMinutes &&
      ordered.length === 1 && annotatedEnd === planned.startMinutes &&
      corroboratedEarlyRecovery(source,sources,annotatedEnd-annotationStart);
    const recoveryStart = before ? (partialEarly ? annotationStart : worked.startMinutes) : planned?.endMinutes;
    const recoveryEnd = before ? planned.startMinutes : supportedTail ? annotatedEnd : worked?.endMinutes;
    let edge = recoveryStart;
    const exact = (before || after) &&
      source.activitySegments.every(x => isServiceActivity(x) || x.description === label) &&
      ordered.every(x => {
        if (x.description !== label || x.startMinutes == null || x.startMinutes !== edge ||
            x.endMinutes > recoveryEnd) return false;
        edge = x.endMinutes;
        return true;
      }) && edge === recoveryEnd;
    let cursor = worked?.startMinutes;
    const continuous = exact && work.every(x => {
      if (x.startMinutes == null || x.startMinutes > cursor) return false;
      cursor = Math.max(cursor,x.endMinutes);
      return true;
    });
    if (!continuous) {
      if (account === "ANTERIOR") {
        day.status = "REVISAR";
        source.confidence = 0.5;
        source.reviewFlags.push("La recuperació de l’any anterior no coincideix amb un extrem del servei treballat.");
      }
      continue;
    }
    const minutes = recoveryEnd - recoveryStart;
    const placement = before ? "INICIO" : "FINAL";
    Object.assign(day,{special:"MODIFICACION", modificationAccount:account,
      modificationPlacement:placement, extraHours:minutes/60, sapRecoveryMinutes:minutes});
    day.note += ` Recuperació de ${minutes} min del període ${account === "ACTUAL" ? "actual" : "anterior"}.`;
    source.recovery = {minutes,account,placement};
    if(partialEarly)source.sourceNotes.push("Recuperació anterior al primer tram de Treball corroborada per les valoracions del mateix horari.");
    if (after) source.extension = {minutes,annotationDates:[date]};
    for (const x of ordered) consumed.add([date,x.startMinutes,x.endMinutes].join("/"));
  }
  return consumed;
}

// Compare complete intervals on the service clock, including hours beyond 24:00.
function attachExtensions(days, sources, consumed) {
  const annotations = new Map();
  const linked = new Set();
  const flag = (date, reason) => {
    const source = sources.get(date);
    source.reviewFlags.push(reason);
    source.confidence = 0.5;
    days.get(date).status = "REVISAR";
  };
  for (const [date, source] of sources) {
    for (const item of source.activitySegments) {
      if (item.description !== "Comp. Neg. Periodo Act" || item.startMinutes == null) continue;
      const key = [date, item.startMinutes, item.endMinutes].join("/");
      if (!consumed.has(key)) annotations.set(key, {date, item});
    }
  }
  const candidates = new Map();
  for (const [date, source] of sources) {
    const day = days.get(date);
    const end = source.theoretical?.endMinutes;
    const actual = source.workSpan?.endMinutes;
    if (source.phtd !== "AGCG" || day.status !== "AGCG" || source.recovery || end == null || !(actual > end)) continue;
    const work = source.activitySegments.filter(isServiceActivity)
      .sort((a,b) => a.startMinutes - b.startMinutes);
    let cursor = source.theoretical.startMinutes;
    const continuous = work.length && work[0].startMinutes === cursor && work.every(x => {
      if (x.startMinutes == null || x.startMinutes > cursor) return false;
      cursor = Math.max(cursor, x.endMinutes);
      return true;
    });
    if (!continuous) {
      flag(date, "Cal comprovar la continuïtat del servei.");
      continue;
    }
    const keys = [[date,end,actual].join("/")];
    if (end >= 1440) keys.push([addDays(date,1),end-1440,actual-1440].join("/"));
    const matches = keys.filter(k => annotations.has(k));
    if (!matches.length) {
      flag(date, "Final posterior al previst sense una anotació coincident.");
      continue;
    }
    candidates.set(date, {matches, minutes:actual-end});
  }
  for (const [date,{matches,minutes}] of candidates) {
    const day = days.get(date);
    Object.assign(day,{special:"MODIFICACION", modificationAccount:"ACTUAL", extraHours:minutes/60});
    day.note += ` Prolongació de ${minutes} min al final del servei.`;
    for (const key of matches) linked.add(key);
    sources.get(date).extension = {minutes, annotationDates:matches.map(k=>annotations.get(k).date)};
  }
  for (const [key,{date}] of annotations) {
    if (!linked.has(key)) flag(date,"No es pot vincular l’anotació a un servei amb el mateix interval.");
  }
}

// Update reviewed dates independently of the rest of the saved year.
// Object field ordering is not semantic and can change on a JSONB round trip.
// Keep array order, values and all fields: only object key order is normalized.
function calendarSummaryFingerprint(day) {
  return JSON.stringify(calendarDaySummary(day), (_key,value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]]))
      : value);
}

function calendarDaySummary(d) {
  return d ? [d.status,d.special || "NINGUNA",Math.round((d.extraHours || 0)*60),
    d.modificationPlacement || "FINAL",d.modificationAccount || "ACTUAL",
    d.customStart || "",d.customEnd || "",d.startExtraMinutes || 0,d.endExtraMinutes || 0,
    d.permissionKind || "",d.officialHolidayMode || "",d.sapRecoveryMinutes || 0,d.sapMixedService || [],
    d.sapIncident || null,d.sapPlusConvenio ?? null,d.sapExplicitValuations || null] : [];
}

// An explicitly valued holiday mode is independent of the other schedule
// details. Add only missing metadata to the same compatible activity, even
// if another field still needs review. Never replace an existing mode.
function enrichMatchingHolidayMode(current, proposed, source) {
  if (current.manualEdited || current.officialHolidayMode ||
      !OFFICIAL_HOLIDAY_WORK_STATUSES.has(current.status) ||
      current.status !== proposed.status || current.baseStatus !== proposed.baseStatus ||
      current.periodId || proposed.periodId ||
      source.holidayModeReview || !source.activityCovered || source.reviewFlags.length ||
      !["PROPORTIONAL","E"].includes(source.officialHolidayMode) ||
      source.officialHolidayMode !== proposed.officialHolidayMode) return current;
  return {...current,officialHolidayMode:source.officialHolidayMode};
}

// Add only SAP-confirmed details to a matching service, never overwrite a
// manual annotation or resolve an actual conflict by ignoring a field.
function enrichMatchingSapService(current, proposed, source) {
  if (current.status !== "AGCG" || proposed.status !== "AGCG" ||
      current.baseStatus !== "AGCG" || proposed.baseStatus !== "AGCG" ||
      current.manualEdited || current.periodId || proposed.periodId ||
      (current.paidExtensionMinutes || 0) !== (proposed.paidExtensionMinutes || 0) ||
      (current.priorOrigin || "") !== (proposed.priorOrigin || "")) return null;
  const next = {...current};
  let changed = false;
  const recovery = source.recovery;
  if (current.sapRecoveryMinutes == null && recovery &&
      proposed.sapRecoveryMinutes === recovery.minutes && recovery.minutes > 0 &&
      current.special === "MODIFICACION" &&
      Math.round((current.extraHours || 0)*60) === recovery.minutes &&
      (current.modificationPlacement || "FINAL") === recovery.placement &&
      (current.modificationAccount || "ACTUAL") === recovery.account) {
    next.sapRecoveryMinutes = recovery.minutes;
    changed = true;
  }
  if (!current.officialHolidayMode && source.officialHolidayMode &&
      source.officialHolidayMode === proposed.officialHolidayMode && !source.holidayModeReview) {
    next.officialHolidayMode = proposed.officialHolidayMode;
    changed = true;
  }
  // Training is already included in the continuous service validated by the
  // importer. Other mixed activities may have separate payroll effects and
  // require their own equivalence evidence before enriching a saved day.
  if (!current.sapMixedService?.length && proposed.sapMixedService?.length &&
      proposed.sapMixedService.every(segment=>segment.description === "Formación Profesional") &&
      source.activityDescriptions.includes("Formación Profesional")) {
    next.sapMixedService = proposed.sapMixedService;
    changed = true;
  }
  return changed && calendarSummaryFingerprint(next) === calendarSummaryFingerprint(proposed)
    ? next : null;
}

export function resolveSapReviewDays(proposal, plan, periods = []) {
  const target = {...plan};
  const pending = new Map(proposal.provenance.filter(source =>
    source.activityCovered && !source.reviewFlags.length).map(source=>[source.date,source]));
  const partial = new Map(proposal.provenance.filter(source=>source.activityCovered&&source.partialInterpretation).map(source=>[source.date,source]));
  const dates = [];
  for (const [month,part] of Object.entries(plan ?? {})) {
    const proposedDays = proposal.yearPlan[month]?.days;
    if (!Array.isArray(part?.days) || !proposedDays) continue;
    const proposals = new Map(proposedDays.map(day=>[day.day,day]));
    const days = part.days.map(day=>{
      if (day.manualEdited) return day;
      const date = `${proposal.year}-${String(month).padStart(2,"0")}-${String(day.day).padStart(2,"0")}`;
      const proposed = proposals.get(day.day);
      const source = pending.get(date);
      if (!source || !proposed || proposed.status === "REVISAR") {
        // Only enrich an already unresolved, unmodified matching day. Do not
        // overwrite personal corrections, linked periods or conflicting evidence.
        if(partial.has(date)&&proposed?.status==="REVISAR"&&day.status==="REVISAR"&&
          day.baseStatus===proposed.baseStatus&&!day.periodId&&!proposed.periodId&&
          (!day.special||day.special==="NINGUNA")&&!day.extraHours&&!day.customStart&&!day.customEnd&&
          !day.startExtraMinutes&&!day.endExtraMinutes&&!day.modificationAccount&&!day.sapIncident&&
          !day.sapMixedService?.length&&!day.officialHolidayMode&&day.sapPlusConvenio===undefined&&
          proposed.sapExplicitValuations){
          const prior=day.sapExplicitValuations||{},next={...prior,...proposed.sapExplicitValuations};
          if(Object.entries(proposed.sapExplicitValuations).some(([k,v])=>k in prior&&prior[k]!==v))return day;
          if(Object.keys(next).length>Object.keys(prior).length){dates.push(date);return {...day,sapExplicitValuations:next};}
        }
        return day;
      }
      if (day.status !== "REVISAR") {
        const holiday = enrichMatchingHolidayMode(day,proposed,source);
        const enriched = enrichMatchingSapService(holiday,proposed,source) || holiday;
        if (enriched === day) return day;
        dates.push(date);
        return enriched;
      }
      let periodId = day.periodId;
      if (proposed.periodId) {
        const period = proposal.periods.find(item=>item.id===proposed.periodId);
        const samePeriod = period && periods.find(item=>
          item.kind===period.kind && item.start===period.start && item.end===period.end &&
          (item.periodYear??"ACTUAL")===(period.periodYear??"ACTUAL") &&
          (item.priorOrigin??null)===(period.priorOrigin??null));
        if (!samePeriod || (periodId && periodId!==samePeriod.id)) return day;
        periodId = samePeriod.id;
      } else if (periodId) return day;
      const note = typeof day.note === "string" ? day.note : "";
      const personal = note.startsWith("SAP CalendarioSet ·") ? note.split("\n\n").slice(1).join("\n\n") : note;
      dates.push(date);
      return {...proposed,...(periodId ? {periodId} : {}),
        ...(personal ? {note:`${proposed.note}\n\n${personal}`} : {})};
    });
    if (days.some((day,index)=>day!==part.days[index])) target[month]={...part,days};
  }
  return {plan:target,periods,dates};
}

export function compareCalendarDays(proposal, plan) {
  const laudos = new Set();
  for (const source of proposal.provenance) {
    const {month,day} = dateParts(source.date);
    const existing = plan?.[month]?.days?.find(d => d.day === day);
    if (existing?.periodId && existing.status === "LAUDO" &&
        proposal.yearPlan[month].days.find(d=>d.day===day)?.status === "LAUDO" &&
        source.activityCovered && !source.reviewFlags.length) laudos.add(existing.periodId);
  }
  return proposal.provenance.map(source => {
    const {month,day} = dateParts(source.date);
    const current = plan?.[month]?.days?.find(d => d.day === day);
    const proposed = proposal.yearPlan[month].days.find(d => d.day === day);
    const minutes = d => Math.round((d.extraHours || 0)*60);
    const mini = current?.status === "MINI" && proposed.status === "RJ" &&
      laudos.has(current.periodId) && current.baseStatus === proposed.baseStatus;
    const same = current && calendarSummaryFingerprint(current) ===
      calendarSummaryFingerprint(mini ? {...proposed,status:"MINI"} : proposed);
    const result = source.reviewFlags.length ? "Revisar" : !source.activityCovered ? "Només teòric" :
      !current ? "Sense calendari" : same ? "Coincideix" : "Diferència";
    const label = d => d ? [d.status === "HUELGA_LEGAL" ? "Vaga legal" :
      d.status === "HUELGA_PARCIAL" ? "Vaga parcial" : d.sapIncident?.label || d.status,
      d.special === "MODIFICACION" ? (d.customStart ? d.customStart+"–"+d.customEnd : minutes(d)+" min") : "",
      d.officialHolidayMode==="E"?"· Festiu oficial E":d.officialHolidayMode==="PROPORTIONAL"?"· Festiu oficial proporcional":""].join(" ").trim() : "—";
    return {date:source.date,result,current:label(current),proposed:label(proposed),
      reviewFlags:source.reviewFlags,
      explanation: proposed.sapIncident?.strike
        ? [ ["Treball",proposed.sapIncident.worked],["Vaga",proposed.sapIncident.strike],
            ["Sense activitat identificada",proposed.sapIncident.gaps] ]
          .map(([label, intervals])=>`${label}: ${intervals.reduce((sum,[start,end])=>sum+end-start,0)} min`).join(" · ")
        : source.partialInterpretation
          ? `Evidència SAP conservada: ${source.partialInterpretation.recognizedSegments} trams reconeguts · ${source.partialInterpretation.explicitValuations.length} conceptes valorats explícitament · efectes laborals pendents`
        : source.recovery
          ? `Recuperació de ${source.recovery.minutes} min ${source.recovery.placement === "INICIO" ? "a l’inici" : "al final"} · Període ${source.recovery.account === "ACTUAL" ? "actual" : "anterior"}`
        : mini && same ? "MINI vinculat al mateix període de laude. SAP indica RJ." :
        source.serviceClock ? `Rellotge de servei ${source.serviceClock.start}–${source.serviceClock.serviceEnd} · Sortida oficial ${source.serviceClock.officialEnd} · ${source.serviceClock.minutes} min` : "",
      extension:source.extension, segments:source.activitySegments};
  });
}

/**
 * Build a reviewable YearPlan proposal from a complete SAP Consultes Bàsiques export.
 * It does not write storage or alter the active calendar. Exact spelling and explicit legend codes can identify known activities; unresolved effects remain reviewable.
 */
export function buildSapCalendarProposal(document, { profile = null, autumnShift = null, sapSchedulePilot = false } = {}) {
  if (!document || typeof document !== "object" || !Number.isInteger(Number(document.ano))) fail("documento o año no válido");
  const year = Number(document.ano);
  if (year < 2000 || year > 2100) fail("año fuera del rango permitido");
  const annual = document.anuales;
  if (!annual || !Array.isArray(annual.calendario) || !Array.isArray(annual.actividades) || !Array.isArray(annual.contingentes) || !Array.isArray(annual.leyenda)) {
    fail("faltan secciones anuales (calendario, actividades, contingentes o leyenda)");
  }
  const expectedDays = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
  if (annual.calendario.length !== expectedDays) fail(`calendario incompleto: se esperaban ${expectedDays} días`);

  const calendarByDate = new Map();
  const phtdCounts = {};
  for (const row of annual.calendario) {
    const date = parseODataDate(row.Date);
    if (!date.startsWith(`${year}-`)) fail("calendario contiene una fecha de otro ejercicio");
    if (calendarByDate.has(date)) fail(`fecha de calendario duplicada: ${date}`);
    const phtd = String(row.Phtd ?? "");
    phtdCounts[phtd || "(vacío)"] = (phtdCounts[phtd || "(vacío)"] || 0) + 1;
    const parts = dateParts(date);
    const theoretical = parseTheoretical(row.Teorico);
    let baseStatus = phtd === "AGCE" ? "AGCG" : phtd;
    const reviewFlags = [];
    if (!BASE_STATUSES.has(baseStatus)) {
      baseStatus = "REVISAR";
      reviewFlags.push(`Phtd SAP no reconocido: ${phtd || "(vacío)"}`);
    }
    let note = `SAP CalendarioSet · Phtd=${phtd || "(vacío)"}`;
    if (theoretical) note += ` · ${theoretical.start}–${theoretical.end}`;
    const day = emptyDay(parts.day, baseStatus, note);
    // Retain the actual SAP service-clock interval separately from personal adjustments.
    if (sapSchedulePilot === true && phtd === "AGCG" && theoretical && theoretical.startMinutes < 1440 &&
        theoretical.minutes > 0 && theoretical.minutes < 1440) {
      day.sapSchedule = {start:formatClock(theoretical.startMinutes),end:formatClock(theoretical.endMinutes),minutes:theoretical.minutes};
    }
    const importedDay = { ...day };
    if (String(row.Teorico ?? "").trim() && !theoretical) {
      reviewFlags.push("Horario teórico SAP no interpretable.");
    }
    if (phtd === "AGCE" && !theoretical) {
      reviewFlags.push("Phtd AGCE sin horario teórico interpretable.");
    }
    calendarByDate.set(date, { date, row, theoretical, day: importedDay, originalDay: day, reviewFlags });
  }
  if (calendarByDate.size !== expectedDays) fail("no se ha podido validar la cobertura completa del calendario");

  const activitiesByDate = groupBy(annual.actividades.map(row => {
    const date = parseActivityDate(row.Campo1);
    if (!date.startsWith(`${year}-`)) fail("actividad fuera del ejercicio solicitado");
    const startMinutes = parseClock(row.Campo2);
    const endMinutes = parseClock(row.Campo3);
    if ((startMinutes == null) !== (endMinutes == null) || (startMinutes != null && endMinutes <= startMinutes)) fail("intervalo de actividad incompleto o invertido");
    return { date, start: row.Campo2 || null, end: row.Campo3 || null, startMinutes, endMinutes, ...recognizeActivity(row.Campo4,annual.leyenda) };
  }), row => row.date);

  const { byDate: valuationsByDate, rows: valuationRows } = parseValuations(document.valoraciones, year);
  const yearPlan = {};
  const provenance = [];
  const periods = [];
  const daysByDate = new Map();
  const provenanceByDate = new Map();
  const reviewBeforeAcceptance = [];
  const unknownActivityDescriptions = new Set();
  const unknownCalendarCodes = new Set();
  const allDates = [...calendarByDate.keys()].sort();

  for (const date of allDates) {
    const entry = calendarByDate.get(date);
    const activitySegments = activitiesByDate.get(date) || [];
    const descriptions = [...new Set(activitySegments.map(segment => segment.description))].sort((a, b) => {
      if (a === "Trabajo") return 1;
      if (b === "Trabajo") return -1;
      return 0;
    });
    const valuationItems = valuationsByDate.get(date) || [];
    const sourceNotes = [];
    const reviewFlags = [...entry.reviewFlags];
    const day = { ...entry.day };
    if (entry.row.Phtd === "AGCE") {
      if (entry.theoretical) {
        day.special = "MODIFICACION";
        day.modificationPlacement = "PERSONALIZADO";
        day.customStart = formatClock(entry.theoretical.startMinutes);
        day.customEnd = formatClock(entry.theoretical.endMinutes);
        sourceNotes.push(`Phtd AGCE + Teorico ${entry.theoretical.start}–${entry.theoretical.end}; customStart/customEnd preservan la jornada ${((entry.theoretical.minutes / 60) | 0)}:${String(entry.theoretical.minutes % 60).padStart(2, "0")} sin inventar una categoría nueva.`);
      } else {
        day.status = "REVISAR";
      }
    }
    const workSegments = activitySegments.filter(segment => isServiceActivity(segment) && segment.startMinutes != null);
    let workSpan = null;
    if (workSegments.length) {
      const startMinutes = Math.min(...workSegments.map(segment => segment.startMinutes));
      const endMinutes = Math.max(...workSegments.map(segment => segment.endMinutes));
      workSpan = { start: formatClock(startMinutes), end: formatClock(endMinutes), startMinutes, endMinutes, minutes: endMinutes - startMinutes };
    }
    const source = {
      date,
      phtd: String(entry.row.Phtd ?? ""),
      theoretical: entry.theoretical ? { start: entry.theoretical.start, end: entry.theoretical.end, minutes: entry.theoretical.minutes, startMinutes: entry.theoretical.startMinutes, endMinutes: entry.theoretical.endMinutes } : null,
      activityCovered: activitySegments.length > 0,
      activityDescriptions: descriptions,
      activitySegments: activitySegments.map(segment => ({ start: segment.start, end: segment.end, description: segment.description, startMinutes: segment.startMinutes, endMinutes: segment.endMinutes,
        ...(segment.literalDescription!==segment.description?{literalDescription:segment.literalDescription,recognition:segment.recognition}:{}) })),
      workSpan,
      valuationCovered: valuationItems.length > 0,
      valuations: {},
      confidence: reviewFlags.length ? 0.5 : activitySegments.length ? 0.99 : 0.6,
      reviewFlags,
      sourceNotes,
    };
    source.valuations = Object.fromEntries([...groupBy(valuationItems, row => row.longText)].map(([name, rows]) => [name, rows.map(row => ({ wagetype: row.wagetype, number: row.number, unit: row.unit }))]));

    if (!activitySegments.length) {
      source.confidence = 0.6;
      source.sourceNotes.push("Solo CalendarioSet; ActividadCalSet no aporta actividad para esta fecha en la extracción.");
    } else {
      mapActivityStatus(day, date, descriptions, activitySegments, valuationItems, reviewFlags, sourceNotes, entry.theoretical);
    }
    const holiday=officialHolidayEvidence(valuationItems);
    // Retain independently established facts even when the labour category
    // cannot be safely inferred. This is local proposal evidence, not a
    // synthetic calendar status or an instruction to overwrite payroll.
    const unresolved=activitySegments.filter(x=>x.recognition==="unresolved");
    if(unresolved.length||entry.day.baseStatus==="REVISAR"||reviewFlags.length){
      source.partialInterpretation={
        baseStatus:BASE_STATUSES.has(entry.day.baseStatus)?entry.day.baseStatus:null,
        theoreticalKnown:!!entry.theoretical,
        recognizedSegments:activitySegments.filter(x=>x.recognition!=="unresolved").length,
        unresolvedSegments:unresolved.length,
        explicitValuations:Object.keys(source.valuations),
        officialHolidayMode:holiday.mode??null,
        unresolvedFields:["activity-effects",...(entry.day.baseStatus==="REVISAR"?["base-status"]:[])]
      };
      source.confidence=0.5;
    }
    if(holiday.mode&&activitySegments.length&&!reviewFlags.length&&
       OFFICIAL_HOLIDAY_WORK_STATUSES.has(day.status)){
      day.officialHolidayMode=holiday.mode;
      source.officialHolidayMode=holiday.mode;
      source.sourceNotes.push("Modalitat de festiu oficial confirmada per les unitats diàries de SAP: "+holiday.mode+".");
    }else if(holiday.mode||holiday.review){
      source.holidayModeReview=holiday.review||"Modalitat de festiu oficial SAP sense activitat de treball compatible.";
    }
    for (const description of descriptions) if (!KNOWN_ACTIVITY_DESCRIPTIONS.has(description)) unknownActivityDescriptions.add(description || "(sin descripción)");
    if (day.baseStatus === "REVISAR") unknownCalendarCodes.add(source.phtd || "(vacío)");
    day.note += reviewFlags.length ? "; Importació SAP: cal revisar la interpretació." : activitySegments.length ? "; Activitat importada des de SAP." : "";
    if (reviewFlags.length) day.status = "REVISAR";
    if(day.status==="REVISAR"&&source.partialInterpretation&&source.activityCovered){
      const explicit=explicitPartialValuations(valuationItems);
      if(Object.keys(explicit).length)day.sapExplicitValuations=explicit;
    }

    const parts = dateParts(date);
    if (!yearPlan[parts.month]) yearPlan[parts.month] = { original: [], days: [], confirmed: false };
    yearPlan[parts.month].original.push({ ...entry.originalDay });
    yearPlan[parts.month].days.push(day);
    daysByDate.set(date, day);
    provenance.push(source);
    provenanceByDate.set(date, source);
  }

  // Only a schedule provided by the service calendar can establish equivalence.
  for (const source of provenance) {
    const {month,day} = dateParts(source.date);
    const proposed = daysByDate.get(source.date);
    const span = source.theoretical;
    if (month !== 10 || source.phtd !== "AGCE" || !span || !autumnShift ||
        proposed.status !== "AGCG" || source.reviewFlags.length) continue;
    const shift = autumnShift(year,month,day);
    if (!shift || shift.start !== formatClock(span.startMinutes) ||
        shift.minutes !== span.minutes || span.endMinutes < 1440 ||
        formatClock(span.endMinutes-60) !== shift.end) continue;
    if (source.workSpan && (source.workSpan.startMinutes !== span.startMinutes ||
        source.workSpan.endMinutes !== span.endMinutes)) continue;
    source.serviceClock = {start: shift.start, officialEnd: shift.end,
      serviceEnd: formatClock(span.endMinutes), minutes: shift.minutes};
    proposed.special = "NINGUNA";
    proposed.modificationPlacement = "FINAL";
    delete proposed.customStart;
    delete proposed.customEnd;
    proposed.note += " Canvi d’hora de tardor. Horari de servei sense endarrerir el rellotge.";
  }
  const consumedRecoveries = attachSameDayRecoveries(daysByDate, provenanceByDate);
  attachExtensions(daysByDate, provenanceByDate, consumedRecoveries);

  const vacationDates = provenance.filter(row => row.activityDescriptions.includes("Vacaciones")).map(row => row.date);
  periods.push(...(contiguousPeriod(vacationDates, { id: `sap-proposal-${year}-vac-current`, kind: "VACACIONES" }) || []));
  const priorVacationDates = provenance.filter(row => row.activityDescriptions.includes("Vacación Period. ante.")).map(row => row.date);
  periods.push(...(contiguousPeriod(priorVacationDates, { id: `sap-proposal-${year}-vac-prior`, kind: "VAC_ANTERIOR", periodYear: "ANTERIOR", priorOrigin: "VACACIONES" }) || []));
  // A laudo starts MINI. Bridge intervening confirmed rests, stop at the
  // next worked/other day or a gap in SAP activity coverage.
  for (let i=0;i<provenance.length;i++) {
    const first=provenance[i], initial=daysByDate.get(first.date);
    if(initial.status!=="LAUDO"||first.reviewFlags.length||!first.activityCovered)continue;
    const members=[];
    for(let j=i+1;j<provenance.length;j++){
      const source=provenance[j], current=daysByDate.get(source.date);
      if(!source.activityCovered||source.reviewFlags.length)break;
      if(current.status==="RJ"&&!source.activityDescriptions.includes("Trabajo")&&
         source.activitySegments.every(x=>x.startMinutes==null&&x.endMinutes==null)){
        members.push(source.date);
      }else if(!["DCOM","FEST"].includes(current.status))break;
    }
    if(!members.length)continue;
    const id=`sap-proposal-${year}-mini-${first.date}`;
    periods.push({id,kind:"MINI",periodYear:"ACTUAL",start:first.date,end:members.at(-1)});
    for(const date of members){
      daysByDate.get(date).status="MINI";
      provenanceByDate.get(date).sourceNotes.push("RJ vinculat al MINI iniciat pel laude.");
    }
  }
  const rjDates = provenance.filter(row => daysByDate.get(row.date)?.status === "RJ").map(row => row.date);
  periods.push(...(contiguousPeriod(rjDates, { id: `sap-proposal-${year}-rj`, kind: "RJ" }) || []));
  periods.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));

  // Link each imported leave day to the explicit period record; rest days inside
  // a leave interval retain their underlying DCOM/FEST status.
  for (const period of periods) {
    for (let date = period.start; date <= period.end; date = addDays(date, 1)) {
      const day = daysByDate.get(date);
      if (day) day.periodId = period.id;
    }
  }

  const parseQuantity = (value, label) => {
    if (value == null || String(value).trim() === "") fail(`contingente ${label} ausente`);
    const number = Number(String(value).trim().replace(",", "."));
    if (!Number.isFinite(number)) fail(`contingente ${label} no numérico`);
    return number;
  };
  const normalizedContingents = annual.contingentes.map(row => ({
    code: String(row.Quotatype ?? ""),
    label: String(row.Quotatext ?? ""),
    entitlement: parseQuantity(row.Entitle, "derecho"),
    assigned: parseQuantity(row.Deduct, "asignado"),
    ordered: parseQuantity(row.Ordered, "ordenado"),
    remaining: parseQuantity(row.Rest, "pendiente"),
    unit: String(row.TimeunitText ?? ""),
    start: row.Deductbegin ? parseODataDate(row.Deductbegin) : null,
    end: row.Deductend ? parseODataDate(row.Deductend) : null,
  }));
  const normalizedLegend = annual.leyenda.map(row => ({
    code: String(row.Awart ?? ""),
    label: String(row.Atext ?? ""),
    colour: String(row.Colorfu ?? ""),
    type: String(row.Type ?? ""),
  }));
  if (new Set(normalizedLegend.map(row => row.code)).size !== normalizedLegend.length) fail("leyenda contiene códigos duplicados");

  const activityDates = [...activitiesByDate.keys()].sort();
  const valuationDates = [...valuationsByDate.keys()].sort();
  const proposalStatusCounts = {};
  for (const month of Object.values(yearPlan)) for (const day of month.days) proposalStatusCounts[day.status] = (proposalStatusCounts[day.status] || 0) + 1;
  const vacationWorkingDays = vacationDates.filter(date => calendarByDate.get(date)?.day.baseStatus === "AGCG").length;
  const vacationRestDays = vacationDates.length - vacationWorkingDays;
  const vacationContingent = normalizedContingents.find(row => /vacaciones/i.test(row.label)) || null;
  const metrics = {
    calendarRows: annual.calendario.length,
    calendarPhtd: phtdCounts,
    activityRows: annual.actividades.length,
    activityDates: activityDates.length,
    activityCoverage: activityDates.length ? [activityDates[0], activityDates.at(-1)] : [],
    valuationRows: valuationRows.length,
    valuationDates: valuationDates.length,
    sharedActivityValuationDates: activityDates.filter(date => valuationsByDate.has(date)).length,
    activityOnlyDates: activityDates.filter(date => !valuationsByDate.has(date)),
    valuationOnlyDates: valuationDates.filter(date => !activitiesByDate.has(date)),
    daysWithoutActivity: expectedDays - activityDates.length,
    dailyCurrentPeriodBalanceRows: valuationRows.filter(row => row.longText === "Cómputo periodo actual").length,
    dailyOrdinaryRows: valuationRows.filter(row => row.longText === "Horas Ordinarias Diurnas").length,
    plusConvenioRows: valuationRows.filter(row => row.longText === "Plus Convenio").length,
    dcomPayrollRows: valuationRows.filter(row => row.longText === "DCOMs").length,
    festPayrollRows: valuationRows.filter(row => row.longText === "Festivos").length,
    vacationPeriodCalendarDays: vacationDates.length,
    vacationWorkingDays,
    vacationRestDays,
    vacationContingent,
    proposalStatusCounts,
    specialAGCE: allDates.filter(date => calendarByDate.get(date).row.Phtd === "AGCE"),
    crossMidnightAnnotations: provenance.filter(row => row.activityDescriptions.includes("Comp. Neg. Periodo Act")).flatMap(row => row.activitySegments.filter(segment => segment.description === "Comp. Neg. Periodo Act").map(segment => ({ date: row.date, start: segment.start, end: segment.end, minutes: segment.endMinutes - segment.startMinutes }))),
  };

  if (unknownCalendarCodes.size) reviewBeforeAcceptance.push(`Codis Phtd de SAP sense equivalència: ${[...unknownCalendarCodes].join(", ")}. Cal revisar-los.`);
  if (unknownActivityDescriptions.size) reviewBeforeAcceptance.push(`Activitats de SAP sense equivalència: ${[...unknownActivityDescriptions].join(", ")}. Cal revisar-les.`);
  const flaggedDates = provenance.filter(row => row.reviewFlags.length).map(row => row.date);
  if (flaggedDates.length) reviewBeforeAcceptance.push(`Cal revisar la interpretació de ${flaggedDates.length} dates: ${flaggedDates.slice(0, 12).join(", ")}${flaggedDates.length > 12 ? "…" : ""}.`);
  if (metrics.daysWithoutActivity) reviewBeforeAcceptance.push(`L’extracció cobreix ${activityDates.length} dates (${metrics.activityCoverage[0]} a ${metrics.activityCoverage[1]}). Els ${metrics.daysWithoutActivity} dies restants només tenen calendari teòric. No consten com a activitat confirmada.`);
  if (vacationContingent && vacationContingent.assigned !== vacationWorkingDays) {
    const pendingLabel = vacationContingent.remaining === 1 ? "pendent" : "pendents";
    reviewBeforeAcceptance.push(`El contingent de vacances de SAP indica ${vacationContingent.entitlement} dies de dret, ${vacationContingent.assigned} assignats i ${vacationContingent.remaining} ${pendingLabel}. El calendari identifica ${vacationWorkingDays} dies laborables de vacances. Es conserven els dos recomptes per separat.`);
  }
  if(provenance.some(row=>row.holidayModeReview))reviewBeforeAcceptance.push("Hi ha modalitats de festiu oficial pendents de revisar: les unitats SAP o l’activitat no són compatibles.");
  if (valuationRows.length) reviewBeforeAcceptance.push("Les hores i unitats valorades per SAP es conserven per separat. Si falta una valoració, no es compta com a zero ni es canvia l’estat del dia.");

  return {
    schemaVersion: 1,
    kind: "computo-yearplan-sap-proposal",
    year,
    source: { origin: String(document.origen || "Consultes Bàsiques TMB - SAP"), extractedAt: String(document.extraido || "") },
    ...(profile ? { profileUsedForValidation: { turn: profile.turn ?? null, contract: profile.contract ?? profile.percent ?? null, fiestaLetter: profile.fiestaLetter ?? profile.letra ?? null } } : {}),
    metrics,
    periods,
    yearPlan,
    provenance,
    contingents: normalizedContingents,
    legend: normalizedLegend,
    reviewBeforeAcceptance,
    confirmed: false,
  };
}

export const sapCalendarImportInternals = Object.freeze({ parseODataDate, parseActivityDate, parseClock, parseTheoretical, formatClock });



// Separate opt-in transfer. Never copy raw rows, arbitrary descriptions or credentials.
export function privateAnnualSnapshot(doc) {
  const {ano,extraido,anuales}=doc;
  const stamp=Date.parse(extraido);
  if(!Number.isInteger(ano)||ano<2020||ano>2100||!Number.isFinite(stamp)) fail("exercici o data invàlids");
  const proposal=buildSapCalendarProposal({...doc,valoraciones:{}});
  const q=proposal.metrics.vacationContingent;
  const rows=proposal.provenance.map(({date,phtd,theoretical,activitySegments})=>[
    date,BASE_STATUSES.has(phtd)||phtd==="AGCE"?phtd:"?",
    theoretical?theoretical.start+" a "+theoretical.end:
      (String(anuales.calendario.find(r=>parseODataDate(r.Date)===date)?.Teorico??"").trim()?"?":""),
    activitySegments.map(({start,end,description})=>[
      start==null?"":String(start).trim(),end==null?"":String(end).trim(),
      KNOWN_ACTIVITY_DESCRIPTIONS.has(description)?description:"?"
    ])
  ]);
  const snapshot={v:1,ano,stamp,rows,quota:q?[q.entitlement,q.assigned,q.ordered,q.remaining]:null};
  if(JSON.stringify(snapshot).length>500000) fail("mida excessiva");
  return snapshot;
}

export function restoreAnnualSnapshot(payload,doc) {
  if(payload?.v!==1||payload.ano!==doc.ano||payload.stamp!==Date.parse(doc.extraido)) return null;
  const {rows,quota}=payload;
  if(!Array.isArray(rows)||rows.length>366||JSON.stringify(payload).length>500000) fail("format incorrecte");
  const anuales={
    calendario:rows.map(([date,Phtd,Teorico])=>({Date:"/Date("+Date.parse(date+"T00:00:00Z")+")/",Phtd,Teorico})),
    actividades:rows.flatMap(([date,,,segments])=>segments.map(([Campo2,Campo3,Campo4])=>({
      Campo1:date.slice(8)+"."+date.slice(5,7)+"."+date.slice(0,4),Campo2,Campo3,Campo4
    }))),
    contingentes:quota?[{Quotatext:"Vacaciones",Entitle:quota[0],Deduct:quota[1],Ordered:quota[2],Rest:quota[3],TimeunitText:"Dies"}]:[],
    leyenda:[]
  };
  const clean=privateAnnualSnapshot({...doc,anuales});
  if(JSON.stringify(clean.rows)!==JSON.stringify(rows)||JSON.stringify(clean.quota)!==JSON.stringify(quota)) fail("format incorrecte");
  return anuales;
}
