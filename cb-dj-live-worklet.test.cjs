const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync('dj-live-worklet.js','utf8');
function setup(sampleRate=48000){
 let Processor;const posts=[];
 const context={sampleRate,AudioWorkletProcessor:class{constructor(){this.port={postMessage:(msg)=>posts.push(msg),onmessage:null};}},registerProcessor:(name,c)=>{assert.equal(name,'cb-master-pcm');Processor=c;},ArrayBuffer,DataView,Float32Array,Math,Number};
 vm.runInNewContext(code,context);const x=new Processor();
 function block(l,r){const left=new Float32Array(128).fill(l),right=new Float32Array(128).fill(r),out=[new Float32Array(128).fill(1),new Float32Array(128).fill(1)];x.process([[left,right]],[out]);assert(out.every(c=>c.every(v=>v===0)));}function post(v){x.port.onmessage({data:v});}return {posts,block,post,x};
}
test('48 kHz stereo PCM exact size, separate L/R and zero local output',()=>{const q=setup();q.post('start');for(let i=0;i<375;i++)q.block(.5,-.5);assert.equal(q.posts.length,1);const b=q.posts[0].pcm;assert.equal(b.byteLength,192000);const v=new DataView(b);assert.equal(v.getInt16(0,true),16384);assert.equal(v.getInt16(2,true),-16384);assert.equal(v.getInt16(191996,true),16384);assert.equal(v.getInt16(191998,true),-16384);});
test('no ACK: fail closed; after ACK next chunk possible',()=>{const q=setup();q.post('start');for(let i=0;i<375;i++)q.block(0,0);q.post('ack');for(let i=0;i<375;i++)q.block(1,-1);assert.equal(q.posts.length,2);for(let i=0;i<375;i++)q.block(0,0);assert.equal(q.posts.at(-1).error,'backpressure');assert.equal(q.x.active,false);});
test('unsupported sample rate remains stopped',()=>{const q=setup(44100);q.post('start');for(let i=0;i<375;i++)q.block(1,1);assert.equal(q.posts.length,0);});
test('stop avoids additional frame posting',()=>{const q=setup();q.post('start');for(let i=0;i<200;i++)q.block(1,1);q.post('stop');for(let i=0;i<375;i++)q.block(1,1);assert.equal(q.posts.length,0);});
