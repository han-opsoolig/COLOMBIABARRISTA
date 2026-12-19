'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {test}=require('node:test');
const page=readFileSync('tarjetas/montanini.html','utf8');
const origin='https://colombiabarrista.com.co';
const publicRoute='/tarjetas/montanini';
test('public guest page keeps join action optional and links to verified coordinates',()=>{
 assert.ok(page.includes('sin iniciar sesión'));
 assert.match(page,/rel="canonical" href="https:\/\/colombiabarrista\.com\.co\/tarjetas\/montanini"/);
 assert.ok(page.includes('href="/#auth-section"'));
 assert.ok(page.includes('waze.com/ul?ll=7.13665,-73.1167'));
 assert.ok(page.includes('google.com/maps/search/?api=1&amp;query=7.13665,-73.1167'));
 assert.doesNotMatch(page,/chatgpt\.site|supabase|api.?key|cb-count\.js/i);
 assert.ok(page.includes('/tarjetas/montanini-ficha.png'));
});
test('viewer reuses the same on-demand model, fallback and accessible controls',()=>{
 const game=readFileSync('juego-de-barrismo.html','utf8');
 const viewer=readFileSync('montanini-visor.js','utf8');
 const engine=readFileSync('montanini-webgl.js','utf8');
 const frag=s=>s.slice(s.indexOf('<figure class="mont-figure">'),s.indexOf('<p class="mont-status"'));
 assert.equal(frag(page),frag(game));
 assert.match(page,/type="module" src="\/montanini-visor\.js\?v=r01-2"/);
 assert.match(viewer,/await mount\(canvas/);
 assert.match(engine,/softwareRenderer\(ctx,parts\)/);
});
test('Android requires a user click then opens supported AR with a 3D fallback',()=>{
 const match=page.match(/href="(intent:\/\/[^"]+)"/);
 const raw=match[1].replaceAll('&amp;','&');
 const u=new URL(raw);
 assert.equal(u.hostname,'arvr.google.com');
 assert.equal(u.searchParams.get('file'),origin+'/tarjetas/montanini-mesa.glb');
 assert.equal(u.searchParams.get('mode'),'ar_preferred');
 assert.ok(u.hash.includes(';scheme=https;'));
 assert.ok(u.hash.includes(';package=com.google.android.googlequicksearchbox;'));
 assert.ok(u.hash.includes('S.browser_fallback_url='+encodeURIComponent(origin+publicRoute+'#visor')));
 assert.match(page,/En escritorio o si tu dispositivo no incluye RA, usa el visor 3D/);
});
function parseGLB(path){
 const bytes=readFileSync(path);
 const length=bytes.readUInt32LE(12);
 assert.equal(bytes.toString('ascii',0,4),'glTF');
 assert.equal(bytes.readUInt32LE(4),2);
 assert.equal(bytes.readUInt32LE(8),bytes.length);
 return {bytes,body:28+length,manifest:JSON.parse(bytes.toString('utf8',20,20+length))};
}
test('native model is tabletop size, with all original triangles and materials',()=>{
 const {manifest:a}=parseGLB('montanini-r01.glb');
 const {bytes,body,manifest:b}=parseGLB('tarjetas/montanini-mesa.glb');
 assert.ok(bytes.length<500000);
 assert.deepEqual(a.materials,b.materials);
 assert.deepEqual(a.nodes,b.nodes);
 let triangles=0;
 for(let i=0;i<b.meshes.length;i++) for(let k=0;k<b.meshes[i].primitives.length;k++){
  const p=b.meshes[i].primitives[k], q=a.meshes[i].primitives[k];
  assert.equal(p.material,q.material);
  const n=b.accessors[p.indices], pos=b.accessors[p.attributes.POSITION];
  assert.equal(n.count,a.accessors[q.indices].count);
  const source=a.accessors[q.attributes.POSITION];
  assert.equal(pos.count,source.count);
  assert.deepEqual(pos.min,source.min.map(v=>v*.006)); assert.deepEqual(pos.max,source.max.map(v=>v*.006));
  const v=b.bufferViews[n.bufferView], offset=body+v.byteOffset;
  for(let x=0;x<n.count;x++)assert.ok(bytes.readUInt16LE(offset+x*2)<pos.count);
  triangles+=n.count/3;
 }
 assert.equal(triangles,11868);
});


test('Quick Look is a native rel=ar thumbnail, only shown when supported',()=>{
 const script=readFileSync('tarjetas/montanini-quicklook.js','utf8');
 assert.match(page,/<div data-montanini-quicklook hidden>/);
 assert.match(page,/<a rel="ar"[^>]+href="\/tarjetas\/montanini-mesa\.usdz"[^>]*>\s*<img [^>]*>\s*<\/a>/);
 const vm=require('node:vm');
 for(const supported of [true,false]){
   const root={hidden:true,querySelector:()=>({relList:{supports:(format)=>format==='ar'&&supported}})};
   vm.runInNewContext(script,{document:{querySelector:()=>root}});
   assert.equal(root.hidden,!supported);
 }
 assert.equal(readFileSync('tarjetas/montanini-mesa.usdz').subarray(0,4).toString('hex'),'504b0304');
});
