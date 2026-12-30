import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawnSync} from 'node:child_process';import {buildStagingRuntime,stageConfig} from './runtime-staging.mjs';import {handleDjLive} from './dj-live-worker.mjs';import {BASE,AUTO,CHUNK} from './live-contract.mjs';import {PREVIEW_PROJECT} from './environment.mjs';import {decodeProbe} from './adapters.mjs';
const uid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',sid='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',claim='cccccccc-cccc-cccc-cccc-cccccccccccc',source='dddddddd-dddd-dddd-dddd-dddddddddddd';
const bearer='Bearer '+Buffer.from(JSON.stringify({alg:'fixture'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({iss:PREVIEW_PROJECT+'/auth/v1',sub:uid})).toString('base64url')+'.'+uid.replace(/-/g,'');
const secret='a'.repeat(48),preview='https://preview.invalid',bridgeURL='https://bridge-preview.invalid/cb-live-ingress/v1',shortcode='cb08-preview-fixture',playlistName='CB08 QA Synthetic';
const env={CB_DJ_ENV:'preview',CB_DJ_PREVIEW_ORIGIN:preview,CB_DJ_BRIDGE_URL:bridgeURL,CB_DJ_BRIDGE_KEY:secret,CB_DJ_LIVE_ENABLED:'1',CB_DJ_AUTODJ_ENABLED:'1'};
const track={stationId:9,id:'trackAAA',title:'synthetic',artist:'QA',sha256:'a'.repeat(64),mediaId:11,uniqueId:'fixture-media',songId:'songA',size:100,mtime:123,allowAutoDJ:true};
const trackB={...track,id:'trackBBB',mediaId:12,uniqueId:'fixture-media-b',songId:'songB',sha256:'b'.repeat(64)};
const plan={codec:'pcm_s16le',sampleRate:48000,channels:2,sourceIds:['trackAAA'],approvalRevision:'review_v1',microphone:false};
const tone=Buffer.alloc(CHUNK);for(let i=0;i<48000;i++){const x=Math.round(2500*Math.sin(i*2*Math.PI*420/48000));tone.writeInt16LE(x,i*4);tone.writeInt16LE(x,i*4+2);}
const autoSound=spawnSync('/usr/bin/ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=700:sample_rate=44100','-t','2','-c:a','libmp3lame','-b:a','128k','-f','mp3','pipe:1'],{maxBuffer:500000}).stdout;
test('real localhost process composition: signed Worker→HTTP bridge→FFmpeg Harbor→proof; safe AutoDJ queue/CAS handoff; claim headers survive',async()=>{
 let now=Date.now(),live=false,started=0,enabled=false,order=[],files=[],nextId=55,unsafe=false,audio=[],writes=[],gotClaim=false,decodedReads=0,role=true;
 const s=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://127.0.0.1'),p=url.pathname;
  if(p==='/cb08-preview-synthetic'){assert.equal(req.method,'PUT');assert.equal(req.headers.authorization,'Basic '+Buffer.from('fixture:fixture-only').toString('base64'));live=true;started=now;res.writeHead(200,{'content-type':'text/plain'});res.flushHeaders();req.on('data',b=>audio.push(Buffer.from(b)));req.on('close',()=>{live=false;res.end();});return;}
  if(p==='/listen/'+shortcode+'/radio.mp3'){decodedReads++;res.writeHead(200,{'content-type':'audio/mpeg'});res.end(live?Buffer.concat(audio):enabled?autoSound:Buffer.alloc(0));return;}
  if(p==='/api/nowplaying/'+shortcode){res.setHeader('content-type','application/json');res.end(JSON.stringify({station:{shortcode},is_online:live||enabled,live:{is_live:live,streamer_name:live?'CB08 QA Bridge':'',broadcast_start:started},now_playing:{played_at:Math.floor(now/1000),duration:120,playlist:enabled?playlistName:'',song:{id:enabled?'songA':'none'}}}));return;}
  if(p.startsWith('/rest/v1/rpc/')){assert.equal(req.headers.authorization,bearer);res.setHeader('content-type','application/json');req.resume();res.end(JSON.stringify(p.endsWith('cb_dj_live_grant')?{uid,sid,is_dj:role,session_valid:true,grant:{sourceIds:['trackAAA'],approvalRevision:'review_v1',microphone:false}}:role?[track,trackB]:[]));return;}
  if(!p.startsWith('/api/station/9/')){res.statusCode=404;res.end('{}');return;}assert.equal(req.headers['x-api-key'],'fixture-azura-key');let b='';for await(const chunk of req)b+=chunk;const body=b?JSON.parse(b):null,path=p.slice('/api/station/9'.length);if(req.method==='PUT')writes.push([path,body]);let out;const pl={id:3,name:playlistName,source:'songs',order:'sequential',type:'default',is_enabled:enabled};
  if(path==='/playlists')out={rows:[{id:1,is_enabled:false},{id:2,is_enabled:false},pl],total:3};
  else if(path==='/playlist/3')out=pl;
  else if(path==='/queue')out={rows:unsafe?[{is_played:false,playlist:'old revocation',playlist_source:'songs',is_request:false,song:{id:'unapproved'}}]:[],total:unsafe?1:0};
  else if(path==='/playlist/3/order'&&req.method==='GET')out=order;
  else if(path==='/playlist/3/order'){order=order.map(x=>({...x,weight:body.order[x.id]}));out={success:true};}
  else if(path==='/playlist/3/reshuffle')out={success:true};
  else if(path==='/playlist/3/toggle'){enabled=!enabled;out={success:true};}
  else if(path==='/file/12'&&req.method==='GET')out={id:12,unique_id:trackB.uniqueId,song_id:trackB.songId,size:trackB.size,mtime:trackB.mtime,playlists:[]};
  else if(path==='/file/11'&&req.method==='GET')out={id:11,unique_id:track.uniqueId,song_id:track.songId,size:track.size,mtime:track.mtime,playlists:files.map(id=>({id,count:1,folder:null}))};
  else if(path==='/file/11'){files=body.playlists;if(files.includes(3)&&order.length===0)order=[{id:nextId++,weight:1,media:{id:11}}];else if(!files.includes(3))order=[];out={success:true};}
  else {res.statusCode=404;out={};}res.setHeader('content-type','application/json');res.end(JSON.stringify(out));
 });
 await new Promise(r=>s.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+s.address().port,dir=mkdtempSync(join(tmpdir(),'cb08-preview-runtime-'));
 const config={enabled:true,environment:'preview',syntheticOnly:true,exclusiveWindow:true,projectURL:PREVIEW_PROJECT,shortcode,stationID:9,playlistID:3,playlistName,azuraBase:base+'/',harborURL:base+'/cb08-preview-synthetic',nowPlayingURL:base+'/api/nowplaying/'+shortcode,mountURL:base+'/listen/'+shortcode+'/radio.mp3',planDB:join(dir,'preview.sqlite'),azuraKey:'fixture-azura-key',supabaseKey:'sb_publishable_fixture123456789',bridgeKey:secret,harborUser:'fixture',harborPassword:'fixture-only',streamerName:'CB08 QA Bridge'};
 let runtime;
 try{
  assert.throws(()=>stageConfig({...config,environment:'production'}),/staging_gate_closed/);assert.throws(()=>stageConfig({...config,stationID:1}),/staging_dedicated_playlist_required/);
  runtime=buildStagingRuntime(config,{clock:()=>now,fetchFn:(url,o)=>{assert.ok(url.startsWith(PREVIEW_PROJECT+'/rest/v1/rpc/'));return fetch(base+new URL(url).pathname,o);},validateGreetingClaim:async v=>{gotClaim=v.uid===uid&&v.sid===sid&&v.claimId===claim&&v.sourceId===source;return gotClaim;}});
  await new Promise(r=>runtime.server.listen(0,'127.0.0.1',r));const localBridge='http://127.0.0.1:'+runtime.server.address().port;
  const call=(path,method='GET',body,seq,more={})=>handleDjLive(new Request(preview+path,{method,headers:{authorization:bearer,...(['POST','PUT'].includes(method)?{origin:preview,'content-type':Buffer.isBuffer(body)?'application/octet-stream':'application/json'}:{}),...(seq!==undefined?{'x-cb-sequence':String(seq)}:{}),...more},body:body===undefined?undefined:Buffer.isBuffer(body)?body:JSON.stringify(body)}),env,{clock:()=>now,fetchFn:(url,o)=>{assert.ok(url.startsWith(bridgeURL));return fetch(localBridge+new URL(url).pathname,o);}});
  let r=await call(BASE+'/start','POST',plan);assert.equal(r.status,201);const lease=(await r.json()).leaseId,path=BASE+'/'+lease+'/chunk';
  for(let i=0;i<6;i++){if(i)now+=1000;r=await call(path,'POST',tone,i,i===1?{'x-cb-greeting-claim':claim,'x-cb-greeting-source':source}:{});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));}
  assert.equal(gotClaim,true);for(let i=0;i<50&&audio.reduce((n,b)=>n+b.length,0)<25000;i++)await new Promise(r=>setTimeout(r,25));assert.ok(audio.reduce((n,b)=>n+b.length,0)>25000);
  // Actual local source has encoded bytes; metadata+decoder are both required before LIVE.
  for(let i=0;i<30;i++){r=await call(BASE+'/status');if((await r.clone().json()).mode==='live')break;await new Promise(r=>setTimeout(r,50));}
  assert.equal((await r.json()).mode,'live');
  r=await call(AUTO+'/playlist');let old=await r.json();assert.equal(r.status,200);assert.equal(old.tracks[0].id,'trackAAA');
  r=await call(AUTO+'/playlist','PUT',{revision:old.revision,sourceIds:['trackAAA']});assert.equal(r.status,200);const rev=(await r.json()).revision;
  unsafe=true;r=await call(AUTO+'/activate','POST',{revision:rev,leaseId:lease});assert.equal(r.status,409);assert.equal(runtime.bridge.active.id,lease);assert.equal(enabled,false);assert.equal(runtime.store.pending(),undefined);
  unsafe=false;r=await call(AUTO+'/activate','POST',{revision:rev,leaseId:lease});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));assert.equal((await r.json()).mode,'auto');assert.equal(enabled,true);assert.equal(runtime.bridge.active,null);assert.equal(runtime.store.read().enabled,true);assert.equal(runtime.store.pending(),undefined);assert.ok(decodedReads>=2);
  assert.ok(writes.every(([p])=>p.startsWith('/playlist/3/')||p==='/file/11'));assert.equal((await (await call(BASE+'/status')).json()).mode,'auto');
  // Draft changes while approved A continues, no Azura mutation, applied A stays authoritative.
  const beforeWrites=writes.length;let p=await (await call(AUTO+'/playlist')).json();assert.equal(p.appliedRevision,rev);assert.deepEqual(p.appliedSourceIds,['trackAAA']);
  r=await call(AUTO+'/playlist','PUT',{revision:p.revision,sourceIds:['trackBBB']});assert.equal(r.status,200);const draft=await r.json();assert.equal(draft.draftReady,true);assert.deepEqual(draft.appliedSourceIds,['trackAAA']);assert.notEqual(draft.revision,draft.appliedRevision);assert.equal(writes.length,beforeWrites);assert.equal((await (await call(BASE+'/status')).json()).mode,'auto');
  // ON while AUTO already active is not allowed: switch OFF to confirmed LIVE first.
  assert.equal((await call(AUTO+'/activate','POST',{revision:draft.revision})).status,409);assert.equal(enabled,true);assert.equal(writes.length,beforeWrites);
  r=await call(BASE+'/start','POST',plan);assert.equal(r.status,201);const newLease=(await r.json()).leaseId;assert.equal(enabled,true);
  // Keep applied fallback enabled; fail-closed changed program while only one managed target exists.
  for(let i=0;i<5;i++){now+=1000;r=await call(BASE+'/'+newLease+'/chunk','POST',tone,i);assert.equal(r.status,200);}
  for(let i=0;i<30;i++){r=await call(BASE+'/status');if((await r.clone().json()).mode==='live')break;await new Promise(r=>setTimeout(r,50));}assert.equal((await r.json()).mode,'live');
  r=await call(AUTO+'/activate','POST',{revision:draft.revision,leaseId:newLease});assert.equal(r.status,409);assert.equal(runtime.bridge.active.id,newLease);assert.equal(enabled,true);assert.equal(writes.length,beforeWrites);assert.deepEqual(runtime.store.read().appliedSourceIds,['trackAAA']);
  // Revert draft to applied A, then switch ON after LIVE: no rewrite of current fallback, proof again.
  r=await call(AUTO+'/playlist','PUT',{revision:draft.revision,sourceIds:['trackAAA']});const restored=await r.json();assert.equal(r.status,200);r=await call(AUTO+'/activate','POST',{revision:restored.revision,leaseId:newLease});assert.equal(r.status,200,JSON.stringify(await r.clone().json()));assert.equal((await r.json()).mode,'auto');assert.equal(runtime.store.read().appliedRevision,restored.revision);assert.equal(writes.length,beforeWrites);

  console.log(JSON.stringify({protocol:'actual localhost HTTP PUT + FFmpeg',encodedBytes:audio.reduce((n,b)=>n+b.length,0),actualDecodeReads:decodedReads,claimHTTPForwarded:gotClaim,queueUnsafeDenied:true,approvedAutoConfirmed:true}));
 }finally{if(runtime)await runtime.close();s.closeAllConnections();await new Promise(r=>s.close(r));rmSync(dir,{recursive:true,force:true});}
});
test('decoder refuses redirects and nonaudio without ffmpeg external fetch',async()=>{let n=0;const s=http.createServer((q,r)=>{n++;r.writeHead(302,{location:'https://invalid.example/protected'});r.end();});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{const f=decodeProbe({environment:'preview',shortcode,url:'http://127.0.0.1:'+s.address().port+'/listen/'+shortcode+'/radio.mp3'});assert.equal(await f(AbortSignal.timeout(1000)),false);assert.equal(n,1);}finally{s.closeAllConnections();await new Promise(r=>s.close(r));}});

// Oracle LAB measured 4.005 s to response from encoder start. An HTTP socket
// inactivity timeout is not an absolute response deadline. Exercise the actual
// Node sink with a delayed response and ongoing encoded bytes, entirely local.
test('Harbor source survives delayed response while bytes flow, never claims LIVE before acceptance',async()=>{
 const {createHarborSink}=await import('./adapters.mjs');
 let bytes=0,firstDataAt=0,responseAt=0,timer,liveResponse;
 const server=http.createServer((req,res)=>{
  assert.equal(req.method,'PUT');
  assert.equal(req.url,'/cb08-preview-synthetic');
  req.on('data',chunk=>{
   bytes+=chunk.length;
   if(!firstDataAt){
    firstDataAt=Date.now();
    timer=setTimeout(()=>{
     if(res.destroyed)return;
     responseAt=Date.now();res.writeHead(200,{'content-type':'text/plain'});
     res.flushHeaders();liveResponse=res;
    },4100);
   }
  });
  req.on('error',()=>{});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let sink;
 try{
  sink=await createHarborSink({url:'http://127.0.0.1:'+server.address().port+'/cb08-preview-synthetic',username:'fixture',password:'fixture-only'})();
  const end=Date.now()+9000;
  while(!sink.accepted()&&Date.now()<end){
   assert.equal(sink.failed(),false);
   assert.equal(sink.accepted(),false);
   await sink.write(tone);
   await new Promise(r=>setTimeout(r,450));
  }
  assert.equal(sink.accepted(),true);
  assert.equal(sink.failed(),false);
  assert.ok(responseAt-firstDataAt>=4000);
  assert.ok(bytes>0);
  console.log(JSON.stringify({protocol:'local delayed HTTP fixture',responseDelayMs:responseAt-firstDataAt,encodedBytes:bytes,accepted:true}));
 }finally{clearTimeout(timer);if(sink)await sink.close();liveResponse?.destroy();server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('read-only integrated preflight pins staging and refuses station 1 or enabled inventory',async()=>{
 const {preflight}=await import('./preflight-staging.mjs');
 const cfg={enabled:true,environment:'preview',syntheticOnly:true,exclusiveWindow:true,projectURL:PREVIEW_PROJECT,shortcode:'cb08-preview-fixture',stationID:9,playlistID:3,playlistName:'CB08 QA Synthetic',azuraBase:'http://127.0.0.1:19090/',harborURL:'http://127.0.0.1:19091/cb08-preview-synthetic',nowPlayingURL:'http://127.0.0.1:19090/api/nowplaying/cb08-preview-fixture',mountURL:'http://127.0.0.1:19090/listen/cb08-preview-fixture/radio.mp3',planDB:'/tmp/preview-test.sqlite',azuraKey:'fixture-only'};
 const calls=[];const get=(url,o)=>{assert.equal(o.method,'GET');assert.equal(o.redirect,'error');assert.equal(url,PREVIEW_PROJECT+'/rest/v1/');assert.equal(o.headers,undefined);return Promise.resolve(new Response(null,{status:401}));};
 const pl={id:3,name:cfg.playlistName,source:'songs',order:'sequential',type:'default',is_enabled:false};
 let externalEnabled=false;
 const local=(url,o)=>{assert.equal(o.method,'GET');assert.equal(o.redirect,'error');assert.equal(new URL(url).origin,'http://127.0.0.1:19090');calls.push(url);const p=new URL(url).pathname;if(p.startsWith('/api/nowplaying/'))return Promise.resolve(Response.json({station:{id:9,shortcode:cfg.shortcode}}));assert.equal(o.headers['X-API-Key'],'fixture-only');assert.ok(p.startsWith('/api/station/9/'));return Promise.resolve(Response.json(p.endsWith('/playlist/3')?pl:{total:2,rows:[pl,{id:1,is_enabled:externalEnabled}]}));};
 const bad=await preflight({config:{...cfg,stationID:1},fetcher:get,stationFetch:local});assert.equal(bad.station,false);assert.equal(calls.length,0);
 const good=await preflight({config:cfg,fetcher:get,stationFetch:local});assert.equal(good.station,true);assert.equal(good.playlist,true);assert.equal(good.readyForIntegratedTest,false);assert.equal(calls.length,3);
 externalEnabled=true;const unsafe=await preflight({config:cfg,fetcher:get,stationFetch:local});assert.equal(unsafe.playlist,false);assert.equal(unsafe.readyForIntegratedTest,false);
});
