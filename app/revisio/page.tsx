"use client";

import {useMemo, useRef, useState} from "react";
import {prepare} from "../../experiments/audit-sync/bundle.mjs";

type Copy = {plan: Record<string, unknown>, periods: unknown[]};
type Input = {year:number,base:Copy,local:Copy,remote:Copy};
type Conflict = {field:string,id:string,reason:string,local?:unknown,remote?:unknown};
type Choices = Record<string,"local"|"remote">;
const keyOf = (c:Conflict)=>JSON.stringify([c.field,c.id]);
const labels:Record<string,string>={days:"Dia",months:"Mes",periods:"Període"};
const reasons:Record<string,string>={
  reference:"Enllaç amb un període incompatible",invalid:"Dates del període incorrectes",
  unlinked:"Període sense dies vinculats",deleted:"Mes eliminat amb dies actius",
  "duplicate-laudo":"Més d’un laude al mateix miniperíode"
};
function example():Input{
  const copy=(status:string)=>({plan:{1:{original:[],confirmed:true,days:[{day:1,status}]}},periods:[]});
  return {year:2028,base:copy("AGCG"),local:copy("FEST"),remote:copy("DCOM")};
}

export default function Review(){
  const [input,setInput]=useState<Input|null>(null);
  const [choices,setChoices]=useState<Choices>({});
  const [error,setError]=useState(false);
  const revision=useRef(0);
  function open(data:Input|null){
    revision.current++;
    setInput(data);setChoices({});setError(false);
  }
  async function load(file:File){
    open(null);
    const request=revision.current;
    try{
      const data=JSON.parse(await file.text());
      if(request!==revision.current)return;
      prepare(data.year,data.base,data.local,data.remote);
      open(data);
    }catch{if(request===revision.current)setError(true);}
  }
  const analysis=useMemo(()=>{
    if(!input)return null;
    const {year,base,local,remote}=input;
    const original=prepare(year,base,local,remote);
    const conflicts:Conflict[]="conflicts" in original ? original.conflicts : [];
    const result=prepare(year,base,local,remote,choices);
    return {questions:conflicts.filter(c=>c.reason==="concurrent"),
      result,blocked:"conflicts" in result ? result.conflicts : null};
  },[input,choices]);
  function download(){
    if(!analysis || analysis.blocked || !input)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify({year:input.year,...analysis.result},null,2)],{type:"application/json"}));
    const a=document.createElement("a");
    a.href=url;a.download=`proposta-${input.year}.json`;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  const pending=analysis?.questions.filter(c=>!choices[keyOf(c)]).length??0;
  return <main className="mx-auto max-w-3xl space-y-6 p-5 sm:py-12">
    <div className="rail-line rounded-full"/>
    <p className="eyebrow">Còmput AAC · Laboratori local</p>
    <h1 className="text-3xl font-bold">Revisió de canvis</h1>
    <p>Compara una base comuna amb les dues versions del mateix any. Les dades es processen en aquesta pestanya. Descarregar la proposta no modifica el calendari ni el núvol.</p>
    <div className="panel space-y-4 p-5">
      <label className="block font-bold">Fitxer de revisió JSON
        <input className="mt-2 block w-full text-sm file:mr-3 file:rounded-lg file:bg-teal-200 file:p-2 file:text-slate-950" type="file" accept=".json,application/json"
          onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void load(file);}}/>
      </label>
      <details className="text-sm"><summary>Format del fitxer</summary>
        <p>Indica l’any a year i inclou base, local i remote. Cada còpia ha de contenir plan i periods. Utilitza només còpies de la mateixa persona.</p>
        <pre className="mt-3 overflow-auto">{JSON.stringify(example(),null,2)}</pre>
      </details>
      <button className="text-teal-200 underline" onClick={()=>open(example())}>Provar amb dades fictícies</button>
    </div>
    {error&&<p role="alert">No es pot llegir aquest fitxer. Comprova l’any i les tres còpies.</p>}
    {input&&analysis&&<>
      <div className="flex items-center justify-between"><h2 className="text-xl font-bold">{input.year} · {pending} pendents</h2>
      <button onClick={()=>open(null)} className="underline">Tancar la revisió</button></div>
      {analysis.questions.map(c=><fieldset className="panel p-4" key={keyOf(c)}>
        <legend className="px-2 font-bold text-amber-300">{labels[c.field]} · {c.id}</legend>
        <div className="grid gap-3 sm:grid-cols-2">{(["local","remote"] as const).map(side=>
          <label key={side} className="min-w-0 cursor-pointer rounded-xl border border-slate-600 p-3 has-checked:border-teal-300">
          <input type="radio" name={keyOf(c)} checked={choices[keyOf(c)]===side}
            onChange={()=>setChoices({...choices,[keyOf(c)]:side})}/> {side==="local"?"Còpia local":"Còpia del núvol"}
          <pre className="mt-3 max-h-60 overflow-auto whitespace-pre-wrap break-all text-sm">{JSON.stringify(c[side],null,2)??"Eliminat"}</pre>
        </label>)}</div>
      </fieldset>)}
      <div aria-live="polite">
        {!pending&&analysis.blocked?.map((c:Conflict)=><p key={keyOf(c)} className="text-amber-300">{c.id} · {reasons[c.reason]??"Revisa les dades"}</p>)}
        {!analysis.blocked&&<p>Proposta preparada. El fitxer pot contenir dades personals. Desa’l en un lloc privat.</p>}
      </div>
      <button className="rounded-xl bg-teal-200 px-5 py-3 font-bold text-slate-950 disabled:opacity-40" disabled={!!analysis.blocked} onClick={download}>Descarregar la proposta</button>
    </>}
  </main>;
}
