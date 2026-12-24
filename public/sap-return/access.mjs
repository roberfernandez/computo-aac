// Use the caller's verified identity and bearer token; approval is read through RLS.
export async function sapAccountApproved(user, authorization, {url, key, fetcher=fetch}) {
  if (!user?.id || user.is_anonymous === true) return false;
  if (user.app_metadata?.computo_sap_admin === true) return true;
  const response = await fetcher(url+'/rest/v1/solicitudes_acceso?select=user_id,estado&user_id=eq.'+encodeURIComponent(user.id)+'&estado=eq.aprobado&limit=1', {
    headers:{apikey:key,Authorization:authorization}, cache:'no-store', signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) return false;
  const rows = await response.json();
  return Array.isArray(rows) && rows.some(row=>row.user_id===user.id && row.estado==='aprobado');
}
