// La revisió accepta una valoració concreta, no un concepte per sempre.
// Si SAP o Còmput canvien les unitats/dates, torna a quedar pendent.
export function comparisonReviewKey(row){
 if(!/^\d{4}-\d{2}$/.test(row?.period||"")||!row?.id)throw Error("Comparació sense identificador estable.");
 return row.period+":"+row.id;
}
export function comparisonFingerprint(row){
 return JSON.stringify([
  row.period,row.id,row.status,row.sap,row.computed,
  // Legacy reviews did not distinguish inferred zero from explicit zero.
  ...((row.days||[]).some(d=>d.sap===0)?["explicit-zero-v1"]:[]),
  (row.days||[]).map(d=>[d.date,d.sap,d.computed,d.difference]).sort((a,b)=>a[0].localeCompare(b[0]))
 ]);
}
export function isAcceptedReview(row,entry){
 return (row?.status==="diff"||row?.status==="temporal")&&!!entry&&entry.fingerprint===comparisonFingerprint(row);
}
// Review storage groups a concept by month, but the displayed differences
// count dates within each concept. Two dates in April are two differences.
export function differenceDaySummary(rows){
 const groups=new Map();
 for(const row of rows){
  if(row.status!=="diff"&&row.status!=="temporal")continue;
  const key=row.id;
  if(!groups.has(key))groups.set(key,{concept:row.concept,dates:new Set(),months:new Set()});
  const group=groups.get(key);
  for(const day of row.days||[]){group.dates.add(day.date);group.months.add(day.date.slice(0,7));}
 }
 const concepts=[...groups.values()].map(group=>({concept:group.concept,days:group.dates.size,months:group.months.size}));
 return {total:concepts.reduce((sum,group)=>sum+group.days,0),concepts};
}
export function pendingGroup(reason){
 if(/Periodo sin cerrar|Període obert/i.test(reason||""))return "Períodes encara oberts";
 if(/SAP sin valoraciones/i.test(reason||""))return "Sense valoracions de SAP";
 if(/Còmput no disponible|Obre i sincronitza/i.test(reason||""))return "Dades de Còmput no disponibles";
 return "Càlculs o dades pendents de validar";
}

