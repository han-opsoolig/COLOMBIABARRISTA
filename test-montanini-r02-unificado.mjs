import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {test} from 'node:test';
import {decodeR02,mount,R02_PATH,R02_SHA} from './montanini-r02-viewer.mjs';
const b=fs.readFileSync('tarjetas/montanini-ar-r02.glb');
const bytes=b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
test('R02 exact immutable public model has validated real triangles, four embedded textures, and UVs',()=>{
 assert.equal(crypto.createHash('sha256').update(b).digest('hex'),R02_SHA);
 assert.equal(crypto.createHash('sha256').update(fs.readFileSync('tarjetas/montanini-ar-r02.usdz')).digest('hex'),'d1802a916bfc3b7c74ec6779a9132f2c519583a450da5def6410f6e39ee16b9c');
 assert.equal(R02_PATH,'/tarjetas/montanini-ar-r02.glb');
 const model=decodeR02(bytes);
 assert.equal(model.triangles,70826);assert.equal(model.parts.length,51);assert.equal(model.images.length,4);
 assert(model.parts.every(p=>p.uv.length*3===p.pos.length*2));
 assert(model.parts.some(p=>p.mat.image>=0));
 assert.throws(()=>decodeR02(bytes.slice(0,100)));
 const bad=bytes.slice(0);new Uint8Array(bad)[0]=0;assert.throws(()=>decodeR02(bad));
});
test('no-WebGL renderer creates actual triangle frames and orbit/zoom with bounded pixel canvas',async()=>{
 const old={fetch:globalThis.fetch,document:globalThis.document,createImageBitmap:globalThis.createImageBitmap,ResizeObserver:globalThis.ResizeObserver,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame,devicePixelRatio:globalThis.devicePixelRatio};
 let callback,rendered,fetches=0;const ctx={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData:f=>{rendered=crypto.createHash('sha256').update(f.data).digest('hex');}};
 const canvas={hidden:false,clientWidth:360,clientHeight:270,width:0,height:0,getContext:t=>t==='2d'?ctx:null,addEventListener(){},removeEventListener(){}};
 Object.assign(globalThis,{fetch:async(path)=>{assert.equal(path,R02_PATH);fetches++;return new Response(b);},createImageBitmap:async()=>({width:1024,height:1024,close(){}}),document:{createElement:()=>({width:0,height:0,getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8ClampedArray(512*512*4).fill(150)})})})},ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame:fn=>{callback=fn;return 1;},cancelAnimationFrame:()=>{},devicePixelRatio:1});
 try{const viewer=await mount(canvas,()=>{throw Error('unexpected fallback');});assert.equal(viewer.mode,'canvas2d');assert.equal(viewer.draw(),true);const original=rendered;viewer.adjust('right');callback();assert.notEqual(rendered,original);const rotated=rendered;viewer.adjust('in');callback();assert.notEqual(rendered,rotated);
 for(const w of [768,1440]){canvas.clientWidth=w;canvas.clientHeight=w*.6;assert.equal(viewer.draw(),true);assert(canvas.width<=640&&canvas.height<=640);}
 assert.equal(fetches,1);viewer.dispose();
 }finally{Object.assign(globalThis,old);}
});
