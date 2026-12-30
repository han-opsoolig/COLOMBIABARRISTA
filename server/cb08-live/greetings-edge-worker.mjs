import {createGreetingStage} from './greetings-staging-entry.mjs';
import {handleDjLive} from './dj-live-worker.mjs';
import {BEARER,UUID} from './live-contract.mjs';
import {issuerMatches} from './environment.mjs';
const ORIGIN='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
const PROJECT='https://gltchebgbopeppejhevi.supabase.co';
const PUBKEY='sb_publishable_mGZA34aXJJBMA2fBJIQ9og_6TIpXRmr';
const PREFIX='greetings-stage-v1/';
const BASES=['/api/dj/greetings','/api/radio/greetings','/api/device/greetings'];
const H={'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:H});
const unavailable=()=>reply(503,{status:'unavailable'});
const BR=Symbol('verified greeting bearer');
function exactStage(u,env){return u.protocol==='https:'&&u.origin===ORIGIN&&env.CB_DJ_ENV==='staging'&&env.CB08_GREETING_STAGING_ORIGIN===ORIGIN&&env.CB08_GREETING_STAGING_SUPABASE_URL===PROJECT&&env.SUPABASE_PUBLISHABLE_KEY===PUBKEY;}
function ready(u,env){return exactStage(u,env)&&env.CB_DJ_GREETINGS_ENABLED==='1'&&env.CB08_GREETING_STAGING_ENABLED==='1'&&env.CB_DJ_STORAGE_ISOLATION_CONFIRMED==='1'&&env.CB08_GREETING_STAGING_STORAGE_ISOLATION_CONFIRMED==='1'&&env.CB08_GREETING_STAGING_R2_PREFIX===PREFIX&&typeof env.CB08_GREETING_STAGING_SERVICE_ROLE_KEY==='string'&&env.CB08_GREETING_STAGING_SERVICE_ROLE_KEY.length>=30&&env.CB08_GREETING_STAGING_SERVICE_ROLE_KEY.length<=4096&&['head','get','put'].every(k=>typeof env.CB_DJ_PRIVATE_MEDIA?.[k]==='function');}
export function greetingBucket(bucket){
 const map=key=>{const m=/^cb08-private\/greetings\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.wav$/i.exec(key);if(!m)throw Error('key_scope');return PREFIX+m[1]+'.wav';};
 return Object.freeze({head:key=>bucket.head(map(key)),get:key=>bucket.get(map(key)),put:(key,bytes,opts)=>bucket.put(map(key),bytes,opts),delete:typeof bucket.delete==='function'?key=>bucket.delete(map(key)):undefined});
}
async function jsonBound(response,max=65536){if(!response.ok||!response.body)throw Error('rpc_unavailable');const declared=response.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max))throw Error('bounds');const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let n=0,text='';try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error('bounds');}text+=decoder.decode(value,{stream:true});}return JSON.parse(text+decoder.decode());}finally{reader.releaseLock();}}
function authFactory(env,fetchFn){
 async function rpc(bearer,name){if(!BEARER.test(bearer||'')||!issuerMatches(bearer,PROJECT))throw Error('authentication');return jsonBound(await fetchFn(PROJECT+'/rest/v1/rpc/'+name,{method:'POST',headers:{authorization:bearer,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},body:'{}',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(4000)}));}
 async function base(bearer){const x=await rpc(bearer,'cb_dj_live_grant');if(!x||x.session_valid!==true||typeof x.is_dj!=='boolean'||!UUID.test(x.uid||'')||!UUID.test(x.sid||''))throw Error('authentication');return {uid:x.uid,sid:x.sid,isDJ:x.is_dj,sessionValid:true};}
 return {
  async listenerAuth(bearer){try{const a=await base(bearer);const rows=await rpc(bearer,'cb_staff_me');if(!Array.isArray(rows)||rows.length!==1||typeof rows[0]?.is_admin!=='boolean'||rows[0]?.is_dj!==a.isDJ)return null;return {...a,canSendGreeting:!a.isDJ&&!rows[0].is_admin};}catch{return null;}},
  async djAuth(bearer){try{const a=await base(bearer);if(!a.isDJ)return null;Object.defineProperty(a,BR,{value:bearer,enumerable:false});return Object.assign(a,{active:true});}catch{return null;}}
 };
}
export async function handleGreetingStageRequest(request,env,{fetchFn=fetch,liveHandler=handleDjLive}={}){
 const u=new URL(request.url),isPath=BASES.some(base=>u.pathname===base||u.pathname.startsWith(base+'/'));if(!isPath)return null;
 // No prod execution, no fallback to a public asset, no use of credentials before environment check.
 if(!ready(u,env))return unavailable();
 if(u.pathname.startsWith('/api/device/greetings'))return unavailable(); // physical pairing remains closed
 if(request.headers.get('origin')&&request.headers.get('origin')!==ORIGIN||request.headers.get('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin')return reply(403,{status:'forbidden'});
 try{
  const auth=authFactory(env,fetchFn);
  async function leaseAuth(a,id,signal){if(signal?.aborted||!UUID.test(id||'')||!a?.[BR]||env.CB_DJ_LIVE_ENV!=='preview'||env.CB_DJ_LIVE_ENABLED!=='1')return false;try{
   const status=await liveHandler(new Request(ORIGIN+'/api/dj/live/status',{headers:{authorization:a[BR],'sec-fetch-site':'same-origin'}}),{...env,CB_DJ_ENV:'preview'},{fetchFn});const d=await jsonBound(status,65536);return !signal?.aborted&&d.ownLease===true&&d.leaseId===id&&d.mode==='live';
  }catch{return false;}}
  const s=createGreetingStage({env:{...env,CB08_GREETING_STAGING_GADGET_ENABLED:'0'},verifiedOrigin:ORIGIN,bucket:greetingBucket(env.CB_DJ_PRIVATE_MEDIA),...auth,leaseAuth,fetchImpl:fetchFn});
  return await s.route(request)||unavailable();
 }catch{return unavailable();}
}
export async function decorateGreetingStageHome(request,env,response){
 const u=new URL(request.url);if(!exactStage(u,env)||!['/','/index.html'].includes(u.pathname)||request.method!=='GET'||response?.status!==200||!response.headers.get('content-type')?.includes('text/html'))return response;
 const chat=env.CB08_CHAT_STAGING_CONTROLS_ENABLED==='1',greetings=ready(u,env);if(!chat&&!greetings)return response;
 const html=await response.clone().text(),markers=[];
 if(chat)markers.push(['data-chat-controls-enabled="0"','data-chat-controls-enabled="1"']);
 if(greetings)markers.push(['data-greetings-enabled="0"','data-greetings-enabled="1"'],['data-gadget-enabled="0"','data-gadget-enabled="1"']);
 if(markers.some(([a])=>html.split(a).length!==2))return response;
 let out=html;for(const [a,b] of markers)out=out.replace(a,b);
 const h=new Headers(response.headers);for(const k of ['content-length','content-encoding','etag','last-modified'])h.delete(k);h.set('cache-control','private, no-store');return new Response(out,{status:200,headers:h});
}
