// A short-lived user action survives Android returning in another tab. No SAP data is stored.
export const SAP_IMPORT_INTENT_KEY = "computo-sap-import-intent-v1";
export function readSapImportIntent(storage, uid, year, now = Date.now()) {
  try {
    const value = JSON.parse(storage.getItem(SAP_IMPORT_INTENT_KEY) || "null");
    if (!value || value.uid !== uid || value.year !== year ||
        typeof value.after !== "string" || value.after.length > 100 ||
        !Number.isFinite(value.started) || value.started > now ||
        now - value.started > 20 * 60 * 1000) return null;
    return value;
  } catch { return null; }
}
export function beginSapImportIntent(storage, uid, year, after = "", now = Date.now()) {
  if (!uid || !Number.isInteger(year) || year < 2000 || year > 2100) throw Error("invalid import");
  storage.setItem(SAP_IMPORT_INTENT_KEY, JSON.stringify({uid,year,after,started:now}));
}
export function clearSapImportIntent(storage, uid, year) {
  if (readSapImportIntent(storage,uid,year)) storage.removeItem(SAP_IMPORT_INTENT_KEY);
}
