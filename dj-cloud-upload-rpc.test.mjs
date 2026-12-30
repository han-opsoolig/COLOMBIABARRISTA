import assert from 'node:assert/strict';
import {uploadRpc} from './dj-cloud-upload-rpc.mjs';
import {handleUpload,BASE} from './dj-cloud-upload-worker.mjs';
import {handleDjCloud} from './dj-cloud-worker.mjs';
import test from 'node:test';
const uid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const token='Bearer eyJ'+'a'.repeat(20)+'.'+'b'.repeat(20)+'.'+'c'.repeat(20);
const key='z'.repeat(48), pub='sb_publishable_'+'x'.repeat(32);
const env={CB_DJ_UPLOAD_RPC_KEY:key,SUPABASE_PUBLISHABLE_KEY:pub,CB_DJ_UPLOAD_ENABLED:'1',CB_DJ_STORAGE_ISOLATION_CONFIRMED:'1',CB_DJ_CLOUD_ENABLED:'1'};
test('RPC adapter refuses missing secret and never leaks gateway to response',async()=>{
 assert.equal(uploadRpc({...env,CB_DJ_UPLOAD_RPC_KEY:''}),null);
 let seen;const db=uploadRpc(env,async(url,opt)=>{seen={url,opt};return Response.json({ok:true,value:[]})});
 assert.deepEqual(await db.listSelf({uid,token}),[]);
 assert.equal(seen.opt.headers['x-cb-dj-gateway'],key);assert.equal(seen.opt.headers.authorization,token);
 assert.deepEqual(JSON.parse(seen.opt.body),{p_action:'list_self',p_data:{}});
 assert.doesNotMatch(seen.opt.body,/Bearer|gateway|owner/);
});
test('exact statuses and generic RPC failure',async()=>{
 let db=uploadRpc(env,async()=>Response.json({ok:false,code:429}));await assert.rejects(()=>db.reserve({uid,token},{}),e=>e.code===429);
 db=uploadRpc(env,async()=>new Response('secret failure',{status:500}));await assert.rejects(()=>db.listSelf({uid,token}),e=>e.code===503&&!e.message.includes('secret'));
});
test('approved-only dynamic read uses owner-scoped RPC and exact R2 hash metadata',async()=>{
 const hash='a'.repeat(64);let calls=[];
 const fx=async(url,opt)=>{
  if(url.endsWith('cb_staff_me'))return Response.json([{is_dj:true,is_admin:false}]);
  if(url.endsWith('/auth/v1/user'))return Response.json({id:uid,email_confirmed_at:'2026-01-01'});
  if(url.endsWith('cb_dj_upload_action')){assert.equal(opt.headers['x-cb-dj-gateway'],key);return Response.json({ok:true,value:[{id,title:'Original aprobado',artist:'CB',size:3,sha256:hash,format:'mp3',status:'approved_local_playback'},{id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',title:'Pendiente',artist:'CB',size:3,sha256:hash,format:'mp3',status:'pending_review'}]});}
  throw Error('unexpected');
 };
 const bucket={head:async k=>{calls.push(k);return {size:3,etag:'abc',customMetadata:{sha256:hash}}},get:async()=>({body:new Uint8Array([1,2,3]),size:3,etag:'abc'})};
 const req=path=>new Request('https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev/api/dj/cloud'+path,{headers:{authorization:token}});
 const configured={...env,CB_DJ_ENV:'staging',CB_DJ_PRIVATE_MEDIA:bucket};
 const list=await handleDjCloud(req(''),configured,{fetchFn:fx});const data=await list.json();
 assert.equal(data.tracks.length,1);assert.equal(data.tracks[0].id,id);assert.equal('key' in data.tracks[0],false);
 assert.equal((await handleDjCloud(req('/cccccccc-cccc-4ccc-8ccc-cccccccccccc/audio'),configured,{fetchFn:fx})).status,404);
 assert.equal((await handleDjCloud(req('/'+id+'/audio'),configured,{fetchFn:fx})).status,200);
 assert.deepEqual(calls,['dj-staging/'+uid+'/'+id+'.blob']);
 const bad={...configured,CB_DJ_PRIVATE_MEDIA:{...bucket,head:async()=>({size:3,etag:'abc',customMetadata:{sha256:'b'.repeat(64)}})}};
 assert.equal((await handleDjCloud(req('/'+id+'/audio'),bad,{fetchFn:fx})).status,404);
});
test('production adapter default-off and unauthenticated requests never touch R2',async()=>{
 let touched=0;const bucket={put:async()=>{touched++},delete:async()=>{touched++}};
 let req=new Request('https://colombiabarrista.com.co'+BASE);
 const res=await handleUpload(req,{...env,CB_DJ_PRIVATE_MEDIA:bucket});
 assert.equal(res.status,401);assert.equal(touched,0);
});
test('stage origin and RPC are hard isolated; production token is never sent to prod from stage',async()=>{
 const stage={...env,CB_DJ_ENV:'staging'};let seen=[];
 const fx=async(url,opt)=>{seen.push(url);if(url.endsWith('cb_staff_me'))return Response.json([{is_dj:true,is_admin:false}]);if(url.endsWith('/auth/v1/user'))return Response.json({id:uid,email_confirmed_at:'2026-01-01'});return Response.json({ok:true,value:[]});};
 const bucket={put:async()=>{throw Error('unexpected storage mutation')},delete:async()=>{throw Error('unexpected storage mutation')}};
 const stageHost='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
 const req=origin=>new Request(origin+BASE,{headers:{authorization:token}});
 const rejected=await handleUpload(req('https://colombiabarrista.com.co'),{...stage,CB_DJ_PRIVATE_MEDIA:bucket},{fetchFn:fx});assert.equal(rejected.status,404);assert.deepEqual(seen,[]);
 const ok=await handleUpload(req(stageHost),{...stage,CB_DJ_PRIVATE_MEDIA:bucket},{fetchFn:fx});assert.equal(ok.status,200);
 assert.equal(seen.length,3);assert.ok(seen.every(url=>url.startsWith('https://gltchebgbopeppejhevi.supabase.co/')));
 assert.ok(!seen.some(url=>url.includes('cubrswxcnhvmltlnbmtg')));
});
