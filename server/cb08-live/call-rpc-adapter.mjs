import {createHmac,randomUUID} from 'node:crypto';
import {validateSignal,BASE,CONSENT} from './call-controller.mjs';
import {UUID,BEARER} from './live-contract.mjs';
import {PREVIEW_PROJECT} from './environment.mjs';
const keys=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===k;
const validAuth=a=>a?.sessionValid===true&&UUID.test(a.uid||'')&&UUID.test(a.sid||'');
const validLease=l=>l&&l.mode==='live'&&l.microphone===true&&UUID.test(l.leaseId||'')&&UUID.test(l.uid||'')&&UUID.test(l.sid||'');
const NO={code:503,body:{enabled:false,call:null,status:'call_unavailable'}};
const canonical=(station,ts,nonce,auth,raw)=>['cb-call-rpc-v1','staging',station,String(ts),nonce,auth.uid.toLowerCase(),auth.sid.toLowerCase(),raw].join('\n');
export const signRpc=(secret,station,ts,nonce,auth,raw)=>createHmac('sha256',secret).update(canonical(station,ts,nonce,auth,raw)).digest('hex');
export function createDurableCallAuthority({env,authorize,liveOwner,fetchFn=fetch,clock=Date.now,nonceFn=randomUUID}){
 const station=env.CB_RADIO_CALL_STATION, project=env.CB_DJ_SUPABASE_URL, secret=env.CB_RADIO_CALL_RPC_HMAC, turn=env.CB_RADIO_TURN_SECRET;
 // Staging only and pinned project configured by Pluto. Never fallback to volatile controller.
 const enabled=env.CB_RADIO_CALL_ENABLED==='1'&&env.CB_RADIO_CALL_PROOF==='1'&&env.CB_RADIO_CALL_DURABLE_CONFIRMED==='1'&&env.CB_DJ_ENV==='preview'&&station==='cb08-preview-synthetic'&&project===PREVIEW_PROJECT&&project===env.CB_DJ_PREVIEW_SUPABASE_URL&&/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(project||'')&&typeof secret==='string'&&secret.length>=43&&typeof turn==='string'&&turn.length>=32&&/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(env.SUPABASE_PUBLISHABLE_KEY||'');
 let urls;try{urls=JSON.parse(env.CB_RADIO_TURN_URLS||'[]')}catch{}
 const ready=enabled&&Array.isArray(urls)&&urls.length>0&&urls.every(s=>/^turns?:[a-z0-9.-]+:\d{2,5}(?:\?transport=(?:tcp|udp))?$/i.test(s))&&typeof authorize==='function'&&typeof liveOwner==='function';
 const viewIce=c=>{
  if(!['accepted','connected'].includes(c.status))return {};
  const tag=createHmac('sha256',turn).update(c.id+'|'+c.role).digest('hex').slice(0,32),username=Math.ceil((c.expiresAt+60000)/1000)+':'+tag;
  return {iceTransportPolicy:'relay',iceServers:[{urls:[...urls],username,credential:createHmac('sha1',turn).update(username).digest('base64')}]};
 };
 async function rpc(bearer,auth,p){
  const raw=JSON.stringify(p),ts=clock(),nonce=nonceFn(),p_sig=signRpc(secret,station,ts,nonce,auth,raw);
  const rsp=await fetchFn(project+'/rest/v1/rpc/cb_call_authority',{method:'POST',headers:{authorization:bearer,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:JSON.stringify({p_station:station,p_ts:ts,p_nonce:nonce,p_payload:raw,p_sig}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(2200)});
  if(!rsp.ok)throw Error('rpc_unavailable');
  const reader=rsp.body?.getReader();if(!reader)throw Error('rpc_shape');const chunks=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>128000){await reader.cancel();throw Error('rpc_bounds')}chunks.push(value)}}finally{reader.releaseLock()}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 async function authority(bearer){
  if(!BEARER.test(bearer||''))throw Error('auth');
  const a=await authorize(bearer,AbortSignal.timeout(1800));if(!validAuth(a))throw Error('auth');
  let l;try{l=await liveOwner(AbortSignal.timeout(1200))}catch{}
  // A failed live proof cannot be masked by local state; RPC expires call on null live lease.
  return {a,lease:validLease(l)?{mode:'live',microphone:true,leaseId:l.leaseId,uid:l.uid,sid:l.sid}:null};
 }
 function projectResult(x){
  const c=x?.call;let call=null;if(c&&UUID.test(c.id||'')&&Number.isSafeInteger(c.revision)&&['requested','accepted','connected','ended'].includes(c.status)&&['listener','dj'].includes(c.role)&&Number.isFinite(c.expiresAt))call={id:c.id,revision:c.revision,status:c.status,role:c.role,expiresAt:c.expiresAt,...viewIce(c)};
  const code=[200,201,400,401,403,404,405,409,429].includes(x?.code)?x.code:503;
  const status=typeof x?.status==='string'&&/^[a-z_]{1,40}$/.test(x.status)?x.status:'call_unavailable';
  const signals=Array.isArray(x?.signals)?x.signals.filter(s=>Number.isSafeInteger(s?.seq)&&validateSignal(s.type,s.payload)).slice(0,16).map(s=>({seq:s.seq,type:s.type,payload:s.payload})):undefined;
  return {code,body:{enabled:true,call,status,...(signals?{signals}:{})}};
 }
 return {enabled:ready,
 async handle({bearer,method,path,body,after=0}){
  if(!ready)return NO;
  let op,id=null;
  if(path===BASE&&method==='GET')op='status';else if(path===BASE+'/request'&&method==='POST')op='request';
  else {const m=new RegExp('^'+BASE+'/([a-f0-9-]{36})/(decision|signal|signals|heartbeat|end)$','i').exec(path);if(!m||!UUID.test(m[1])||method!==(m[2]==='signals'?'GET':'POST'))return {code:405,body:{enabled:true,call:null,status:'method_not_allowed'}};id=m[1];op=m[2]}
  const b=body||{};
  const ok=op==='status'||op==='signals'&&Number.isSafeInteger(after)&&after>=0&&after<=128||
   op==='request'&&keys(b,'consentBroadcast,consentVersion')&&b.consentBroadcast===true&&b.consentVersion===CONSENT||
   op==='decision'&&keys(b,'decision,leaseId,revision')&&['accept','reject'].includes(b.decision)&&UUID.test(b.leaseId||'')&&Number.isSafeInteger(b.revision)||
   op==='end'&&keys(b,'revision')&&Number.isSafeInteger(b.revision)||
   op==='heartbeat'&&keys(b,'iceConnected')&&typeof b.iceConnected==='boolean'||
   op==='signal'&&keys(b,'payload,type')&&validateSignal(b.type,b.payload);
  if(!ok)return {code:400,body:{enabled:true,call:null,status:'invalid_body'}};
  try{
   const {a,lease}=await authority(bearer);
   const result=await rpc(bearer,a,{op,id,body:b,after,lease,relayValidated:op==='signal'});
   return projectResult(result);
  }catch{return NO}
 },
 async validateCallChunk({id,uid,sid,leaseId,bearer}){
  if(!ready||!UUID.test(id||'')||!UUID.test(leaseId||''))return false;
  try{
   let timer;try{return await Promise.race([(async()=>{
    const {a,lease}=await authority(bearer);
    if(a.uid!==uid||a.sid!==sid||a.isDJ!==true||!lease||lease.leaseId!==leaseId||lease.uid!==uid||lease.sid!==sid)return false;
    const x=await rpc(bearer,a,{op:'claim',id,lease,body:{}});
    return x?.code===200&&x?.allowed===true;
   })(),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),650);timer.unref?.()})])}finally{clearTimeout(timer)}
  }catch{return false}
 }};
}
