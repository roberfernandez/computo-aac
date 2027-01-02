"use client";

import {useEffect,useEffectEvent,useRef,useState} from "react";
import {sapBatchYears,createSapBatch,nextSapBatchYear,completeSapBatchYear,saveSapBatch,readSapBatch,clearSapBatch} from "../lib/sap-batch-import.js";
import {beginSapImportIntent,readSapImportIntent,clearSapImportIntent,sapImportExtractionReady} from "../lib/sap-import-intent.js";
import {sameJson,syncComputoStorage,cacheCommittedSapCalendar} from "./computo-sync";
import {storePending,verifiedOwner,verifiedSapIdentity} from "../public/sap-return/storage.mjs";
import {readSharedSession,SUPABASE_PUBLIC_KEY,SUPABASE_URL} from "./tmb-session";
import {comparisonReviewKey,comparisonFingerprint,isAcceptedReview,differenceDaySummary} from "@/lib/sap-difference-reviews";
import {compareSapToComputo,sapChangeCount} from "@/lib/sap-comparison";
import {decideSapCloudSync,minimalSapRecord,readSapCloudPayload,sapCloudByteSize,sapCloudKey,MAX_SAP_CLOUD_BYTES} from "@/lib/sap-cloud-sync";
import {privateAnnualSnapshot,restoreAnnualSnapshot,buildSapCalendarProposal,compareCalendarDays,resolveSapReviewDays} from "../lib/sap-calendar-import.js";
import {prepareLocalSapExport,prepareManualSapImport} from "../lib/sap-local-export.js";
import {compactSapStatus} from "../lib/sap-compact-status.js";

type ValueRow = {Date:string;LongText:string;Number:string;Wagetype?:string;Tmtype?:string};
type SapAnnualData = {
  calendario:Record<string,unknown>[];
  actividades:Record<string,unknown>[];
  contingentes:Record<string,unknown>[];
  leyenda:Record<string,unknown>[];
};
type ExportDoc = {ano:number;extraido:string;valoraciones:Record<string,ValueRow[]>;anuales?:SapAnnualData};
type StoredDoc = {remoteAnnual?:boolean;key:string;doc:ExportDoc;history:{extraido:string;cambios:number}[];sha256?:string};
type Difference = {period:string;id:string;concept:string;unit:string;sap:number|null;computed:number|null;difference:number|null;days:{date:string;sap:number;computed:number;difference:number;sapMissing?:boolean}[];note:string;status:string;reason:string;pendingDates:string[]};
type Reviewed = {fingerprint:string;note:string;reviewedAt:string};
type ReviewMap = Record<string,Reviewed>;
const DB_NAME="computo-sap-private-v1",STORE="exports";
type LocalExportStatus="checking"|"ready"|"missing"|"incomplete"|"error";
type LocalExportEntry={record:StoredDoc|null;status:LocalExportStatus;message:string};
// Fixed entries for the real SAP exercises currently supported (extend when a new year is available).
const SAP_EXPORT_YEARS=[2020,2021,2022,2023,2024,2025,2026] as const;
const SAP_BRIDGE_ANDROID_APK="/computo-aac/downloads/computo-pont-tmb-v0.3.6.apk";
const dayFmt=(date:string)=>new Date(date).toLocaleString("es-ES",{dateStyle:"medium",timeStyle:"short"});
function openPrivateDb():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB_NAME,2);
    r.onupgradeneeded=()=>{for(const name of [STORE,"pending","tests"])if(!r.result.objectStoreNames.contains(name))r.result.createObjectStore(name,{keyPath:"key"});};
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error||Error("No hay acceso al almacenamiento local."));
  });
}
async function getSaved(uid:string,year:number):Promise<StoredDoc|null>{
  const db=await openPrivateDb();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,"readonly"),req=tx.objectStore(STORE).get(uid+":"+year);
    req.onsuccess=()=>resolve(req.result||null);
    req.onerror=()=>reject(req.error);
  });}finally{db.close();}
}
// The one-month check lives in its own store, never in the annual copy.
async function readOctoberTest(uid:string):Promise<null|{records:number;extracted:string}>{
  const db=await openPrivateDb();
  try{
    return await new Promise((resolve,reject)=>{
      const request=db.transaction("tests","readonly").objectStore("tests").get(uid+":2026-10");
      request.onsuccess=()=>{
        const doc=request.result?.doc,rows=doc?.valoraciones?.["2026-10"];
        resolve(Array.isArray(rows)?{records:rows.length,extracted:doc.extraido}:null);
      };
      request.onerror=()=>reject(request.error);
    });
  }finally{db.close();}
}
async function replaceSaved(uid:string,doc:ExportDoc):Promise<{record:StoredDoc;cambios:number}>{
  const db=await openPrivateDb();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
      const req=store.get(uid+":"+doc.ano);
      let result:{record:StoredDoc;cambios:number}|null=null;
      let stopped=false;
      req.onsuccess=()=>{
        const old=(req.result||null) as StoredDoc|null;
        if(old && Date.parse(doc.extraido)<Date.parse(old.doc.extraido)){
          stopped=true;tx.abort();return;
        }
        const preservedAnnual=!doc.anuales&&old?.doc.anuales&&old.doc.extraido===doc.extraido
          ?old.doc.anuales:undefined;
        const storedDoc:ExportDoc=doc.anuales?doc:preservedAnnual?{...doc,anuales:preservedAnnual}:doc;
        const cambios=old?sapChangeCount(old.doc,storedDoc):0;
        const record:StoredDoc={
          key:uid+":"+doc.ano,doc:storedDoc,
          history:[...(old?.history||[]),{extraido:doc.extraido,cambios}].slice(-12),
          ...(preservedAnnual&&old?.sha256?{sha256:old.sha256}:{})
        };
        store.put(record);result={record,cambios};
      };
      tx.oncomplete=()=>result?resolve(result):reject(Error("No se ha guardado el archivo."));
      tx.onabort=()=>reject(Error(stopped?"La extracción es anterior a la guardada. Se conserva la versión más reciente.":"No se ha podido guardar la extracción."));
      tx.onerror=()=>reject(tx.error||Error("Error de almacenamiento local."));
    });
  }finally{db.close();}
}

type CloudSapRecord={version:1;doc:ExportDoc;history:StoredDoc["history"]};
// The existing approved-account RLS on computo_sync isolates annual SAP snapshots.
// Only the reduced valuations (not the TMB calendar or SAP credentials) are sent.
async function loadPrivateSap(uid:string,year:number):Promise<CloudSapRecord|null>{
  const session=await reviewSession(uid);
  const response=await fetch(SUPABASE_URL+"/rest/v1/computo_sync?user_id=eq."+encodeURIComponent(uid)+"&storage_key=eq."+encodeURIComponent(sapCloudKey(year))+"&select=payload",{
    headers:reviewHeaders(session.access_token),cache:"no-store",signal:AbortSignal.timeout(15000)
  });
  if(!response.ok)throw Error("No s'ha pogut consultar la còpia SAP del núvol ("+response.status+").");
  const rows=await response.json();
  if(!Array.isArray(rows))throw Error("Resposta SAP del núvol desconeguda.");
  return rows[0]?.payload?readSapCloudPayload(rows[0].payload,year) as CloudSapRecord:null;
}
async function uploadPrivateSap(uid:string,year:number,local:StoredDoc):Promise<boolean>{
  const payload=minimalSapRecord(local,year) as CloudSapRecord;
  if(sapCloudByteSize(payload)>MAX_SAP_CLOUD_BYTES)throw Error("Les valoracions SAP superen la mida màxima de sincronització.");
  // Re-read immediately before writing so an older extraction cannot normally replace
  // a newer one saved by another device. Equal-date divergences remain local.
  const latest=await loadPrivateSap(uid,year);
  if(latest){
    const decision=decideSapCloudSync({doc:payload.doc},latest);
    if(decision==="download"||decision==="same")return false;
    if(decision==="conflict")throw Error("Hi ha dues còpies SAP diferents amb la mateixa data. No s'ha sobreescrit cap dada.");
  }
  const session=await reviewSession(uid);
  const response=await fetch(SUPABASE_URL+"/rest/v1/computo_sync?on_conflict=user_id,storage_key",{
    method:"POST",headers:{...reviewHeaders(session.access_token),Prefer:"resolution=merge-duplicates,return=minimal"},
    body:JSON.stringify({user_id:uid,storage_key:sapCloudKey(year),payload,updated_at:new Date().toISOString()}),
    signal:AbortSignal.timeout(20000)
  });
  if(!response.ok)throw Error("No s'ha pogut desar la còpia SAP privada ("+response.status+").");
  return true;
}
async function adoptPrivateSap(uid:string,year:number,cloud:CloudSapRecord):Promise<StoredDoc>{
  const db=await openPrivateDb();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
      const key=uid+":"+year,request=store.get(key);
      let result:StoredDoc|null=null;
      request.onsuccess=()=>{
        const current=(request.result||null) as StoredDoc|null;
        const decision=decideSapCloudSync(current,cloud);
        if(decision==="upload"||decision==="same"){
          result=current;return;
        }
        if(decision==="conflict"){tx.abort();return;}
        if(current){
          // Preserve the previous complete local copy, even when the cloud is newer.
          store.put({...current,key:key+":cloud-backup:"+Date.now()});
        }
        const preservedAnnual=current?.doc?.extraido===cloud.doc.extraido?current.doc.anuales:undefined;
        const record:StoredDoc={key,doc:preservedAnnual?{...cloud.doc,anuales:preservedAnnual}:cloud.doc,history:cloud.history.slice(-12),
          ...(preservedAnnual&&current?.sha256?{sha256:current.sha256}:{})};
        store.put(record);result=record;
      };
      tx.oncomplete=()=>result?resolve(result):reject(Error("No s'ha pogut carregar la còpia SAP del núvol."));
      tx.onabort=()=>reject(Error("Conflicte de còpies SAP. Es conserva la còpia local."));
      tx.onerror=()=>reject(tx.error||Error("No s'ha pogut guardar la còpia SAP recuperada."));
    });
  }finally{db.close();}
}
async function synchronizePrivateSap(uid:string,year:number):Promise<StoredDoc|null>{
  // Never delete an existing local snapshot on a network/authentication failure.
  const local=await getSaved(uid,year);
  const remote=await loadPrivateSap(uid,year);
  const safeLocal=local?{...local,...minimalSapRecord(local,year)}:null;
  const decision=decideSapCloudSync(safeLocal,remote);
  if(decision==="empty"||decision==="same")return local;
  if(decision==="conflict")throw Error("Dues còpies SAP diferents amb la mateixa extracció. Es conserven sense substituir.");
  if(decision==="download"){
    if(!remote)throw Error("Falta la còpia SAP remota.");
    return adoptPrivateSap(uid,year,remote);
  }
  if(!local)throw Error("Falta la còpia SAP local.");
  await uploadPrivateSap(uid,year,local);
  // A newer cloud snapshot can appear between the initial read and the upload guard.
  const newer=await loadPrivateSap(uid,year);
  if(newer&&decideSapCloudSync(safeLocal,newer)==="download")return adoptPrivateSap(uid,year,newer);
  return local;
}

function localFacts(year:number):unknown{
  try{return JSON.parse(localStorage.getItem("metro-payroll-facts-v1-"+year)||"null");}
  catch{return null;}
}
const showNum=(n:number|null)=>n===null?"—":n.toLocaleString("es-ES",{minimumFractionDigits:0,maximumFractionDigits:2});
function reviewStorageKey(year:number){return "metro-sap-reviewed-v1-"+year;}
function reviewHeaders(token:string){return {apikey:SUPABASE_PUBLIC_KEY,Authorization:"Bearer "+token,"Content-Type":"application/json"};}
async function reviewSession(uid:string){
 const session=readSharedSession();
 if(!session||await verifiedOwner()!==uid)throw Error("Cal iniciar sessió amb el teu compte autoritzat.");
 return session;
}
function vacationSummaryFromProposal(proposal:SapCalendarProposal):SapVacationSummary|null{
 const contingent=proposal.contingents?.find(row=>/vacaciones/i.test(row.label))||proposal.metrics.vacationContingent;
 if(!contingent)return null;
 const full=proposal.contingents?.find(row=>/vacaciones/i.test(row.label));
 const numbers=[contingent.entitlement,contingent.assigned,full?.ordered??0,contingent.remaining];
 if(numbers.some(value=>!Number.isFinite(Number(value))||Number(value)<0))return null;
 const working=Number(proposal.metrics.vacationWorkingDays);
 const rest=Number(proposal.metrics.vacationRestDays??0);
 const calendar=Number(proposal.metrics.vacationPeriodCalendarDays??working+rest);
 if(![working,rest,calendar].every(Number.isFinite))return null;
 return {
  entitlement:Number(contingent.entitlement),assigned:Number(contingent.assigned),
  ordered:Number(full?.ordered??0),remaining:Number(contingent.remaining),
  vacationWorkingDays:working,vacationRestDays:rest,vacationCalendarDays:calendar,
  label:String(contingent.label||"Vacaciones"),unit:String(full?.unit||contingent.unit||"Días"),
  start:full?.start??null,end:full?.end??null
 };
}
async function readAnnualVacationSummary(uid:string,year:number):Promise<SapVacationSummary|null>{
 const session=await reviewSession(uid),key="metro-sap-calendar-v1-"+year;
 const response=await fetch(SUPABASE_URL+"/rest/v1/computo_sync?user_id=eq."+encodeURIComponent(uid)+
  "&storage_key=eq."+encodeURIComponent(key)+"&select=payload",{
   headers:reviewHeaders(session.access_token),cache:"no-store",signal:AbortSignal.timeout(15000)
  });
 if(!response.ok)throw Error("No s'ha pogut llegir el contingent SAP privat.");
 const payload=(await response.json())[0]?.payload;
 if(payload?.v!==1||payload.ano!==year||!Array.isArray(payload.rows)||payload.rows.length>366||
   !Array.isArray(payload.quota)||payload.quota.length!==4)return null;
 const quota=payload.quota.map(Number);
 if(quota.some(value=>!Number.isFinite(value)||value<0))return null;
 const vacationRows=payload.rows.filter((row:any)=>Array.isArray(row)&&
  typeof row[0]==="string"&&Array.isArray(row[3])&&
  row[3].some((segment:any)=>Array.isArray(segment)&&segment[2]==="Vacaciones"));
 const working=vacationRows.filter((row:any)=>row[1]==="AGCG").length;
 return {
  entitlement:quota[0],assigned:quota[1],ordered:quota[2],remaining:quota[3],
  vacationWorkingDays:working,vacationRestDays:vacationRows.length-working,
  vacationCalendarDays:vacationRows.length,label:"Vacaciones",unit:"Días",start:null,end:null
 };
}
async function annualTransfer(uid:string,doc:ExportDoc,send=false){
 const session=await reviewSession(uid);
 const key="metro-sap-calendar-v1-"+doc.ano;
 const base=SUPABASE_URL+"/rest/v1/computo_sync";
 const filter="?user_id=eq."+encodeURIComponent(uid)+"&storage_key=eq."+key;
 const headers=reviewHeaders(session.access_token);
 const response=await fetch(base+filter+"&select=payload",{headers,cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error();
 const prior=(await response.json())[0]?.payload;
 if(!send)return prior?restoreAnnualSnapshot(prior,doc):null;
 const payload=privateAnnualSnapshot(doc);
 restoreAnnualSnapshot(payload,doc);
 if(prior){
   if(prior.v!==1||!Number.isSafeInteger(prior.stamp)||prior.stamp>payload.stamp)throw Error();
   if(prior.stamp===payload.stamp){
     if(!restoreAnnualSnapshot(prior,doc)||JSON.stringify(prior.rows)!==JSON.stringify(payload.rows)||JSON.stringify(prior.quota)!==JSON.stringify(payload.quota))throw Error();
     return null;
   }
 }
 const data={payload,updated_at:new Date().toISOString()};
 const write=await fetch(base+(prior?filter+"&payload->>stamp=eq."+prior.stamp+"&select=storage_key":"?select=storage_key"),{
   method:prior?"PATCH":"POST",headers:{...headers,Prefer:"return=representation"},
   body:JSON.stringify(prior?data:{...data,user_id:uid,storage_key:key}),signal:AbortSignal.timeout(20000)
 });
 if(!write.ok||(await write.json())[0]?.storage_key!==key)throw Error();
 return null;
}
async function loadPrivateReviews(uid:string,year:number):Promise<ReviewMap>{
 const session=await reviewSession(uid),key=encodeURIComponent(reviewStorageKey(year));
 const response=await fetch(SUPABASE_URL+"/rest/v1/computo_sync?user_id=eq."+encodeURIComponent(uid)+"&storage_key=eq."+key+"&select=payload",{
  headers:reviewHeaders(session.access_token),cache:"no-store"
 });
 if(!response.ok)throw Error("No s'han pogut carregar les revisions privades ("+response.status+").");
 const rows=await response.json(),payload=rows[0]?.payload;
 return payload?.version===1&&payload.reviews&&typeof payload.reviews==="object"&&!Array.isArray(payload.reviews)?payload.reviews:{};
}
async function savePrivateReviews(uid:string,year:number,reviews:ReviewMap){
 const session=await reviewSession(uid);
 const response=await fetch(SUPABASE_URL+"/rest/v1/computo_sync?on_conflict=user_id,storage_key",{
  method:"POST",headers:{...reviewHeaders(session.access_token),Prefer:"resolution=merge-duplicates,return=minimal"},
  body:JSON.stringify({user_id:uid,storage_key:reviewStorageKey(year),payload:{version:1,reviews},updated_at:new Date().toISOString()})
 });
 if(!response.ok)throw Error("No s'ha pogut desar la revisió privada ("+response.status+").");
}
export type SapCalendarProposal = {
  year:number;
  yearPlan:Record<number,{original:Record<string,unknown>[];days:Record<string,unknown>[];confirmed:boolean}>;
  periods:{id:string;kind:string;start:string;end:string;periodYear?:string;priorOrigin?:string}[];
  contingents?:{code:string;label:string;entitlement:number;assigned:number;ordered:number;remaining:number;unit:string;start:string|null;end:string|null}[];
  metrics:{calendarRows:number;activityRows:number;activityDates:number;daysWithoutActivity:number;vacationWorkingDays:number;vacationRestDays?:number;vacationPeriodCalendarDays?:number;vacationContingent?:{entitlement:number;assigned:number;remaining:number;label:string;unit?:string}|null;proposalStatusCounts:Record<string,number>};
  reviewBeforeAcceptance:string[];
};
type ComparisonDay = {
  date:string;result:string;explanation?:string;current:string;proposed:string;
  extension?:{minutes:number;annotationDates:string[]};
  segments:{start:string|null;end:string|null;description:string}[];
  reviewFlags:string[];
};
function CalendarComparison({rows}:{rows:ComparisonDay[]}){
  const attention=rows.filter(row=>row.result==="Diferència"||row.result==="Revisar");
  const reviewsByReason = new Map<string,string[]>();
  for (const row of rows) {
    for (const reason of new Set(row.reviewFlags)) {
      const dates = reviewsByReason.get(reason) ?? [];
      dates.push(row.date);
      reviewsByReason.set(reason,dates);
    }
  }
  const groups=[
    {label:"Diferències i revisions",days:attention},
    {label:"MINI i laude",days:rows.filter(row=>/MINI|LAUDO/.test(row.proposed))},
    {label:"Prolongacions vinculades",days:rows.filter(row=>row.extension)},
    {label:"Equivalències i aclariments",days:rows.filter(row=>row.explanation)},
    {label:"Tots els dies",days:rows}
  ];
  return <section className="space-y-2 rounded-lg border border-[#71d7cc]/40 p-3 text-xs">
    <h4 className="font-semibold text-[#71d7cc]">{attention.length? "Hi ha diferències per revisar":rows.some(r=>r.result==="Coincideix")?"Els dies comparats coincideixen":"Sense dies comparables"}</h4>
    <p>Es comparen estats i modificacions de jornada.</p>
    <p>{["Coincideix","Diferència","Revisar","Només teòric","Sense calendari"].map(label=>
      <span className="mr-3 inline-block" key={label}>{label} · {rows.filter(r=>r.result===label).length}</span>)}</p>
    {reviewsByReason.size>0&&<details>
      <summary className="cursor-pointer py-2 font-semibold">Motius de revisió ({reviewsByReason.size})</summary>
      {Array.from(reviewsByReason,([reason,dates])=><div className="border-t border-white/15 py-2" key={reason}>
        <p>{reason} · {dates.length}</p>
        <p className="text-white/70">{dates.map(date=>date.split("-").reverse().join("/")).join(", ")}</p>
      </div>)}
    </details>}
    {groups.map(({label,days})=><details key={label} open={label==="Diferències i revisions"&&days.length>0}>
      <summary className="cursor-pointer py-2 font-semibold">{label} ({days.length})</summary>
      <div className="max-h-80 overflow-y-auto">
        {days.map(row=><details className="border-t border-white/15 py-2" key={row.date}>
          <summary className="cursor-pointer break-words">{row.date.split("-").reverse().join("/")} · {row.result}
            <span className="block">Còmput · {row.current}</span><span className="block">SAP · {row.proposed}</span>
            {row.explanation&&<span className="block text-[#71d7cc]">{row.explanation}</span>}
          </summary>
          {row.reviewFlags.map((reason,i)=><p key={i} className="text-amber-100">{reason}</p>)}
          {row.extension&&<p>Final de servei +{row.extension.minutes} min · Anotació SAP {row.extension.annotationDates.join(", ")}</p>}
          {row.segments.map((seg,i)=><p key={i} className="break-words">{seg.start} {seg.end} · {seg.description}</p>)}
        </details>)}
      </div>
    </details>)}
  </section>;
}
type CalendarChangeChoice={key:string;before:string;stamp?:string;resolvedCount?:number};
export type SapVacationSummary = {
  entitlement:number;assigned:number;ordered:number;remaining:number;
  vacationWorkingDays:number;vacationRestDays:number;vacationCalendarDays:number;
  label:string;unit:string;start:string|null;end:string|null;
};
type SapReviewPanelProps={onNavigateYear?:(year:number)=>void;calendarReady?:boolean;proposalContext?:string;onImported?:(target:{plan:unknown;periods:unknown})=>void;onVacationSummary?:(sourceYear:number,summary:SapVacationSummary|null)=>void;year:number;facts?:unknown;currentPlan?:unknown;autumnShift?:(year:number,month:number,day:number)=>{start:string;end:string;minutes:number}|undefined;calendarExists?:boolean;currentPeriods:unknown;onPilot:(enabled:boolean)=>void};
export default function SapReviewPanel({year,facts,calendarReady=true,proposalContext="",currentPlan,autumnShift,calendarExists=false,currentPeriods,onPilot,onImported,onNavigateYear,onVacationSummary}:SapReviewPanelProps){
  const reportVacationSummary=useEffectEvent((sourceYear:number,summary:SapVacationSummary|null)=>onVacationSummary?.(sourceYear,summary));
  const [auth,setAuth]=useState<"checking"|"owner"|"hidden">("checking");
  const [adminPilot,setAdminPilot]=useState(false);
  const [uid,setUid]=useState("");
  const [desktopBridge,setDesktopBridge]=useState(false);
  const [bridgePlatform,setBridgePlatform]=useState<"checking"|"android"|"desktop"|"unsupported">("checking");
  const [androidGuide,setAndroidGuide]=useState(false);
  const [confirm,setConfirm]=useState<CalendarChangeChoice|null>(null);
  const [copies,setCopies]=useState<{storage_key:string;updated_at:string}[]>([]);
  const [historyError,setHistoryError]=useState(false);
  const [changing,setChanging]=useState(false);
  const [swapError,setSwapError]=useState("");
  const [localExports,setLocalExports]=useState<Record<number,LocalExportEntry>>({});
  useEffect(()=>{
    if(auth!=="owner"||!uid)return;
    onPilot(true);
    let active=true;
    void (async()=>{
      const session=await reviewSession(uid);
      const response=await fetch(SUPABASE_URL+"/rest/v1/computo_sync?select=storage_key,updated_at&user_id=eq."+encodeURIComponent(uid)+"&storage_key=like.private-sap-restore-v1-"+year+"-*&order=updated_at.desc",{
        headers:reviewHeaders(session.access_token),cache:"no-store",signal:AbortSignal.timeout(15000)
      });
      if(!response.ok)throw Error();
      const rows=await response.json();
      if(active)setCopies(rows);
    })().catch(()=>{if(active)setHistoryError(true);});
    return()=>{active=false;};
  },[auth,uid,year,onPilot]);
  const [saved,setSaved]=useState<StoredDoc|null>(null);
  const [octoberResult,setOctoberResult]=useState<null|{uid:string;records:number;extracted:string}>(null);
  useEffect(()=>{
    if(auth!=="owner"||!uid||!adminPilot||bridgePlatform!=="android")return;
    let active=true;
    const refresh=()=>{
      void readOctoberTest(uid).then(result=>{
        if(active)setOctoberResult(result?{...result,uid}:null);
      }).catch(()=>{if(active)setOctoberResult(null)});
    };
    refresh();
    window.addEventListener("focus",refresh);
    return()=>{active=false;window.removeEventListener("focus",refresh)};
  },[auth,uid,adminPilot,bridgePlatform]);
  useEffect(()=>{
    let active=true;
    if(auth!=="owner"||!uid||!adminPilot){
      setLocalExports({});
      return()=>{active=false;};
    }
    setLocalExports(Object.fromEntries(SAP_EXPORT_YEARS.map(exportYear=>[
      exportYear,{record:null,status:"checking",message:"Comprobando almacenamiento local…"}
    ])));
    void Promise.all(SAP_EXPORT_YEARS.map(async exportYear=>{
      try{
        const record=await getSaved(uid,exportYear);
        const valid=record?.doc?.ano===exportYear?record:null;
        const complete=valid?prepareLocalSapExport(valid,exportYear).hasAnnualData:false;
        const status:LocalExportStatus=!valid?"missing":complete?"ready":"incomplete";
        const message=!valid
          ?"No hay una extracción SAP local para este ejercicio."
          :complete
            ?"Extracción anual completa disponible."
            :"La extracción existe, pero no contiene el calendario anual completo.";
        return [exportYear,{record:valid,status,message}] as const;
      }catch{
        return [exportYear,{record:null,status:"error",message:"No se ha podido leer el almacenamiento local de SAP."}] as const;
      }
    })).then(entries=>{
      if(active)setLocalExports(Object.fromEntries(entries));
    });
    return()=>{active=false;};
  },[auth,uid,adminPilot,saved]);

  const [sapSyncState,setSapSyncState]=useState<"checking"|"empty"|"synced"|"offline"|"error">("checking");
  const [sapSyncError,setSapSyncError]=useState("");
  const [annualMessage,setAnnualMessage]=useState("");
  const [sendingAnnual,setSendingAnnual]=useState(false);
  async function sendAnnual(){
    if(!saved?.doc.anuales||saved.remoteAnnual||saved.doc.ano!==year||sendingAnnual)return;
    setSendingAnnual(true);
    try{
      await annualTransfer(uid,saved.doc,true);
      setAnnualMessage("Còpia privada desada. Obre o recarrega Còmput a l’altre dispositiu amb el mateix compte i any.");
    }catch{setAnnualMessage("No s’ha pogut desar la còpia. Comprova la connexió i si hi ha una extracció més recent.");}
    finally{setSendingAnnual(false);}
  }
  const [sapSyncRetry,setSapSyncRetry]=useState(0);
  const [checked,setChecked]=useState(false);
  const [busy,setBusy]=useState(false);
  const [directImport,setDirectImport]=useState(false);
  const [importTick,setImportTick]=useState(0);
  const importInFlight=useRef(false);
  const launchInFlight=useRef(false);
  const currentExercise=new Date().getFullYear();
  const availableBatchYears=sapBatchYears(currentExercise);
  const [selectedYears,setSelectedYears]=useState<number[]>([Math.min(currentExercise,Math.max(2020,year))]);
  const [batch,setBatch]=useState<ReturnType<typeof createSapBatch>|null>(null);
  const batchNavigationKey="computo-sap-batch-next-v1:"+uid;
  const batchNext=batch?nextSapBatchYear(batch):null;
  useEffect(()=>{
    if(auth!=="owner"||!uid)return;
    const refresh=()=>setBatch(readSapBatch(localStorage,uid,currentExercise));
    queueMicrotask(refresh);
    window.addEventListener("focus",refresh);
    window.addEventListener("storage",refresh);
    return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("storage",refresh);};
  },[auth,uid,currentExercise]);
  function navigateBatch(next:number){
    if(!onNavigateYear)return;
    sessionStorage.setItem(batchNavigationKey,String(next));
    onNavigateYear(next);
  }
  function finishBatchYear(){
    const checkpoint=readSapBatch(localStorage,uid,currentExercise);
    if(!checkpoint||nextSapBatchYear(checkpoint)!==year)return;
    const completedBatch=completeSapBatchYear(checkpoint,year);
    saveSapBatch(localStorage,uid,completedBatch);
    setBatch(completedBatch);
    const next=nextSapBatchYear(completedBatch);
    if(next!==null)navigateBatch(next);
  }
  const [notice,setNotice]=useState("");
  const [calendarProposal,setCalendarProposal]=useState<SapCalendarProposal|null>(null);
  const [calendarProposalSource,setCalendarProposalSource]=useState<{year:number;extraido:string;sha256:string;context?:string}|null>(null);
  const [calendarProposalError,setCalendarProposalError]=useState("");
  const [expanded,setExpanded]=useState(false);
  const [revision,setRevision]=useState(0);
  const [reviews,setReviews]=useState<ReviewMap>({});
  const [reviewState,setReviewState]=useState<"loading"|"ready"|"error">("loading");
  const [reviewSaving,setReviewSaving]=useState("");
  const [reviewDrafts,setReviewDrafts]=useState<Record<string,string>>({});
  useEffect(()=>{
    let active=true;
    const ua=navigator.userAgent;
    queueMicrotask(()=>{
      if(!active)return;
      setBridgePlatform(/Android/i.test(ua)?"android":/Windows|Macintosh|Linux/i.test(ua)?"desktop":"unsupported");
      const url=new URL(window.location.href);
      if(/Android/i.test(ua)&&url.searchParams.get("pont")==="instala-android"){
        url.searchParams.delete("pont");
        window.history.replaceState(window.history.state,"",url.href);
        setAndroidGuide(true);
        setNotice("No s'ha pogut obrir el pont Android. Segueix les instruccions d'instal·lació i torna a provar-ho.");
      }
    });
    const onDesktopBridge=(event:MessageEvent)=>{
      if(event.source!==window||event.origin!==window.location.origin||
        event.data?.source!=="computo-sap-chrome-v1")return;
      if(event.data.type==="ready")setDesktopBridge(true);
      else if(["started","status","error"].includes(event.data.type)&&typeof event.data.message==="string")
        setNotice(event.data.message.slice(0,240));
    };
    window.addEventListener("message",onDesktopBridge);
    window.postMessage({source:"computo-sap-web-v1",type:"ping"},window.location.origin);
    return()=>{active=false;window.removeEventListener("message",onDesktopBridge);};
  },[]);
  useEffect(()=>{
    let active=true,seq=0,previous="",owner="";
    let retry:number|undefined;
    function hide(){
      setAuth("hidden");setUid("");setAdminPilot(false);onPilot(false);
      setSaved(null);setCopies([]);setReviews({});setConfirm(null);
      setCalendarProposal(null);setNotice("");setReviewDrafts({});
    }
    const check=async(attempt=0)=>{
      if(!active)return;
      window.clearTimeout(retry);
      const request=++seq;
      const session=readSharedSession();
      if(previous!==session?.access_token)hide();
      previous=session?.access_token||"";
      if(session){
        try{
          const identity=await verifiedSapIdentity();
          const id=identity.id;
          if(!active||request!==seq)return;
          if(readSharedSession()?.access_token!==session.access_token){hide();retry=window.setTimeout(refresh,200);return;}
          if(id){
            if(owner&&id!==owner){hide();window.location.reload();return;}
            owner=id;setUid(id);setAdminPilot(identity.admin);setAuth("owner");return;
          }
        }catch{if(!active||request!==seq)return;}
      }
      hide();
      if(attempt<2)retry=window.setTimeout(()=>void check(attempt+1),attempt===0?1500:5000);
    };
    const refresh=()=>{if(!document.hidden)void check();};
    const changed=()=>{if((readSharedSession()?.access_token||"")!==previous)void check();};
    queueMicrotask(refresh);
    window.addEventListener("storage",changed);
    window.addEventListener("online",refresh);
    window.addEventListener("pageshow",refresh);
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return()=>{
      active=false;window.clearTimeout(retry);
      window.removeEventListener("storage",changed);
      window.removeEventListener("online",refresh);
      window.removeEventListener("pageshow",refresh);
      window.removeEventListener("focus",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[onPilot]);
  useEffect(()=>{
    if(auth!=="owner"||!uid)return;
    let active=true,running=false;
    queueMicrotask(()=>{if(active){setSaved(null);setAnnualMessage("");setSapSyncState("checking");setSapSyncError("");}});
    async function syncNow(){
      if(running||!active)return;
      running=true;
      try{
        const local=await getSaved(uid,year);
        if(active)setSaved(local);
        const latest=await synchronizePrivateSap(uid,year);
        if(active){setSaved(latest);setSapSyncState(latest?"synced":"empty");setSapSyncError("");}
        if(active&&latest&&!latest.doc.anuales){
          try{
            const anuales=await annualTransfer(uid,latest.doc);
            if(active&&anuales)setSaved(current=>current===latest?{...latest,remoteAnnual:true,doc:{...latest.doc,anuales}}:current);
          }catch{if(active)setAnnualMessage("No s’ha pogut consultar la còpia del calendari. Torna a sincronitzar.");}
        }
      }catch(e){
        if(active){
          const message=e instanceof Error?e.message:"No s'han pogut sincronitzar les valoracions SAP.";
          setSapSyncError(message);
          setSapSyncState(typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error");
        }
      }finally{running=false;}
    }
    const focus=()=>{void syncNow();};
    const visibility=()=>{if(!document.hidden)void syncNow();};
    window.addEventListener("focus",focus);
    window.addEventListener("online",focus);
    window.addEventListener("pageshow",focus);
    document.addEventListener("visibilitychange",visibility);
    void syncNow();
    return()=>{active=false;window.removeEventListener("focus",focus);window.removeEventListener("online",focus);window.removeEventListener("pageshow",focus);document.removeEventListener("visibilitychange",visibility);};
  },[uid,auth,year,revision,sapSyncRetry]);
  useEffect(()=>{
    if(auth!=="owner"||!uid)return;
    let active=true;
    queueMicrotask(()=>{if(active){setReviews({});setReviewState("loading");}});
    void loadPrivateReviews(uid,year).then(value=>{if(active){setReviews(value);setReviewState("ready");}})
      .catch(error=>{if(active){setReviewState("error");setNotice(error instanceof Error?error.message:"No s'han pogut carregar les revisions.");}});
    return()=>{active=false;};
  },[auth,uid,year]);
  // Les valoracions mínimes SAP i les revisions es desen a l'espai privat amb RLS.
  // Les credencials TMB, el calendari complet i els tiquets segueixen fora del núvol.
  // Read-only contrast starts whenever a current account's annual extraction is available.
  useEffect(()=>{
    if(auth!=="owner"||!uid||year<=2020)return;
    let active=true;
    void (async()=>{
      let summary:SapVacationSummary|null=null;
      try{
        const previous=await getSaved(uid,year-1);
        if(previous?.doc?.ano===year-1&&previous.doc.anuales){
          const proposal=buildSapCalendarProposal({
            ano:previous.doc.ano,extraido:previous.doc.extraido,
            origen:"Consultes Bàsiques TMB · SAP",anuales:previous.doc.anuales,
            valoraciones:previous.doc.valoraciones
          });
          summary=vacationSummaryFromProposal(proposal as SapCalendarProposal);
        }
      }catch{/* La copia remota puede aportar solo el resumen privado del contingente. */}
      if(!summary){
        try{summary=await readAnnualVacationSummary(uid,year-1);}catch{/* Se mantiene el saldo como no disponible, nunca como cero. */}
      }
      if(active)reportVacationSummary(year-1,summary);
    })();
    return()=>{active=false;};
  },[auth,uid,year]);
  const prepareAvailableYear=useEffectEvent(()=>{
    if(auth==="owner"&&uid&&saved?.key===uid+":"+year&&saved.doc.ano===year&&saved.doc.anuales)
      prepareCalendarProposal();
  });
  const annualReady=!!saved?.doc.anuales&&saved.doc.ano===year&&saved.key===uid+":"+year;
  const proposalReady=annualReady&&calendarProposal?.year===year&&
    calendarProposalSource?.year===year&&calendarProposalSource.extraido===saved?.doc.extraido&&
    calendarProposalSource.sha256===(saved?.sha256||"")&&calendarProposalSource.context===proposalContext;
  useEffect(()=>{
    let active=true;
    queueMicrotask(()=>{
      if(!active)return;
      setCalendarProposal(null);
      setCalendarProposalSource(null);
      setCalendarProposalError("");
      if(annualReady)prepareAvailableYear();
    });
    return()=>{active=false;};
  },[auth,uid,year,annualReady,saved?.doc.extraido,saved?.sha256,calendarExists,adminPilot,proposalContext]);
  // A click authorizes exactly one create or selective update, never a replacement.
  // Merely opening Còmput or receiving an unrelated sync remains read-only.
  const resumeDirectImport=useEffectEvent(async()=>{
    if(auth!=="owner"||!uid||!calendarReady||importInFlight.current||changing)return;
    const intent=readSapImportIntent(localStorage,uid,year);
    if(!intent){setDirectImport(false);return;}
    if(intent.batch){
      const checkpoint=readSapBatch(localStorage,uid,currentExercise);
      if(!checkpoint||nextSapBatchYear(checkpoint)!==year){
        clearSapImportIntent(localStorage,uid,year);
        setDirectImport(false);
        return;
      }
    }
    const update=intent.mode==="update";
    if(calendarExists!==update){
      clearSapImportIntent(localStorage,uid,year);
      setDirectImport(false);
      setSwapError("El calendari ha canviat. No s’ha modificat res. Torna a iniciar l’actualització.");
      return;
    }
    setDirectImport(true);
    if(sapSyncState!=="synced"||!annualReady||!saved?.doc.anuales||
       saved.key!==uid+":"+year||!sapImportExtractionReady(intent,saved.doc.extraido))return;
    importInFlight.current=true;
    clearSapImportIntent(localStorage,uid,year);
    try{
      const proposal=buildSapCalendarProposal({...saved.doc,origen:"Consultes Bàsiques TMB · SAP"},{autumnShift,sapSchedulePilot:adminPilot}) as SapCalendarProposal;
      if(update){
        const resolved=resolveSapReviewDays(proposal,currentPlan,Array.isArray(currentPeriods)?currentPeriods:[]);
        if(!resolved.dates.length){
          setNotice("Contrast completat. No hi ha canvis segurs per aplicar automàticament.");
          if(intent.batch)finishBatchYear();
          return;
        }
        const committed=await commitChange({proposal,source:{year,extraido:saved.doc.extraido,sha256:saved.sha256||""},
          before:JSON.stringify({plan:currentPlan,periods:currentPeriods}),resolvedCount:resolved.dates.length});
        if(committed&&intent.batch)finishBatchYear();
      }else{
        const committed=await commitChange({proposal,source:{year,extraido:saved.doc.extraido,sha256:saved.sha256||""},
          before:JSON.stringify({plan:currentPlan,periods:currentPeriods})});
        if(committed&&intent.batch)finishBatchYear();
      }
    }catch{
      setSwapError("No s’ha pogut actualitzar el calendari SAP. Torna-ho a provar.");
    }finally{
      importInFlight.current=false;
      setDirectImport(false);
    }
  });
  useEffect(()=>{
    let active=true;
    const resume=()=>{if(active&&!document.hidden)void resumeDirectImport();};
    queueMicrotask(resume);
    window.addEventListener("focus",resume);
    window.addEventListener("pageshow",resume);
    document.addEventListener("visibilitychange",resume);
    return()=>{active=false;window.removeEventListener("focus",resume);window.removeEventListener("pageshow",resume);document.removeEventListener("visibilitychange",resume);};
  },[auth,uid,year,calendarReady,annualReady,saved?.doc.extraido,sapSyncState,calendarExists,importTick,changing]);
  function cancelDirectImport(){
    sessionStorage.removeItem(batchNavigationKey);
    clearSapImportIntent(localStorage,uid,year);
    setDirectImport(false);
  }
  async function importCalendar(batchMode=false){
    if(!calendarReady||busy||changing||directImport||importInFlight.current||launchInFlight.current)return;
    if(batchMode&&(!canExtract||!onNavigateYear||nextSapBatchYear(readSapBatch(localStorage,uid,currentExercise)??{years:[],completed:[]})!==year))return;
    if(batchMode&&document.hidden){
      sessionStorage.setItem(batchNavigationKey,String(year));
      return;
    }
    launchInFlight.current=true;
    setWelcomeMode("compare");
    setSwapError("");
    setDirectImport(true);
    try{
      const update=calendarExists;
      const after=batchMode?new Date().toISOString():update&&canExtract
        ? (saved?.doc.extraido||new Date().toISOString())
        : !update&&!annualReady&&canExtract?saved?.doc.extraido||"":"";
      beginSapImportIntent(localStorage,uid,year,after,Date.now(),update?"update":"create",batchMode);
      if(!batchMode&&!update&&annualReady){
        if(sapSyncState==="error"||sapSyncState==="offline")setSapSyncRetry(v=>v+1);
        setImportTick(v=>v+1);return;
      }
      if(!canExtract)setSapSyncState("checking");
      if(!await launchSap()){
        clearSapImportIntent(localStorage,uid,year);
        setDirectImport(false);
      }
    }catch{
      clearSapImportIntent(localStorage,uid,year);
      setDirectImport(false);
      setSwapError("No s’ha pogut iniciar la importació. Torna-ho a provar.");
    }finally{launchInFlight.current=false;}
  }
  function startBatch(){
    if(!canExtract||!onNavigateYear||!selectedYears.length||batchNext!==null||busy||changing||directImport||!calendarReady||sapSyncState==="checking"||sapSyncState==="offline"||sapSyncState==="error")return;
    try{
      const checkpoint=createSapBatch(selectedYears,currentExercise);
      saveSapBatch(localStorage,uid,checkpoint);
      setBatch(checkpoint);
      welcomeDialog.current?.close();
      const next=nextSapBatchYear(checkpoint);
      if(next===year)void importCalendar(true);
      else if(next!==null)navigateBatch(next);
    }catch{setSwapError("No s’ha pogut iniciar la importació de diversos anys.");}
  }
  function resumeBatch(){
    if(batchNext===null||busy||changing||directImport||!calendarReady||!canExtract||sapSyncState==="checking"||sapSyncState==="offline"||sapSyncState==="error")return;
    if(batchNext===year)void importCalendar(true);
    else navigateBatch(batchNext);
  }
  function abandonBatch(){
    if(busy||changing||importInFlight.current)return;
    cancelDirectImport();
    clearSapBatch(localStorage,uid);
    setBatch(null);
  }
  const launchQueuedYear=useEffectEvent(()=>{
    if(auth!=="owner"||!uid||!calendarReady||!canExtract||busy||changing||directImport||importInFlight.current||launchInFlight.current||document.hidden||sapSyncState==="checking"||sapSyncState==="error"||sapSyncState==="offline")return;
    if(sessionStorage.getItem(batchNavigationKey)!==String(year))return;
    sessionStorage.removeItem(batchNavigationKey);
    const checkpoint=readSapBatch(localStorage,uid,currentExercise);
    if(checkpoint&&nextSapBatchYear(checkpoint)===year&&!readSapImportIntent(localStorage,uid,year))void importCalendar(true);
  });
  useEffect(()=>{
    let active=true;
    const launch=()=>{if(active&&!document.hidden)launchQueuedYear();};
    queueMicrotask(launch);
    window.addEventListener("focus",launch);
    window.addEventListener("pageshow",launch);
    document.addEventListener("visibilitychange",launch);
    return()=>{active=false;window.removeEventListener("focus",launch);window.removeEventListener("pageshow",launch);document.removeEventListener("visibilitychange",launch);};
  },[auth,uid,year,calendarReady,bridgePlatform,desktopBridge,busy,changing,directImport,sapSyncState]);
  const [welcomeMode,setWelcomeMode]=useState<"create"|"compare"|null>(null);
  const [dialogPurpose,setDialogPurpose]=useState<"welcome"|"update">("welcome");
  const welcomeDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    if(auth!=="owner"||!uid||androidGuide||bridgePlatform==="checking")return;
    const dialog=welcomeDialog.current;
    if(!dialog||dialog.open)return;
    const key="computo-welcome-sap-v1:"+uid;
    try{
      if(localStorage.getItem(key)==="seen")return;
      setSelectedYears([Math.min(currentExercise,Math.max(2020,year))]);
      setDialogPurpose("welcome");
      dialog.showModal();
      localStorage.setItem(key,"seen");
    }catch{ /* The manual welcome link stays available if storage is blocked. */ }
  },[auth,uid,androidGuide,bridgePlatform,currentExercise,year]);
  function openSapYearSelector(purpose:"welcome"|"update"){
    const dialog=welcomeDialog.current;
    if(!dialog||dialog.open)return;
    setSelectedYears([Math.min(currentExercise,Math.max(2020,year))]);
    setDialogPurpose(purpose);
    dialog.showModal();
  }
  function updateSapAction(){
    if(canExtract&&onNavigateYear)openSapYearSelector("update");
    else void importCalendar();
  }
  function welcomeAction(compare:boolean){
    welcomeDialog.current?.close();
    if(!compare){void importCalendar();return;}
    cancelDirectImport();
    setWelcomeMode("compare");
    const panel=document.getElementById("sap-pilot") as HTMLDetailsElement|null;
    if(panel)panel.open=true;
    const details=document.getElementById("sap-details") as HTMLDetailsElement|null;
    if(details)details.open=true;
    if(annualReady)prepareCalendarProposal();
    requestAnimationFrame(()=>document.getElementById(annualReady?"sap-annual-result":"sap-pilot")?.scrollIntoView({block:"start"}));
  }
  const canExtract=bridgePlatform==="android"||desktopBridge;
  if(auth!=="owner")return null;
  const comparison=saved?compareSapToComputo(saved.doc,facts??localFacts(year)):null;
  const differences:Difference[]=comparison?.ready?comparison.rows.filter((r:Difference)=>r.status==="diff"||r.status==="temporal"):[];
  const accepted=differences.filter(r=>isAcceptedReview(r,reviews[comparisonReviewKey(r)]));
  const toReview=differences.filter(r=>!isAcceptedReview(r,reviews[comparisonReviewKey(r)]));
  const completed=(comparison?.summary?.match||0)+(comparison?.summary?.diff||0)+(comparison?.summary?.temporal||0);
  const reviewDays=differenceDaySummary(toReview),acceptedDays=differenceDaySummary(accepted);
  async function launchSap(octoberTest=false){
    if(octoberTest&&(!adminPilot||bridgePlatform!=="android"||busy||changing||directImport))return false;
    if(bridgePlatform!=="android"&&!desktopBridge){
      setSapSyncRetry(v=>v+1);
      return true;
    }
    setBusy(true);setNotice("");
    try{
      const session=readSharedSession();
      if(octoberTest){
        const identity=await verifiedSapIdentity();
        if(!session||!identity.admin||identity.id!==uid||readSharedSession()?.access_token!==session.access_token)
          throw Error("Cal tornar a verificar la sessió del pilot.");
        if(readSapImportIntent(localStorage,uid,2026)||readSapImportIntent(localStorage,uid,year))
          throw Error("Hi ha una importació anual pendent. Acaba-la o cancel·la-la abans de la prova.");
      }else if(!session||await verifiedOwner()!==uid)throw Error("Cal iniciar sessió amb el teu compte autoritzat.");
      const response=await fetch("https://hhenkvendzengggrgook.supabase.co/functions/v1/sap-admin-ticket",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify(octoberTest?{action:"issue",year:2026,scope:"october-test"}:{action:"issue",year,scope:"year"}),signal:AbortSignal.timeout(15000)});
      const result=await response.json();if(!response.ok)throw Error(result.error||"No s’ha autoritzat el contrast.");
      if(octoberTest&&(result.grant?.scope!=="october-test"||result.grant.year!==2026||
        result.grant.uid!==uid||readSharedSession()?.access_token!==session.access_token))
        throw Error("Autorització incorrecta per a la prova d’octubre.");
      await storePending(result.grant);
      if(octoberTest&&readSharedSession()?.access_token!==session.access_token)throw Error("La sessió ha canviat.");
      // The ticket request can finish after the browser is suspended. Never
      // launch another app from a hidden tab or lose the authorized queue.
      if(!octoberTest&&document.hidden&&readSapImportIntent(localStorage,uid,year)?.batch){
        sessionStorage.setItem(batchNavigationKey,String(year));
        setNotice("Importació en pausa. Torna a Còmput per continuar.");
        return false;
      }
      if(desktopBridge&&!octoberTest){
        // Només viatja el tiquet HMAC, mai credencials ni registres SAP.
        window.postMessage({source:"computo-sap-web-v1",type:"start",ticket:result.ticket},window.location.origin);
        setNotice("Enviant la sol·licitud al pont de Chrome…");
      }else{
        const ticket=encodeURIComponent(result.ticket);
        setAndroidGuide(false);
        const fallback=encodeURIComponent("https://roberfernandez.github.io/computo-aac/?pont=instala-android");
        window.location.href="intent://sync?ticket="+ticket+
          "#Intent;scheme=computo-tmb;package=cat.tmbagent.sapwebviewprobe;S.browser_fallback_url="+fallback+";end";
        setNotice("Obrint el pont TMB per Android… Si no s'obre, tens la guia d'instal·lació a Còmput.");
      }
    }catch(e){setNotice(e instanceof Error?e.message:"No s’ha pogut obrir SAP.");return false;}finally{setBusy(false);}
    return true;
  }
  async function importFile(file:File){
    if(!checked){setNotice("Confirma primero que el archivo SAP corresponde a tus propios datos.");return;}
    if(file.size<100||file.size>6*1024*1024){setNotice("El archivo no tiene un tamaño válido (máximo 6 MB).");return;}
    setBusy(true);setNotice("");
    try{
      const json=JSON.parse(await file.text());
      // Keep the validated annual sections on this device. Cloud sync still
      // goes through minimalSapRecord and never sends the original document.
      const doc:ExportDoc=prepareManualSapImport(json,year);
      const result=await replaceSaved(uid,doc);
      setSaved(result.record);
      setRevision(v=>v+1);
      setExpanded(true);
      setNotice(result.record.history.length>1
        ?"SAP "+year+" actualizado. "+result.cambios+" registros de valoración añadidos, retirados o modificados. Sincronització privada iniciada."
        :"Dades SAP "+year+" importades. Sincronització privada iniciada.");
    }catch(error){setNotice(error instanceof Error?error.message:"El JSON no se ha podido leer.");}
    finally{setBusy(false);}
  }
  function exportLocalSap(exportYear:number){
    const entry=localExports[exportYear];
    if(!adminPilot||!entry?.record||entry.status!=="ready")return;
    try{
      const prepared=prepareLocalSapExport(entry.record,exportYear);
      if(!prepared.hasAnnualData)throw Error("La extracción SAP "+exportYear+" no contiene el calendario anual completo.");
      const blob=new Blob([prepared.json],{type:"application/json;charset=utf-8"});
      const url=URL.createObjectURL(blob);
      const anchor=document.createElement("a");
      anchor.href=url;
      anchor.download=prepared.filename;
      anchor.style.display="none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setLocalExports(current=>({...current,[exportYear]:{
        ...current[exportYear],message:"JSON "+exportYear+" descargado desde el almacenamiento local. No se ha consultado SAP ni enviado datos."
      }}));
    }catch(error){
      setLocalExports(current=>({...current,[exportYear]:{
        ...current[exportYear],status:"error",message:error instanceof Error?error.message:"No se ha podido exportar la extracción SAP "+exportYear+"."
      }}));
    }
  }
  function prepareCalendarProposal(){
    if(!saved?.doc.anuales){setCalendarProposalError("L'extracció desada no inclou les seccions del calendari SAP. Actualitza el pont i torna a fer l'extracció.");return;}
    try{
      const proposal=buildSapCalendarProposal({
        ano:saved.doc.ano,
        extraido:saved.doc.extraido,
        origen:"Consultes Bàsiques TMB · SAP",
        anuales:saved.doc.anuales,
        valoraciones:saved.doc.valoraciones
      },{autumnShift,sapSchedulePilot:adminPilot});
      setCalendarProposal(proposal as SapCalendarProposal);
      reportVacationSummary(year,vacationSummaryFromProposal(proposal as SapCalendarProposal));
      setCalendarProposalSource({year:saved.doc.ano,extraido:saved.doc.extraido,sha256:saved.sha256||"",context:proposalContext});
      setCalendarProposalError("");
      return true;
    }catch(error){
      setCalendarProposal(null);
      setCalendarProposalSource(null);
      setCalendarProposalError(error instanceof Error?error.message:"No s'ha pogut reconstruir la proposta SAP.");
    }
  }
  const resolvedCount = calendarExists && proposalReady && calendarProposal
    ? resolveSapReviewDays(calendarProposal,currentPlan,Array.isArray(currentPeriods)?currentPeriods:[]).dates.length : 0;
  const calendarRows:ComparisonDay[]=calendarExists&&proposalReady&&calendarProposal
    ? compareCalendarDays(calendarProposal,currentPlan):[];
  const calendarIssues=calendarRows.filter(row=>["Diferència","Revisar","Sense calendari"].includes(row.result)).length;
  const theoreticalDays=calendarRows.filter(row=>row.result==="Només teòric").length;
  const comparableDays=calendarRows.filter(row=>row.result==="Coincideix").length;
  const labourIssues=reviewDays.total;
  const labourPending=comparison?.ready?comparison.summary.pending:0;
  const status=compactSapStatus({
    working:busy||changing||directImport||!calendarReady||sapSyncState==="checking",
    error:!!swapError||!!calendarProposalError||sapSyncState==="error"||sapSyncState==="offline"||reviewState==="error",
    saved:!!saved,calendarReady:calendarExists&&!!proposalReady,
    comparableDays,labourReady:!!comparison?.ready&&reviewState==="ready",
    completed,calendarIssues,labourIssues,labourPending,theoreticalDays,resolvedCount
  });
  const showDetails=welcomeMode==="create"||status.kind==="attention"||status.kind==="error";
  function requestChange(key="",stamp=calendarProposalSource?.extraido){
    setSwapError("");
    setConfirm({key,before:JSON.stringify({plan:currentPlan,periods:currentPeriods}),stamp});
  }
  async function commitChange(automatic?:{proposal:SapCalendarProposal;source:{year:number;extraido:string;sha256:string};before:string;resolvedCount?:number}){
    const choice=automatic?{key:"",before:automatic.before,stamp:automatic.source.extraido,resolvedCount:automatic.resolvedCount}:confirm;
    const candidate=automatic?.proposal??calendarProposal;
    const candidateSource=automatic?.source??calendarProposalSource;
    if(!choice||changing)return false;
    if(automatic?.resolvedCount){
      if(!calendarExists||!Number.isInteger(automatic.resolvedCount)||automatic.resolvedCount<1)throw Error("invalid selective update");
    }else if(automatic&&(calendarExists||Object.keys(currentPlan??{}).length||
      !Array.isArray(currentPeriods)||currentPeriods.length))throw Error("calendar exists");
    setChanging(true);
    let committed=false;
    try{
      const session=await reviewSession(uid);
      if(automatic)await syncComputoStorage();
      const keys=["metro-year-"+year,"metro-periods-"+year];
      const prior=keys.map(k=>localStorage.getItem(k));
      const expected=JSON.parse(choice.before);
      const pending=()=>["computo-sync-pending-v1","computo-sync-pending-delete-v1"].some(k=>
        JSON.parse(localStorage.getItem(k)||"[]").some((x:string)=>keys.includes(x)));
      if(pending()||JSON.stringify({plan:currentPlan,periods:currentPeriods})!==choice.before||
         !sameJson({plan:JSON.parse(prior[0]||"{}"),periods:JSON.parse(prior[1]||"[]")},expected))
        throw Error();
      if(!choice.key&&(!candidate||candidate.year!==year||!saved||saved.doc.ano!==year||
        !candidateSource||choice.stamp!==saved.doc.extraido||candidateSource.extraido!==saved.doc.extraido||
        candidateSource.sha256!==(saved.sha256||"")))throw Error();
      const resolved = choice.resolvedCount && candidate
        ? resolveSapReviewDays(candidate,expected.plan,Array.isArray(expected.periods)?expected.periods:[]) : null;
      if(choice.resolvedCount&&(!automatic||resolved?.dates.length!==choice.resolvedCount))throw Error();
      const response=await fetch(SUPABASE_URL+"/rest/v1/rpc/computo_calendar_swap",{
        method:"POST",headers:reviewHeaders(session.access_token),signal:AbortSignal.timeout(30000),
        body:JSON.stringify({p_year:year,p_expected:expected,p_restore:choice.key||null,
          p_next:choice.key?null:resolved?{plan:resolved.plan,periods:resolved.periods}:{plan:candidate?.yearPlan,periods:candidate?.periods}})
      });
      if(!response.ok)throw Error();
      committed=true;
      const target=await response.json();
      await cacheCommittedSapCalendar(year,uid,session.access_token,prior,target);
      if(onImported){
        onImported(target);
        setConfirm(null);
        setChanging(false);
        if(!resolved){
          setCalendarProposal(null);
          setCalendarProposalSource(null);
        }else if(candidate&&candidateSource){
          setCalendarProposal(candidate);
          setCalendarProposalSource({...candidateSource,context:proposalContext});
        }
        setNotice(resolved ? `${resolved.dates.length} dies resolts aplicats al calendari de ${year}.` : "Calendari importat correctament.");
        const panel=document.getElementById("sap-pilot") as HTMLDetailsElement|null;
        if(panel)panel.open=!!resolved;
        requestAnimationFrame(()=>document.getElementById(resolved?"sap-pilot":"computo-calendar-view")?.scrollIntoView({block:"start"}));
      }else{
        sessionStorage.setItem("computo-sap-resume-year",String(year));
        window.location.reload();
      }
      return true;
    }catch{
      setSwapError(committed?"Canvi desat al compte. Recarrega abans de continuar per recuperar la còpia sincronitzada.":"No s’ha pogut desar el calendari. Comprova la connexió i que la sincronització hagi acabat abans de tornar-ho a provar.");
      setChanging(false);setConfirm(null);
      return false;
    }
  }
  async function recordReview(row:Difference,accept:boolean){
    const key=comparisonReviewKey(row);
    if(reviewSaving||reviewState!=="ready")return;
    setReviewSaving(key);setNotice("");
    try{
      // Relectura privada abans de cada canvi: evita sobreescriure una
      // acceptació més recent guardada en un altre dispositiu.
      const current=await loadPrivateReviews(uid,year),next={...current};
      if(accept)next[key]={fingerprint:comparisonFingerprint(row),note:(reviewDrafts[key]??current[key]?.note??"").trim().slice(0,500),reviewedAt:new Date().toISOString()};
      else delete next[key];
      await savePrivateReviews(uid,year,next);
      setReviews(next);
      setNotice(accept?"Diferència marcada com a revisada i desada al teu compte.":"Diferència reoberta per revisar.");
    }catch(error){setNotice(error instanceof Error?error.message:"No s'ha pogut desar la revisió.");}
    finally{setReviewSaving("");}
  }
  return (
    <section className="panel !p-0 overflow-hidden" aria-label="Contrast experimental amb TMB">
      <dialog ref={welcomeDialog} aria-labelledby="sap-welcome-title" className="mx-auto mb-auto mt-[4dvh] max-h-[92dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-3xl border border-[#71d7cc]/40 bg-[#0b2029] p-5 text-left text-white shadow-2xl backdrop:bg-[#031015]/90 sm:p-8">
        <div className="mb-5 flex items-center justify-between gap-2 text-sm font-bold text-[#71d7cc]">
          <span>{dialogPurpose==="welcome"&&<span className="mr-2 rounded-full bg-[#b91c3b] px-2 py-1 text-xs text-white">NOU</span>} Còmput AAC · {year}</span>
          <button type="button" className="size-10 rounded-full border border-white/25 text-2xl text-white" aria-label={dialogPurpose==="update"?"Tancar el selector":"Tancar la benvinguda"} onClick={()=>welcomeDialog.current?.close()}>×</button>
        </div>
        <h2 id="sap-welcome-title" className="text-2xl font-bold leading-tight sm:text-3xl">{dialogPurpose==="update"?"Actualitzar dades de SAP TMB":"El teu calendari, directament de SAP TMB"}</h2>
        <p className="mt-2 text-sm text-white/80">{dialogPurpose==="update"?"Selecciona els exercicis que vols actualitzar.":canExtract?"Ja no cal fotografiar el calendari.":"Utilitza les dades que has sincronitzat des d’Android."}</p>
        {canExtract&&onNavigateYear&&batchNext===null&&<fieldset className="mt-5 space-y-3 rounded-2xl border border-white/20 p-4">
          <legend className="px-1 text-sm font-semibold text-[#71d7cc]">Quins anys vols importar?</legend>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span>{selectedYears.length} de {availableBatchYears.length} seleccionats</span>
            <button type="button" className="font-semibold underline underline-offset-4" onClick={()=>setSelectedYears(selectedYears.length===availableBatchYears.length?[]:availableBatchYears)}>{selectedYears.length===availableBatchYears.length?"Desmarcar tots":"Seleccionar tots"}</button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {availableBatchYears.map(y=><label key={y} className={"flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2 text-sm font-semibold "+(selectedYears.includes(y)?"border-[#71d7cc] bg-[#71d7cc]/15":"border-white/20")}>
              <input type="checkbox" className="size-4 accent-[#71d7cc]" checked={selectedYears.includes(y)} onChange={()=>setSelectedYears(old=>old.includes(y)?old.filter(v=>v!==y):[...old,y])}/>{y}
            </label>)}
          </div>
        </fieldset>}
        <button type="button" disabled={busy||changing||directImport||!calendarReady||batchNext!==null||(canExtract&&!!onNavigateYear&&(!selectedYears.length||sapSyncState==="checking"||sapSyncState==="offline"||sapSyncState==="error"))} onClick={()=>canExtract&&onNavigateYear?startBatch():welcomeAction(false)} className="mt-5 block w-full rounded-2xl bg-[#f7ca6e] p-4 text-left text-[#09232b]">
          <strong className="block text-lg leading-tight">{canExtract&&onNavigateYear&&selectedYears.length>1?"Importar "+selectedYears.length+" anys de SAP TMB":calendarExists?(canExtract?"Actualitzar calendari amb SAP TMB":"Recuperar dades SAP"):"Crear el calendari amb SAP"}</strong>
          <span className="mt-2 block text-sm">{canExtract&&onNavigateYear?"Importa els anys seleccionats, un rere l’altre, i conserva els calendaris existents.":calendarExists?"Actualitza i contrasta les dades sense substituir el teu calendari.":annualReady?"Utilitza la darrera extracció i crea el calendari.":canExtract?"Obté les dades de TMB i crea el calendari.":"Recupera la còpia privada i crea el calendari."}</span>
        </button>
        <p className="mt-4 text-sm text-white/80">{calendarExists?"Els canvis segurs s’apliquen automàticament amb una còpia prèvia. Només cal revisar les diferències que no es puguin resoldre.":"En importar, el calendari queda desat al teu compte i disponible als altres dispositius."}</p>
        <button type="button" className="mt-3 w-full rounded-xl py-3 text-sm font-semibold underline underline-offset-4" onClick={()=>welcomeDialog.current?.close()}>{dialogPurpose==="update"?"Cancel·lar":"Continuar a Còmput"}</button>
      </dialog>
      <details id="sap-pilot" className="group scroll-mt-24" open>
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-semibold text-[#f7ca6e]">Calendari automàtic · SAP TMB</span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="text-sm text-emerald-200">{year}</span>
            <span aria-hidden="true" className="text-sm text-white/60 transition-transform group-open:rotate-180">⌄</span>
          </span>
        </summary>
        <div className="space-y-3 border-t border-white/15 p-3 sm:p-4">
      <div className="space-y-3 rounded-lg border border-white/15 bg-[#0b2029] p-3">
        {batch&&<div className="space-y-3 rounded-xl border border-[#71d7cc]/30 p-3">
          <div className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span>{batchNext===null?"Importació finalitzada":"Importació de diversos anys"}</span>
            <span className="tabular-nums text-[#71d7cc]">{batch.completed.length}/{batch.years.length}</span>
          </div>
          <progress aria-label="Anys completats" className="h-2 w-full accent-[#71d7cc]" value={batch.completed.length} max={batch.years.length}/>
          <p role="status" className="text-sm text-white/80">{batchNext===null?"Tots els anys seleccionats s’han processat.":year===batchNext&&changing?"Important "+year+"…":year===batchNext&&(busy||directImport)?"Obtenint dades SAP de "+year+"…":"Pendent: "+batchNext}</p>
          <div className="flex flex-wrap gap-1.5">{batch.years.map(y=><span key={y} className={"rounded-full border px-2 py-1 text-xs "+(batch.completed.includes(y)?"border-emerald-400/40 text-emerald-200":y===batchNext?"border-[#f7ca6e]/60 text-[#f7ca6e]":"border-white/15 text-white/65")}>{batch.completed.includes(y)?"✓ ":""}{y}</span>)}</div>
          <div className="flex flex-wrap gap-3 text-sm">
            {batchNext!==null&&!directImport&&<button type="button" disabled={busy||changing||!calendarReady||!canExtract||sapSyncState==="checking"||sapSyncState==="offline"||sapSyncState==="error"} onClick={resumeBatch} className="min-h-10 font-semibold underline disabled:opacity-50">Reprendre</button>}
            <button type="button" disabled={busy||changing} onClick={abandonBatch} className="min-h-10 underline disabled:opacity-50">{batchNext===null?"Tancar":"Cancel·lar la cua"}</button>
          </div>
        </div>}
        <button type="button" disabled={busy||changing||directImport||batchNext!==null||!calendarReady||bridgePlatform==="checking"||sapSyncState==="checking"}
          onClick={updateSapAction}
          className="w-full rounded-lg bg-[#f7ca6e] px-3 py-3 font-bold text-[#09232b] disabled:opacity-50">
          {changing?"Desant el calendari…":directImport?"Important el calendari…":busy?"Verificant accés…":(calendarExists?(canExtract?"Actualitzar calendari amb SAP TMB":"Recuperar dades SAP"):"Importar calendari de SAP TMB")}
        </button>
        {!canExtract&&<p className="text-xs text-white/65">Recupera la còpia privada del teu compte.</p>}
        {saved&&<p className="text-xs text-white/65">Última extracció: {dayFmt(saved.doc.extraido)}</p>}
        <div role="status" className="space-y-1">
          <p className={"text-sm font-semibold "+(status.kind==="ok"?"text-emerald-200":status.kind==="error"||status.kind==="attention"?"text-amber-200":"text-white/75")}>{status.kind==="ok"?"✓ ":""}{status.label}</p>
          {status.detail&&<p className="text-xs text-white/70">{status.detail}</p>}
        </div>
        {(sapSyncState==="error"||sapSyncState==="offline")&&!directImport&&<p role="alert" className="text-xs text-amber-200">{sapSyncError||"Sincronització SAP pendent."}</p>}
        {calendarProposalError&&<p role="alert" className="text-xs text-amber-200">{calendarProposalError}</p>}
        {reviewState==="error"&&<p role="alert" className="text-xs text-amber-200">No s’han pogut carregar les revisions laborals.</p>}
        {swapError&&<p role="alert" className="text-sm text-amber-200">{swapError}</p>}
        {directImport&&!changing&&<div className="space-y-2"><p role="status" className="text-sm">Esperant les dades de SAP. En tornar, es completarà el calendari i el contrast automàticament.</p>
          {(sapSyncState==="error"||sapSyncState==="offline")&&<p role="alert" className="text-sm">No s’han pogut recuperar les dades. {sapSyncError}</p>}
          <button type="button" className="min-h-11 underline" onClick={cancelDirectImport}>Cancel·lar importació</button></div>}
        {bridgePlatform==="android"&&androidGuide&&
          <div className="space-y-2">
            {androidGuide&&<div className="space-y-2 rounded border border-white/15 p-3">
              <p role="status" className="text-sm text-amber-200">No s’ha pogut obrir el pont TMB. Si ja el tens, torna-ho a provar. Si no, descarrega’l aquí.</p>
              <a download="computo-pont-tmb-v0.3.6.apk" href={SAP_BRIDGE_ANDROID_APK} className="block rounded-lg bg-[#f7ca6e] px-3 py-2.5 text-center text-sm font-semibold text-[#10212a]">
                Descarregar pont TMB · Android 0.3.6 (APK)
              </a>
              <ol className="list-decimal space-y-1.5 pl-5 text-xs text-white/80">
                <li>Descarrega l&apos;APK des de l&apos;enllaç anterior.</li>
                <li>Obre el fitxer descarregat i confirma la instal·lació. Si Android ho demana, autoritza aquesta font només per a aquest instal·lador.</li>
                <li>Torna a Còmput i prem <b>Obtenir dades de SAP TMB</b>.</li>
              </ol>
              <button type="button" className="w-full rounded border border-white/25 py-2 text-sm" onClick={()=>setAndroidGuide(false)}>Amagar la descàrrega</button>
            </div>}

          </div>}
      </div>
      {confirm&&<dialog ref={el=>{if(el&&!el.open)el.showModal();}} onCancel={e=>{e.preventDefault();if(!changing)setConfirm(null);}}
        aria-labelledby="sap-confirm-title" className="m-auto max-h-[90dvh] overflow-y-auto w-[min(90vw,26rem)] space-y-4 rounded-xl border border-amber-300/50 bg-[#09232b] p-5 text-white backdrop:bg-black/70">
        <h3 id="sap-confirm-title" className="text-lg font-bold">{confirm.key?"Restaurar la còpia":confirm.resolvedCount?"Aplicar els dies resolts":calendarExists?"Començar de zero amb SAP":"Importar des de SAP"} · {year}</h3>
        {!confirm.key&&(calendarProposal&&proposalReady&&confirm.stamp===saved?.doc.extraido?
          <div className="rounded-xl bg-white/5 p-3 text-sm">
            <strong className="block text-[#71d7cc]">Proposta preparada · Encara no s’ha desat res</strong>
            <p>{confirm.resolvedCount ? `${confirm.resolvedCount} dies amb una proposta SAP resolta o detalls SAP confirmats que falten en un servei coincident.`
              : `${calendarProposal.metrics.activityDates} dies amb activitat · ${calendarProposal.metrics.daysWithoutActivity} dies només teòrics`}</p>
            <button type="button" disabled={changing} className="min-h-11 underline" onClick={()=>{
              setConfirm(null);
              requestAnimationFrame(()=>document.getElementById("sap-annual-result")?.scrollIntoView({block:"start"}));
            }}>Veure la proposta completa</button>
          </div>:<p role="alert">La proposta ha canviat. Cancel·la i torna a preparar-la.</p>)}
        <p className="text-sm">{confirm.resolvedCount
          ? "Desarem una còpia privada i actualitzarem només aquests dies. Es conserven la resta de dates, els períodes i les notes personals."
          : `Desarem una còpia privada abans de substituir el calendari, les anotacions i els períodes de ${year}. Es conserven els altres anys, el perfil i les nòmines.`}</p>
        {!confirm.resolvedCount&&<p className="text-sm text-amber-200">{confirm.key?"Còpia del "+dayFmt(copies.find(c=>c.storage_key===confirm.key)!.updated_at):
          "Els dies només teòrics ("+(calendarProposal?.metrics.daysWithoutActivity??0)+") no acrediten activitat real. Revisa els dotze mesos després d’importar."}</p>}
        <button type="button" className="w-full rounded border p-3" disabled={changing} onClick={()=>setConfirm(null)}>Cancel·lar</button>
        <button type="button" className="w-full rounded bg-[#f7ca6e] p-3 font-semibold text-[#09232b]" disabled={changing||(!confirm.key&&(!calendarProposal||!proposalReady||confirm.stamp!==saved?.doc.extraido))} onClick={()=>void commitChange()}>{changing?"Desant…":confirm.key?"Crear còpia i restaurar":confirm.resolvedCount?"Crear còpia i aplicar els dies resolts":"Crear còpia i importar"}</button>
      </dialog>}
      {notice&&notice!=="Contrast completat. No hi ha canvis segurs per aplicar automàticament."&&<p role="status" className="text-xs text-white/80">{notice}</p>}
      <details id="sap-details" open={showDetails} className="space-y-3">
        <summary className="cursor-pointer text-sm text-white/70">Detalls i opcions avançades</summary>
      {saved&&<>
        <div className="rounded-lg border border-white/10 bg-[#0b2029] p-3 text-xs">
          <details><summary className="cursor-pointer py-1">Detalls de l’extracció</summary>
          <p className="mt-1">Còpia activa: {year} · {Object.values(saved.doc.valoraciones).reduce((sum,rows)=>sum+rows.length,0)} registres SAP.</p>
          <p className="mt-1 text-white/60">Cada importació vàlida més recent actualitza la còpia activa del mateix any. Pots tornar a importar dades quan vulguis.</p>
          </details>
        </div>
        {annualMessage&&<p role="status" className="text-sm text-amber-200">{annualMessage}</p>}
        {saved.remoteAnnual&&<p className="text-xs">Calendari recuperat del compte privat per preparar la proposta. Les activitats desconegudes queden pendents de revisió.</p>}
        {saved.doc.anuales&&!directImport&&(calendarExists||welcomeMode==="create")&&<div id="sap-annual-result" className="scroll-mt-20 space-y-3 rounded-lg border border-[#71d7cc]/25 bg-[#0b2029] p-3">
          <p className="font-semibold text-[#71d7cc]">{calendarExists&&welcomeMode!=="create"?"Contrast del calendari amb SAP TMB":"Proposta de calendari anual de SAP TMB"}</p>
          {!calendarExists&&!calendarProposal&&<button type="button" disabled={busy} onClick={prepareCalendarProposal}
            className="w-full rounded-lg border border-[#71d7cc]/50 px-3 py-2.5 text-sm font-semibold text-[#71d7cc]">Preparar proposta d’importació</button>}
          {calendarProposalError&&<p role="alert" className="text-xs text-amber-200">{calendarProposalError}</p>}
          {!proposalReady&&!calendarProposalError&&<p role="status" className="text-xs">Preparant el contrast…</p>}
          {proposalReady&&calendarProposal&&<div className="space-y-3">
            {calendarExists&&welcomeMode!=="create"&&<p role="status" className="text-sm text-[#71d7cc]">Contrast automàtic amb l’extracció desada del {dayFmt(saved.doc.extraido)}.</p>}
            {calendarExists&&welcomeMode!=="create"&&<>
              <CalendarComparison rows={calendarRows}/>
              {resolvedCount>0&&<p className="text-xs text-[#71d7cc]">{resolvedCount} dies amb una correcció segura disponible. S’aplicaran en la pròxima actualització de SAP.</p>}
            </>}
            <details open={!calendarExists||welcomeMode==="create"} className="space-y-2"><summary className="cursor-pointer text-sm">Detalls del calendari SAP</summary>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded border border-white/10 p-2"><b className="block text-lg">{calendarProposal.metrics.calendarRows}</b>Dies del calendari SAP</div>
              <div className="rounded border border-white/10 p-2"><b className="block text-lg">{calendarProposal.metrics.activityRows}</b>Trams d’activitat</div>
              <div className="rounded border border-white/10 p-2"><b className="block text-lg">{calendarProposal.metrics.activityDates}</b>Dates amb activitat</div>
              <div className="rounded border border-white/10 p-2"><b className="block text-lg">{calendarProposal.metrics.daysWithoutActivity}</b>Dates només teòriques</div>
            </div>
            <p className="text-xs text-white/75">Vacances: {calendarProposal.metrics.vacationWorkingDays} dies laborables identificats · {calendarProposal.periods.length} períodes SAP reconstruïts.</p>
            {calendarProposal.metrics.vacationContingent&&<p className="text-xs text-white/75">Contingent SAP de vacances: {calendarProposal.metrics.vacationContingent.entitlement} de dret, {calendarProposal.metrics.vacationContingent.assigned} assignats i {calendarProposal.metrics.vacationContingent.remaining} {calendarProposal.metrics.vacationContingent.remaining===1?"pendent":"pendents"}. No es força l’equivalència amb els dies identificats.</p>}
            <div className="rounded border border-white/10 p-2">
              <p className="text-xs font-semibold text-white/85">Estats reconstruïts</p>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/70">
                {Object.entries(calendarProposal.metrics.proposalStatusCounts).map(([status,count])=><span key={status}>{status==="HUELGA_LEGAL"?"Vaga legal":status}: {count}</span>)}
              </div>
            </div>
            </details>
            {calendarProposal.reviewBeforeAcceptance.length>0&&<div className="rounded border border-amber-400/25 bg-amber-400/5 p-2">
              <p className="text-xs font-semibold text-amber-200">{calendarExists?"Observacions del contrast":"Revisions abans d’acceptar"}</p>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-white/75">
                {calendarProposal.reviewBeforeAcceptance.map((item,index)=><li key={index}>{item}</li>)}
              </ul>
            </div>}
            {(!calendarExists||welcomeMode==="create")&&<button type="button" disabled={changing||busy} onClick={()=>requestChange()}
              className="w-full rounded-lg border border-amber-300/60 px-3 py-3 text-sm font-semibold text-amber-200">
              {calendarExists?"Revisar i confirmar la importació":"Importar el calendari"} · {year}
            </button>}
            {welcomeMode==="create"&&<button type="button" onClick={()=>setWelcomeMode(null)}
              className="w-full rounded border border-white/20 px-3 py-2 text-xs text-white/75">Cancel·lar substitució · tornar al contrast</button>}
          </div>}
        </div>}
        {saved&&!saved.doc.anuales&&<p className="rounded border border-amber-400/25 p-2 text-xs text-amber-200">Només hi ha valoracions en aquest dispositiu. Al dispositiu d’origen, prem «Sincronitzar el calendari amb altres dispositius» i després torna aquí. Si l’extracció original tampoc té calendari, actualitza el pont i extreu les dades de nou.
          <button type="button" className="block rounded border p-2 mt-2" onClick={()=>setSapSyncRetry(v=>v+1)}>Tornar a sincronitzar</button></p>}
        <details open={!!comparison?.ready&&reviewDays.total>0} className="space-y-3"><summary className="cursor-pointer text-sm text-[#71d7cc]">Valoracions laborals · {comparison?.ready?`${reviewDays.total} diferències per revisar`:"Pendents de contrastar"}</summary>
        {!comparison?.ready?<p className="text-sm text-amber-200">{comparison?.reason||"No hi ha dades de Còmput per comparar."}</p>:<>
          <div className="rounded-lg border border-emerald-400/20 bg-[#0b2029] p-3">
            <p className="font-semibold text-emerald-200">Contrast de les valoracions disponibles</p>
            <p className="mt-1 text-xs text-white/70">
              {completed>0 ? `${comparison.summary.match} de ${completed} comprovacions completades coincideixen.` : "El contrast es fa quan SAP i Còmput tenen dades comparables."}
              Cada comprovació correspon a un concepte laboral en un mes, no a un dia ni a una nòmina.
            </p>
            <p className="mt-1 text-xs text-white/70">Només es comparen les anotacions del mateix dia i concepte amb dades comparables de Còmput. Una anotació explícita de zero sí que es compara; l’absència d’una anotació no és zero i no genera cap diferència.</p>
            {!!comparison.coverage?.length&&<details className="mt-2 text-xs text-white/70">
              <summary className="cursor-pointer">Última data amb anotació SAP: {comparison.coverage.map(r=>r.lastDate).sort().at(-1)}</summary>
              <p className="mt-1">Dates de les últimes anotacions per concepte. No són dates de tancament ni de revisió de SAP.</p>
              <ul className="mt-1 space-y-1">{comparison.coverage.map(r=><li key={r.concept}>{r.concept}: {r.lastDate}</li>)}</ul>
            </details>}
            {!!comparison.unrated?.length&&<details className="mt-2 text-xs text-white/70">
              <summary className="cursor-pointer">Previsions sense anotació SAP · pendents de contrastar</summary>
              <p className="mt-1">No es compten com a diferències. Es podran contrastar quan SAP publiqui el concepte.</p>
              <ul className="mt-1 max-h-48 space-y-2 overflow-y-auto">{comparison.unrated.map(r=><li key={r.period+":"+r.id}>{r.period} · {r.concept}: {r.dates.length} dies<br/>{r.dates.join(", ")}</li>)}</ul>
            </details>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-amber-400/25 bg-[#0b2029] p-3">
              <b className="block text-2xl text-amber-200">{reviewDays.total}</b>
              <span className="text-xs">Diferències diàries per revisar</span>
            </div>
            <div className="rounded-lg border border-white/15 bg-[#0b2029] p-3">
              <b className="block text-2xl text-emerald-200">{acceptedDays.total}</b>
              <span className="text-xs">Revisades i acceptades</span>
            </div>
          </div>
          {toReview.length===0?
            <p className="text-sm text-emerald-200">No hi ha diferències noves per revisar en les valoracions comparables.</p>:
            <div className="rounded-lg border border-amber-400/20 bg-[#0b2029] p-3">
              <p className="text-sm font-semibold text-amber-200">Què cal revisar?</p>
              <ul className="mt-2 space-y-1 text-sm">
                {reviewDays.concepts.map(({concept,days})=><li key={concept} className="flex justify-between gap-3"><span>{concept}</span><b>{days} {days===1?"dia":"dies"}</b></li>)}
              </ul>
            </div>
          }
          {reviewState==="error"&&<p role="alert" className="text-xs text-amber-200">No s&apos;han pogut carregar les revisions privades. No es poden desar acceptacions fins a recuperar la connexió.</p>}
          <p className="text-xs text-white/60">
            Les diferències es compten per dia i concepte; el detall s&apos;agrupa per mesos. {" "}
            Una diferència no implica necessàriament una reclamació. Pots marcar-la com a revisada sense alterar els càlculs;
            si les dades de SAP o de Còmput canvien, reapareixerà automàticament.
          </p>
          <p className="text-xs text-white/70">
            <strong>Sortides amb retard.</strong> Quan SAP manté les hores ordinàries del torn previst, Còmput les dona per conciliades amb aquest horari.
          </p>
          {toReview.length>0&&<button type="button" className="w-full rounded border border-white/20 px-3 py-2 text-sm" onClick={()=>setExpanded(v=>!v)}>
            {expanded?"Amagar diferències":"Veure detall de les diferències"} ({reviewDays.total})
          </button>}
          {expanded&&toReview.length>0&&<div className="max-h-[30rem] space-y-2 overflow-y-auto">
            {toReview.map(r=>{
              const key=comparisonReviewKey(r);
              return <details key={key} className="rounded-lg border border-amber-400/25 bg-[#0b2029] p-3">
                <summary className="cursor-pointer text-xs">
                  <b>{r.period} · {r.concept}</b>
                  <span className="mt-1 block">TMB {showNum(r.sap)} / Còmput {showNum(r.computed)} {r.unit} · diferència {showNum(r.difference)}</span>
                </summary>
                {r.note&&<p className="mt-2 text-xs text-white/70">{r.note}</p>}
                <ul className="mt-2 space-y-1">{r.days.slice(0,35).map(d=><li key={d.date} className="text-xs">
                  {d.date}: TMB {showNum(d.sap)}{d.sapMissing?" (sense anotació del concepte)":""}, Còmput {showNum(d.computed)}
                </li>)}</ul>
                <label className="mt-3 block text-xs text-white/80" htmlFor={"sap-review-"+key}>Observació opcional</label>
                <textarea id={"sap-review-"+key} rows={2} maxLength={500}
                  className="mt-1 w-full rounded border border-white/25 bg-[#091820] p-2 text-sm text-white"
                  placeholder="Explica per què la consideres revisada"
                  value={reviewDrafts[key]??reviews[key]?.note??""}
                  onChange={e=>setReviewDrafts(prev=>({...prev,[key]:e.target.value}))}/>
                <button type="button" disabled={reviewState!=="ready"||!!reviewSaving}
                  className="mt-2 rounded border border-emerald-400/40 px-3 py-2 text-xs font-semibold text-emerald-200 disabled:opacity-50"
                  onClick={()=>void recordReview(r,true)}>
                    {reviewSaving===key?"Desant…":"Marcar aquest grup com a revisat"}
                </button>
              </details>;
            })}
          </div>}
          {accepted.length>0&&<details className="rounded border border-emerald-400/25 p-3 text-xs">
            <summary className="cursor-pointer font-medium">Veure els {accepted.length} grups revisats i acceptats</summary>
            <div className="mt-2 space-y-2">
              {accepted.map(r=>{
                const key=comparisonReviewKey(r),review=reviews[key];
                return <div key={key} className="rounded border border-white/10 p-2">
                  <b>{r.period} · {r.concept}</b>
                  <p className="mt-1">TMB {showNum(r.sap)} / Còmput {showNum(r.computed)} {r.unit}</p>
                  {review.note&&<p className="mt-1 text-white/70">Observació: {review.note}</p>}
                  <button type="button" disabled={reviewState!=="ready"||!!reviewSaving}
                    className="mt-2 rounded border border-white/25 px-3 py-1.5 disabled:opacity-50"
                    onClick={()=>void recordReview(r,false)}>
                      {reviewSaving===key?"Desant…":"Tornar a revisar"}
                  </button>
                </div>;
              })}
            </div>
          </details>}
          {(comparison.summary?.temporal||0)>0&&<p className="text-xs text-sky-200">{comparison.summary.temporal} diferències atribuïbles a la data d&apos;imputació, amb les mateixes unitats totals.</p>}
          {comparison.unmapped.length>0&&<details className="rounded border border-white/10 p-2 text-xs text-white/60">
            <summary className="cursor-pointer">Altres conceptes SAP sense equivalència validada</summary>
            <p className="mt-2">{comparison.unmapped.map((r:{category:string})=>r.category).join(", ")}.</p>
          </details>}
        </>}
        </details>
        {calendarExists&&<div className="rounded-lg border border-white/15 p-3 text-xs">
          <p className="font-semibold text-white/85">Dades per a Nòmina</p>
          <p className="mt-1 text-white/65">Es recalculen automàticament quan canvia Còmput i s’envien amb la sincronització habitual. No cal fer cap exportació manual.</p>
        </div>}
      </>}
      <details className="space-y-3 border-t border-white/15 pt-3">
        <summary className="cursor-pointer text-sm text-white/70">Opcions avançades</summary>
        {calendarExists&&<button type="button" disabled={busy||changing||directImport||!annualReady}
          onClick={()=>welcomeAction(true)} className="w-full rounded border border-white/25 p-2 text-sm disabled:opacity-50">Contrastar calendari amb SAP · dades desades</button>}
        {calendarExists&&annualReady&&<button type="button" disabled={busy||changing||directImport} className="w-full rounded border border-white/25 p-2 text-sm" onClick={()=>{cancelDirectImport();setWelcomeMode("create");prepareCalendarProposal();requestAnimationFrame(()=>document.getElementById("sap-annual-result")?.scrollIntoView());}}>Començar de zero amb SAP · Revisar proposta</button>}
            {adminPilot&&bridgePlatform==="android"&&<div className="space-y-2 rounded border border-[#71d7cc]/40 p-3">
              <button type="button" disabled={busy||changing||directImport||!calendarReady} onClick={()=>void launchSap(true)}
                className="min-h-11 w-full rounded-lg border border-[#71d7cc]/50 p-2 text-sm font-semibold text-[#71d7cc] disabled:opacity-50">Prova curta · només octubre de 2026</button>
              <p className="text-xs text-white/70">Consulta un sol mes i el desa a part. No canvia el calendari, les anotacions ni la còpia anual.</p>
              {octoberResult?.uid===uid&&<p role="status" className="text-xs text-emerald-200">Última prova rebuda: {octoberResult.records} registres · {dayFmt(octoberResult.extracted)}</p>}
            </div>}
      {adminPilot&&<div className="space-y-3 rounded-lg border border-[#71d7cc]/40 bg-[#0b2029] p-3">
        <div>
          <p className="font-semibold text-[#71d7cc]">Descargas de extracciones SAP</p>
          <p className="text-xs text-white/70">Un acceso fijo para cada ejercicio. Solo se habilita cuando existe su extracción anual completa en este navegador.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SAP_EXPORT_YEARS.map(exportYear=>{
            const entry=localExports[exportYear];
            const status=entry?.status||"checking";
            const label=status==="checking"?"Comprobando…"
              :status==="ready"?"Descargar JSON"
                :status==="missing"?"No extraído"
                  :status==="incomplete"?"Extracción incompleta":"Error de lectura";
            const detail=status==="ready"?"Disponible"
              :status==="checking"?"Leyendo almacenamiento local"
                :status==="missing"?"Sin extracción local"
                  :status==="incomplete"?"Falta el calendario anual":"No se pudo leer";
            return <div key={exportYear} className="min-w-0 rounded-lg border border-white/10 p-2">
              <p className="mb-1 text-sm font-semibold text-white">{exportYear}</p>
              <button type="button" disabled={status!=="ready"} onClick={()=>exportLocalSap(exportYear)}
                className="w-full rounded-lg border border-[#71d7cc]/50 px-2 py-2 text-xs font-semibold text-[#71d7cc] disabled:cursor-not-allowed disabled:opacity-45">
                {label}
              </button>
              <p className="mt-1 text-[11px] text-white/60">{detail}</p>
              {entry?.message&&entry.message.startsWith("JSON ")&&<p role="status" className="mt-1 text-[11px] text-emerald-200">Descargado</p>}
              {entry?.message&&entry.status!=="ready"&&entry.status!=="checking"&&<p className="mt-1 text-[11px] text-amber-100">{entry.message}</p>}
            </div>;
          })}
        </div>
        <p className="text-xs text-white/70">Para obtener un ejercicio que aún no está disponible, selecciónalo en Còmput y pulsa «Obtener datos de SAP TMB». Al guardarse la extracción completa, se habilitará automáticamente su botón. Descargar no vuelve a consultar SAP, no modifica el calendario ni envía el JSON.</p>
      </div>}
      <button type="button" className="w-full py-2 text-sm text-[#71d7cc] underline" onClick={()=>openSapYearSelector("welcome")}>Tornar a veure la benvinguda</button>
      <details className="space-y-2"><summary className="cursor-pointer text-sm text-white/70">Sincronització i importació manual</summary>
      <details><summary className="cursor-pointer text-xs text-white/60">Importar un fitxer JSON</summary>
      <p className="text-sm font-semibold text-[#f7ca6e]">2 · Importar i contrastar les dades</p>
      <p className="text-xs text-white/60">Torna aquí i selecciona el JSON de Descàrregues. El calendari anual validat es conserva en aquest navegador. Només sincronitzem dates, conceptes i unitats SAP al teu compte privat de Supabase; no hi enviem l&apos;arxiu original ni les credencials corporatives.</p>
      <label className="flex items-start gap-2 text-xs text-white/80">
        <input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} className="mt-0.5" />
        <span>Confirmo que el fitxer conté les meves dades laborals. El JSON actual no identifica l&apos;empleat de forma verificable; només es desen dates, conceptes i unitats.</span>
      </label>
      <label className={"block rounded-lg border px-3 py-2 text-center text-sm font-semibold "+(checked&&!busy?"cursor-pointer border-amber-400/60 bg-amber-400/15 text-amber-100":"border-white/10 text-white/50")}>
        {busy?"Verificant i desant…":"Importar dades SAP "+year}
        <input className="sr-only" type="file" accept=".json,application/json" disabled={!checked||busy} onChange={e=>{const f=e.currentTarget.files?.[0];if(f)void importFile(f);e.currentTarget.value="";}} />
      </label>
      </details>
      <div className="rounded-lg border border-white/15 bg-[#0b2029] p-3 text-xs" role="status">
        <p className="font-medium text-white/85">Valoracions SAP entre dispositius · {sapSyncState==="synced"?"Sincronitzades":sapSyncState==="checking"?"Comprovant…":sapSyncState==="empty"?"Sense importacions SAP":sapSyncState==="offline"?"Sense connexió":"Sincronització pendent"}</p>
        <p className="mt-1 text-white/65">Les dates, els conceptes i les unitats de valoració SAP es desen al teu compte privat de Còmput a Supabase, sense contrasenyes ni calendari SAP complet. Pots consultar-les des d&apos;Android, Windows o iPhone amb el mateix compte.</p>
        {sapSyncError&&<p className="mt-1 text-amber-200">{sapSyncError} La còpia d&apos;aquest dispositiu es conserva.</p>}
        {sapSyncState!=="synced"&&sapSyncState!=="empty"&&<button type="button" className="mt-2 rounded border border-white/30 px-3 py-1.5" onClick={()=>setSapSyncRetry(v=>v+1)}>Tornar a sincronitzar</button>}
      </div>
        {saved?.doc.anuales&&!saved.remoteAnnual&&sapSyncState==="synced"&&<div className="space-y-2 rounded border border-white/20 p-3 text-xs">
          <p>Opcional. Desa al compte privat de Supabase una còpia per a aquest any amb torns, horaris, tipus d’activitat (poden revelar dades de salut) i saldo de vacances. Substitueix la còpia de transferència anterior. S’exclouen identificadors de personal, notes i credencials.</p>
          <button type="button" disabled={sendingAnnual} onClick={sendAnnual} className="w-full rounded border border-white/30 p-3">{sendingAnnual?"Desant…":"Transferir l’extracció SAP per contrastar en altres dispositius"}</button>
        </div>}
      </details>
      {historyError&&<p role="alert">No s’han pogut consultar les còpies. Recarrega la pàgina.</p>}
      {copies.length>0&&<details className="rounded-lg border border-white/20 p-3 text-sm">
        <summary className="cursor-pointer">Restaurar una còpia de {year} ({copies.length})</summary>
        {copies.map(c=><button type="button" disabled={busy||changing||directImport} key={c.storage_key} className="mt-2 block w-full rounded border p-2" onClick={()=>requestChange(c.storage_key)}>Restaurar · {dayFmt(c.updated_at)}</button>)}
      </details>}


      </details>
      </details>
        </div>
      </details>
    </section>
  );
}





