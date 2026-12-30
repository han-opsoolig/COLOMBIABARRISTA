import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './aggregate-worker.mjs';
const ROOT='https://colombiabarrista.com.co';
test('combined routes preserve ordinary web assets and existing contact page',async()=>{
 const calls=[];
 const env={ASSETS:{fetch:r=>{calls.push(new URL(r.url).pathname);return new Response('unchanged');}}};
 for(const path of ['/','/pedir-contacto','/privacidad-contacto','/contacto.js']){
  const response=await worker.fetch(new Request(ROOT+path),env);
  assert.equal(response.status,200);assert.equal(await response.text(),'unchanged');
 }
 assert.deepEqual(calls,['/','/pedir-contacto','/privacidad-contacto','/contacto.js']);
});
test('game profile reserved API refuses default-off without static fallback or redirect',async()=>{
 let assetCalls=0;
 const env={ASSETS:{fetch:()=>{assetCalls++;return new Response('unexpected');}},CB_GAME_GATEWAY_ENABLED:'0',CB_GAME_DEVICE_ENABLED:'0'};
 const r=await worker.fetch(new Request(ROOT+'/api/v1/profile'),env);
 assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'gateway_disabled'});assert.equal(assetCalls,0);
 assert.equal((await worker.fetch(new Request(ROOT+'/api/v1/not-a-route'),env)).status,404);assert.equal(assetCalls,0);
});
test('DJ path, radio media and analytics continue to dispatch independently',async()=>{
 let assetCalls=0;
 const env={ASSETS:{fetch:()=>{assetCalls++;return new Response('site');}}};
 assert.equal((await worker.fetch(new Request(ROOT+'/api/dj/cloud'),env)).status,401);
 assert.equal((await worker.fetch(new Request(ROOT+'/_cb/count'),env)).status,405);
 assert.notEqual((await worker.fetch(new Request(ROOT+'/estadios-media/not-approved'),env)).status,200);
 assert.equal(assetCalls,0);
});
test('unified live and AutoDJ APIs are reserved, gates fail closed, and staging upload mode is independent',async()=>{
 const root='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
 const fake='Bearer '+Buffer.from('{"alg":"fixture"}').toString('base64url')+'.'+Buffer.from('{"iss":"https://gltchebgbopeppejhevi.supabase.co/auth/v1"}').toString('base64url')+'.'+'a'.repeat(40);
 let assetCalls=0;const env={ASSETS:{fetch:()=>{assetCalls++;return new Response('unexpected');}},CB_DJ_ENV:'staging',CB_DJ_LIVE_ENV:'preview',CB_DJ_PREVIEW_ORIGIN:root,CB_DJ_BRIDGE_URL:'https://fixture-bridge.invalid/cb-live-ingress/v1',CB_DJ_LIVE_ENABLED:'0',CB_DJ_AUTODJ_ENABLED:'0'};
 for(const route of ['/api/dj/live/status','/api/dj/autodj/playlist']){
  assert.equal((await worker.fetch(new Request(root+route),env)).status,401);
  assert.equal((await worker.fetch(new Request(root+route,{headers:{authorization:fake}}),env)).status,503);
 }
 assert.equal((await worker.fetch(new Request(root+'/api/dj/cloud'),env)).status,401);
 assert.equal(assetCalls,0);
});
test('greeting preview and production APIs reserve paths fail-closed before any asset or R2 access',async()=>{
 let assets=0;const env={ASSETS:{fetch:()=>{assets++;return new Response('unexpected');}},CB_DJ_GREETINGS_ENABLED:'0'};
 for(const p of ['/api/dj/greetings','/api/dj/greetings/slots','/api/device/greetings','/api/radio/greetings','/api/radio/greetings/fixture']){
  const r=await worker.fetch(new Request(ROOT+p),env);assert.equal(r.status,503);assert.deepEqual(await r.json(),{status:'unavailable'});
 }
 assert.equal(assets,0);
});
test('call routes remain gated and cannot fall through to assets',async()=>{
 let count=0;const env={ASSETS:{fetch:()=>{count++;return new Response('not allowed');}},CB_RADIO_CALL_ENABLED:'0',CB_RADIO_CALL_PROOF:'0',CB_DJ_LIVE_ENABLED:'0'};
 const r=await worker.fetch(new Request(ROOT+'/api/radio/call'),env);assert.equal(r.status,503);assert.equal((await r.json()).enabled,false);assert.equal(count,0);
});
