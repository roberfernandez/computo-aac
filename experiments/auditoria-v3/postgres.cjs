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
 console.log('Lab first write, duplicate, update, one absent row and rollback OK.');
 console.log('Reproduced first-write rollback twice. Existing pair, history and stale rejection OK.');
}
check().finally(async()=>{await db.query('rollback');await db.end();});
