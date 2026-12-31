export const MAX_LENGTH=6*1024*1024;

const isObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const ownKeys=(row,allowed)=>isObject(row)&&Object.keys(row).every(key=>allowed.includes(key));
const dateOf=raw=>{
  const match=/^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(String(raw??""));
  const date=match?new Date(Number(match[1])):null;
  if(!date||!Number.isFinite(date.getTime()))throw Error("invalid-date");
  return date.toISOString().slice(0,10);
};
const activityDateOf=raw=>{
  const match=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(raw??""));
  if(!match)throw Error("invalid-activity-date");
  const date=match[3]+"-"+match[2]+"-"+match[1],parsed=new Date(date+"T00:00:00Z");
  if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)throw Error("invalid-activity-date");
  return date;
};
const validNumber=value=>typeof value==="string"&&value.trim().length>0&&value.trim().length<=30&&/^[-]?\d+(?:[.,]\d+)?$/.test(value.trim());
const validTimestamp=value=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&Date.parse(value)<=Date.now()+300000;

function validateRows(input,expectedPeriod){
  if(!Array.isArray(input)||input.length>10000)throw Error("invalid-count");
  return input.map(row=>{
    if(!ownKeys(row,["Date","LongText","Number","Wagetype","Tmtype"]))throw Error("unexpected-field");
    if(typeof row.Date!=="string"||!dateOf(row.Date).startsWith(expectedPeriod))throw Error("wrong-period");
    if(typeof row.LongText!=="string"||row.LongText.length===0||row.LongText.length>180||!validNumber(String(row.Number??""))||
       (row.Wagetype!==undefined&&(typeof row.Wagetype!=="string"||row.Wagetype.length>24))||
       (row.Tmtype!==undefined&&(typeof row.Tmtype!=="string"||row.Tmtype.length>24)))throw Error("invalid-value");
    const result={Date:row.Date,LongText:row.LongText,Number:String(row.Number)};
    if(row.Wagetype!==undefined)result.Wagetype=row.Wagetype;
    if(row.Tmtype!==undefined)result.Tmtype=row.Tmtype;
    return result;
  });
}

function validateAnnual(raw,year){
  if(!isObject(raw)||!ownKeys(raw,["calendario","actividades","contingentes","leyenda"]))throw Error("invalid-annual");
  const expectedDays=new Date(Date.UTC(year,1,29)).getUTCMonth()===1?366:365;
  if(!Array.isArray(raw.calendario)||raw.calendario.length!==expectedDays)throw Error("incomplete-calendar");
  const calendarDates=new Set();
  const calendario=raw.calendario.map(row=>{
    if(!ownKeys(row,["Date","DayType","Teorico","Phtd","Type"]))throw Error("unexpected-field");
    const date=dateOf(row.Date);
    if(!date.startsWith(String(year)+"-")||calendarDates.has(date))throw Error("incomplete-calendar");
    calendarDates.add(date);
    for(const key of ["DayType","Teorico","Phtd","Type"])if(typeof row[key]!=="string"||row[key].length>80)throw Error("invalid-calendar-row");
    return {Date:row.Date,DayType:row.DayType,Teorico:row.Teorico,Phtd:row.Phtd,Type:row.Type};
  });
  if(calendarDates.size!==expectedDays)throw Error("incomplete-calendar");

  if(!Array.isArray(raw.actividades)||raw.actividades.length>10000)throw Error("invalid-activities");
  const activityKeys=["Campo1","Campo2","Campo3","Campo4","Campo5","Campo6","Campo7","Extra1"];
  const actividades=raw.actividades.map(row=>{
    if(!ownKeys(row,activityKeys))throw Error("unexpected-field");
    const date=activityDateOf(row.Campo1);
    if(!date.startsWith(String(year)+"-"))throw Error("wrong-period");
    const result={};
    for(const key of activityKeys){
      const value=row[key]??"";
      if(typeof value!=="string"||value.length>180)throw Error("invalid-activity-row");
      result[key]=value;
    }
    for(const key of ["Campo2","Campo3"])if(result[key]&&!/^\d{1,3}:[0-5]\d$/.test(result[key].trim()))throw Error("invalid-activity-time");
    return result;
  });

  if(!Array.isArray(raw.contingentes)||raw.contingentes.length>500)throw Error("invalid-contingents");
  const contingentKeys=["Quotatype","Quotatext","Deductbegin","Deductend","Entitle","Deduct","DeductFree","Ordered","Rest","RestFree","TimeunitText","Area"];
  const contingentes=raw.contingentes.map(row=>{
    if(!ownKeys(row,contingentKeys))throw Error("unexpected-field");
    for(const key of ["Entitle","Deduct","Ordered","Rest"])if(!validNumber(String(row[key]??"")))throw Error("invalid-contingent");
    for(const key of ["Quotatype","Quotatext","DeductFree","RestFree","TimeunitText","Area"])if(row[key]!==undefined&&(typeof row[key]!=="string"||row[key].length>180))throw Error("invalid-contingent");
    for(const key of ["Deductbegin","Deductend"])if(row[key]!==undefined&&row[key]!==""&&!dateOf(row[key]).startsWith(String(year))) {
      // A quota may legitimately end in the following year; only validate its date syntax here.
      dateOf(row[key]);
    }
    const result={};
    for(const key of contingentKeys)if(row[key]!==undefined)result[key]=String(row[key]);
    return result;
  });

  if(!Array.isArray(raw.leyenda)||raw.leyenda.length>500)throw Error("invalid-legend");
  const leyenda=raw.leyenda.map(row=>{
    if(!ownKeys(row,["Awart","Colorfu","Atext","Type"]))throw Error("unexpected-field");
    const result={};
    for(const key of ["Awart","Colorfu","Atext","Type"]){
      const value=row[key]??"";
      if(typeof value!=="string"||value.length>180)throw Error("invalid-legend-row");
      result[key]=value;
    }
    return result;
  });
  return {calendario,actividades,contingentes,leyenda};
}

export function validateDocument(doc,expectedCount,expectedPeriod){
  if(!isObject(doc)||!["tmb-computo-bridge-v1","tmb-computo-bridge-v2"].includes(doc.schema)||
     doc.period!==expectedPeriod||!/^20\d{2}(?:-(?:0[1-9]|1[0-2]))?$/.test(doc.period))throw Error("invalid-document");
  if(!Number.isInteger(expectedCount)||expectedCount<0||expectedCount>10000)throw Error("invalid-count");
  if(doc.evaluatedThrough!==undefined){
    const limit=doc.evaluatedThrough;
    if(typeof limit!=="string"||!/^20\d\d-\d\d-\d\d$/.test(limit)||!Number.isFinite(Date.parse(limit))||
       new Date(limit).toISOString().slice(0,10)!==limit)throw Error("invalid-evaluation-date");
  }
  if(!validTimestamp(doc.extractedAt)||Date.parse(doc.extractedAt)>Date.now()+300000)throw Error("invalid-timestamp");
  const annual=doc.period.length===4,year=Number(doc.period.slice(0,4));
  const expectedPeriods=annual?Array.from({length:12},(_,i)=>year+"-"+String(i+1).padStart(2,"0")):[doc.period];
  if(!Array.isArray(doc.completedPeriods)||JSON.stringify(doc.completedPeriods)!==JSON.stringify(expectedPeriods))throw Error("incomplete-periods");
  const rows=validateRows(doc.rows,doc.period);
  if(rows.length!==expectedCount)throw Error("invalid-count");

  if(doc.schema==="tmb-computo-bridge-v2"){
    if(!annual||!ownKeys(doc,["schema","period","extractedAt","evaluatedThrough","employeeNumber","rows","anuales","completedPeriods"]))throw Error("invalid-document");
    if(typeof doc.employeeNumber!=="string"||!/^\d{8}$/.test(doc.employeeNumber))throw Error("invalid-employee");
    const anuales=validateAnnual(doc.anuales,year);
    return {schema:doc.schema,period:doc.period,extractedAt:doc.extractedAt,...(doc.evaluatedThrough?{evaluatedThrough:doc.evaluatedThrough}:{}),employeeNumber:doc.employeeNumber,rows,anuales,completedPeriods:expectedPeriods};
  }

  if(!ownKeys(doc,["schema","period","extractedAt","evaluatedThrough","employeeNumber","rows","calendar","completedPeriods"]))throw Error("unexpected-field");
  if(doc.employeeNumber!==undefined&&(typeof doc.employeeNumber!=="string"||!/^\d{8}$/.test(doc.employeeNumber)))throw Error("invalid-employee");
  if(annual){
    if(!Array.isArray(doc.calendar))throw Error("incomplete-calendar");
    const dates=new Set(doc.calendar.map(row=>dateOf(row.Date)));
    if([...dates].some(date=>!date.startsWith(String(year)+"-"))||dates.size!==(new Date(year,1,29).getMonth()===1?366:365))throw Error("incomplete-calendar");
  }
  return {schema:doc.schema,period:doc.period,extractedAt:doc.extractedAt,...(doc.evaluatedThrough?{evaluatedThrough:doc.evaluatedThrough}:{}),...(doc.employeeNumber?{employeeNumber:doc.employeeNumber}:{}),rows,completedPeriods:expectedPeriods};
}

export async function sha256(text){
  const bytes=new TextEncoder().encode(text);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
}

export function matchesProfile(profile,identity){
  const raw=profile?.employeeNumber;
  if(typeof raw!=="string" && !Number.isSafeInteger(raw))return false;
  const expected=String(raw).trim();
  if(!/^\d{1,8}$/.test(expected)||!/[1-9]/.test(expected)||typeof identity!=="string"||!/^\d{8}$/.test(identity))return false;
  if(expected.padStart(8,"0")===identity)return true;
  // Metro pilot only. Never infer a company from a suffix or rewrite a full ID.
  return expected.length<=6 && "02"+expected.padStart(6,"0")===identity;
}
export class Receiver{
  constructor(id,save,{digest=sha256,now=Date.now,profile=()=>null}={}){this.profile=profile;this.id=id;this.save=save;this.digest=digest;this.now=now;this.created=now();this.phase="waiting";this.parts=[];this.length=0;this.busy=false;}
  async accept(message){
    if(this.now()-this.created>5*60*1000)throw Error("expired");
    if(!message||message.id!==this.id||!/^[a-f0-9]{32}$/.test(this.id))throw Error("wrong-operation");
    if(this.busy)throw Error("processing");
    if(message.type==="begin"){
      if(this.phase!=="waiting"||!Number.isInteger(message.length)||message.length<2||message.length>MAX_LENGTH||!Number.isInteger(message.count)||message.count<0||message.count>10000||!/^[a-f0-9]{64}$/.test(message.sha256)||!/^20\d{2}(?:-(0[1-9]|1[0-2]))?$/.test(message.period))throw Error("invalid-begin");
      this.meta={length:message.length,count:message.count,sha256:message.sha256,period:message.period};this.phase="receiving";
      return {type:"begin-ack",id:this.id};
    }
    if(message.type==="chunk"){
      if(this.phase!=="receiving"||message.seq!==this.parts.length||typeof message.data!=="string"||message.data.length===0||message.data.length>24000||this.parts.length>=512)throw Error("invalid-chunk");
      this.length+=message.data.length;if(this.length>this.meta.length)throw Error("too-large");
      this.parts.push(message.data);
      return {type:"ack",id:this.id,seq:message.seq};
    }
    if(message.type==="end"){
      if(this.phase!=="receiving"||this.length!==this.meta.length)throw Error("incomplete");
      this.busy=true;
      try{
        const payload=this.parts.join("");
        if(await this.digest(payload)!==this.meta.sha256)throw Error("digest-mismatch");
        const raw=JSON.parse(payload);
        const doc=validateDocument(raw,this.meta.count,this.meta.period);
        if(raw.employeeNumber!==undefined&&!matchesProfile(this.profile(),raw.employeeNumber))throw Error("employee-mismatch");
        await this.save({key:doc.period,doc,sha256:this.meta.sha256,operation:this.id,receivedAt:new Date(this.now()).toISOString()});
        this.phase="complete";this.parts=[];
        return {type:"complete",id:this.id,count:doc.rows.length,sha256:this.meta.sha256,period:doc.period};
      }finally{this.busy=false;}
    }
    throw Error("unexpected-message");
  }
}
