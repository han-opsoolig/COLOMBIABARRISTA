import {stageLabHtml,stageLabJs} from './game-stage-lab.mjs';
import {STAGE_POLICY} from './game-stage-policy.mjs';
// Candidate only. Production switch remains OFF; secrets are Worker bindings, never browser code.
const ORIGIN='https://colombiabarrista.com.co';
const SUPABASE='https://cubrswxcnhvmltlnbmtg.supabase.co';
// Production remains exact canonical apex. Preview activation requires an explicit
// separate project ref and the exact verified preview origin supplied as bindings.
function previewOrigin(s){try{const u=new URL(s);return typeof s==='string'&&u.origin===s&&u.protocol==='https:'&&u.hostname.endsWith('.workers.dev')&&u.hostname!=='workers.dev'&&!u.port;}catch{return false;}}
function targetConfig(env){
 const key=env.CB_GAME_SUPABASE_PUBLISHABLE_KEY;
 if(typeof key!=='string'||!/^sb_publishable_[A-Za-z0-9_-]{8,256}$/.test(key))return null;
 if(env.CB_GAME_ENV==='staging'){
  const origin=env.CB_GAME_STAGING_ORIGIN,ref=env.CB_GAME_STAGING_PROJECT_REF,provider=env.CB_GAME_SUPABASE_URL;
  const allowed=typeof env.CB_GAME_STAGING_ALLOWED_UID_HASHES==='string'?env.CB_GAME_STAGING_ALLOWED_UID_HASHES.split(','):[];
  if(!previewOrigin(origin)||origin!==STAGE_POLICY.origin||ref!==STAGE_POLICY.ref||provider!==STAGE_POLICY.provider||provider===SUPABASE||env.CB_GAME_GATEWAY_ENABLED!=='0'||env.CB_GAME_DEVICE_ENABLED!=='0'||allowed.length!==2||allowed.some(x=>!URL64.test(x))||new Set(allowed).size!==2||STAGE_POLICY.allowed.some(x=>!allowed.includes(x)))return null;
  return {origin,provider,key,staging:true,allowed};
 }
 if((env.CB_GAME_ENV&&env.CB_GAME_ENV!=='production')||env.CB_GAME_STAGING_EPHEMERAL_VAULT==='1')return null;
 if(env.CB_GAME_SUPABASE_URL!==SUPABASE)return null;
 return {origin:ORIGIN,provider:SUPABASE,key,staging:false};
}
const PREFIX='/api/v1/';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL64=/^[A-Za-z0-9_-]{43}$/;
const TOKEN=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const GAME=/^cbg_[A-Za-z0-9_-]{43}$/;
const VERIFIER=/^[A-Za-z0-9._~-]{43,128}$/;
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const USER_CODE=new RegExp('^['+ALPHABET+']{10}$');
const DEVICE_TTL=120000, SESSION_TTL=900000, POLL_MS=2000;
const textEncoder=new TextEncoder(), textDecoder=new TextDecoder();
const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store, max-age=0','pragma':'no-cache','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','vary':'Authorization, Origin'};
const reply=(status,payload)=>new Response(status===204?null:JSON.stringify(payload),{status,headers:JSON_HEADERS});
const err=(status,error)=>reply(status,{error});
const isObject=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const b64=u=>btoa(String.fromCharCode(...u)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const h=async s=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',textEncoder.encode(s))));
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==43||b.length!==43)return false;let d=0;for(let i=0;i<43;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const userCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),v=>ALPHABET[v&31]).join('');
const tokenOf=r=>{const v=r.headers.get('Authorization')||'';return v.length<=8192&&v.startsWith('Bearer ')?v.slice(7):''};
const exact=(o,keys)=>isObject(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
async function bodyOf(req,keys){
 if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('content-type')||''))return null;
 const n=req.headers.get('content-length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>1024))return null;
 try{const reader=req.body?.getReader();if(!reader)return null;let total=0,s='';const decoder=new TextDecoder('utf-8',{fatal:true});
 for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>1024){await reader.cancel();return null;}s+=decoder.decode(value,{stream:true});}
 const o=JSON.parse(s+decoder.decode());return exact(o,keys)?o:null;}catch{return null;}
}
function enabled(env){const cfg=targetConfig(env);return !!cfg&&(cfg.staging?env.CB_GAME_STAGING_ENABLED==='1':env.CB_GAME_GATEWAY_ENABLED==='1');}
function ephemeralStage(env){const c=targetConfig(env);return !!c?.staging&&env.CB_GAME_ENV==='staging'&&env.CB_GAME_STAGING_ENABLED==='1'&&env.CB_GAME_STAGING_EPHEMERAL_VAULT==='1'&&env.CB_GAME_GATEWAY_ENABLED==='0'&&env.CB_GAME_DEVICE_ENABLED==='0';}
function deviceEnabled(env){return enabled(env)&&(env.CB_GAME_ENV==='staging'?env.CB_GAME_STAGING_ENABLED==='1':env.CB_GAME_DEVICE_ENABLED==='1')&&env.CB_GAME_DEVICE&&(ephemeralStage(env)||URL64.test(env.CB_GAME_DEVICE_ENCRYPTION_KEY||''));}
async function stageUidAllowed(uid,env){const cfg=targetConfig(env);return !cfg?.staging||cfg.allowed.includes(await h('cb-stage-uid-v1/'+uid));}

function jwtExpiry(jwt,uid,now){
 try{const v=JSON.parse(textDecoder.decode(unb64(jwt.split('.')[1])));return Number.isSafeInteger(v.exp)&&v.exp*1000>now&&typeof v.sub==='string'&&v.sub.toLowerCase()===uid.toLowerCase()?v.exp*1000:null;}catch{return null;}
}
async function vaultKey(env){return crypto.subtle.importKey('raw',unb64(env.CB_GAME_DEVICE_ENCRYPTION_KEY),{name:'AES-GCM'},false,['encrypt','decrypt']);}
async function sealWithKey(jwt,uid,expires,binding,key){const iv=crypto.getRandomValues(new Uint8Array(12));const c=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:textEncoder.encode('cb-game-v1/'+uid+'/'+expires+'/'+binding)},key,textEncoder.encode(jwt));return {iv:b64(iv),cipher:b64(new Uint8Array(c))};}
async function unsealWithKey(v,uid,expires,binding,key){return textDecoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(v.iv),additionalData:textEncoder.encode('cb-game-v1/'+uid+'/'+expires+'/'+binding)},key,unb64(v.cipher)));}
async function seal(jwt,uid,expires,binding,env){return sealWithKey(jwt,uid,expires,binding,await vaultKey(env));}
async function unseal(v,uid,expires,binding,env){return unsealWithKey(v,uid,expires,binding,await vaultKey(env));}
// External calls use fixed origin and manual redirect (Workers compatible); any 3xx fails closed. No service key; same JWT under RLS.
async function upstream(path,token,env,fetchFn,method='GET',body){
 const target=targetConfig(env);if(!target)throw Error('configuration');
 return fetchFn(target.provider+path,{method,redirect:'manual',signal:AbortSignal.timeout(6000),headers:{Authorization:'Bearer '+token,apikey:env.CB_GAME_SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json','accept':'application/json'},...(body===undefined?{}:{body})});
}
async function boundedJson(response,max){
 const declared=response.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>max))throw Error('body');
 const reader=response.body?.getReader();if(!reader)throw Error('body');const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,s='';
 for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('body');}s+=decoder.decode(value,{stream:true});}
 return JSON.parse(s+decoder.decode());
}
async function verify(jwt,env,fetchFn,now){
 if(!TOKEN.test(jwt))return {error:err(401,'invalid_token')};
 try{
  const r=await upstream('/auth/v1/user',jwt,env,fetchFn);
  if([400,401,403].includes(r.status))return {error:err(401,'invalid_token')};
  if(!r.ok)return {error:err(503,'auth_unavailable')};
  const u=await boundedJson(r,32768),exp=typeof u?.id==='string'?jwtExpiry(jwt,u.id,now):null;
  if(!UUID.test(u?.id||'')||!exp)return {error:err(401,'invalid_token')};
  if(u.is_anonymous===true||!u.email_confirmed_at)return {error:err(403,'account_unverified')};
  const uid=u.id.toLowerCase();if(!await stageUidAllowed(uid,env))return {error:err(403,'stage_account_not_allowed')};
  return {uid,exp};
 }catch{return {error:err(503,'auth_unavailable')};}
}
const safeN=n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
function validAccount(a){
 return isObject(a)&&a.ok===true&&Number.isSafeInteger(a.version)&&a.version>=0&&isObject(a.wallet)&&['earned','bought','purchase_debt','balance','pending_grams'].every(k=>safeN(a.wallet[k]))&&a.wallet.balance===(a.wallet.purchase_debt===0?a.wallet.earned+a.wallet.bought:a.wallet.earned)&&['bags','items','inventory'].every(k=>Array.isArray(a[k]))&&isObject(a.progress)&&isObject(a.totals);
}
async function profile(jwt,uid,env,fetchFn){
 try{
  const r=await upstream('/rest/v1/rpc/cb_game_profile',jwt,env,fetchFn,'POST','{}');
  if(!r.ok){
   const reason=await boundedJson(r,16384).catch(()=>null);
   if(reason?.code==='28000'&&reason?.message==='profile not provisioned')return {error:err(409,'profile_unavailable')};
   if([401,403].includes(r.status))return {error:err(401,'invalid_token')};
   if(r.status===409)return {error:err(409,'profile_unavailable')};
   return {error:err(503,'profile_unavailable')};
  }
  const p=await boundedJson(r,131072);
  if(p===null||p?.error==='PROFILE_NOT_FOUND'||p?.error==='profile_not_found')return {error:err(409,'profile_unavailable')};
  if(!isObject(p)||!UUID.test(p.player_id||'')||p.player_id.toLowerCase()!==uid||!validAccount(p.account))return {error:err(503,'invalid_profile')};
  // Server is authoritative: never add balances, identity or unverified fields from client.
  const a=p.account,w=a.wallet;
  return {value:{player_id:uid,account:{ok:true,version:a.version,wallet:{earned:w.earned,bought:w.bought,purchase_debt:w.purchase_debt,balance:w.balance,pending_grams:w.pending_grams},bags:a.bags,items:a.items,progress:a.progress,totals:a.totals,inventory:a.inventory}}};
 }catch{return {error:err(503,'profile_unavailable')};}
}
async function registry(env,op,data){const s=env.CB_GAME_DEVICE.get(env.CB_GAME_DEVICE.idFromName('cb-device-v1'));return s.fetch('https://device.internal/'+op,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});}
async function getSession(token,env,fetchFn,now){
 if(GAME.test(token)){
  if(!deviceEnabled(env))return {error:err(401,'invalid_token')};
  try{const r=await registry(env,'resolve',{session_hash:await h(token),now});if(!r.ok)return {error:err(r.status===401?401:503,'invalid_token')};const v=await r.json();if(!UUID.test(v.uid)||v.expires<=now)return {error:err(401,'invalid_token')};const jwt=ephemeralStage(env)?v.jwt:await unseal(v.vault,v.uid,v.expires,v.binding,env);if(typeof jwt!=='string'||jwt.length>8192||!TOKEN.test(jwt))return {error:err(401,'invalid_token')};const a=await verify(jwt,env,fetchFn,now);if(a.error)return a;if(a.uid!==v.uid)return {error:err(401,'invalid_token')};return {uid:a.uid,jwt};}catch{return {error:err(503,'session_unavailable')};}
 }
 const a=await verify(token,env,fetchFn,now);return a.error?a:{uid:a.uid,jwt:token};
}
async function stageRate(req,env,op,now){
 const cfg=targetConfig(env);if(!cfg?.staging)return null;
 if(!env.CB_GAME_DEVICE)return err(503,'device_unavailable');
 try{const ip_hash=await h('ip/v1/'+(req.headers.get('CF-Connecting-IP')||'unknown'));const r=await registry(env,op,{ip_hash,now});return r.ok?null:err(r.status===429?429:503,r.status===429?'slow_down':'device_unavailable');}catch{return err(503,'device_unavailable');}
}
// Preview has no fallthrough to other site modules or static assets. Only the LAB,
// its vendor SDK, and exact API paths can respond. The SDK is public and local to assets.
export async function handleStageOnlyRequest(req,env,opts){
 const u=new URL(req.url),cfg=targetConfig(env);if(!cfg?.staging||u.origin!==cfg.origin||u.search)return err(404,'not_found');
 if(u.pathname==='/supabase-js-2.120.1.js'){
  if(req.method!=='GET'||!deviceEnabled(env)||!env.ASSETS)return err(404,'not_found');
  const r=await env.ASSETS.fetch(req);if(r.status!==200)return err(404,'not_found');
  return new Response(r.body,{status:200,headers:{...JSON_HEADERS,'content-type':'application/javascript; charset=utf-8','x-robots-tag':'noindex, nofollow'}});
 }
 return await handleGameProfile(req,env,opts)??err(404,'not_found');
}
export async function handleGameProfile(req,env,{fetchFn=fetch,now=Date.now()}={}){
 const u=new URL(req.url);if(!u.pathname.startsWith(PREFIX))return null;
 const cfg=targetConfig(env),allowedOrigin=cfg?.origin||ORIGIN;
 if(u.origin!==allowedOrigin||u.search)return err(404,'not_found');
 const origin=req.headers.get('origin');if(origin!==null&&origin!==allowedOrigin)return err(403,'forbidden_origin');
 const paths=['profile','device/start','device/approve','device/exchange','device/revoke',...(cfg?.staging?['device/config','device/lab','device/lab.js']:[])];const path=u.pathname.slice(PREFIX.length);
 if(!paths.includes(path))return err(404,'not_found');
 if(req.method!==(['profile','device/config','device/lab','device/lab.js'].includes(path)?'GET':'POST'))return err(405,'method_not_allowed');
 if(!enabled(env))return err(503,'gateway_disabled');
 if(path==='profile'){
  const limit=await stageRate(req,env,'profile_rate',now);if(limit)return limit;
  const s=await getSession(tokenOf(req),env,fetchFn,now);if(s.error)return s.error;
  const p=await profile(s.jwt,s.uid,env,fetchFn);return p.error||reply(200,p.value);
 }
 if(!deviceEnabled(env))return err(503,'device_disabled');
 if(path==='device/config')return cfg?.staging?reply(200,{environment:'staging',origin:cfg.origin,supabase_url:cfg.provider,publishable_key:cfg.key}):err(404,'not_found');
 if(path==='device/lab'||path==='device/lab.js'){
  if(!cfg?.staging)return err(404,'not_found');
  const html=path==='device/lab';return new Response(html?stageLabHtml:stageLabJs,{status:200,headers:{...JSON_HEADERS,'content-type':html?'text/html; charset=utf-8':'application/javascript; charset=utf-8',
  'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self' "+cfg.provider+"; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'x-robots-tag':'noindex, nofollow'}});
 }
 const ip=req.headers.get('CF-Connecting-IP')||'unknown',ip_hash=await h('ip/v1/'+ip);
 try{
  if(path==='device/start'){
   if(req.headers.has('Authorization'))return err(400,'invalid_request');
   const j=await bodyOf(req,['code_challenge','code_challenge_method']);if(!j||typeof j.code_challenge!=='string'||!URL64.test(j.code_challenge)||j.code_challenge_method!=='S256')return err(400,'invalid_request');
   const device_code=random(),user_code=userCode();
   const r=await registry(env,'start',{dev_hash:await h(device_code),user_hash:await h(user_code),challenge:j.code_challenge,ip_hash,now});
   if(!r.ok)return err(r.status,r.status===429?'slow_down':'device_unavailable');
   return reply(200,{device_code,user_code,verification_uri:allowedOrigin+(cfg.staging?'/api/v1/device/lab':'/#auth-section'),expires_in:DEVICE_TTL/1000,interval:POLL_MS/1000});
  }
  if(path==='device/approve'){
   if(origin!==allowedOrigin)return err(403,'forbidden_origin');
   const j=await bodyOf(req,['user_code']);if(!j||typeof j.user_code!=='string'||!USER_CODE.test(j.user_code))return err(400,'invalid_request');
   const gate=await registry(env,'approve_rate',{ip_hash,now});if(!gate.ok)return err(gate.status,'slow_down');
   const jwt=tokenOf(req);const a=await verify(jwt,env,fetchFn,now);if(a.error)return a.error;
   const p=await profile(jwt,a.uid,env,fetchFn);if(p.error)return p.error;
   const expires=Math.min(now+SESSION_TTL,a.exp);if(expires-now<30000)return err(401,'reauthenticate');
   const user_hash=await h(j.user_code);
   const r=await registry(env,'approve',{user_hash,uid:a.uid,...(ephemeralStage(env)?{jwt}:{vault:await seal(jwt,a.uid,expires,user_hash,env)}),expires,ip_hash,now});
   return r.ok?reply(200,{approved:true}):err(r.status,r.status===429?'slow_down':'invalid_code');
  }
  if(path==='device/exchange'){
   if(req.headers.has('Authorization'))return err(400,'invalid_request');
   const j=await bodyOf(req,['device_code','code_verifier']);if(!j||typeof j.device_code!=='string'||typeof j.code_verifier!=='string'||!URL64.test(j.device_code)||!VERIFIER.test(j.code_verifier))return err(400,'invalid_request');
   const token='cbg_'+random();
   const r=await registry(env,'exchange',{dev_hash:await h(j.device_code),challenge:await h(j.code_verifier),session_hash:await h(token),ip_hash,now});
   if(!r.ok)return err(r.status,({428:'authorization_pending',429:'slow_down',410:'expired_token',401:'invalid_grant'})[r.status]||'device_unavailable');
   const v=await r.json();return reply(200,{access_token:token,token_type:'Bearer',expires_in:Math.max(1,Math.floor((v.expires-now)/1000)),player_id:v.uid});
  }
  const limit=await stageRate(req,env,'revoke_rate',now);if(limit)return limit;
  const token=tokenOf(req);
  if(GAME.test(token)){const r=await registry(env,'revoke',{session_hash:await h(token),now});return r.ok?reply(204,null):err(503,'device_unavailable');}
  // Explicit web logout before Supabase local signOut revokes all issued & approved game sessions for UID.
  if(origin!==allowedOrigin)return err(403,'forbidden_origin');
  const a=await verify(token,env,fetchFn,now);if(a.error)return a.error;
  const r=await registry(env,'revoke_uid',{uid:a.uid,now});return r.ok?reply(204,null):err(503,'device_unavailable');
 }catch{return err(503,'device_unavailable');}
}
export class ColombiaBarristaGameDeviceRegistry{
 constructor(ctx,env){this.storage=ctx.storage;this.env=env;this.stageEphemeral=ephemeralStage(env);this.keyPromise=this.stageEphemeral?crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']):null;}
 // Single DO, transactional lookup and consume. Only internal Worker binding may call this service.
 async fetch(req){
  if(new URL(req.url).origin!=='https://device.internal'||req.method!=='POST')return err(404,'not_found');
  const op=new URL(req.url).pathname.slice(1),j=await req.json();if(!isObject(j)||!Number.isSafeInteger(j.now))return err(400,'invalid_request');
  let status=503,value=null;
  await this.storage.transaction(async tx=>{
   const now=j.now;
   if(this.stageEphemeral&&['start','approve_rate','exchange','profile_rate','revoke_rate'].includes(op)){
    const global='r:stage:'+op,old=await tx.get(global),count=old&&old.expires>now?old.count:0;
    const cap=({start:40,approve_rate:30,exchange:120,profile_rate:120,revoke_rate:60})[op];
    if(count>=cap){status=429;return;}await tx.put(global,{count:count+1,expires:old&&old.expires>now?old.expires:now+300000});
   }
   if(['start','approve_rate','approve','exchange','profile_rate','revoke_rate'].includes(op)){
    const rate='r:'+op+':'+(op==='approve'?j.uid:j.ip_hash),old=await tx.get(rate);
    const count=old&&old.expires>now?old.count:0;
    if(count>=({start:8,approve:8,approve_rate:12,exchange:50,profile_rate:60,revoke_rate:20})[op]){status=429;return;}
    await tx.put(rate,{count:count+1,expires:old&&old.expires>now?old.expires:now+60000});
   }
   if(['approve_rate','profile_rate','revoke_rate'].includes(op)){status=200;return;}
   if(op==='start'){
    const d='d:'+j.dev_hash,k='u:'+j.user_hash;
    if(await tx.get(d)||await tx.get(k)){status=409;return;}
    await tx.put(d,{challenge:j.challenge,user_hash:j.user_hash,expires:now+DEVICE_TTL,last_poll:0});
    await tx.put(k,{dev_hash:j.dev_hash,expires:now+DEVICE_TTL});status=200;return;
   }
   if(op==='approve'){
    const k='u:'+j.user_hash,u=await tx.get(k);if(!u||u.expires<=now){status=410;return;}
    const d='d:'+u.dev_hash,v=await tx.get(d);if(!v||v.expires<=now||v.uid){status=410;return;}
    let vault=j.vault;
    if(this.stageEphemeral){
     if(typeof j.jwt!=='string'||j.jwt.length>8192||!TOKEN.test(j.jwt)||!UUID.test(j.uid)||!await stageUidAllowed(j.uid,this.env)||!jwtExpiry(j.jwt,j.uid,now)){status=401;return;}
     vault=await sealWithKey(j.jwt,j.uid,j.expires,j.user_hash,await this.keyPromise);
    }else if(Object.hasOwn(j,'jwt')){status=401;return;}
    await tx.put(d,{...v,uid:j.uid,vault,session_expires:j.expires,approved_at:now,binding:j.user_hash});await tx.delete(k);status=200;return;
   }
   if(op==='exchange'){
    const d='d:'+j.dev_hash,v=await tx.get(d);
    if(!v||v.expires<=now){status=410;return;}
    if(!same(v.challenge,j.challenge)){status=401;return;}
    if(now-v.last_poll<POLL_MS){status=429;return;}
    if(!v.uid){await tx.put(d,{...v,last_poll:now});status=428;return;}
    const revoked=await tx.get('v:'+v.uid);
    if(v.session_expires<=now||(revoked&&v.approved_at<=revoked.at)){await tx.delete(d);status=410;return;}
    if(this.stageEphemeral){try{const jwt=await unsealWithKey(v.vault,v.uid,v.session_expires,v.binding,await this.keyPromise);if(!jwtExpiry(jwt,v.uid,now)||!await stageUidAllowed(v.uid,this.env))throw Error('invalid');}catch{await tx.delete(d);await tx.delete('u:'+v.user_hash);status=410;return;}}

    const s='s:'+j.session_hash;if(await tx.get(s)){status=409;return;}
    await tx.put(s,{uid:v.uid,vault:v.vault,expires:v.session_expires,approved_at:v.approved_at,binding:v.binding});await tx.delete(d);await tx.delete('u:'+v.user_hash);status=200;value={uid:v.uid,expires:v.session_expires};return;
   }
   if(op==='resolve'){
    const k='s:'+j.session_hash,v=await tx.get(k);
    const revoked=v&&await tx.get('v:'+v.uid);
    if(!v||v.expires<=now||(revoked&&v.approved_at<=revoked.at)){if(v)await tx.delete(k);status=401;return;}
    if(this.stageEphemeral){
     try{const jwt=await unsealWithKey(v.vault,v.uid,v.expires,v.binding,await this.keyPromise);if(!jwtExpiry(jwt,v.uid,now)||!await stageUidAllowed(v.uid,this.env))throw Error('invalid');value={uid:v.uid,expires:v.expires,jwt};}
     catch{await tx.delete(k);status=401;return;}
    }else value=v;
    status=200;return;
   }
   if(op==='revoke'){await tx.delete('s:'+j.session_hash);status=204;return;}
   if(op==='revoke_uid'){await tx.put('v:'+j.uid,{at:now,expires:now+SESSION_TTL});status=204;return;}
   status=404;
  });
  if(['start','approve_rate','approve','exchange','profile_rate','revoke_rate','revoke_uid'].includes(op)&&await this.storage.getAlarm()===null)await this.storage.setAlarm(j.now+60000);
  return reply(status,value??{});
 }
 async alarm(){
  // Bounded paginated cleanup, never log payload or tokens.
  const now=Date.now();let startAfter;
  for(;;){
   const entries=await this.storage.list({limit:250,...(startAfter?{startAfter}:{} )});if(!entries.size)break;
   for(const [k,v] of entries){if(v.expires<=now)await this.storage.transaction(async tx=>{const current=await tx.get(k);if(current&&current.expires<=now)await tx.delete(k);});startAfter=k;}
   if(entries.size<250)break;
  }
  if((await this.storage.list({limit:1})).size)await this.storage.setAlarm(now+60000);
 }
}
