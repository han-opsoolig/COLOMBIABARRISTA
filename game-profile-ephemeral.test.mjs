import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {handleGameProfile,ColombiaBarristaGameDeviceRegistry} from './game-profile-stage-fixture.mjs';
import {stageLabJs,stageLabHtml} from './game-stage-lab.mjs';
const ORIGIN='https://preview-fixture.example.workers.dev',REF='abcdefghijklmnopqrst',PROVIDER='https://'+REF+'.supabase.co',A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',C='33333333-3333-4333-8333-333333333333',NOW=1700000000000;
const b64=s=>Buffer.from(s).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('base64url');
const jwt=uid=>'a.'+b64(JSON.stringify({sub:uid,exp:NOW/1000+3600}))+'.mock';
const VERIFIER='a'.repeat(64);
class Storage {
 m=new Map();lock=Promise.resolve();alarmAt=null;
 async get(k){return structuredClone(this.m.get(k));}
 async put(k,v){this.m.set(k,structuredClone(v));}
 async delete(k){return this.m.delete(k);}
 async list(){return new Map(this.m);}
 async getAlarm(){return this.alarmAt;}
 async setAlarm(t){this.alarmAt=t;}
 async transaction(fn){const prior=this.lock;let release;this.lock=new Promise(r=>release=r);await prior;try{return await fn(this);}finally{release();}}
}
function fixture(){
 const storage=new Storage();
 const env={CB_GAME_ENV:'staging',CB_GAME_STAGING_ORIGIN:ORIGIN,CB_GAME_STAGING_PROJECT_REF:REF,CB_GAME_SUPABASE_URL:PROVIDER,CB_GAME_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture_only',CB_GAME_GATEWAY_ENABLED:'0',CB_GAME_DEVICE_ENABLED:'0',CB_GAME_STAGING_ENABLED:'1',CB_GAME_STAGING_EPHEMERAL_VAULT:'1',CB_GAME_STAGING_ALLOWED_UID_HASHES:hash('cb-stage-uid-v1/'+A)+','+hash('cb-stage-uid-v1/'+B)};
 let doInstance=new ColombiaBarristaGameDeviceRegistry({storage},{...env});env.CB_GAME_DEVICE={idFromName:n=>n,get:()=>({fetch:(u,o)=>doInstance.fetch(new Request(u,o))})};
 const calls=[];
 const fetchFn=async(u,o)=>{calls.push(u);assert(u.startsWith(PROVIDER+'/'));assert.equal(o.redirect,'manual');const raw=o.headers.Authorization.slice(7);const uid=JSON.parse(Buffer.from(raw.split('.')[1],'base64url').toString()).sub;return Response.json(u.endsWith('/auth/v1/user')?{id:uid,email_confirmed_at:'yes',is_anonymous:false}:{player_id:uid,account:{ok:true,version:0,wallet:{earned:1,bought:0,purchase_debt:0,balance:1,pending_grams:0},bags:[],items:[],progress:{},totals:{},inventory:[]}});};
 const req=async(path,{token,method='POST',origin,body,now=NOW,url,ip}={})=>handleGameProfile(new Request(url||ORIGIN+'/api/v1/'+path,{method,headers:{...(ip?{'CF-Connecting-IP':ip}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(origin?{origin}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}),env,{fetchFn,now});
 const start=async(now=NOW)=>{const r=await req('device/start',{now,body:{code_challenge:hash(VERIFIER),code_challenge_method:'S256'}});assert.equal(r.status,200);return r.json();};
 const approve=(d,uid=A,now=NOW+3000)=>req('device/approve',{now,body:{user_code:d.user_code},token:jwt(uid),origin:ORIGIN});
 const exchange=(d,now=NOW+5000)=>req('device/exchange',{now,body:{device_code:d.device_code,code_verifier:VERIFIER}});
 return {storage,env,calls,req,start,approve,exchange,restart:()=>{doInstance=new ColombiaBarristaGameDeviceRegistry({storage},{...env});}};
}
test('ephemeral staging requires exact allowlist, explicit stage flags and absent production enable',async()=>{
 const f=fixture();assert.equal((await f.req('device/config',{method:'GET'})).status,200);
 let r=await f.req('profile',{method:'GET',token:jwt(C)});assert.equal(r.status,403);assert.equal(f.calls.length,1);
 r=await f.req('profile',{method:'GET',token:jwt(B)});assert.equal(r.status,200);assert.equal((await r.json()).player_id,B);
 for(const v of ['CB_GAME_STAGING_ALLOWED_UID_HASHES','CB_GAME_STAGING_EPHEMERAL_VAULT']){
  const old=f.env[v];delete f.env[v];assert.notEqual((await f.req('device/config',{method:'GET'})).status,200);f.env[v]=old;
 }
 f.env.CB_GAME_GATEWAY_ENABLED='1';assert.notEqual((await f.req('device/config',{method:'GET'})).status,200);
 const prod={...f.env,CB_GAME_ENV:'production',CB_GAME_SUPABASE_URL:'https://cubrswxcnhvmltlnbmtg.supabase.co'};
 assert.equal((await handleGameProfile(new Request('https://colombiabarrista.com.co/api/v1/profile'),prod)).status,503);
});
test('memory-only AES vault never persists raw JWT/key, atomic one-use, scoped profile/revoke',async()=>{
 const f=fixture(),d=await f.start();assert.equal(d.verification_uri,ORIGIN+'/api/v1/device/lab');
 assert.equal((await f.approve(d,C)).status,403);assert.equal((await f.approve(d)).status,200);
 let stored=JSON.stringify([...f.storage.m]);assert(!stored.includes(jwt(A)));assert(!stored.includes(d.device_code));assert(!stored.includes(d.user_code));assert(stored.includes('cipher'));
 const pair=await Promise.all([f.exchange(d),f.exchange(d)]);assert.deepEqual(pair.map(x=>x.status).sort(),[200,410]);const t=await pair.find(x=>x.status===200).json();
 assert(!JSON.stringify(t).includes(jwt(A)));assert(!JSON.stringify([...f.storage.m]).includes(t.access_token));
 let r=await f.req('profile',{method:'GET',token:t.access_token,now:NOW+8000});assert.equal(r.status,200);assert.equal((await r.json()).player_id,A);
 assert.equal((await f.req('device/revoke',{token:t.access_token,now:NOW+9000})).status,204);assert.equal((await f.req('profile',{method:'GET',token:t.access_token,now:NOW+10000})).status,401);
});
test('DO eviction/restart invalidates prior approval before issuing and prior scoped session on resolve',async()=>{
 const f=fixture(),a=await f.start();assert.equal((await f.approve(a)).status,200);f.restart();assert.equal((await f.exchange(a)).status,410);
 const b=await f.start(NOW+9000);assert.equal((await f.approve(b,A,NOW+10000)).status,200);const t=await (await f.exchange(b,NOW+13000)).json();
 assert.equal((await f.req('profile',{method:'GET',token:t.access_token,now:NOW+14000})).status,200);f.restart();assert.equal((await f.req('profile',{method:'GET',token:t.access_token,now:NOW+15000})).status,401);
 assert(![...f.storage.m.keys()].some(k=>k.startsWith('s:')));
});
test('dedicated synthetic lab no unrelated modules, explicit no-real-credentials banner, CSP/no-store and no signup',async()=>{
 const f=fixture();let r=await f.req('device/lab',{method:'GET'});assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/default-src 'none'/);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(await r.text(),/NO USE CREDENCIALES REALES/);
 r=await f.req('device/lab.js',{method:'GET'});assert.equal(r.status,200);assert.match(await r.text(),/persistSession:false/);
 assert.doesNotMatch(stageLabHtml,/CBLiveChat|CBCounts|registro|recuperaci/i);assert.doesNotMatch(stageLabJs,/signUp|resetPassword|localStorage|console\./);assert.doesNotThrow(()=>new Function(stageLabJs));
});

test('stage profile/revoke rate limits run before Auth upstream; per-IP and global caps',async()=>{
 const f=fixture();
 for(let i=0;i<60;i++)assert.equal((await f.req('profile',{method:'GET',token:jwt(C),ip:'192.0.2.1'})).status,403);
 assert.equal((await f.req('profile',{method:'GET',token:jwt(C),ip:'192.0.2.1'})).status,429);assert.equal(f.calls.length,60);
 for(let i=0;i<59;i++)assert.equal((await f.req('profile',{method:'GET',token:jwt(C),ip:'192.0.2.2'})).status,403);
 assert.equal((await f.req('profile',{method:'GET',token:jwt(C),ip:'192.0.2.3'})).status,429);assert.equal(f.calls.length,119);
 const g=fixture();for(let i=0;i<20;i++)assert.equal((await g.req('device/revoke',{token:jwt(C),origin:ORIGIN,ip:'192.0.2.1'})).status,403);
 assert.equal((await g.req('device/revoke',{token:jwt(C),origin:ORIGIN,ip:'192.0.2.1'})).status,429);assert.equal(g.calls.length,20);
});
