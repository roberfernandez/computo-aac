// Disposable PostgreSQL only. No TCP, no external database settings.
const {Client}=require('pg');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sql=fs.readFileSync(__dirname+'/v3/supabase-candidate/202612310001_computo_calendar_commit.candidate.sql','utf8');
const host=process.argv[2];
assert.ok(host?.startsWith('/tmp/'));
const db=new Client({host,port:5432,database:'postgres'});
async function check(){
 await db.connect();
 await db.query(`begin;
 create role anon;
 create role authenticated;
 create schema auth;
 create function auth.uid() returns uuid language sql as 'select md5(1::text)::uuid';
 create table solicitudes_acceso(user_id uuid,estado text);
 insert into solicitudes_acceso values(auth.uid(),'aprobado');
 create table computo_sync(user_id uuid,storage_key text,payload jsonb,updated_at timestamptz,primary key(user_id,storage_key));`);
 await db.query(sql);
 const save=expected=>db.query("select computo_calendar_commit(2028,$1,'{}','[]') as stamps",[expected]);
 async function conflict(expected){
   await db.query('savepoint attempt');
   await assert.rejects(save(expected),{code:'P0001',message:'calendar changed'});
   await db.query('rollback to attempt');
 }
 for(let i=0;i<2;i++){
   await conflict({plan:null,periods:null});
   assert.equal((await db.query('select * from computo_sync')).rowCount,0);
 }
 await db.query(`insert into computo_sync values
 (auth.uid(),'metro-year-2028','{}','2028-01-01 UTC'),
 (auth.uid(),'metro-periods-2028','[]','2028-01-01 UTC')`);
 const base={plan:'2028-01-01Z',periods:'2028-01-01Z'};
 const stamps=(await save(base)).rows[0].stamps;
 await conflict(base);
 await save(stamps);
 assert.equal((await db.query('select * from computo_sync')).rowCount,4);
 await db.query("delete from computo_sync");
 await db.query(fs.readFileSync(__dirname+'/first-write.lab.sql','utf8'));
 const empty={plan:null,periods:null};
 const first=(await save(empty)).rows[0].stamps;
 await conflict(empty);
 await save(first);
 await db.query("delete from computo_sync");
 await db.query("insert into computo_sync values(auth.uid(),'metro-year-2028','{}','2028-01-01 UTC')");
 await conflict(empty);
 assert.equal((await db.query('select * from computo_sync')).rowCount,1);
 await save({...base,periods:null});
 await db.query('delete from computo_sync');
 const {publish}=await import('../audit-sync/bundle.mjs');
 const {FakeLS}=await import('./v3/real/harness.mjs');
 const storage=new FakeLS(), key='audit-bundle:demo:2028';
 const initial={plan:{},periods:[]};
 const local={plan:{1:{original:[],confirmed:true,days:[{day:1,status:'RJ',periodId:'p'}]}},
   periods:[{id:'p',kind:'RJ',start:'2028-01-01',end:'2028-01-01'}]};
 storage.setItem(key,JSON.stringify({local,base:initial,pending:true}));
 async function read(){
   const data={...initial,year:2028,owner:'demo',stamps:{plan:null,periods:null}};
   const {rows}=await db.query("select storage_key,payload,updated_at::text as stamp from computo_sync where storage_key like 'metro-%'");
   for (const row of rows){
     const field=row.storage_key==='metro-year-2028'?'plan':'periods';
     data[field]=row.payload;
     data.stamps[field]=row.stamp;
   }
   return data;
 }
 async function commit(p){
   const {rows}=await db.query('select computo_calendar_commit($1,$2,$3,$4) as stamps',
     [p.p_year,p.p_expected,p.p_plan,JSON.stringify(p.p_periods)]);
   return rows[0].stamps;
 }
 const opts={storage,year:2028,owner:'demo',activeOwner:()=>'demo',read,commit};
 assert.equal((await publish(opts)).state,'saved');
 const firstRead=await read();
 assert.deepEqual(firstRead.plan,local.plan);
 assert.deepEqual(firstRead.periods,local.periods);
 const prior=(await db.query("select payload from computo_sync where storage_key like 'private-%'")).rows[0].payload;
 assert.equal(prior.plan,null);
 assert.equal(prior.periods,null);
 const edit=structuredClone(local);
 edit.plan[1].days[0].manualEdited=true;
 storage.setItem(key,JSON.stringify({base:local,local:edit,pending:true}));
 await save(firstRead.stamps);
 await db.query('savepoint stale');
 await assert.rejects(publish({...opts,read:async()=>firstRead}),{code:'P0001'});
 await db.query('rollback to stale');
 assert.equal(JSON.parse(storage.getItem(key)).pending,true);
 assert.equal((await publish(opts)).state,'conflict');
 assert.deepEqual((await read()).plan,{});
 console.log('Bundle RPC, absence history, stale write and manual conflict OK.');
 console.log('Lab first write, duplicate, update, one absent row and rollback OK.');
 console.log('Reproduced first-write rollback twice. Existing pair, history and stale rejection OK.');
}
check().finally(async()=>{await db.query('rollback');await db.end();});
