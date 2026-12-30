import {handleUpload,BASE,MAX,digest,fail} from './dj-cloud-upload-worker.mjs';
import assert from 'node:assert/strict';
const UUIDS={a:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',b:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',c:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',d:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',e:'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'};
const users={a:{uid:UUIDS.a,is_dj:true,is_admin:false},b:{uid:UUIDS.b,is_dj:true,is_admin:false},c:{uid:UUIDS.c,is_dj:false,is_admin:false},d:{uid:UUIDS.d,is_dj:false,is_admin:true},e:{uid:UUIDS.e,is_dj:true,is_admin:true}};
const tokens=Object.fromEntries(Object.keys(users).map(k=>[k,'Bearer eyJ'+k.repeat(20)+'.'+'y'.repeat(20)+'.'+'z'.repeat(20)]));
const fetchFn=async(url,init)=>{const who=Object.keys(tokens).find(k=>tokens[k]===init.headers.authorization);if(!who)return new Response(null,{status:401});return Response.json(url.endsWith('cb_staff_me')?[{is_dj:users[who].is_dj,is_admin:users[who].is_admin}]:{id:users[who].uid,email_confirmed_at:'2026-12-01T00:00:00Z'});};
const objects=new Map(),rows=new Map();let putCalls=0,failPut=false,failComplete=false,uncertainCommitted=false;
const bucket={put:async(k,data)=>{putCalls++;objects.set(k,data);if(failPut)throw Error('storage acknowledgement lost');return {key:k};},delete:async(k)=>objects.delete(k),head:async(k)=>{const data=objects.get(k);return data?{size:data.length,customMetadata:{sha256:await digest(data)}}:null}};
function own(session,id){const r=rows.get(id);if(!r||r.owner!==session.uid)throw fail(404,'not_found');return r;}
const db={
 async reserve(session,m){const owned=[...rows.values()].filter(r=>r.owner===session.uid);const existing=owned.find(r=>r.sha256===m.sha256);if(existing)return {row:existing,duplicate:true};if(owned.length>=2||owned.reduce((n,r)=>n+r.size,0)+m.size>1000)throw fail(429,'quota_exceeded');const id=crypto.randomUUID(),row={...m,id,owner:session.uid,status:'reserved',key:'dj-staging/'+session.uid+'/'+id+'.blob'};rows.set(id,row);return {row,duplicate:false};},
 async claim(session,id){const r=own(session,id);if(r.status!=='reserved')throw fail(409,'not_uploadable');r.status='uploading';r.lease=crypto.randomUUID();return {...r};},
 async complete(session,id,lease){const r=own(session,id);if(r.lease!==lease||r.status!=='uploading')throw fail(409,'state_conflict');if(failComplete)throw Error('db outage');r.status='pending_review';if(uncertainCommitted)throw Error('ack lost after commit');return {...r};},
 async beginCleanup(session,id,lease){const r=own(session,id);if(r.lease!==lease||r.status!=='uploading')return false;r.status='cleanup';return true;},
 async finishCleanup(session,id,lease){const r=own(session,id);if(r.lease!==lease||r.status!=='cleanup')throw fail(409,'state_conflict');r.status='reserved';return true;},
 async listSelf(session){return [...rows.values()].filter(x=>x.owner===session.uid);},
 async reviewCandidate(session,id){return rows.get(id);},async review(session,id,p){if(!session.isAdmin)throw fail(403,'forbidden');const r=rows.get(id);if(!r||r.status!=='pending_review'||!objects.has(r.key))throw fail(409,'not_reviewable');r.status=p.decision;return {...r};}
};
const env={CB_DJ_ENV:'staging',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(20),CB_DJ_UPLOAD_ENABLED:'1',CB_DJ_STORAGE_ISOLATION_CONFIRMED:'1',CB_DJ_REVIEW_ENABLED:'1',CB_DJ_PRIVATE_MEDIA:bucket};
const invoke=async(method,user,path='',body=null,ct='application/json',custom={})=>{const headers={...(method==='GET'?{}:{origin:'https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev'}),...custom,...(user?{authorization:tokens[user]}:{}),...(body?{'content-type':ct}:{})};const req=new Request('https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev'+BASE+path,{method,headers,body:body&&ct==='application/json'?JSON.stringify(body):body});const res=await handleUpload(req,env,{fetchFn,db});return {status:res.status,body:await res.json(),headers:res.headers};};
const audio=new Uint8Array(46);audio.set([82,73,70,70,38,0,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,128,62,0,0,0,125,0,0,2,0,16,0,100,97,116,97,2,0,0,0,1,0]);const sha256=await digest(audio);
const meta={title:'Fixture propia',artist:'CB',provenance:'Generación sintética de prueba, sin música ajena',licenseEvidence:'Fixture local no pública',format:'wav',size:audio.length,sha256};
let n=0;const check=(x,message)=>{assert.ok(x,message);n++;console.log('PASS',message)};
check((await invoke('GET',null)).status===401,'anon denied');
check((await invoke('POST','c','',meta)).status===403,'listener denied');
check((await invoke('POST','d','',meta)).status===403,'admin-only cannot act as DJ');
check((await invoke('GET','d')).status===403,'admin-only cannot list DJ uploads');
check((await invoke('POST','a','',{...meta,owner:UUIDS.b})).status===400,'owner injection rejected');
check((await invoke('POST','a','',{...meta,size:MAX+1})).status===400,'declared oversize rejected');
check((await invoke('POST','a','',meta,'application/json',{origin:'https://evil.invalid'})).status===403,'cross-origin rejected');
const r1=await Promise.all([invoke('POST','a','',meta),invoke('POST','a','',meta)]);
check(r1.map(x=>x.status).sort().join(',')==='200,201'&&r1[0].body.upload.id===r1[1].body.upload.id,'concurrent idempotent reservation');
const id=r1[0].body.upload.id;
check((await invoke('PUT','b','/'+id,audio,'audio/wav')).status===404,'DJ B cannot write DJ A object');
check((await invoke('GET','b')).body.uploads.length===0,'DJ B cannot list DJ A pending');
check((await invoke('PUT','a','/'+id,audio,'text/plain')).status===415,'MIME spoof rejected');
const nonAudio=new Uint8Array(audio.length);check((await invoke('PUT','a','/'+id,nonAudio,'audio/wav')).status===415,'magic sniff rejection');
const alt=audio.slice();alt[45]=42;check((await invoke('PUT','a','/'+id,alt,'audio/wav')).status===422,'actual hash mismatch rejected');
check((await invoke('PUT','a','/'+id,new Uint8Array(47),'audio/wav')).status===413,'oversize body rejected even without content length');
failPut=true;check((await invoke('PUT','a','/'+id,audio,'audio/wav')).status===503&&objects.size===0,'R2 failure retryable, no object');
failPut=false;failComplete=true;check((await invoke('PUT','a','/'+id,audio,'audio/wav')).status===503&&objects.size===0,'DB failure compensates exact leased R2 object');failComplete=false;
const writes=await Promise.all([invoke('PUT','a','/'+id,audio,'audio/wav'),invoke('PUT','a','/'+id,audio,'audio/wav')]);
check(writes.map(x=>x.status).sort().join(',')==='201,409'&&objects.size===1,'concurrent PUT exactly once, no duplicate objects');
const pending=await invoke('GET','a');check(pending.body.uploads[0].id===id&&pending.body.uploads[0].status==='pending_review'&&!('key'in pending.body.uploads[0]),'owner reconnect sees same ID/sha no R2 keys');
check(pending.headers.get('cache-control')==='private, no-store','private no-store');
check((await invoke('POST','b','/'+id+'/review',{decision:'approved_local_playback',reviewEvidence:'x'})).status===403,'DJ cannot approve');
check((await invoke('POST','e','/'+id+'/review',{decision:'auto_emit',reviewEvidence:'x'})).status===400,'no elevation to AutoDJ');
check((await invoke('POST','e','/'+id+'/review',{decision:'approved_local_playback',reviewEvidence:'QA local only'})).status===200,'admin approved local playback only');
check((await invoke('GET','b')).body.uploads.length===0,'approval preserves per-owner metadata list');
const bytes2=audio.slice();bytes2[45]=11;const second=await invoke('POST','a','',{...meta,sha256:await digest(bytes2)});
check(second.status===201,'reserve distinct second');
uncertainCommitted=true;check((await invoke('PUT','a','/'+second.body.upload.id,bytes2,'audio/wav')).status===503&&objects.size===2,'lost commit ack protects committed object');uncertainCommitted=false;
check((await invoke('GET','a')).body.uploads.some(x=>x.id===second.body.upload.id&&x.status==='pending_review'),'lost ack reconciles through list');
check((await invoke('POST','a','',{...meta,sha256:'2'.repeat(64)})).status===429,'atomic quota/rate gate');
const broken=await handleUpload(new Request('https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev'+BASE,{headers:{authorization:tokens.a}}),{...env,CB_DJ_PRIVATE_MEDIA:null},{fetchFn,db});check(broken.status===503,'binding missing fails closed');
console.log('TOTAL',n,'PASS; simulated adapters only; no deployment or prod calls');
