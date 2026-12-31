// Desde la raíz, solo en una instancia desechable local vacía. Requiere pg.
const {Client}=require('pg'),fs=require('node:fs'),assert=require('node:assert/strict');
const host=process.argv[2];assert.ok(host?.startsWith('/tmp/'));
const db=new Client({host,database:'postgres',port:5432});
const sql=f=>fs.readFileSync(f,'utf8');
const full={plan:{},periods:[]},empty={plan:{},periods:[]};
for(let i=1;i<=12;i++)full.plan[i]={days:Array.from({length:new Date(Date.UTC(2021,i,0)).getUTCDate()},(_,j)=>({day:j+1,status:'AGCG'}))};
async function run(){
 await db.connect();
 try{
 await db.query(`begin;
 create role anon;create role authenticated;
 create schema auth;create function auth.uid() returns uuid language sql as 'select md5(1::text)::uuid';
 create table solicitudes_acceso(user_id uuid,estado text);
 insert into solicitudes_acceso values(auth.uid(),'aprobado');
 create table computo_sync(user_id uuid,storage_key text,payload jsonb,updated_at timestamptz,primary key(user_id,storage_key));
 grant usage on schema auth,public to authenticated;
 grant select on solicitudes_acceso to authenticated;
 grant select,insert,update,delete on computo_sync to authenticated;`);
 await db.query(sql('supabase/migrations/20261224190104_calendar_swap_approved_accounts.sql'));
 await db.query(sql('experiments/auditoria-v3/first-write.lab.sql'));
 const swap=(prev,next,key)=>db.query('select public.computo_calendar_swap(2021,$1,$2,$3) as data',[prev,next,key]);
 await db.query('set local role authenticated');
 assert.deepEqual((await swap(empty,full,null)).rows[0].data,full);
 const key=(await db.query("select storage_key from computo_sync where storage_key like 'private-sap-restore-%'")).rows[0].storage_key;
 assert.deepEqual((await swap(full,null,key)).rows[0].data,empty);
 console.log('Control: import and restore OK');
 await db.query('reset role');
 await db.query(sql('experiments/auditoria-v3/legacy-guard.lab.sql'));
 await db.query(sql("experiments/auditoria-v3/swap.lab.sql"));
 await db.query('set local role authenticated');
 const imported=(await swap(empty,full,null)).rows[0].data;
 assert.deepEqual(imported.plan,full.plan);
 assert.deepEqual(imported.periods,full.periods);
 assert.ok(imported.revisions.plan&&imported.revisions.periods);
 const restored=(await swap(full,null,key)).rows[0].data;
 assert.deepEqual(restored,{...empty,revisions:restored.revisions});
 assert.notEqual(restored.revisions.plan,imported.revisions.plan);
 console.log('Guard: import and restore OK');
 const calendar={1:{days:[{day:1,status:'COMPUTO_POSITIVO_ANTERIOR',periodId:'p'}]}};
 const periods=[{id:'p',kind:'VAC_ANTERIOR',priorOrigin:'COMPUTO',start:'2021-01-01',end:'2021-01-02'}];
 const stamps=async()=>Object.fromEntries((await db.query("select storage_key,updated_at::text stamp from computo_sync where storage_key in ('metro-year-2021','metro-periods-2021')")).rows.map(r=>[r.storage_key.includes('year')?'plan':'periods',r.stamp]));
 const commit=(expected,plan,list)=>db.query('select public.computo_calendar_commit(2021,$1,$2,$3)',[expected,plan,list&&JSON.stringify(list)]);
 const before=await stamps();
 await commit(before,calendar,periods);
 await db.query('savepoint s');
 await assert.rejects(commit(before,null,null),{code:'P0001'});
 await db.query('rollback to s');
 await commit(await stamps(),null,null);
 assert.equal((await db.query("select count(*) n from computo_sync where payload->>'__deleted'='true'")).rows[0].n,'2');
 console.log('Prior-period link, stale rejection and paired deletion OK');
 }finally{await db.query('rollback');await db.end()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
