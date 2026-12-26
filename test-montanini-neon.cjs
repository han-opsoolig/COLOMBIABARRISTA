'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
const html=fs.readFileSync('tarjetas/montanini.html','utf8');
const css=fs.readFileSync('tarjetas/montanini-edicion-neon.css','utf8');
const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
test('new art uses exact logo asset on both faces and keeps all functional layers',()=>{
 assert.match(html,/montanini-edicion-neon\.css\?v=3/);
 assert.equal((html.match(/colombia-barrista-escudo\.webp/g)||[]).length,2);
 for(const file of ['montanini-neon-frente.svg','montanini-neon-reverso.svg']){
  assert.ok(html.includes('/tarjetas/'+file));const art=fs.readFileSync('tarjetas/'+file,'utf8');
  assert.match(art,/viewBox="0 0 830 1080"/); assert.doesNotMatch(art,/<script|onload=|(?:href|src)="https?:\/\//i);
 }
 for(const id of ['coleccion-giro','coleccion-acciones','coleccion-abrir-visor','tarjeta-datos','tarjeta-dron','qr-portal','codigo-ra','qr-file','qr-continue','mont-canvas','ra-android-link'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
 assert.match(html,/aria-controls="tarjeta-datos tarjeta-dron"/);
 assert.match(html,/href="\/tarjetas\/montanini-vertical-a4\.pdf" download/);
 assert.match(css,/prefers-reduced-motion:reduce/); assert.match(css,/focus-visible/);
});
test('QR assets and approved native media are byte-identical; updated print PDF is pinned',()=>{
 const pinned={
  'tarjetas/montanini-edicion-qr-waze.svg':'b240160723114303190ea1a67422cf7957140dd3307a351cce26cc4a51aedc76',
  'tarjetas/montanini-edicion-qr-mapas.svg':'9d54671b5dc32cdeaf9a54c26e7ca669b81fe2f434df51616a186fcdacee4e10',
  'tarjetas/montanini-edicion-qr-ra.svg':'12e9c08826fe96b92187b8efb2383b0dc542a0515a488991e249f4d69c6c1234',
  'tarjetas/montanini-mesa.glb':'22b0e92863fb86325b76e6d5353d2d9dd9eb51125b859b918f8b940db0c85209',
  'tarjetas/montanini-ar-r02.glb':'e3054a6ff4b7cbb804dc843439a75c3c33c97f56a851fecc46fa4621e2473781',
  'montanini-r01.glb':'937ab760cac3b50018eb98d1edb594ab5098269e2df8dec4748a93a13598952d',
  'tarjetas/montanini-vertical-a4.pdf':'dce438efa1fc4adbfaa2fe6315fbc711b09416f7d5b5f238410fa7a4595d2510'
 };
 for(const [file,sha] of Object.entries(pinned))assert.equal(hash(file),sha,file);
});
