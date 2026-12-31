import { validateSapExport } from "./sap-comparison.js";
import { validateAnnual } from "../public/sap-return/protocol.mjs";

// A local download produced by prepareLocalSapExport may not have an origin
// marker. Accept only the known local document shape, and validate it fully.
// Account ownership remains explicitly confirmed in the manual import UI.
export function prepareManualSapImport(input, year) {
  const localShape = input && typeof input === "object" && !Array.isArray(input) &&
    !Object.hasOwn(input, "origen") &&
    Object.keys(input).length === 4 &&
    ["ano", "extraido", "valoraciones", "anuales"].every(key => Object.hasOwn(input, key));
  const verified = validateSapExport(localShape ? {...input, origen: "Consultes Bàsiques TMB - SAP"} : input);
  if (verified.ano !== year) throw new Error("Este archivo corresponde a "+verified.ano+". Selecciona ese año en Còmput antes de importarlo.");
  const anuales = validateAnnual(verified.anuales, year);
  return {
    ano: verified.ano,
    extraido: verified.extraido,
    valoraciones: Object.fromEntries(Object.entries(verified.valoraciones).map(([key, rows]) => [
      key, rows.map(row => ({
        Date: row.Date, LongText: row.LongText, Number: String(row.Number),
        ...(typeof row.Wagetype === "string" ? {Wagetype: row.Wagetype} : {}),
        ...(typeof row.Tmtype === "string" ? {Tmtype: row.Tmtype} : {}),
      })),
    ])),
    anuales,
  };
}

export function prepareLocalSapExport(record, year) {
  const doc = record?.doc;
  if (!doc || doc.ano !== year || typeof doc.extraido !== "string" || !doc.extraido ||
      !doc.valoraciones || typeof doc.valoraciones !== "object" || Array.isArray(doc.valoraciones)) {
    throw new Error(`No hay una extracción SAP local válida de ${year} en este navegador.`);
  }
  const json = JSON.stringify(doc, null, 2);
  if (!json) throw new Error("No se ha podido preparar el archivo SAP.");
  const annual = doc.anuales;
  const expectedDays = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1 ? 366 : 365;
  const hasAnnualData = !!annual &&
    Array.isArray(annual.calendario) && annual.calendario.length === expectedDays &&
    Array.isArray(annual.actividades) &&
    Array.isArray(annual.contingentes) &&
    Array.isArray(annual.leyenda);
  return {
    filename: `tmb-consultes-${year}.json`,
    json,
    hasAnnualData,
  };
}
