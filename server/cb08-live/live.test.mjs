import test from 'node:test';import assert from 'node:assert/strict';
import http from 'node:http';import {once} from 'node:events';import {spawnSync} from 'node:child_process';
import {LiveBridge} from './bridge-core.mjs';import {handleDjLive} from './dj-live-worker.mjs';import {createHarborSink,stationProof,decodeProbe} from './adapters.mjs';import {BASE,CHUNK,sign} from './live-contract.mjs';
const SITE='https://colombiabarrista.com.co', BRIDGE='https://radio.colombiabarrista.com.co/cb-live-ingress/v1';
const secret='a'.repeat(48),env={CB_DJ_ENV:'production',CB_DJ_AUTODJ_ENABLED:'1',CB_DJ_LIVE_ENABLED:'1',CB_DJ_BRIDGE_KEY:secret,CB_DJ_BRIDGE_URL:BRIDGE};
const a='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',b='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',sa='11111111-1111-1111-1111-111111111111',sb='22222222-2222-2222-2222-222222222222';
const token=(user,project='https://cubrswxcnhvmltlnbmtg.supabase.co')=>'Bearer '+Buffer.from(JSON.stringify({alg:'fixture'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({iss:project+'/auth/v1',sub:user})).toString('base64url')+'.'+user.replace(/-/g,'');const tokA=token(a),tokB=token(b);
const grant={sourceIds:['trackAAA','trackBBB'],approvalRevision:'review_v1',microphone:false};
const plan={codec:'pcm_s16le',sampleRate:48000,channels:2,sourceIds:['trackAAA'],approvalRevision:'review_v1',microphone:false};
function rig(validateGreetingClaim=null){
 let time=1798570000000,ar={uid:a,sid:sa,isDJ:true,sessionValid:true,grant},br={uid:b,sid:sb,isDJ:false,sessionValid:true,grant},stats={created:0,closed:0,written:0},signal={fresh:true,live:false,autoDjReady:false};
 const bridge=new LiveBridge({validateGreetingClaim,secret,mode:'production',clock:()=>time,authorize:async t=>t===tokA?ar:t===tokB?br:null,createSink:async()=>{stats.created++;return{write:async x=>{stats.written+=x.length;},accepted:()=>true,failed:()=>false,close:async()=>{stats.closed++;}}},proof:async l=>({...signal,...(signal.match&&l?{leaseId:l.id}:{})})});
 const upstream=async(url,o)=>{const path=url.slice(BRIDGE.length);const result=await bridge.request(o.method,path,new Headers(o.headers),o.body??new Uint8Array());return Response.json(result.body,{status:result.code});};
 const request=async(path,m='GET',body,auth=tokA,seq,more={})=>await handleDjLive(new Request(SITE+path,{method:m,body:body===undefined?undefined:ArrayBuffer.isView(body)?body:JSON.stringify(body),headers:{authorization:auth,...(['POST','PUT'].includes(m)?{origin:SITE,'content-type':ArrayBuffer.isView(body)?'application/octet-stream':'application/json'}:{}),...(seq===undefined?{}:{'x-cb-sequence':String(seq)}),...more}}),env,{clock:()=>time,fetchFn:upstream});
 return {bridge,request,stats,setA:v=>ar=v,setB:v=>br=v,tick:n=>time+=n,setSignal:v=>signal=v};
}
const start=async x=>{const r=await x.request(BASE+'/start','POST',plan);assert.equal(r.status,201);return (await r.json()).leaseId;};
test('feature default closed, no leak, cross-origin and non-DJ denied',async()=>{const x=rig();try{
 let r=await handleDjLive(new Request(SITE+BASE+'/status',{headers:{authorization:tokA}}),{...env,CB_DJ_LIVE_ENABLED:'0'});assert.equal(r.status,503);
 r=await x.request(BASE+'/status','GET',undefined,'');assert.equal(r.status,401);
 r=await x.request(BASE+'/status','GET',undefined,tokB);assert.equal(r.status,403);
 r=await x.request(BASE+'/start','POST',plan,tokA,undefined,{origin:'https://evil.invalid'});assert.equal(r.status,403);
 assert.equal(x.stats.created,0);
}finally{await x.bridge.close();}});
test('grant rights required: reject arbitrary source, old revision, mic, malformed plan, empty grant',async()=>{const x=rig();try{
 for(const p of [{...plan,sourceIds:['unapproved']},{...plan,approvalRevision:'review_v2'},{...plan,microphone:true},{...plan,extra:'bad'},{...plan,sourceIds:[]},{...plan,sourceIds:['trackAAA','trackAAA']}]){const r=await x.request(BASE+'/start','POST',p);assert.ok([400,403].includes(r.status));}
 x.setA({uid:a,sid:sa,isDJ:true,sessionValid:true,grant:null});assert.equal((await x.request(BASE+'/start','POST',plan)).status,403);assert.equal(x.stats.created,0);
}finally{await x.bridge.close();}});
test('single broadcaster lease; fresh session, status privacy, sequence and payload',async()=>{const x=rig();try{
 x.setB({uid:b,sid:sb,isDJ:true,sessionValid:true,grant});
 const [r1,r2]=await Promise.all([x.request(BASE+'/start','POST',plan),x.request(BASE+'/start','POST',plan,tokB)]);assert.deepEqual([r1.status,r2.status].sort(),[201,409]);assert.equal(x.stats.created,1);
 const owner=r1.status===201?tokA:tokB,other=owner===tokA?tokB:tokA,l=await (r1.status===201?r1:r2).json();
 let r=await x.request(BASE+'/status','GET',undefined,other);let j=await r.json();assert.equal(j.ownLease,false);assert.equal(j.leaseId,undefined);assert.equal(j.authorization.sourceIds.length,2);
 const p=BASE+'/'+l.leaseId+'/chunk';
 assert.equal((await x.request(p,'POST',new Uint8Array(CHUNK),other,0)).status,404);
 assert.equal((await x.request(p,'POST',new Uint8Array(CHUNK-1),owner,0)).status,400);
 assert.equal((await x.request(p,'POST',new Uint8Array(CHUNK),owner,1)).status,409);
 r=await x.request(p,'POST',new Uint8Array(CHUNK),owner,0);j=await r.json();assert.equal(r.status,200);assert.equal(j.nextSeq,1);assert.equal(j.mode,'connecting');
 assert.equal((await x.request(p,'POST',new Uint8Array(CHUNK),owner,0)).status,409);
 assert.equal((await x.request(p,'POST',new Uint8Array(CHUNK),owner,1)).status,429);
 x.tick(1000);assert.equal((await x.request(p,'POST',new Uint8Array(CHUNK),owner,1)).status,200);
 assert.equal(x.stats.written,CHUNK*2);assert.equal((await x.request(BASE+'/stop','POST',{leaseId:l.leaseId},other)).status,404);
 r=await x.request(BASE+'/stop','POST',{leaseId:l.leaseId},owner);j=await r.json();assert.equal(r.status,200);assert.equal(j.mode,'off');assert.equal(j.autoDjReady,false);assert.equal(x.stats.closed,1);
}finally{await x.bridge.close();}});
test('LIVE only after verified own evidence; external live never accepted; fallback off unless proved',async()=>{const x=rig();try{
 const id=await start(x),p=BASE+'/'+id+'/chunk';x.setSignal({fresh:true,live:true,match:true});
 assert.equal((await (await x.request(BASE+'/status')).json()).mode,'connecting');
 await x.request(p,'POST',new Uint8Array(CHUNK),tokA,0);x.setSignal({fresh:true,live:true,leaseId:'not-ours'});assert.equal((await(await x.request(BASE+'/status')).json()).mode,'connecting');
 x.setSignal({fresh:true,live:true,match:true});assert.equal((await(await x.request(BASE+'/status')).json()).mode,'live');
 x.setSignal({fresh:false,live:true,match:true});assert.equal((await(await x.request(BASE+'/status')).json()).mode,'connecting');
 x.setSignal({fresh:true,live:false,autoDjReady:false});
 await x.request(BASE+'/stop','POST',{leaseId:id});assert.equal((await(await x.request(BASE+'/status')).json()).mode,'off');
 x.setSignal({fresh:true,live:false,autoDjReady:true});assert.equal((await(await x.request(BASE+'/status')).json()).mode,'auto');
}finally{await x.bridge.close();}});
test('role, session and rights revoked per packet; disconnect watchdog closes',async()=>{for(const revoked of [
 {uid:a,sid:sa,isDJ:false,sessionValid:true,grant},
 {uid:a,sid:sa,isDJ:true,sessionValid:false,grant},
 {uid:a,sid:sa,isDJ:true,sessionValid:true,grant:null},
 {uid:a,sid:sa,isDJ:true,sessionValid:true,grant:{...grant,sourceIds:['trackBBB']}},
 {uid:a,sid:sa,isDJ:true,sessionValid:true,grant:{...grant,approvalRevision:'review_v2'}}]){
 const x=rig();try{const id=await start(x);x.setA(revoked);const r=await x.request(BASE+'/'+id+'/chunk','POST',new Uint8Array(CHUNK),tokA,0);assert.ok([403,404].includes(r.status));assert.equal(x.stats.written,0);assert.equal(x.stats.closed,1);}finally{await x.bridge.close();}
 }
 const x=rig();try{await start(x);x.tick(3501);await new Promise(r=>setTimeout(r,250));assert.equal(x.stats.closed,1);assert.equal(x.bridge.active,null);}finally{await x.bridge.close();}
});
test('proxy signed request replay/tamper blocked; no direct bypass',async()=>{const x=rig();try{
 const path=BASE+'/status', method='GET',body=new Uint8Array(),t=String(1798570000000),nonce='33333333-3333-3333-3333-333333333333',sig=await sign(secret,method,path,t,nonce,tokA,'',body,'production');
 const hdr=new Headers({authorization:tokA,'x-cb-environment':'production','x-cb-proxy-time':t,'x-cb-proxy-nonce':nonce,'x-cb-proxy-signature':sig});
 assert.equal((await x.bridge.request(method,path,hdr,body)).code,200);
 assert.equal((await x.bridge.request(method,path,hdr,body)).code,409);
 hdr.set('authorization',tokB);assert.equal((await x.bridge.request(method,path,hdr,body)).code,401);
 assert.equal((await x.bridge.request(method,path,new Headers({authorization:tokA}),body)).code,401);
}finally{await x.bridge.close();}});
test('metadata proof requires streamer + time + actual decoded probe flag; no approved fallback defaults off',async()=>{
 let time=1798570000000,live={is_live:true,streamer_name:'CB08 bridge',broadcast_start:time/1000},n={played_at:time/1000,duration:60,song:{id:'song1'}};
 const f=async()=>Response.json({station:{shortcode:'colombiabarrista'},is_online:true,live,now_playing:n});
 let probes=0;const proof=stationProof({environment:'production',shortcode:'colombiabarrista',url:'http://127.0.0.1/api/nowplaying/colombiabarrista',bridgeStreamer:'CB08 bridge',fetchFn:f,clock:()=>time,probe:async()=>{probes++;return true;}});
 const l={id:a,startedAt:time};
 let r=await proof(l);assert.equal(r.leaseId,null);await new Promise(r=>setImmediate(r));r=await proof(l);assert.equal(r.leaseId,a);assert.equal(probes,1);
 live={...live,streamer_name:'another DJ'};assert.equal((await proof(l)).leaseId,null);
 live={is_live:false};assert.equal((await proof(null)).autoDjReady,false);
 const approved=stationProof({environment:'production',shortcode:'colombiabarrista',url:'http://127.0.0.1/api/nowplaying/colombiabarrista',bridgeStreamer:'CB08 bridge',fetchFn:f,clock:()=>time,approvedAutoSongIds:['song1']});assert.equal((await approved(null)).autoDjReady,true);time+=70000;assert.equal((await approved(null)).autoDjReady,false);
});
test('FFmpeg synthetic PCM to local HTTP source fixture and decode original signal; no real radio',async()=>{
 let chunks=[],sourceHeader,activeReq;const srv=http.createServer((req,res)=>{sourceHeader={method:req.method,auth:req.headers.authorization,type:req.headers['content-type'],path:req.url};activeReq=req;res.writeHead(200,{'content-type':'text/plain','transfer-encoding':'chunked'});res.flushHeaders();req.on('data',b=>chunks.push(Buffer.from(b)));req.on('end',()=>res.end());req.on('close',()=>res.end());});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));let sink;
 try{
  sink=await createHarborSink({url:'http://127.0.0.1:'+srv.address().port+'/mock',username:'fixture',password:'fixture-only'})();
  const pcm=Buffer.alloc(CHUNK);for(let i=0;i<48000;i++){const v=Math.round(3500*Math.sin(2*Math.PI*440*i/48000));pcm.writeInt16LE(v,i*4);pcm.writeInt16LE(v,i*4+2);}
  for(let i=0;i<6;i++)await sink.write(pcm);
  for(let i=0;i<50&&(!sink.accepted()||chunks.reduce((n,x)=>n+x.length,0)<10000);i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(sink.accepted(),true);assert.equal(sourceHeader.method,'PUT');assert.equal(sourceHeader.path,'/mock');assert.equal(sourceHeader.type,'audio/mpeg');assert.equal(sourceHeader.auth,'Basic '+Buffer.from('fixture:fixture-only').toString('base64'));
  const mp3=Buffer.concat(chunks);assert.ok(mp3.length>10000);
  const out=spawnSync('/usr/bin/ffmpeg',['-hide_banner','-loglevel','error','-i','pipe:0','-t','1','-f','s16le','-ar','16000','-ac','1','pipe:1'],{input:mp3,maxBuffer:1000000,timeout:5000});
  assert.equal(out.status,0);assert.ok(out.stdout.length>=30000);let max=0;for(let i=0;i+1<out.stdout.length;i+=2)max=Math.max(max,Math.abs(out.stdout.readInt16LE(i)));assert.ok(max>1000);
  console.log(JSON.stringify({synthetic_source:'HTTP PUT',mp3Bytes:mp3.length,decodedPcmBytes:out.stdout.length,peak:max}));
  await sink.close();sink=null;
 }finally{if(sink)await sink.close();activeReq?.destroy();srv.closeAllConnections();await new Promise(r=>srv.close(r));}
});
test('HTTP server loopback end-to-end signed worker proxy -> lease/start/chunk/stop',async()=>{
 const x=rig();const {createBridgeServer}=await import('./bridge-server.mjs');const s=createBridgeServer(x.bridge);
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 const f=(url,o)=>fetch('http://127.0.0.1:'+s.address().port+url.slice('https://radio.colombiabarrista.com.co'.length),o);
 const request=(p,m,body,seq)=>handleDjLive(new Request(SITE+p,{method:m,headers:{authorization:tokA,...(['POST','PUT'].includes(m)?{origin:SITE,'content-type':ArrayBuffer.isView(body)?'application/octet-stream':'application/json'}:{}),...(seq===undefined?{}:{'x-cb-sequence':String(seq)})},body:body===undefined?undefined:ArrayBuffer.isView(body)?body:JSON.stringify(body)}),env,{clock:()=>1798570000000,fetchFn:f});
 try{const r=await request(BASE+'/start','POST',plan);assert.equal(r.status,201);const l=await r.json();assert.equal(l.chunkBytes,CHUNK);assert.equal((await request(l.uploadUrl,'POST',new Uint8Array(CHUNK),0)).status,200);assert.equal(x.stats.written,CHUNK);const stop=await request(BASE+'/stop','POST',{leaseId:l.leaseId});assert.equal(stop.status,200);assert.equal(x.stats.closed,1);}
 finally{await x.bridge.close();s.closeAllConnections();await new Promise(r=>s.close(r));}
});
test('apex and www same-origin valid; mismatched host origin, query, non-CB host reject',async()=>{
 const x=rig();try{
  const f=async(url,o)=>{const r=await x.bridge.request(o.method,url.slice(BRIDGE.length),new Headers(o.headers),o.body??new Uint8Array());return Response.json(r.body,{status:r.code});};
  const run=(site,origin,suffix='')=>handleDjLive(new Request(site+BASE+'/status'+suffix,{headers:{authorization:tokA,...(origin?{origin}:{})}}),env,{clock:()=>1798570000000,fetchFn:f});
  assert.equal((await run(SITE,SITE)).status,200);assert.equal((await run('https://www.colombiabarrista.com.co','https://www.colombiabarrista.com.co')).status,200);
  assert.equal((await run('https://www.colombiabarrista.com.co',SITE)).status,403);assert.equal((await run(SITE,SITE,'?token=x')).status,404);assert.equal((await run('https://evil.invalid','https://evil.invalid')).status,404);
 }finally{await x.bridge.close();}
});
test('environment mismatch and cross-project JWT rejected without upstream; preview requires explicit non-prod origin and target',async()=>{
 const {projectEnvironment,stationEnvironment,PROD_PROJECT,PREVIEW_PROJECT,issuerMatches}=await import('./environment.mjs');
 assert.equal(projectEnvironment('production',PROD_PROJECT),PROD_PROJECT);
 assert.throws(()=>projectEnvironment('production',PREVIEW_PROJECT));
 assert.throws(()=>projectEnvironment('preview',PROD_PROJECT,PROD_PROJECT));
 assert.throws(()=>projectEnvironment('preview','https://wrong.invalid','https://wrong.invalid'));
 assert.equal(projectEnvironment('preview',PREVIEW_PROJECT,PREVIEW_PROJECT),PREVIEW_PROJECT);
 assert.throws(()=>stationEnvironment('preview','colombiabarrista'));assert.equal(stationEnvironment('preview','fixture_cb08'),'fixture_cb08');
 const stageToken=token(a,PREVIEW_PROJECT);assert.equal(issuerMatches(stageToken,PROD_PROJECT),false);
 let calls=0;const fn=async()=>{calls++;return Response.json({status:'ok'});};
 let r=await handleDjLive(new Request(SITE+BASE+'/status',{headers:{authorization:stageToken}}),env,{fetchFn:fn});assert.equal(r.status,401);assert.equal(calls,0);
 const pre={...env,CB_DJ_ENV:'preview',CB_DJ_PREVIEW_ORIGIN:'https://fixture-stage.invalid',CB_DJ_BRIDGE_URL:BRIDGE};
 r=await handleDjLive(new Request(pre.CB_DJ_PREVIEW_ORIGIN+BASE+'/status',{headers:{authorization:stageToken}}),pre,{fetchFn:fn});assert.equal(r.status,404);assert.equal(calls,0);
 pre.CB_DJ_BRIDGE_URL='https://fixture-bridge.invalid/cb-live-ingress/v1';r=await handleDjLive(new Request(pre.CB_DJ_PREVIEW_ORIGIN+BASE+'/status',{headers:{authorization:tokA}}),pre,{fetchFn:fn});assert.equal(r.status,401);assert.equal(calls,0);
 r=await handleDjLive(new Request(pre.CB_DJ_PREVIEW_ORIGIN+BASE+'/status',{headers:{authorization:stageToken}}),pre,{fetchFn:fn});assert.equal(r.status,200);assert.equal(calls,1);
});
import {AutoDjController} from './autodj-controller.mjs';
import {AUTO} from './live-contract.mjs';
async function autoRig(opts={}){
 const x=rig();let seq=0,plan={revision:'radio_rev0',sourceIds:opts.initial||[],enabled:false};
 let catalog=[{id:'trackAAA',title:'A',artist:'Fixture',sha256:'a'.repeat(64),mediaId:1,allowAutoDJ:true},{id:'trackBBB',title:'B',artist:'Fixture',sha256:'b'.repeat(64),mediaId:2,allowAutoDJ:true}];
 const events=[];
 const adapter={
  read:async()=>({...plan,sourceIds:[...plan.sourceIds]}),catalog:async()=>catalog,
  compareAndSet:async(a,r,ids)=>{assert.equal(r,plan.revision);events.push('save');plan={...plan,sourceIds:ids,revision:'radio_rev'+(++seq)};return {...plan};},
  prepare:async(a,p)=>{events.push('prepare');assert.equal(x.bridge.active!==null,!!opts.expectLive);if(opts.revokeOnPrepare)catalog=catalog.filter(x=>x.id!=='trackAAA');return {p};},
  verifyPrepared:async()=>!opts.prepareFail,
  commit:async()=>{events.push('commit');assert.equal(x.bridge.active!==null,!!opts.expectLive);},
  verifyCommitted:async()=>!opts.commitFail,
  rollback:async()=>{events.push('rollback');},
  proveAuto:async()=>{events.push('proof');assert.equal(x.bridge.active,null);return !opts.proofFail;}
 };
 x.bridge.autoDj=new AutoDjController({adapter});
 return {...x,events};
}
test('AutoDJ api GET approved catalog and PUT order CAS persist without station mutation',async()=>{
 const x=await autoRig();try{
  let r=await x.request(AUTO+'/playlist');let p=await r.json();assert.equal(r.status,200);assert.equal(p.tracks.length,2);assert.equal(p.tracks[0].sha256,undefined);assert.equal(p.tracks[0].mediaId,undefined);assert.deepEqual(p.sourceIds,[]);
  for(const ids of [['unapproved'],['trackAAA','trackAAA']])assert.ok([400,403].includes((await x.request(AUTO+'/playlist','PUT',{revision:p.revision,sourceIds:ids})).status));
  r=await x.request(AUTO+'/playlist','PUT',{revision:p.revision,sourceIds:['trackBBB','trackAAA']});let s=await r.json();assert.equal(r.status,200);assert.equal(s.saved,true);assert.deepEqual(s.sourceIds,['trackBBB','trackAAA']);assert.deepEqual(x.events,['save']);
  assert.equal((await x.request(AUTO+'/playlist','PUT',{revision:p.revision,sourceIds:['trackAAA']})).status,409);
  assert.equal((await x.request(AUTO+'/playlist','GET',undefined,tokB)).status,403);
 }finally{await x.bridge.close();}
});
test('AutoDJ activation prepares and confirms BEFORE stopping own LIVE; proof required after release',async()=>{
 const x=await autoRig({initial:['trackAAA'],expectLive:true});try{
  const id=await start(x);await x.request(BASE+'/'+id+'/chunk','POST',new Uint8Array(CHUNK),tokA,0);x.setSignal({fresh:true,live:true,match:true});
  assert.equal((await x.request(AUTO+'/activate','POST',{revision:'radio_rev0'})).status,409);assert.ok(x.bridge.active);
  const r=await x.request(AUTO+'/activate','POST',{revision:'radio_rev0',leaseId:id});const body=await r.json();assert.equal(r.status,200);assert.equal(body.mode,'auto');assert.equal(body.autoDjReady,true);
  assert.deepEqual(x.events,['prepare','commit','proof']);assert.equal(x.stats.closed,1);assert.equal(x.bridge.active,null);
 }finally{await x.bridge.close();}
});
test('AutoDJ cannot switch empty or rejected list; failed prepare/commit/rights-change preserves lease and rollback',async()=>{
 for(const o of [{initial:[]},{initial:['unapproved']},{initial:['trackAAA'],prepareFail:true},{initial:['trackAAA'],commitFail:true},{initial:['trackAAA'],revokeOnPrepare:true}]){
  const x=await autoRig({...o,expectLive:true});try{
   const id=await start(x);await x.request(BASE+'/'+id+'/chunk','POST',new Uint8Array(CHUNK),tokA,0);x.setSignal({fresh:true,live:true,match:true});const r=await x.request(AUTO+'/activate','POST',{revision:'radio_rev0',leaseId:id});assert.ok([403,409,503].includes(r.status));assert.equal(x.bridge.active.id,id);assert.equal(x.stats.closed,0);
   if(o.prepareFail||o.commitFail||o.revokeOnPrepare)assert.equal(x.events.at(-1),'rollback');else assert.deepEqual(x.events,[]);
  }finally{await x.bridge.close();}
 }
});
test('after AutoDJ activation signal unconfirmed no fake AUTO and no rollback to prohibited old content',async()=>{
 const x=await autoRig({initial:['trackAAA'],expectLive:true,proofFail:true});try{const id=await start(x);await x.request(BASE+'/'+id+'/chunk','POST',new Uint8Array(CHUNK),tokA,0);x.setSignal({fresh:true,live:true,match:true});const r=await x.request(AUTO+'/activate','POST',{revision:'radio_rev0',leaseId:id});const b=await r.json();assert.equal(r.status,503);assert.notEqual(b.mode,'auto');assert.equal(x.bridge.active,null);assert.deepEqual(x.events,['prepare','commit','proof']);}finally{await x.bridge.close();}
});
test('AutoDJ independent feature gate and adapter absent returns unavailable',async()=>{
 const x=rig();try{const r=await x.request(AUTO+'/playlist');assert.equal(r.status,503);assert.equal((await r.json()).status,'autodj_unavailable');
 const off=await handleDjLive(new Request(SITE+AUTO+'/playlist',{headers:{authorization:tokA}}),{...env,CB_DJ_AUTODJ_ENABLED:'0'});assert.equal(off.status,503);
 }finally{await x.bridge.close();}
});
test('new greeting granted mid-LIVE, signed exact claim, invalid clip dropped; no restart or manifest change',async()=>{
 const source='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',claim='12345678-1234-1234-1234-123456789abc';
 let authorized=false,calls=0,activeLease;
 const x=rig(async v=>{calls++;return authorized&&v.uid===a&&v.sid===sa&&v.leaseId===activeLease&&v.claimId===claim&&v.sourceId===source;});
 try{activeLease=await start(x);const path=BASE+'/'+activeLease+'/chunk',pcm=new Uint8Array(CHUNK);
 const before=JSON.stringify(x.bridge.active.plan);
 assert.equal((await x.request(path,'POST',pcm,tokA,0)).status,200);x.tick(1000);
 const hdr={'x-cb-greeting-claim':claim,'x-cb-greeting-source':source};
 let r=await x.request(path,'POST',pcm,tokA,1,hdr),j=await r.json();assert.equal(r.status,403);assert.equal(j.status,'greeting_claim_invalid');assert.equal(j.nextSeq,1);assert.equal(j.ownLease,true);assert.equal(x.stats.written,CHUNK);
 authorized=true;r=await x.request(path,'POST',pcm,tokA,1,hdr);assert.equal(r.status,200);assert.equal((await r.json()).nextSeq,2);x.tick(1000);
 // HMAC is computed before forwarding, direct mutation of an otherwise signed header must fail.
 const ts=String(1798570002000),nonce='99999999-9999-9999-9999-999999999999',sig=await sign(secret,'POST',path,ts,nonce,tokA,'2',pcm,'production',claim,source);
 const hs=new Headers({authorization:tokA,'x-cb-environment':'production','x-cb-proxy-time':ts,'x-cb-proxy-nonce':nonce,'x-cb-proxy-signature':sig,'x-cb-sequence':'2','content-type':'application/octet-stream',...hdr});hs.set('x-cb-greeting-source','11111111-1111-1111-1111-111111111111');assert.equal((await x.bridge.request('POST',path,hs,pcm)).code,401);
 authorized=false;r=await x.request(path,'POST',pcm,tokA,2,hdr);assert.equal(r.status,403);assert.equal((await r.json()).nextSeq,2);assert.equal(x.stats.written,CHUNK*2);
 // Ordinary clean music captured anew can continue on exactly the next sequence after clip cleanup/status.
 r=await x.request(path,'POST',pcm,tokA,2);assert.equal(r.status,200);assert.equal(x.stats.written,CHUNK*3);assert.equal(x.stats.created,1);assert.equal(x.stats.closed,0);assert.equal(JSON.stringify(x.bridge.active.plan),before);assert.equal(calls,3);
 x.tick(1000);x.setA({uid:a,sid:sa,isDJ:false,sessionValid:true,grant});assert.equal((await x.request(path,'POST',pcm,tokA,3,hdr)).status,403);assert.equal(x.stats.closed,1);
 }finally{await x.bridge.close();}
});
test('actual greeting fixture + signed LIVE bridge: approved arrival after lease start, moderation revoke drops clip, same lease continues',async()=>{
 const {GreetingCore}=await import('./greetings-core.mjs');let g,now=1798570000000;const x=rig(v=>g.validateClaim(v));const device='bbbbbbbb-aaaa-aaaa-aaaa-bbbbbbbbbbbb',objects=new Map();
 try{const lease=await start(x);const path=BASE+'/'+lease+'/chunk',pcm=new Uint8Array(CHUNK);assert.equal((await x.request(path,'POST',pcm,tokA,0)).status,200);
 g=new GreetingCore({gate:true,fixture:true,now:()=>now,bucket:{put:async(k,b)=>objects.set(k,b),get:async k=>objects.get(k),delete:async k=>objects.delete(k)},deviceAuth:async t=>t==='device-only-fixture'?{id:device,active:true,paired:true,canSendGreeting:true,label:'CB-QA-123'}:null,deviceActive:async id=>id===device,djAuth:async t=>t===tokA?{uid:a,sid:sa,active:true,isDJ:true}:null,leaseAuth:async (u,l)=>x.bridge.active?.id===l&&x.bridge.active?.uid===u.uid&&x.bridge.active?.sid===u.sid});
 const wav=Buffer.alloc(32044);wav.write('RIFF');wav.writeUInt32LE(32036,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(32000,40);
 const {id}=await g.ingest('device-only-fixture',wav,{consentVersion:'CB08-GREETING-1',recorded:true,send:true,publicBroadcast:true});await g.audio(tokA,id);await g.decide(tokA,id,{decision:'approve',reviewed:true,revision:g.get(id).revision});await g.assign(tokA,1,id);const c=await g.claim(tokA,1,{leaseId:lease});assert.ok(!x.bridge.active.plan.sourceIds.includes(id));
 const hdr={'x-cb-greeting-claim':c.claimId,'x-cb-greeting-source':c.sourceId};now+=1000;x.tick(1000);assert.equal((await x.request(path,'POST',pcm,tokA,1,hdr)).status,200);
 await g.decide(tokA,id,{decision:'reject',reviewed:true,revision:g.get(id).revision});now+=1000;x.tick(1000);const denied=await x.request(path,'POST',pcm,tokA,2,hdr);assert.equal(denied.status,403);assert.equal((await denied.json()).status,'greeting_claim_invalid');
 assert.equal((await x.request(path,'POST',pcm,tokA,2)).status,200);assert.equal(x.bridge.active.id,lease);assert.equal(x.stats.created,1);assert.equal(x.stats.closed,0);assert.equal(x.stats.written,CHUNK*3);
 }finally{await x.bridge.close();}
});
test('initial OFF→AutoDJ ON allowed only server coherent off; external LIVE or unknown never starts',async()=>{
 const x=await autoRig({initial:['trackAAA']});try{let r=await x.request(BASE+'/status');assert.equal((await r.json()).autoDjAvailable,true);
 x.setSignal({fresh:false,live:false});assert.equal((await x.request(AUTO+'/activate','POST',{revision:'radio_rev0'})).status,409);assert.equal((await x.request(BASE+'/start','POST',plan)).status,409);
 x.setSignal({fresh:true,live:true,leaseId:'external'});assert.equal((await x.request(AUTO+'/activate','POST',{revision:'radio_rev0'})).status,409);assert.equal(x.events.length,0);
 x.setSignal({fresh:true,live:false,autoDjReady:false});r=await x.request(AUTO+'/activate','POST',{revision:'radio_rev0'});assert.equal(r.status,200);assert.equal((await r.json()).mode,'auto');assert.deepEqual(x.events,['prepare','commit','proof']);assert.equal(x.stats.created,0);
 }finally{await x.bridge.close();}
});
