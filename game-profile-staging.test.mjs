import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGameProfile} from './game-profile-worker.mjs';
const ORIGIN='https://preview-fixture.example.workers.dev',REF='abcdefghijklmnopqrst',PROVIDER='https://'+REF+'.supabase.co',LIVE='https://cubrswxcnhvmltlnbmtg.supabase.co',APEX='https://colombiabarrista.com.co';
const base={CB_GAME_ENV:'staging',CB_GAME_STAGING_ORIGIN:ORIGIN,CB_GAME_STAGING_PROJECT_REF:REF,CB_GAME_SUPABASE_URL:PROVIDER,CB_GAME_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture_only',CB_GAME_GATEWAY_ENABLED:'0',CB_GAME_DEVICE_ENABLED:'0',CB_GAME_STAGING_ENABLED:'1',CB_GAME_DEVICE_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url'),CB_GAME_DEVICE:{}};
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
 const start=await handleGameProfile(new Request(ORIGIN+'/api/v1/device/start',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code_challenge:'a'.repeat(43),code_challenge_method:'S256'})}),env,{fetchFn,now});assert.equal(start.status,200);assert.equal((await start.json()).verification_uri,ORIGIN+'/#auth-section');
});
