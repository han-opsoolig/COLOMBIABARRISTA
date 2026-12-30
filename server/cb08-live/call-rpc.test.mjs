import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createDurableCallAuthority,signRpc} from './call-rpc-adapter.mjs';
const project='https://gltchebgbopeppejhevi.supabase.co',secret='a'.repeat(48),turn='b'.repeat(48),station='cb08-preview-synthetic',base='/api/radio/call';
const env={CB_RADIO_CALL_ENABLED:'1',CB_RADIO_CALL_PROOF:'1',CB_RADIO_CALL_DURABLE_CONFIRMED:'1',CB_DJ_ENV:'preview',CB_RADIO_CALL_STATION:station,CB_DJ_SUPABASE_URL:project,CB_DJ_PREVIEW_SUPABASE_URL:project,CB_RADIO_CALL_RPC_HMAC:secret,CB_RADIO_TURN_SECRET:turn,CB_RADIO_TURN_URLS:'["turns:turn.example.invalid:5349"]',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_abcdefghijklmnop'};
const lease= {mode:'live',microphone:true,leaseId:randomUUID(),uid:randomUUID(),sid:randomUUID()};
const token=id=>'Bearer '+Buffer.from(JSON.stringify({alg:'fixture'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:id})).toString('base64url')+'.'+'a'.repeat(16);
const caller={uid:randomUUID(),sid:randomUUID(),isDJ:false,sessionValid:true},other={uid:randomUUID(),sid:randomUUID(),isDJ:false,sessionValid:true},dj={uid:lease.uid,sid:lease.sid,isDJ:true,sessionValid:true};
const u=new Map([caller,other,dj].map(x=>[token(x.uid),x]));
// Transport contract test using disk SQLite as a fake PostgREST authority. NOT execution of the PL/PGSQL candidate.
// Each adapter instance opens separate connection, transactions serialize against same file; fake uses only minimal semantics for adapter tests.
function fixture(){
 const dir=mkdtempSync(join(tmpdir(),'call-durable-fixture-')),file=join(dir,'state.sqlite');
 let now=1700000000000,leaseNow=lease;
 const db=new DatabaseSync(file);db.exec('create table state(k integer primary key, payload text);create table nonce(n text primary key)');db.close();
 const conn=()=>new DatabaseSync(file);
 const handle=(db)=>async(url,opts)=>{
  assert.equal(url,project+'/rest/v1/rpc/cb_call_authority');
  const a=u.get(opts.headers.authorization),x=JSON.parse(opts.body);
  if(!a?.sessionValid||x.p_sig!==signRpc(secret,station,x.p_ts,x.p_nonce,a,x.p_payload))return new Response('{}',{status:401});
  const p=JSON.parse(x.p_payload);db.exec('BEGIN IMMEDIATE');try{
  let s=JSON.parse(db.prepare('select payload from state where k=1').get()?.payload||'null');
  if(db.prepare('select n from nonce where n=?').get(x.p_nonce))return Response.json({code:409,status:'proxy_replay'});
  db.prepare('insert into nonce values(?)').run(x.p_nonce);
  if(s&&s.status!=='ended'&&(!p.lease||p.lease.leaseId!==s.leaseId||now>=s.expiresAt||!u.get(token(s.listener.uid)).sessionValid||!dj.sessionValid||!dj.isDJ))s={...s,status:'ended',revision:s.revision+1};
  let role=s&&a.uid===s.listener.uid&&a.sid===s.listener.sid?'listener':s&&a.uid===s.dj.uid&&a.sid===s.dj.sid?'dj':null,code=200,status='ok';
  if(p.op==='request'){if(s&&s.status!=='ended'){code=409;status='station_busy'}else if(!p.lease){code=409;status='dj_unavailable'}else{s={id:randomUUID(),revision:1,status:'requested',listener:{uid:a.uid,sid:a.sid},dj:{uid:lease.uid,sid:lease.sid},leaseId:lease.leaseId,expiresAt:now+30000};role='listener';code=201}}
  if(p.op==='decision'){if(role==='dj'&&s?.revision===p.body.revision&&s.status==='requested'){s.status='accepted';s.revision++;s.expiresAt=now+600000}else code=409;}
  if(p.op==='heartbeat'&&role&&s.status==='accepted'){s[role+'Connected']=p.body.iceConnected;if(s.listenerConnected&&s.djConnected){s.status='connected';s.revision++}}
  if(p.op==='claim'){const allowed=role==='dj'&&p.id===s?.id&&s?.status==='connected';db.prepare('insert or replace into state values(1,?)').run(JSON.stringify(s));return Response.json({code:200,allowed})}
  if(p.op==='end'&&role){s.status='ended';s.revision++}
  if(s)db.prepare('insert or replace into state values(1,?)').run(JSON.stringify(s));
  return Response.json({code,status,call:role&&s?{id:s.id,revision:s.revision,status:s.status,expiresAt:s.expiresAt,role}:null});
  }finally{db.exec('COMMIT')}
 };
 const opened=[];
 const make=(override={},nonceFn=randomUUID)=>{const db=conn();opened.push(db);return createDurableCallAuthority({env:{...env,...override},authorize:async t=>u.get(t),liveOwner:async()=>leaseNow,clock:()=>now,nonceFn,fetchFn:handle(db)})};
 return {make,close:()=>{opened.forEach(x=>x.close());rmSync(dir,{recursive:true,force:true});dj.sessionValid=true;dj.isDJ=true;caller.sessionValid=true},tick:n=>now+=n,stop:()=>leaseNow=null};
}
const req=(a,user,path='',body=null)=>a.handle({bearer:token(user.uid),path:base+path,method:body?'POST':'GET',body});
const consent={consentVersion:'CB08-CALL-1',consentBroadcast:true};
test('fail closed if durable proof disabled, wrong staging or wrong project',()=>{const f=fixture();try{for(const x of [{CB_RADIO_CALL_DURABLE_CONFIRMED:'0'},{CB_DJ_ENV:'production'},{CB_DJ_PREVIEW_SUPABASE_URL:'https://wrong.supabase.co'}])assert.equal(f.make(x).enabled,false)}finally{f.close()}});
test('independent adapters concurrent request against disk authority; persisted state after reconstruction, private third party',async()=>{const f=fixture();try{const a=f.make(),b=f.make();let rs=await Promise.all([req(a,caller,'/request',consent),req(b,other,'/request',consent)]);assert.deepEqual(rs.map(x=>x.code).sort(),[201,409]);const c=rs[0].body.call;assert.ok(c.id);const restarted=f.make();assert.equal((await req(restarted,dj)).body.call.id,c.id);assert.equal((await req(restarted,other)).body.call,null);assert.equal(c.iceServers,undefined);assert.equal(c.uid,undefined)}finally{f.close()}});
test('replay nonce cross-instance rejected, no local fallback',async()=>{const f=fixture();try{const n=randomUUID(),a=f.make({},()=>n),b=f.make({},()=>n);assert.equal((await req(a,caller,'/request',consent)).code,201);assert.equal((await req(b,caller)).code,409)}finally{f.close()}});
test('CAS, deterministic ephemeral TURN across instances, connected chunk claim, lease loss, revocation',async()=>{const f=fixture();try{const a=f.make(),b=f.make();const c=(await req(a,caller,'/request',consent)).body.call;const p='/'+c.id;assert.equal((await req(b,dj,p+'/decision',{decision:'accept',revision:c.revision-1,leaseId:lease.leaseId})).code,409);const approved=await req(b,dj,p+'/decision',{decision:'accept',revision:c.revision,leaseId:lease.leaseId});assert.equal(approved.code,200);const t1=(await req(a,caller)).body.call.iceServers,t2=(await req(f.make(),caller)).body.call.iceServers;assert.deepEqual(t1,t2);assert.notDeepEqual(t1,approved.body.call.iceServers);const claim={id:c.id,uid:dj.uid,sid:dj.sid,leaseId:lease.leaseId,bearer:token(dj.uid)};assert.equal(await a.validateCallChunk(claim),false);await req(a,caller,p+'/heartbeat',{iceConnected:true});await req(b,dj,p+'/heartbeat',{iceConnected:true});assert.equal(await a.validateCallChunk(claim),true);caller.sessionValid=false;assert.equal(await f.make().validateCallChunk(claim),false)}finally{f.close()}});
test('expired request survives process restart but cannot accept',async()=>{const f=fixture();try{const a=f.make();const c=(await req(a,caller,'/request',consent)).body.call;f.tick(30001);const restarted=f.make();assert.equal((await req(restarted,dj)).body.call.status,'ended');assert.equal((await req(restarted,dj,'/'+c.id+'/decision',{decision:'accept',revision:c.revision,leaseId:lease.leaseId})).code,409)}finally{f.close()}});
