import {DurableGreetingStore} from './greetings-durable-store.mjs';
import {greetingRoute} from './greetings-route.mjs';
const PROJECT='https://gltchebgbopeppejhevi.supabase.co';
const RPC=PROJECT+'/rest/v1/rpc/cb08_greeting_rpc';
const SAFE_ORIGIN='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
const unavailable=()=>Object.assign(Error('durable_store_unavailable'),{code:503,status:'durable_store_unavailable'});
async function limited(response,max){const len=response.headers.get('content-length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))throw unavailable();if(!response.body)throw unavailable();const reader=response.body.getReader();let size=0,parts=[];try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw unavailable();}parts.push(value);}const bytes=new Uint8Array(size);let off=0;for(const p of parts){bytes.set(p,off);off+=p.byteLength;}return JSON.parse(new TextDecoder().decode(bytes));}catch{throw unavailable();}finally{reader.releaseLock();}}
export function createDurableGreetingRpc({projectUrl,serviceRoleKey,fetchImpl=fetch,deadlineMs=5000}={}){
 if(typeof window!=='undefined'||projectUrl!==PROJECT||typeof serviceRoleKey!=='string'||serviceRoleKey.length<30||serviceRoleKey.length>4096||typeof fetchImpl!=='function'||!Number.isInteger(deadlineMs)||deadlineMs<250||deadlineMs>10000)throw unavailable();
 return async(args,signal)=>{
  let body;try{body=JSON.stringify(args);if(new TextEncoder().encode(body).length>10000||signal?.aborted)throw unavailable();}catch{throw unavailable();}
  const abort=new AbortController(),onAbort=()=>abort.abort();if(signal)signal.addEventListener('abort',onAbort,{once:true});const timer=setTimeout(()=>abort.abort(),deadlineMs);
  try{const r=await fetchImpl(RPC,{method:'POST',headers:{apikey:serviceRoleKey,Authorization:'Bearer '+serviceRoleKey,'Content-Type':'application/json',Accept:'application/json'},body,signal:abort.signal,cache:'no-store',redirect:'manual'});if(!r.ok||abort.signal.aborted)throw unavailable();const data=await limited(r,65536);if(abort.signal.aborted||!data||typeof data!=='object'||Array.isArray(data))throw unavailable();return data;}
  catch{throw unavailable();}finally{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);}
 };
}
export function createGreetingStage({env,bucket,listenerAuth,deviceAuth,djAuth,leaseAuth,fetchImpl=fetch,verifiedOrigin}={}){
 const origin=verifiedOrigin;
 if(typeof window!=='undefined'||origin!==SAFE_ORIGIN||env?.CB08_GREETING_STAGING_ORIGIN!==SAFE_ORIGIN)throw unavailable();
 // No production domain, no key in browser bundle. Integrator maps exact approved preview origin; gates default OFF.
 if(env?.CB08_GREETING_STAGING_ENABLED!=='1')return {core:null,route:greetingRoute({core:null,origin,enabled:false})};
 const rpc=createDurableGreetingRpc({projectUrl:env.CB08_GREETING_STAGING_SUPABASE_URL,serviceRoleKey:env.CB08_GREETING_STAGING_SERVICE_ROLE_KEY,fetchImpl});
 const core=new DurableGreetingStore({rpc,bucket,listenerAuth,deviceAuth,djAuth,leaseAuth,enabled:true,allowObjectRelease:env.CB08_GREETING_STAGING_RELEASE_ENABLED==='1',gadgetEnabled:env.CB08_GREETING_STAGING_GADGET_ENABLED==='1'});
 return {core,route:greetingRoute({core,origin,enabled:true})};
}

