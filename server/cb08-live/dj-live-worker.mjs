import {BASE,AUTO,CHUNK,BEARER,UUID,route,validSeq,validSecret,sign,reply} from './live-contract.mjs';
// Candidate only; no dynamic upstream, no credentials to client, no CORS.
import {routeEnvironment,issuerMatches} from './environment.mjs';
async function bounded(request,max){
 const declared=request.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max))throw Error('length');
 if(!request.body){if(max===0)return new Uint8Array();throw Error('body');}
 const r=request.body.getReader(),chunks=[];let total=0;
 try{while(true){let {done,value}=await r.read();if(done)break;total+=value.byteLength;if(total>max){await r.cancel();throw Error('size');}chunks.push(value);}}
 finally{r.releaseLock();}
 if(declared!==null&&Number(declared)!==total)throw Error('length');
 const body=new Uint8Array(total);let at=0;for(const x of chunks){body.set(x,at);at+=x.byteLength;}return body;
}
export async function handleDjLive(request,env,{fetchFn=fetch,clock=Date.now}={}){
 const u=new URL(request.url),isAuto=u.pathname===AUTO||u.pathname.startsWith(AUTO+'/');if(!isAuto&&u.pathname!==BASE&&!u.pathname.startsWith(BASE+'/'))return null;
 if(u.search||u.hash)return reply(404,{status:'not_found'});
 if(['POST','PUT'].includes(request.method)&&request.headers.get('origin')!==u.origin)return reply(403,{status:'forbidden'});
 if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin)return reply(403,{status:'forbidden'});
 if(request.headers.get('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin')return reply(403,{status:'forbidden'});
 const bearer=request.headers.get('authorization')||'';
 if(!BEARER.test(bearer))return reply(401,{status:'authentication_required'});
 const scoped=routeEnvironment(env,u.origin);
 if(!scoped)return reply(404,{status:'environment_unavailable'});
 if(!issuerMatches(bearer,scoped.project))return reply(401,{status:'wrong_project'});
 if((isAuto?env.CB_DJ_AUTODJ_ENABLED:env.CB_DJ_LIVE_ENABLED)!=='1'||!validSecret(env.CB_DJ_BRIDGE_KEY))
   return reply(503,{status:'live_unavailable',mode:'unknown',autoDjReady:false,ownLease:false});
 const r=route(u.pathname,request.method);if(!r)return reply(405,{status:'method_not_allowed'});
 if(r.type&&request.headers.get('content-type')!==r.type)return reply(415,{status:'unsupported_type'});
 const seq=request.headers.get('x-cb-sequence')||'';
 if(r.name==='chunk'&&!validSeq(seq)||r.name!=='chunk'&&seq)return reply(400,{status:'invalid_sequence'});
 const callId=request.headers.get('x-cb-call-id')||'';
 if(callId&&!(r.name==='chunk'&&UUID.test(callId)&&!request.headers.get('x-cb-greeting-claim')&&!request.headers.get('x-cb-greeting-source')))return reply(400,{status:'invalid_call_header'});
 const greetingClaim=request.headers.get('x-cb-greeting-claim')||'',greetingSource=request.headers.get('x-cb-greeting-source')||'';
 if((greetingClaim||greetingSource)&&!(r.name==='chunk'&&UUID.test(greetingClaim)&&UUID.test(greetingSource)))return reply(400,{status:'invalid_greeting_headers'});
 try{
   const data=await bounded(request,r.max);
   if(r.name==='chunk'&&data.length!==CHUNK)return reply(400,{status:'invalid_chunk'});
   const ts=String(clock()),nonce=crypto.randomUUID(),signature=await sign(env.CB_DJ_BRIDGE_KEY,request.method,u.pathname,ts,nonce,bearer,seq,data,scoped.mode,greetingClaim,greetingSource,callId);
   const head={'authorization':bearer,'x-cb-environment':scoped.mode,'x-cb-proxy-time':ts,'x-cb-proxy-nonce':nonce,'x-cb-proxy-signature':signature,...(r.type?{'content-type':r.type}:{}),...(seq?{'x-cb-sequence':seq}:{}),...(callId?{'x-cb-call-id':callId}:{}),...(greetingClaim?{'x-cb-greeting-claim':greetingClaim,'x-cb-greeting-source':greetingSource}:{})};
   const upstream=await fetchFn(scoped.bridge+u.pathname,{method:request.method,headers:head,body:r.max?data:undefined,signal:AbortSignal.timeout(7000),redirect:'error',cache:'no-store'});
   const content=await bounded(upstream,65536); // only bounded small JSON, never headers/credentials
   const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(content));
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('response');
   // Explicit projection prevents accidental leakage of upstream/debug data.
   const b={};for(const k of ['status','mode','leaseId','ownLease','autoDjReady','autoDjAvailable','draftReady','appliedRevision','uploadUrl','chunkBytes','chunkMs','nextSeq','revision','saved','enabled'])if(Object.hasOwn(parsed,k)&&['string','number','boolean'].includes(typeof parsed[k]))b[k]=parsed[k];
   if(parsed.authorization&&typeof parsed.authorization.approvalRevision==='string'&&Array.isArray(parsed.authorization.sourceIds)&&parsed.authorization.sourceIds.length<=200&&parsed.authorization.sourceIds.every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,50}$/.test(v))&&typeof parsed.authorization.microphone==='boolean')b.authorization={approvalRevision:parsed.authorization.approvalRevision,sourceIds:parsed.authorization.sourceIds,microphone:parsed.authorization.microphone};
   if(b.autoDjAvailable===true&&env.CB_DJ_AUTODJ_ENABLED!=='1')b.autoDjAvailable=false;
   if(isAuto&&Array.isArray(parsed.appliedSourceIds)&&parsed.appliedSourceIds.length<=200&&parsed.appliedSourceIds.every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,50}$/.test(v)))b.appliedSourceIds=parsed.appliedSourceIds;
   if(isAuto&&Array.isArray(parsed.sourceIds)&&parsed.sourceIds.length<=200&&parsed.sourceIds.every(v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,50}$/.test(v)))b.sourceIds=parsed.sourceIds;
   if(isAuto&&Array.isArray(parsed.tracks)&&parsed.tracks.length<=200)b.tracks=parsed.tracks.filter(v=>v&&typeof v.id==='string'&&/^[A-Za-z0-9_-]{8,50}$/.test(v.id)&&typeof v.title==='string'&&typeof v.artist==='string').map(v=>({id:v.id,title:v.title.slice(0,120),artist:v.artist.slice(0,100)}));
   return reply(upstream.status,b);
 }catch{return reply(503,{status:'live_unavailable',mode:'unknown',autoDjReady:false,ownLease:false});}
}
