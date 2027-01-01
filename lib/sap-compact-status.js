// Presentation only: a missing comparison or a failed sync is never success.
export function compactSapStatus({working,error,saved,calendarReady,comparableDays,labourReady,completed,calendarIssues,labourIssues,labourPending,theoreticalDays,resolvedCount}){
  const coverage=[theoreticalDays?`${theoreticalDays} dies només teòrics`:"",labourPending?`${labourPending} comprovacions laborals pendents`:""].filter(Boolean).join(" · ");
  if(working)return {kind:"working",label:"Actualització en curs…",detail:""};
  if(error)return {kind:"error",label:"Cal revisar l’actualització",detail:""};
  if(!saved)return {kind:"empty",label:"Encara no hi ha dades SAP",detail:""};
  if(calendarIssues||labourIssues||resolvedCount)return {kind:"attention",label:"Hi ha dades per revisar",detail:[
    calendarIssues?`Calendari: ${calendarIssues} dies`:"",
    labourIssues?`Valoracions: ${labourIssues} diferències`:"",
    resolvedCount?`${resolvedCount} dies amb correcció segura disponible`:"",coverage
  ].filter(Boolean).join(" · ")};
  if(!calendarReady||!labourReady||!comparableDays||!completed)return {kind:"pending",label:"Contrast pendent o parcial",detail:coverage};
  return {kind:"ok",label:"Sense diferències per revisar",detail:coverage};
}
