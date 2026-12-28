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
