import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {handleGameProfile,handleStageOnlyRequest} from './game-profile-stage-fixture.mjs';
import {handleGameProfile as pinnedHandle} from './game-profile-worker.mjs';
import {STAGE_POLICY} from './game-stage-policy.mjs';
const ORIGIN='https://preview-fixture.example.workers.dev',REF='abcdefghijklmnopqrst',PROVIDER='https://'+REF+'.supabase.co',LIVE='https://cubrswxcnhvmltlnbmtg.supabase.co',APEX='https://colombiabarrista.com.co';
const h=id=>createHash('sha256').update('cb-stage-uid-v1/'+id).digest('base64url');
const base={CB_GAME_STAGING_ALLOWED_UID_HASHES:h('11111111-1111-4111-8111-111111111111')+','+h('22222222-2222-4222-8222-222222222222'),CB_GAME_ENV:'staging',CB_GAME_STAGING_ORIGIN:ORIGIN,CB_GAME_STAGING_PROJECT_REF:REF,CB_GAME_SUPABASE_URL:PROVIDER,CB_GAME_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture_only',CB_GAME_GATEWAY_ENABLED:'0',CB_GAME_DEVICE_ENABLED:'0',CB_GAME_STAGING_ENABLED:'1',CB_GAME_DEVICE_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url'),CB_GAME_DEVICE:{}};
test('preview config exact dedicated origin and separate provider, no fallback production or browser privileged key',async()=>{
 const r=await handleGameProfile(new Request(ORIGIN+'/api/v1/device/config'),base);assert.equal(r.status,200);assert.deepEqual(await r.json(),{environment:'staging',origin:ORIGIN,supabase_url:PROVIDER,publishable_key:base.CB_GAME_SUPABASE_PUBLISHABLE_KEY});assert.match(r.headers.get('cache-control'),/no-store/);
 for(const e of [{...base,CB_GAME_SUPABASE_URL:LIVE},{...base,CB_GAME_STAGING_PROJECT_REF:'cubrswxcnhvmltlnbmtg',CB_GAME_SUPABASE_URL:LIVE},{...base,CB_GAME_SUPABASE_URL:'https://wrongproject.supabase.co'},{...base,CB_GAME_STAGING_ORIGIN:APEX},{...base,CB_GAME_STAGING_ORIGIN:'https://preview-fixture.example.workers.dev/path'},{...base,CB_GAME_STAGING_ORIGIN:'https://preview-fixture.example.workers.dev.evil.invalid'},{...base,CB_GAME_ENV:'production'},{...base,CB_GAME_SUPABASE_PUBLISHABLE_KEY:'sb_secret_fake'}])assert.notEqual((await handleGameProfile(new Request(ORIGIN+'/api/v1/device/config'),e)).status,200);
 assert.equal((await handleGameProfile(new Request(ORIGIN+'/api/v1/device/config',{headers:{origin:'https://bad.invalid'}}),base)).status,403);
 assert.equal((await handleGameProfile(new Request(ORIGIN+'/api/v1/device/config'),{...base,CB_GAME_STAGING_ENABLED:'0'})).status,503);
 assert.equal((await handleGameProfile(new Request('https://other-fixture.example.workers.dev/api/v1/device/config'),base)).status,404);
});
test('isolated provider only; mock profile route never receives production URL; native start exposes exact preview URI',async()=>{
 const id='11111111-1111-4111-8111-111111111111';const now=Date.now();const jwt='a.'+Buffer.from(JSON.stringify({sub:id,exp:Math.floor(now/1000)+60})).toString('base64url')+'.x';const calls=[];
 const fetchFn=async(u,o)=>{calls.push(u);assert(u.startsWith(PROVIDER+'/'));assert.equal(o.redirect,'manual');return Response.json(u.endsWith('/auth/v1/user')?{id,email_confirmed_at:'yes',is_anonymous:false}:{player_id:id,account:{ok:true,version:0,wallet:{earned:1,bought:0,purchase_debt:0,balance:1,pending_grams:0},bags:[],items:[],progress:{},totals:{},inventory:[]}});};
 const env={...base,CB_GAME_DEVICE:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({})})}};
 const r=await handleGameProfile(new Request(ORIGIN+'/api/v1/profile',{headers:{Authorization:'Bearer '+jwt}}),env,{fetchFn,now});assert.equal(r.status,200);assert.equal(calls.length,2);
 assert.equal((await handleGameProfile(new Request(APEX+'/api/v1/profile',{headers:{Authorization:'Bearer '+jwt}}),env,{fetchFn,now})).status,404);assert.equal(calls.length,2);
 const start=await handleGameProfile(new Request(ORIGIN+'/api/v1/device/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code_challenge:'a'.repeat(43),code_challenge_method:'S256'})}),env,{fetchFn,now});assert.equal(start.status,200);assert.equal((await start.json()).verification_uri,ORIGIN+'/api/v1/device/lab');
});

test('actual pinned stage policy rejects arbitrary refs, origins, allowlists and production target',async()=>{
 const p=STAGE_POLICY;
 const env={...base,CB_GAME_STAGING_ORIGIN:p.origin,CB_GAME_STAGING_PROJECT_REF:p.ref,CB_GAME_SUPABASE_URL:p.provider,CB_GAME_STAGING_ALLOWED_UID_HASHES:p.allowed.join(',')};
 const r=await pinnedHandle(new Request(p.origin+'/api/v1/device/config'),env);assert.equal(r.status,200);
 for(const e of [{...env,CB_GAME_STAGING_ORIGIN:ORIGIN},{...env,CB_GAME_STAGING_PROJECT_REF:REF,CB_GAME_SUPABASE_URL:PROVIDER},{...env,CB_GAME_STAGING_ALLOWED_UID_HASHES:base.CB_GAME_STAGING_ALLOWED_UID_HASHES},{...env,CB_GAME_GATEWAY_ENABLED:'1'}]){
  assert.notEqual((await pinnedHandle(new Request(p.origin+'/api/v1/device/config'),e)).status,200);
 }
 assert.notEqual((await pinnedHandle(new Request(ORIGIN+'/api/v1/device/config'),base)).status,200);
});
test('stage-only worker denies every unrelated public/prod route before static asset or backend access',async()=>{
 let assets=0;const env={...base,ASSETS:{fetch:async()=>{assets++;return new Response('SDK fixture',{headers:{'content-type':'application/javascript'}});}}};
 for(const path of ['/','/index.html','/script.js','/radio','/api/dj/cloud','/estadios-media','/_cb/count','/pedir-contacto','/game-stage-policy.mjs','/supabase-js-2.120.1.js?a=1']){
  const r=await handleStageOnlyRequest(new Request(ORIGIN+path),env);assert.equal(r.status,404,path);
 }
 assert.equal(assets,0);
 let r=await handleStageOnlyRequest(new Request(ORIGIN+'/supabase-js-2.120.1.js'),env);assert.equal(r.status,200);assert.equal(assets,1);
 r=await handleStageOnlyRequest(new Request(ORIGIN+'/supabase-js-2.120.1.js',{method:'POST'}),env);assert.equal(r.status,404);assert.equal(assets,1);
 r=await handleStageOnlyRequest(new Request(ORIGIN+'/api/v1/device/lab'),env);assert.equal(r.status,200);assert.match(await r.text(),/CUENTAS FICTICIAS/);
});
