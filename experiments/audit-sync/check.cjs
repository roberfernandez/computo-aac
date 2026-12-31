const assert = require('node:assert/strict');
const {Client} = require('pg');
const host=process.argv[2];
assert.ok(host?.startsWith('/tmp/'));
const clients=[0,1].map(()=>new Client({host,database:'postgres',port:5432}));
const [a,b]=clients;
async function run(){
 await Promise.all(clients.map(c=>c.connect()));
 console.log((await a.query('show server_version')).rows);
 await a.query(require('node:fs').readFileSync(__dirname+'/lab.sql','utf8'));
 const save=(c,r,n)=>c.query('select lab.save(2021,$1,$2,$2,$2)',[r,JSON.stringify({n})]);
 await save(a,0,1);
 await assert.rejects(save(b,0,2),{code:'40001'});
 const results=await Promise.allSettled([save(a,1,2),save(b,1,3)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(results.find(r=>r.status==='rejected').reason.code,'40001');
 await assert.rejects(a.query("select lab.save(2021,2,'{}','[]',null)"),{code:'23502'});
 const row=(await a.query('select * from lab.snapshot')).rows[0];
 assert.equal(row.rev,'2');
 assert.deepEqual(row.calendar,row.facts);
 assert.deepEqual(row.periods,row.facts);
 assert.equal(row.calendar.n,results[0].status==='fulfilled'?2:3);
 await b.query('set role legacy');
 await assert.rejects(b.query('delete from lab.snapshot'),{code:'42501'});
 await assert.rejects(save(b,2,4),{code:'42501'});
 console.log('OK');
}
run().finally(()=>Promise.all(clients.map(c=>c.end())));
