import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const sql=readFileSync(new URL('./cb-call-authority-bounded.review.sql',import.meta.url),'utf8');
test('migration has no destructive SQL statements or cascade, only bounded slots and nullification',()=>{
 assert.doesNotMatch(sql,/\b(?:delete|truncate|drop)\b/i);
 assert.match(sql,/check\(slot between 1 and 2048\)/i);
 assert.match(sql,/check\(slot between 1 and 1024\)/i);
 assert.match(sql,/check\(seq between 1 and 128\)/i);
 assert.match(sql,/for update/i);
 assert.match(sql,/payload=null,digest=null/);
 assert.match(sql,/on conflict\(station,seq\) do update/i);
});
// SQLite model of bounded allocation, not execution of the PostgreSQL migration.
test('bounded nonce slots reject replay/full, reuse expired, never exceed cap',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec('CREATE TABLE nonce(slot INTEGER PRIMARY KEY CHECK(slot between 1 and 4), value TEXT UNIQUE, expiry INTEGER, CHECK((value is NULL)=(expiry is NULL)))');
 function allocate(n,t){db.exec('BEGIN IMMEDIATE');try{
 db.prepare('UPDATE nonce SET value=NULL,expiry=NULL WHERE expiry<?').run(t);
 if(db.prepare('SELECT slot FROM nonce WHERE value=?').get(n))return 409;
 const used=new Set(db.prepare('SELECT slot FROM nonce WHERE value is not NULL').all().map(x=>x.slot));const slot=[1,2,3,4].find(x=>!used.has(x));
 if(!slot)return 429;
 db.prepare('INSERT INTO nonce VALUES(?,?,?) ON CONFLICT(slot) DO UPDATE SET value=excluded.value,expiry=excluded.expiry').run(slot,n,t+20);return 200;
 }finally{db.exec('COMMIT')}}
 assert.equal(allocate('a',0),200);assert.equal(allocate('a',1),409);
 for(const x of ['b','c','d'])assert.equal(allocate(x,1),200);
 assert.equal(allocate('e',2),429);assert.equal(allocate('e',22),200);
 assert.equal(db.prepare('SELECT count(*) n FROM nonce').get().n,4);
 assert.equal(db.prepare('SELECT count(*) n FROM nonce WHERE value IS NULL').get().n,3);
 }finally{db.close()}
});
test('signal revocation nullifies previous call and slot reused only for new call',()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec('CREATE TABLE signal(seq INTEGER PRIMARY KEY, call_id TEXT, payload TEXT, CHECK((call_id IS NULL)=(payload IS NULL)))');
 const insert=db.prepare('INSERT INTO signal VALUES(?,?,?) ON CONFLICT(seq) DO UPDATE SET call_id=excluded.call_id,payload=excluded.payload WHERE signal.call_id IS NULL');
 assert.equal(insert.run(1,'call-A','synthetic').changes,1);
 assert.equal(insert.run(1,'call-B','must not replace').changes,0);
 db.prepare('UPDATE signal SET call_id=NULL,payload=NULL WHERE call_id=?').run('call-A');
 assert.equal(db.prepare('SELECT count(*) n FROM signal WHERE call_id=?').get('call-A').n,0);
 assert.equal(insert.run(1,'call-B','synthetic').changes,1);
 assert.equal(db.prepare('SELECT count(*) n FROM signal').get().n,1);
 }finally{db.close()}
});
