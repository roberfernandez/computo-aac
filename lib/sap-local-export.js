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
