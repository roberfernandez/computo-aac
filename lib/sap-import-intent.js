// A short-lived user action survives Android returning in another tab. No SAP data is stored.
export const SAP_IMPORT_INTENT_KEY = "computo-sap-import-intent-v1";
export function readSapImportIntent(storage, uid, year, now = Date.now()) {
  try {
    const value = JSON.parse(storage.getItem(SAP_IMPORT_INTENT_KEY) || "null");
    if (!value || value.uid !== uid || value.year !== year ||
        (value.batch !== undefined && value.batch !== true) ||
        typeof value.after !== "string" || value.after.length > 100 ||
        (value.mode !== undefined && value.mode !== "create" && value.mode !== "update") ||
        ((value.mode === "update" || value.batch) && value.after && !Number.isFinite(Date.parse(value.after))) ||
        !Number.isFinite(value.started) || value.started > now ||
        now - value.started > 20 * 60 * 1000) return null;
    return value;
  } catch { return null; }
}
export function beginSapImportIntent(storage, uid, year, after = "", now = Date.now(), mode = "create", batch = false) {
  if (!uid || !Number.isInteger(year) || year < 2000 || year > 2100 ||
      !["create","update"].includes(mode) ||
      ((mode === "update" || batch) && after && !Number.isFinite(Date.parse(after)))) throw Error("invalid import");
  storage.setItem(SAP_IMPORT_INTENT_KEY, JSON.stringify({uid,year,after,started:now,mode,...(batch?{batch:true}:{})}));
}
// A fresh extraction must be newer than the one the user asked to refresh.
// On a device without a bridge, an empty after value permits the synced private copy.
export function sapImportExtractionReady(intent, stamp) {
  if (typeof stamp !== "string" || !stamp) return false;
  if (intent.mode !== "update" && !intent.batch) return stamp !== intent.after;
  return Number.isFinite(Date.parse(stamp)) &&
    (!intent.after || Date.parse(stamp) > Date.parse(intent.after));
}
export function clearSapImportIntent(storage, uid, year) {
  if (readSapImportIntent(storage,uid,year)) storage.removeItem(SAP_IMPORT_INTENT_KEY);
}
