import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleMaxRuntime as h} from './max-runtime-worker.mjs';
import {ASSETS,PACK_BYTES,PACK_SHA256} from './max-runtime-manifest.mjs';
import {createHash} from 'node:crypto';
const p=process.env.CB_MAX_PACK_FILE;
assert.ok(p,'test requires private pack');const data=readFileSync(p);
const file='max-boot.mjs';let gets=0;
const bucket={get:async(k,o)=>{gets++;assert.equal(k,'private/max-runtime/runtime-release.bin');const sub=data.subarray(o.range.offset,o.range.offset+o.range.length);return {size:data.length,arrayBuffer:async()=>sub.buffer.slice(sub.byteOffset,sub.byteOffset+sub.byteLength)}}};
const env={CB_MAX_RUNTIME_ENABLED:'1',CB_MAX_TOUR_ENABLED:'1',CB_BALL_COLLECTION_ENABLED:'1',CB_STADIUM_MEDIA:bucket};
const req=(path=file,options={})=>new Request('https://colombiabarrista.com.co/max-caiman/'+path,options);
test('whole pack hash, byte count and contiguous offsets',()=>{assert.equal(data.length,PACK_BYTES);assert.equal(createHash('sha256').update(data).digest('hex'),PACK_SHA256);let end=0;for(const a of Object.values(ASSETS).sort((x,y)=>x.offset-y.offset)){assert.equal(a.offset,end);end+=a.bytes;}assert.equal(end,PACK_BYTES)});
test('all release asset bytes match',async()=>{for(const [path,a] of Object.entries(ASSETS)){const r=await h(req(path,{headers:{Authorization:'Bearer fixture.signed.token'}}),env,{authorize:async()=>200});assert.equal(r.status,200,path);assert.equal(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),a.sha256,path)}});
test('off, foreign origin and raw pack denied without reading storage',async()=>{const count=gets;assert.equal((await h(req(),{})).status,404);assert.equal((await h(new Request('https://preview.invalid/max-caiman/'+file),env)).status,404);assert.equal((await h(req('runtime-release.bin'),env)).status,404);assert.equal(gets,count)});
test('collection off',async()=>assert.equal((await h(req('collection/collection.mjs'),{...env,CB_BALL_COLLECTION_ENABLED:'0'})).status,404));
test('valid HEAD and partial ranges',async()=>{const head=await h(req(file,{method:'HEAD'}),env);assert.equal(head.status,200);assert.equal((await head.arrayBuffer()).byteLength,0);const r=await h(req(file,{headers:{range:'bytes=10-19'}}),env);assert.equal(r.status,206);assert.deepEqual(Buffer.from(await r.arrayBuffer()),data.subarray(ASSETS[file].offset+10,ASSETS[file].offset+20))});
test('invalid range and attempted traversal',async()=>{assert.equal((await h(req(file,{headers:{range:'bytes=999999999-'}}),env)).status,416);assert.equal((await h(req('private%2Ffacts.json'),env)).status,404)});
test('tampered object, missing bucket fail closed',async()=>{const broken={...env,CB_STADIUM_MEDIA:{get:async()=>({size:PACK_BYTES,arrayBuffer:async()=>new ArrayBuffer(ASSETS[file].bytes)})}};assert.equal((await h(req(),broken)).status,503);assert.equal((await h(req(),{...env,CB_STADIUM_MEDIA:null})).status,404)});

test('museum only cannot retrieve mascot, voice or tour',async()=>{const e={...env,CB_MAX_TOUR_ENABLED:'0'};for(const path of ['Max-Caiman-kick-ball-LAB.glb','max-boot.mjs','voice-manifest.mjs'])assert.equal((await h(req(path),e)).status,404);assert.equal((await h(req('collection/collection.mjs'),e)).status,200)})

test('guests cannot fetch 3D models or 360 sprite sheets; tour images public',async()=>{for(const path of ['balls/ball-1930.glb','collection/spin/1930.webp']){assert.equal((await h(req(path),env)).status,401);assert.equal((await h(req(path,{headers:{Authorization:'Bearer fixture.token.invalid'}}),env,{authorize:async()=>403})).status,403);}assert.equal((await h(req('tour-balls/1930.webp'),env)).status,200)})
