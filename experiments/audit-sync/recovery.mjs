// Offline only. Accept private files supplied by their verified owner.
// No browser access, network calls, implicit empty calendars or automatic writes.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {prepare} from './bundle.mjs';

export function reviewInput(year,storage,base,remote){
  if(!Number.isInteger(year)||year<2000||year>2100)throw Error('Invalid year');
  const keys=['metro-year-'+year,'metro-periods-'+year];
  const deletes=JSON.parse(storage['computo-sync-pending-delete-v1']??'[]');
  if(!Array.isArray(deletes)||deletes.some(k=>typeof k!=='string'||keys.includes(k)))
    throw Error('Unresolved deletion');
  const pair=({year:source,plan,periods})=>{
    if(source!==year)throw Error('Year mismatch');
    const copy={plan,periods};
    if(prepare(year,copy,copy,copy).conflicts)throw Error('Inconsistent links');
    return copy;
  };
  return {year,base:pair(base),local:pair({year,plan:JSON.parse(storage[keys[0]]),
    periods:JSON.parse(storage[keys[1]])}),remote:pair(remote)};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const [year,input,base,remote,output]=process.argv.slice(2);
    const read=file=>JSON.parse(readFileSync(file,'utf8'));
    const result=reviewInput(Number(year),read(input),read(base),read(remote));
    writeFileSync(output,JSON.stringify(result),{flag:'wx',mode:0o600});
  }catch{
    console.error('Revisió interrompuda. Comprova els fitxers, l’any, les dues claus, els enllaços i els esborrats. La sortida ha de ser nova.');
    process.exitCode=1;
  }
}
