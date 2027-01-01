import {BEARER,UUID,reply,validSecret,sign} from './live-contract.mjs';
import {routeEnvironment,issuerMatches} from './environment.mjs';
const BASE='/api/radio/call';
export function callRoute(path,method,search=''){
 if(path===BASE&&method==='GET'&&!search)return {after:0,max:0};
 if(path===BASE+'/request'&&method==='POST'&&!search)return {after:0,max:4096};
 const m=new RegExp('^'+BASE+'/([a-f0-9-]{36})/(decision|signal|signals|heartbeat|end)$','i').exec(path);
 if(!m||!UUID.test(m[1]))return null;
 if(m[2]==='signals'&&method==='GET'&&/^\?after=(?:0|[1-9][0-9]{0,2})$/.test(search)&&Number(search.slice(7))<=128)return {after:Number(search.slice(7)),max:0};
 if(m[2]!=='signals'&&method==='POST'&&!search)return {after:0,max:m[2]==='signal'?20000:4096};
 return null;
}
export async function readBounded(req,max){
 if(!req.body)return new Uint8Array();
 const reader=req.body.getReader(),chunks=[];let size=0;
 try{while(true){let {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error('too_large')}chunks.push(value)}}finally{reader.releaseLock()}
 const b=new Uint8Array(size);let o=0;for(const c of chunks){b.set(c,o);o+=c.length}return b
}
export async function handleCalls(request,env,{fetchFn=fetch,clock=Date.now}={}){
 const u=new URL(request.url);if(u.pathname!==BASE&&!u.pathname.startsWith(BASE+'/'))return null;
 if(env.CB_RADIO_CALL_ENABLED!=='1'||env.CB_DJ_LIVE_ENABLED!=='1'||env.CB_RADIO_CALL_PROOF!=='1'||!validSecret(env.CB_DJ_BRIDGE_KEY))return reply(503,{enabled:false,call:null,status:'call_unavailable'});
 if(request.headers.get('origin')&&request.headers.get('origin')!==u.origin||request.method==='POST'&&request.headers.get('origin')!==u.origin||request.headers.get('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin')return reply(403,{enabled:false,call:null,status:'forbidden'});
 const r=callRoute(u.pathname,request.method,u.search),scoped=routeEnvironment(env,u.origin),bearer=request.headers.get('authorization')||'';
 if(!r)return reply(405,{enabled:false,call:null,status:'method_not_allowed'});
 if(!scoped||!BEARER.test(bearer)||!issuerMatches(bearer,scoped.project))return reply(401,{enabled:false,call:null,status:'authentication_required'});
 if(r.max&&request.headers.get('content-type')!=='application/json')return reply(415,{enabled:false,call:null,status:'invalid_type'});
 try{
  const bytes=await readBounded(request,r.max),path=u.pathname+u.search,ts=String(clock()),nonce=crypto.randomUUID(),signature=await sign(env.CB_DJ_BRIDGE_KEY,request.method,path,ts,nonce,bearer,'',bytes,scoped.mode);
  const upstream=await fetchFn(scoped.bridge+path,{method:request.method,headers:{authorization:bearer,'x-cb-environment':scoped.mode,'x-cb-proxy-time':ts,'x-cb-proxy-nonce':nonce,'x-cb-proxy-signature':signature,...(r.max?{'content-type':'application/json'}:{})},body:r.max?bytes:undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(upstream,128000)));
  // Trusted origin, explicit projection; no user IDs, lease IDs, errors or raw tokens.
  const c=b.call,call=c&&UUID.test(c.id)&&Number.isSafeInteger(c.revision)&&['requested','accepted','connected','ended'].includes(c.status)&&['listener','dj'].includes(c.role)&&Number.isFinite(c.expiresAt)?{id:c.id,revision:c.revision,status:c.status,role:c.role,expiresAt:c.expiresAt,...(['accepted','connected'].includes(c.status)&&Array.isArray(c.iceServers)?{iceTransportPolicy:'relay',iceServers:c.iceServers.map(x=>({urls:x.urls,username:x.username,credential:x.credential}))}:{})}:null;
  return reply(upstream.status,{enabled:b.enabled===true,call,...(typeof b.status==='string'&&/^[a-z_]{1,40}$/.test(b.status)?{status:b.status}:{}),...(Array.isArray(b.signals)?{signals:b.signals.map(x=>({seq:x.seq,type:x.type,payload:x.payload}))}:{})});
 }catch{return reply(503,{enabled:false,call:null,status:'call_unavailable'})}
}
