import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGameProfile,ColombiaBarristaGameDeviceRegistry} from './game-profile-worker.mjs';
const ROOT='https://colombiabarrista.com.co',SBASE='https://cubrswxcnhvmltlnbmtg.supabase.co';
const UID='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const NOW=1700000000000;
const b64=o=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url');
const jwt=(uid=UID,exp=NOW/1000+3600)=>b64({alg:'ES256'})+'.'+b64({sub:uid,exp})+'.fake_signature';
const VERIFIER='a'.repeat(64), WRONG='b'.repeat(64);
const hash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(s))).toString('base64url');
const account={ok:true,version:0,wallet:{earned:31,bought:9,purchase_debt:0,balance:40,pending_grams:0},bags:[],items:[],progress:{},totals:{},inventory:[]};
class MemoryStorage {
 map=new Map();alarmAt=null;lock=Promise.resolve();
 async get(k){return structuredClone(this.map.get(k));}
 async put(k,v){this.map.set(k,structuredClone(v));}
 async delete(k){return this.map.delete(k);}
 async list({limit=250,startAfter=''}={}){return new Map([...this.map].filter(([k])=>k>startAfter).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit));}
 async getAlarm(){return this.alarmAt;}
 async setAlarm(t){this.alarmAt=t;}
 async transaction(fn){const prior=this.lock;let release;this.lock=new Promise(r=>release=r);await prior;try{return await fn(this);}finally{release();}}
}
function setup({user,ledger,authStatus=200,rpcStatus=200,authFail=false}={}){
 const storage=new MemoryStorage(),doInstance=new ColombiaBarristaGameDeviceRegistry({storage},{});
 const env={CB_GAME_ENV:'production',CB_GAME_GATEWAY_ENABLED:'1',CB_GAME_SUPABASE_URL:SBASE,CB_GAME_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture_only',CB_GAME_DEVICE_ENABLED:'1',CB_GAME_DEVICE_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url'),CB_GAME_DEVICE:{idFromName:n=>n,get:()=>({fetch:(u,o)=>doInstance.fetch(new Request(u,o))})}};
 const calls=[];
 const fetchFn=async(url,options)=>{
  if(authFail)throw Error('upstream');assert.equal(options.redirect,'manual');assert.equal(options.headers.apikey,env.CB_GAME_SUPABASE_PUBLISHABLE_KEY);
  const raw=options.headers.Authorization.slice(7);assert(!raw.startsWith('cbg_'));calls.push({url,method:options.method});
  if(url===SBASE+'/auth/v1/user')return Response.json(user??{id:UID,email_confirmed_at:'2026-01-01T00:00:00Z',is_anonymous:false},{status:authStatus});
  assert([SBASE+'/rest/v1/rpc/cb_game_profile',SBASE+'/rest/v1/rpc/cb_game_ensure_profile'].includes(url));assert.equal(options.method,'POST');assert.equal(options.body,'{}');
  return Response.json(ledger??{player_id:UID,account},{status:rpcStatus});
 };
 const req=async(path,{method=path==='profile'?'GET':'POST',token,origin,body,now=NOW,url,headers={}}={})=>handleGameProfile(new Request(url||ROOT+'/api/v1/'+path,{method,headers:{...headers,...(token?{Authorization:'Bearer '+token}:{}),...(origin?{origin}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:typeof body==='string'?body:JSON.stringify(body)}:{})}),env,{fetchFn,now});
 async function start(now=NOW){const r=await req('device/start',{body:{code_challenge:await hash(VERIFIER),code_challenge_method:'S256'},now});assert.equal(r.status,200);return r.json();}
 async function approve(s,now=NOW+3000){return req('device/approve',{token:jwt(),origin:ROOT,body:{user_code:s.user_code},now});}
 async function exchange(s,now=NOW+5000,verifier=VERIFIER){return req('device/exchange',{body:{device_code:s.device_code,code_verifier:verifier},now});}
 return {env,storage,calls,req,start,approve,exchange};
}
test('direct profile verifies JWT remotely then UID-bound authoritative RPC; whitelist and no-store',async()=>{
 const s=setup({ledger:{player_id:UID,account:{...account,secret:'not-output',wallet:{...account.wallet,extra:'not-output'}}}});
 const r=await s.req('profile',{token:jwt()});assert.equal(r.status,200);assert.deepEqual(await r.json(),{player_id:UID,account});assert.match(r.headers.get('cache-control'),/no-store/);assert.equal(s.calls.length,2);
});
test('missing config default-off; path, canonical apex, method, query and foreign origin deny',async()=>{
 const s=setup();delete s.env.CB_GAME_GATEWAY_ENABLED;assert.equal((await s.req('profile',{token:jwt()})).status,503);
 s.env.CB_GAME_GATEWAY_ENABLED='1';assert.equal((await s.req('profile',{url:'https://www.colombiabarrista.com.co/api/v1/profile',token:jwt()})).status,404);
 assert.equal((await s.req('profile',{url:ROOT+'/api/v1/profile?uid='+OTHER,token:jwt()})).status,404);
 assert.equal((await s.req('profile',{method:'POST',token:jwt()})).status,405);assert.equal((await s.req('profile',{origin:'https://attacker.invalid',token:jwt()})).status,403);assert.equal(s.calls.length,0);
});
test('malformed/expired/wrong sub unauthorized; rejected upstream; anonymous/unconfirmed denied',async()=>{
 assert.equal((await setup().req('profile',{token:'bad'})).status,401);
 assert.equal((await setup().req('profile',{token:jwt(UID,NOW/1000)})).status,401);
 assert.equal((await setup().req('profile',{token:jwt(OTHER)})).status,401);
 assert.equal((await setup({authStatus:401}).req('profile',{token:jwt()})).status,401);
 assert.equal((await setup({user:{id:UID,is_anonymous:true,email_confirmed_at:'x'}}).req('profile',{token:jwt()})).status,403);
 assert.equal((await setup({user:{id:UID,is_anonymous:false}}).req('profile',{token:jwt()})).status,403);
 assert.equal((await setup({authFail:true}).req('profile',{token:jwt()})).status,503);
});
test('mismatched UID, fabricated wallet balance, decimal, overflow deny; exact missing profile 409',async()=>{
 for(const a of [{player_id:OTHER,account},{player_id:UID,account:{...account,wallet:{...account.wallet,balance:999}}},{player_id:UID,account:{...account,wallet:{...account.wallet,earned:30.5}}},{player_id:UID,account:{...account,wallet:{...account.wallet,bought:2147483648}}}]){
  assert.equal((await setup({ledger:a}).req('profile',{token:jwt()})).status,503);
 }
 assert.equal((await setup({ledger:{code:'28000',message:'profile not provisioned'},rpcStatus:403}).req('profile',{token:jwt()})).status,409);
 assert.equal((await setup({ledger:{code:'PGRST202'},rpcStatus:404}).req('profile',{token:jwt()})).status,503);
});
test('no password flow: pending, slow_down, explicit same-origin web approval, token exchange, profile, revoke, replay',async()=>{
 const s=setup(),d=await s.start();assert.equal(d.expires_in,120);assert.equal(d.interval,2);assert.match(d.device_code,/^[A-Za-z0-9_-]{43}$/);assert.match(d.user_code,/^[A-HJ-NP-Z2-9]{10}$/);
 let r=await s.exchange(d,NOW+2000);assert.equal(r.status,428);assert.equal((await r.json()).error,'authorization_pending');
 assert.equal((await s.exchange(d,NOW+2001)).status,429);
 assert.equal((await s.req('device/approve',{token:jwt(),body:{user_code:d.user_code}})).status,403);
 assert.equal((await s.approve(d)).status,200);
 const serialized=JSON.stringify([...s.storage.map]);assert(!serialized.includes(jwt()));assert(!serialized.includes(d.device_code));assert(!serialized.includes(d.user_code));
 r=await s.exchange(d,NOW+5000);assert.equal(r.status,200);const t=await r.json();assert.match(t.access_token,/^cbg_[A-Za-z0-9_-]{43}$/);assert.equal(t.player_id,UID);assert.equal(t.token_type,'Bearer');assert(t.expires_in<=900);assert(!JSON.stringify(t).includes(jwt()));
 assert.equal((await s.exchange(d,NOW+8000)).status,410);
 r=await s.req('profile',{token:t.access_token,now:NOW+8000});assert.equal(r.status,200);assert.equal((await r.json()).player_id,UID);
 assert(!JSON.stringify([...s.storage.map]).includes(t.access_token));assert(!JSON.stringify([...s.storage.map]).includes(jwt()));
 assert.equal((await s.req('device/revoke',{token:t.access_token,now:NOW+9000})).status,204);assert.equal((await s.req('profile',{token:t.access_token,now:NOW+10000})).status,401);
});
test('wrong verifier and simultaneous exchange: one winner only',async()=>{
 const s=setup(),d=await s.start();assert.equal((await s.approve(d)).status,200);assert.equal((await s.exchange(d,NOW+5000,WRONG)).status,401);
 const r=await Promise.all([s.exchange(d,NOW+6000),s.exchange(d,NOW+6000)]);assert.deepEqual(r.map(x=>x.status).sort(),[200,410]);
});
test('device expiration, approval cannot be repeated, scoped expiry capped',async()=>{
 const s=setup(),d=await s.start();assert.equal((await s.approve(d,NOW+120001)).status,410);assert.equal((await s.exchange(d,NOW+120001)).status,410);
 const e=await s.start(NOW+180000);assert.equal((await s.approve(e,NOW+181000)).status,200);assert.equal((await s.approve(e,NOW+182000)).status,410);
 const token=(await (await s.exchange(e,NOW+184000)).json()).access_token;
 assert.equal((await s.req('profile',{token,now:NOW+181000+900001})).status,401);
});
test('web logout revokes both pending approved grant and issued game session',async()=>{
 const s=setup(),d=await s.start();await s.approve(d);const t=(await (await s.exchange(d)).json()).access_token;
 const pending=await s.start(NOW+6000);await s.approve(pending,NOW+7000);
 assert.equal((await s.req('device/revoke',{token:jwt(),origin:ROOT,now:NOW+8000})).status,204);
 assert.equal((await s.req('profile',{token:t,now:NOW+9000})).status,401);assert.equal((await s.exchange(pending,NOW+9000)).status,410);
});
test('strict validation rejects coercion/oversize/unknown keys and no fallback device secret',async()=>{
 const s=setup(),challenge=await hash(VERIFIER);
 for(const body of [{code_challenge:[challenge],code_challenge_method:'S256'},{code_challenge:challenge,code_challenge_method:'plain'},{code_challenge:challenge,code_challenge_method:'S256',uid:OTHER},{code_challenge:'x'.repeat(1400),code_challenge_method:'S256'}])assert.equal((await s.req('device/start',{body})).status,400);
 delete s.env.CB_GAME_DEVICE_ENCRYPTION_KEY;assert.equal((await s.req('device/start',{body:{code_challenge:challenge,code_challenge_method:'S256'}})).status,503);
});
test('auth/payload caps & rate cap start prevent abuse; missing DB profile cannot approve',async()=>{
 const s=setup();for(let i=0;i<8;i++)await s.start();assert.equal((await s.req('device/start',{body:{code_challenge:await hash(VERIFIER),code_challenge_method:'S256'}})).status,429);
 const b=setup({ledger:{code:'28000',message:'profile not provisioned'},rpcStatus:403});const d=await b.start();assert.equal((await b.approve(d)).status,409);assert.equal((await b.exchange(d)).status,428);
 const big=setup({ledger:{player_id:UID,account:{...account,inventory:['x'.repeat(150000)]}}});assert.equal((await big.req('profile',{token:jwt()})).status,503);
});

test('manual redirects work in Cloudflare runtime without following Auth or RPC 3xx',async()=>{
 const a=setup({authStatus:302});assert.equal((await a.req('profile',{token:jwt()})).status,503);assert.equal(a.calls.length,1);
 const b=setup({rpcStatus:307});assert.equal((await b.req('profile',{token:jwt()})).status,503);assert.equal(b.calls.length,2);
});
test('production only, device feature visible only when gateway and device flags plus binding and key configured',async()=>{
 const s=setup();assert.equal((await s.req('device/status',{method:'GET'})).status,204);
 s.env.CB_GAME_DEVICE_ENABLED='0';assert.equal((await s.req('device/status',{method:'GET'})).status,503);
 s.env.CB_GAME_DEVICE_ENABLED='1';delete s.env.CB_GAME_DEVICE_ENCRYPTION_KEY;assert.equal((await s.req('device/status',{method:'GET'})).status,503);
 s.env.CB_GAME_ENV='preview';assert.equal((await s.req('profile',{token:jwt()})).status,503);
 const missing=setup();delete missing.env.CB_GAME_DEVICE;assert.equal((await missing.req('profile',{token:jwt()})).status,503);assert.equal(missing.calls.length,0);
});
test('production profile/revoke IP abuse caps before upstream, no reliance on browser UI',async()=>{
 const s=setup();for(let i=0;i<180;i++)assert.equal((await s.req('profile',{token:'bad',headers:{'CF-Connecting-IP':'192.0.2.1'}})).status,401);
 assert.equal((await s.req('profile',{token:jwt(),headers:{'CF-Connecting-IP':'192.0.2.1'}})).status,429);assert.equal(s.calls.length,0);
 const g=setup();for(let i=0;i<30;i++)assert.equal((await g.req('device/revoke',{token:'bad',origin:ROOT,headers:{'CF-Connecting-IP':'192.0.2.2'}})).status,401);
 assert.equal((await g.req('device/revoke',{token:jwt(),origin:ROOT,headers:{'CF-Connecting-IP':'192.0.2.2'}})).status,429);assert.equal(g.calls.length,0);
});


test('Godot direct login uses verified web UID without a device code, even with device flow off',async()=>{
 const s=setup();
 s.env.CB_GAME_DEVICE_ENABLED='0';
 delete s.env.CB_GAME_DEVICE_ENCRYPTION_KEY;
 const r=await s.req('profile',{token:jwt()});
 assert.equal(r.status,200);
 assert.equal((await r.json()).player_id,UID);
 assert.equal(s.calls.length,2);
 assert.equal((await s.req('device/status',{method:'GET'})).status,503);
 assert.equal((await s.req('profile',{token:jwt(OTHER)})).status,401);
});


test('first direct app login ensures verified canonical profile, no invitation, no wallet supplied',async()=>{
 const preference={equipo_favorito:'AtleticoBucaramanga',barra_oficial:'Sin barra',radio_interes:true};
 const s=setup({ledger:{player_id:UID,account:{...account,profile:preference}}});
 s.env.CB_GAME_DEVICE_ENABLED='0';delete s.env.CB_GAME_DEVICE_ENCRYPTION_KEY;
 const r=await s.req('profile/ensure',{method:'POST',token:jwt(),body:{}});
 assert.equal(r.status,200);assert.deepEqual((await r.json()).account.profile,preference);
 assert.deepEqual(s.calls.map(x=>x.url),[SBASE+'/auth/v1/user',SBASE+'/rest/v1/rpc/cb_game_ensure_profile']);
 const existing=await s.req('profile',{token:jwt()});assert.equal(existing.status,200);
 assert.equal(s.calls.at(-1).url,SBASE+'/rest/v1/rpc/cb_game_profile');
});
test('profile bootstrap denies supplied identity or balance, unauthenticated and unconfirmed, noncanonical origin',async()=>{
 for(const body of [{user_id:OTHER},{wallet:{earned:999}},{role:'admin'}]){
  const s=setup();assert.equal((await s.req('profile/ensure',{method:'POST',token:jwt(),body})).status,400);assert.equal(s.calls.length,0);
 }
 const s=setup();assert.equal((await s.req('profile/ensure',{method:'POST',body:{}})).status,401);
 assert.equal((await s.req('profile/ensure',{method:'GET',token:jwt()})).status,405);
 assert.equal((await s.req('profile/ensure',{method:'POST',token:jwt(),body:{},origin:'https://other.invalid'})).status,403);
 const u=setup({user:{id:UID,is_anonymous:true,email_confirmed_at:'x'}});assert.equal((await u.req('profile/ensure',{method:'POST',token:jwt(),body:{}})).status,403);assert.equal(u.calls.length,1);
 const mismatch=setup({ledger:{player_id:OTHER,account}});
 assert.equal((await mismatch.req('profile/ensure',{method:'POST',token:jwt(),body:{}})).status,503);
});

test('daily global profile budget rejects further backend activity even from another IP',async()=>{
 const s=setup();await s.storage.put('g:profile_rate',{count:3000,expires:NOW+3600});
 const r=await s.req('profile/ensure',{method:'POST',token:jwt(),body:{},headers:{'CF-Connecting-IP':'192.0.2.1'}});
 assert.equal(r.status,429);assert.equal(s.calls.length,0);
});
