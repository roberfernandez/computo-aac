import {parseComputoFacts} from './economics-v2.js';
import {fixedConcepts,ruleFor} from '../stubs/month-model-v3.js';
import {payableSeniority} from '../stubs/resolved-rules-v3.js';

const round=n=>Math.round((n+Number.EPSILON)*100)/100;
export const STRIKE_RULE=Object.freeze({factor:1.4,monthlyDivisor:228,status:'reconstructed',source:'Reconstrucció contrastada amb nòmina ordinària de 2026'});

// Whole-day strike only: Còmput supplies the missed shift, never worked hours.
// Hourly prices are based on full-time components; the missed service already
// reflects the employee's contract. Do not apply a second contract percentage.
export function calculateStrike({facts,period,personal=null}){
 if(!facts)return {visible:false,expected:null,state:'pending',rows:[],days:[]};
 const checked=parseComputoFacts(facts);
 if(checked.period!==period)throw Error('Fets de vaga d’un altre període');
 const strikes=checked.days.filter(d=>d.activity?.status==='HUELGA_LEGAL');
 const partialDays=checked.days.filter(d=>d.activity?.status==='HUELGA_PARCIAL');
 const count0=new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate();
 const unknownDays=checked.days.filter(d=>!d.activity||d.activity.status==='REVISAR').length+Math.max(0,count0-checked.days.length);
 // Ausencia de huelga solo se afirma con el mes completo y resuelto; la huelga parcial no tiene fórmula documentada: queda pendiente, nunca 0 €.
 if(partialDays.length)return {visible:true,expected:null,state:'pending',rows:[],days:[],partialDays:partialDays.map(d=>({date:d.date,minutes:d.activity.strike?.minutes??null})),reason:'Huelga parcial sin fórmula económica documentada'};
 if(!strikes.length)return unknownDays?{visible:false,expected:null,state:'partial',rows:[],days:[],reason:`${unknownDays} día(s) sin resolver: no se puede afirmar que no haya huelga`}:{visible:false,expected:0,state:'complete',rows:[],days:[]};
 const days=strikes.map(d=>{
  const minutes=d.activity.strike?.minutes??null;
  return {date:d.date,minutes,schedule:d.activity.strike?.schedule??null,units:minutes===null?null:round(minutes/60*STRIKE_RULE.factor)};
 });
 const pending=days.filter(d=>d.units===null).length;
 const units=round(days.reduce((n,d)=>n+(d.units??0),0));
 const count=new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate();
 const incomplete=checked.days.length!==count||checked.days.some(d=>!d.activity||d.activity.status==='REVISAR');
 const rows=fixedConcepts.map(c=>{
  const rule=ruleFor(c,period);
  let base=rule?.formula==='proportional'?rule.base:null;
  if(c.id==='seniority'&&rule?.formula==='seniority'){
   const s=payableSeniority(personal?.joined,period);
   base=s?s.quarters*rule.quarterRate+(s.initialBiennium?rule.bienniumRate:0):null;
  }
  // This reconstructed hourly divisor is evidenced only for 2026.
  const rate=period.startsWith('2026-')&&Number.isFinite(base)?round(base/STRIKE_RULE.monthlyDivisor):null;
  return {id:c.id,name:c.name,base,rate,amount:pending||rate===null?null:round(units*rate)};
 });
 // A resolved rest day creates no deduction even without a salary tariff.
 const expected=!pending&&units===0?0:rows.every(r=>r.amount!==null)?round(rows.reduce((n,r)=>n+r.amount,0)):null;
 return {visible:pending>0||units>0,expected,state:pending||incomplete?'partial':expected===null?'pending':'complete',rows,days,units,pending,incomplete,rule:STRIKE_RULE};
}
