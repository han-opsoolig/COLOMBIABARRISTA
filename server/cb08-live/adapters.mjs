import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {projectEnvironment,stationEnvironment,issuerMatches} from './environment.mjs';
import {UUID,REV,uniqueSources,BEARER} from './live-contract.mjs';

export const AUTH_BEARER=Symbol('internal-authorized-bearer');
const timeout=(ms)=>new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('timeout')),ms);t.unref?.();});
const lazyJSON=async r=>{const reader=r.body?.getReader();if(!reader)throw Error('response');let size=0,raw='';const d=new TextDecoder('utf-8',{fatal:true});
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>65536){await reader.cancel();throw Error('response_bounds');}raw+=d.decode(value,{stream:true});}return JSON.parse(raw+d.decode());}finally{reader.releaseLock();}};
export function supabaseAuthorize({apiKey,environment,projectUrl,previewPinned,fetchFn=fetch}){
 const PROJECT=projectEnvironment(environment,projectUrl,previewPinned);
 if(!/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(apiKey||''))throw Error('configuration');
 return async(bearer,signal)=>{
   if(!BEARER.test(bearer)||!issuerMatches(bearer,PROJECT))throw Error('token_project');
   const r=await fetchFn(PROJECT+'/rest/v1/rpc/cb_dj_live_grant',{method:'POST',headers:{authorization:bearer,apikey:apiKey,'content-type':'application/json'},body:'{}',redirect:'error',cache:'no-store',signal});
   if(!r.ok)throw Error('auth_rpc');
   const x=await lazyJSON(r);
   if(!x||!UUID.test(x.uid||'')||!UUID.test(x.sid||'')||typeof x.is_dj!=='boolean'||typeof x.session_valid!=='boolean')throw Error('auth_shape');
   const grant=x.grant===null?null:x.grant;
   if(grant&&(!REV.test(grant.approvalRevision||'')||!uniqueSources(grant.sourceIds)||typeof grant.microphone!=='boolean'))throw Error('grant_shape');
   const auth={uid:x.uid,sid:x.sid,isDJ:x.is_dj,sessionValid:x.session_valid,grant};Object.defineProperty(auth,AUTH_BEARER,{value:bearer,enumerable:false});return auth;
 };
}
// HTTP source to LOCAL Liquidsoap harbor only. FFmpeg args contain no credentials.
// Requires production isolation: bridge-only streamer credential, direct other DJ sources disabled or access arbitrated.
export function createHarborSink({url,username,password,ffmpeg='/usr/bin/ffmpeg'}){
 const u=new URL(url);
 if(u.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(u.hostname)||!u.port||u.username||u.password||u.search||u.hash||!u.pathname||!/^[\x21-\x7E]+$/.test(username||'')||!password||username.includes(':'))throw Error('harbor_configuration');
 if(!ffmpeg.startsWith('/')||ffmpeg.includes('\0'))throw Error('encoder_configuration');
 return async()=>{
   let accepted=false,bad=false,closed=false;
   const child=spawn(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-f','s16le','-ar','48000','-ac','2','-i','pipe:0','-c:a','libmp3lame','-b:a','192k','-ar','44100','-write_xing','0','-f','mp3','pipe:1'],{stdio:['pipe','pipe','ignore'],shell:false,env:{PATH:'/usr/bin:/bin',LANG:'C'}});
   const finish=new Promise(resolve=>{child.once('close',resolve);child.once('error',()=>{bad=true;resolve();});});
   const req=http.request(u,{method:'PUT',headers:{'Authorization':'Basic '+Buffer.from(username+':'+password).toString('base64'),'Content-Type':'audio/mpeg','User-Agent':'CB08-Bridge/1.0','Transfer-Encoding':'chunked'},timeout:3500},res=>{
      accepted=res.statusCode===200||res.statusCode===201||res.statusCode===204;if(!accepted)bad=true;res.resume();res.on('end',()=>{if(!closed)bad=true;});res.on('error',()=>bad=true);
   });
   req.on('error',()=>bad=true);req.on('timeout',()=>{bad=true;req.destroy();});req.on('close',()=>{if(!closed)bad=true;});
   child.stdin.on('error',()=>bad=true);child.stdout.on('error',()=>bad=true);child.on('exit',()=>{if(!closed)bad=true;});
   child.stdout.pipe(req,{end:true}); // Node handles bounded backpressure to source socket.
   return {
      accepted:()=>accepted&&!bad&&!closed,
      failed:()=>bad||closed,
      write:async(data)=>{if(closed||bad||child.stdin.writableLength>192000)throw Error('source_unavailable');
       await Promise.race([new Promise((resolve,reject)=>child.stdin.write(data,e=>e?reject(e):resolve())),timeout(1500)]);},
      close:async()=>{if(closed)return;closed=true;req.destroy();child.stdin.destroy();child.stdout.destroy();child.kill('SIGTERM');
       try{await Promise.race([finish,timeout(1000)]);}catch{child.kill('SIGKILL');await Promise.race([finish,timeout(1000)]);}}
   };
 };
}
// This checks real station metadata, never substitutes a fabricated signal. Missing fields => unknown.
// Source match + start time + successful ingress handshake are all necessary, not just is_live.
export function stationProof({environment,shortcode,url,bridgeStreamer,approvedAutoSongIds=[],probe,fetchFn=fetch,clock=Date.now}){
 const u=new URL(url);stationEnvironment(environment,shortcode);
 if(u.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(u.hostname)||u.username||u.password||u.search||u.hash||u.pathname!=='/api/nowplaying/'+shortcode||typeof bridgeStreamer!=='string'||!bridgeStreamer)throw Error('proof_configuration');
 const allow=new Set(approvedAutoSongIds);let evidence=null,inflight=null;
 return async(lease,signal)=>{
   const r=await fetchFn(u.href,{signal,redirect:'error',cache:'no-store'});if(!r.ok)throw Error('proof_http');
   const d=await lazyJSON(r),now=clock(),l=d?.live,n=d?.now_playing;
   if(d?.station?.shortcode!==shortcode||d?.is_online!==true||typeof l?.is_live!=='boolean')return null;
   if(l.is_live){
      const raw=l.broadcast_start;const start=typeof raw==='number'?raw*(raw<1e12?1000:1):typeof raw==='string'?Date.parse(raw):NaN;
      if(!lease||l.streamer_name!==bridgeStreamer||!Number.isFinite(start)||start<lease.startedAt-2000||start>now+2000)return {fresh:true,live:true,leaseId:null,autoDjReady:false};
      if(typeof probe!=='function')return {fresh:true,live:true,leaseId:null,autoDjReady:false};
      if(!evidence||evidence.id!==lease.id||now-evidence.at>8000){
        if(!inflight){const id=lease.id;inflight=Promise.resolve().then(()=>probe(AbortSignal.timeout(5000))).then(ok=>{if(ok===true)evidence={id,at:clock()};}).catch(()=>{}).finally(()=>{inflight=null;});}
        return {fresh:true,live:true,leaseId:null,autoDjReady:false};
      }
      return {fresh:true,live:true,leaseId:lease.id,autoDjReady:false};
   }
   const start=Number(n?.played_at)*1000,duration=Number(n?.duration)*1000;
   const fresh=Number.isFinite(start)&&duration>0&&start<=now+2000&&start+duration>=now-8000;
   evidence=null;return {fresh:true,live:false,autoDjReady:!!(fresh&&allow.has(n?.song?.id))};
 };
}

// Fresh media proof without persisting bytes. Invoke ONLY after own authorized stream matched.
export function decodeProbe({environment,shortcode,url,ffmpeg='/usr/bin/ffmpeg'}){
 const u=new URL(url);stationEnvironment(environment,shortcode);
 if(u.protocol!=='http:'||!['127.0.0.1','[::1]'].includes(u.hostname)||u.username||u.password||u.search||u.hash||!['/listen/'+shortcode+'/radio.mp3','/listen/'+shortcode+'/hd.mp3'].includes(u.pathname))throw Error('decode_configuration');
 return async signal=>{
  if(signal?.aborted)return false;
  return await new Promise(resolve=>{
   const child=spawn(ffmpeg,['-hide_banner','-loglevel','error','-nostdin','-f','mp3','-i','pipe:0','-t','1','-f','s16le','-ar','16000','-ac','1','pipe:1'],{stdio:['pipe','pipe','ignore'],shell:false,env:{PATH:'/usr/bin:/bin',LANG:'C'}});
   let done=false,bytes=0,inBytes=0,energy=0,peak=0,tail=null,res=null,request;
   const finish=ok=>{if(done)return;done=true;clearTimeout(deadline);signal?.removeEventListener('abort',abort);res?.destroy();request?.destroy();child.stdin.destroy();if(child.exitCode===null)child.kill('SIGKILL');resolve(ok);};
   const abort=()=>finish(false);
   const deadline=setTimeout(abort,5000);signal?.addEventListener('abort',abort,{once:true});
   child.on('error',abort);child.stdin.on('error',()=>{});child.stdout.on('data',b=>{if(tail!==null){b=Buffer.concat([Buffer.from([tail]),b]);tail=null;}if(b.length%2){tail=b[b.length-1];b=b.subarray(0,b.length-1);}bytes+=b.length;if(bytes>64000){abort();return;}for(let i=0;i<b.length;i+=2){const x=b.readInt16LE(i);energy+=x*x;peak=Math.max(peak,Math.abs(x));}});
   child.on('close',code=>finish(code===0&&bytes>=30000&&peak>=30&&Math.sqrt(energy/(bytes/2))>=10));
   request=http.get(u,{headers:{accept:'audio/mpeg','icy-metadata':'0','accept-encoding':'identity'},timeout:3500},r=>{res=r;if(r.statusCode!==200||!/^audio\/mpeg(?:;|$)/i.test(r.headers['content-type']||'')||r.headers['icy-metaint']||r.headers['content-encoding']&&r.headers['content-encoding']!=='identity'){abort();return;}r.on('error',abort);r.on('data',b=>{inBytes+=b.length;if(inBytes>131072){r.destroy();child.stdin.end();return;}if(!child.stdin.write(b))r.pause();});child.stdin.on('drain',()=>r.resume());r.on('end',()=>child.stdin.end());});
   request.on('error',abort);request.on('timeout',abort);
  });
 };
}
