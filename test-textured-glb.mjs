import assert from 'node:assert/strict';
import test from 'node:test';
import {maxBytes,validateTexturedGLB,loadTexturedGLB} from './tarjetas/textured-glb.mjs';
function fixture(alter=()=>{},size=256){
  const model={asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{TEXCOORD_0:0}}]}],
    buffers:[{byteLength:36}],bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],accessors:[{bufferView:0,count:3}],
    images:[{bufferView:0,mimeType:'image/png'}],textures:[{source:0}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}}}]};
  alter(model);
  const json=JSON.stringify(model);
  const gltf=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const png=Buffer.alloc(36);
  png.writeUInt32BE(0x89504e47,0);png.writeUInt32BE(0x0d0a1a0a,4);
  png.writeUInt32BE(0x49484452,12);png.writeUInt32BE(size,16);png.writeUInt32BE(size,20);
  const header=Buffer.alloc(20),bin=Buffer.alloc(8);
  header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(28+gltf.length+png.length,8);
  header.writeUInt32LE(gltf.length,12);header.writeUInt32LE(0x4e4f534a,16);
  bin.writeUInt32LE(png.length,0);bin.writeUInt32LE(0x004e4942,4);
  return Uint8Array.from(Buffer.concat([header,gltf,bin,png])).buffer;
}
test('limits embebidos, extensiones y dimensiones',()=>{
  assert.doesNotThrow(()=>validateTexturedGLB(fixture()));
  assert.throws(()=>validateTexturedGLB(fixture(g=>g.images[0].uri='./otra.png')));
  assert.throws(()=>validateTexturedGLB(fixture(g=>g.extensionsRequired=['KHR_draco_mesh_compression'])));
  assert.throws(()=>validateTexturedGLB(fixture(g=>g.images[0].mimeType='image/svg+xml')));
  assert.throws(()=>validateTexturedGLB(fixture(g=>g.bufferViews[0].byteLength=999)));
  assert.throws(()=>validateTexturedGLB(fixture(()=>{},4096)));
  assert.throws(()=>validateTexturedGLB(fixture(g=>g.meshes[0].primitives[0].attributes={})));
  assert.throws(()=>validateTexturedGLB(new ArrayBuffer(maxBytes+1)));
});
test('no consulta URLs externas y acota respuestas sin tamaño',async()=>{
  const fetchOrig=globalThis.fetch;
  try{
    let hits=0,cancel=false;
    globalThis.fetch=async (url,opts)=>{
      hits++;
      assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
      return new Response(new ReadableStream({start(r){r.enqueue(new Uint8Array(maxBytes));r.enqueue(new Uint8Array(1));},cancel(){cancel=true;}}));
    };
    await assert.rejects(()=>loadTexturedGLB('https://example.test/model.glb'));assert.equal(hits,0);
    await assert.rejects(()=>loadTexturedGLB('/estadios-media/demo/r1/model.glb'));assert.equal(hits,1);assert(cancel);
  }finally{globalThis.fetch=fetchOrig;}
});
