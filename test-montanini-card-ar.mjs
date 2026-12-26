import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {test} from 'node:test';
import {requestRearCamera,stopTracks,TARGET,TARGET_SHA,MODEL,MODEL_SHA} from './tarjetas/montanini-card-ar.mjs';
class FakeVideo extends EventTarget{
 constructor(){super();this.style={};this.videoWidth=1280;this.videoHeight=720;this.readyState=0;}
 setAttribute(){}
 set srcObject(v){this._src=v;if(v){this.readyState=1;this.dispatchEvent(new Event('loadedmetadata'));}}
 get srcObject(){return this._src;}
 async play(){}
}
function fixture(){const signal=new AbortController();let count=0;const track={readyState:'live',stop(){this.readyState='ended';count++;}};const stream={getTracks:()=>[track]};const doc={createElement:()=>new FakeVideo()},container={appendChild(){}};return {ctx:{abort:signal},engine:{},stream,doc,container,count:()=>count};}
test('rear camera is video only and a late-granted permission is stopped after cancellation',async()=>{
 const f=fixture();let resolve,calls=0;const media={getUserMedia(options){calls++;assert.equal(options.audio,false);assert.equal(options.video.facingMode.ideal,'environment');return new Promise(r=>resolve=r);}};
 const task=requestRearCamera(f.ctx,f.engine,f.container,{media,doc:f.doc});f.ctx.abort.abort();resolve(f.stream);await assert.rejects(task,{name:'AbortError'});assert.equal(calls,1);assert.equal(f.count(),1);assert.equal(f.engine.video.srcObject,undefined);
});
test('successful camera explicitly passes one stream, stops idempotently, and preserves video metadata',async()=>{
 const f=fixture();let calls=0;const media={getUserMedia:async()=>{calls++;return f.stream;}};
 const video=await requestRearCamera(f.ctx,f.engine,f.container,{media,doc:f.doc});assert.equal(calls,1);assert.equal(video.srcObject,f.stream);assert.equal(video.videoWidth,1280);stopTracks(f.ctx.stream);stopTracks(f.ctx.stream);assert.equal(f.count(),1);
});
test('assets exact, image tracking begins only by gesture, native & QR fallback remain',()=>{
 const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');assert.equal(hash('.'+TARGET),TARGET_SHA);assert.equal(hash('.'+MODEL),MODEL_SHA);
 const h=fs.readFileSync('tarjetas/montanini-ar.html','utf8'),j=fs.readFileSync('tarjetas/montanini-card-ar.mjs','utf8');
 assert.match(h,/id="card-ar-start"[^>]*>Escanear tarjeta con cámara/);
 assert.match(h,/id="card-ar-qr-fallback" href="\/tarjetas\/montanini-qr-anclado"/);
 assert.match(h,/connect-src 'self' blob:/);assert.match(h,/worker-src 'self' blob:/);
 const headers=fs.readFileSync('_headers','utf8');assert.equal((headers.match(/Permissions-Policy: camera=\(self\), microphone=\(\), geolocation=\(\)/g)||[]).length,3);
 assert.match(j,/start\.addEventListener\('click',async/);assert.match(j,/engine\.addAnchor\(0\)/);
 assert.match(j,/anchor\.onTargetFound=/);assert.match(j,/anchor\.onTargetLost=/);
 assert.match(j,/engine\._startVideo=async\(\)=>\{\}/);
 assert.match(j,/pagehide/);assert.match(j,/visibilitychange/);assert.match(j,/model\.visible=false/);
 assert.doesNotMatch(j,/https?:\/\//);
});

import {initialPlacement,adjustPlacement} from './tarjetas/montanini-card-gestures.mjs';
test('gesture transformations are finite, bounded and reset exactly',()=>{
 let p=initialPlacement();const orig={...p};
 p=adjustPlacement(p,'move',.2,-.3);assert.equal(p.x,.2);assert.equal(p.y,-.3);
 p=adjustPlacement(p,'rotate',Math.PI/2);assert.ok(Math.abs(p.angle-Math.PI/2)<1e-12);
 p=adjustPlacement(p,'zoom',2);assert.equal(p.scale,1.9);
 p=adjustPlacement(p,'move',10,-10);assert.equal(p.x,1.1);assert.equal(p.y,-1.1);
 p=adjustPlacement(p,'zoom',.001);assert.equal(p.scale,.4);
 assert.deepEqual(adjustPlacement(p,'move',Infinity,0),p);
 assert.deepEqual(adjustPlacement(p,'reset'),orig);
});
test('full card pose holds only last verified transform and can recalibrate; controls are explicit',()=>{
 const h=fs.readFileSync('tarjetas/montanini-ar.html','utf8'),j=fs.readFileSync('tarjetas/montanini-card-ar.mjs','utf8'),g=fs.readFileSync('tarjetas/montanini-card-gestures.mjs','utf8');
 for(const id of ['controls','move-mode','rotate-mode','left','right','smaller','larger','center','recalibrate'])assert.match(h,new RegExp('id="card-ar-'+id+'"'));
 assert.match(j,/pose\.matrix\.copy\(anchor\.group\.matrix\)/);assert.match(j,/if\(!active\(\)\|\|!anchor\.visible\)return/);
 assert.match(j,/última posición fija, sin seguimiento/);assert.match(j,/function recalibrate\(\)\{pose\.visible=false/);
 assert.match(g,/pointerdown/);assert.match(g,/pointercancel/);assert.match(g,/ray\.ray\.intersectPlane/);
 assert.match(g,/now\.dist\/previous\.dist/);assert.doesNotMatch(g,/getUserMedia|fetch\(/);
});

import {defaultManipulation,boundedManipulation,manipulate,dragPlane,projectMatrix} from './tarjetas/montanini-qr-pose.mjs';
test('QR fallback frozen controls alter only local transform and reset exactly',()=>{
 const pose=projectMatrix([[170,250],[310,250],[310,390],[170,390]],480,800);assert.ok(pose);
 const base=new Float32Array(pose.matrix);assert.ok(manipulate(base,defaultManipulation()).every((v,i)=>Math.abs(v-base[i])<1e-7));
 const t=dragPlane(base,defaultManipulation(),30,-20,480,800);assert.ok(Math.abs(t.x)+Math.abs(t.z)>0);
 assert.notDeepEqual(manipulate(base,{...t,yaw:.3,scale:1.3}),base);
 assert.deepEqual(base,pose.matrix);
 assert.equal(boundedManipulation({x:10,z:-10,yaw:0,scale:999}).scale,2.5);
 assert.equal(boundedManipulation({x:10,z:-10,yaw:0,scale:999}).x,.8);
 const h=fs.readFileSync('tarjetas/montanini-qr-anclado.html','utf8'),j=fs.readFileSync('tarjetas/montanini-qr-anclado.mjs','utf8');
 assert.match(h,/Fijar vista para interactuar/);assert.match(j,/Vista fijada: no sigue la tarjeta ni el teléfono/);
 assert.match(j,/if\(!pose\)\{hide\(\)/);assert.match(j,/pointercancel/);
});
