const assert=require('node:assert/strict'),fs=require('node:fs'),test=require('node:test'),vm=require('node:vm');
const html=fs.readFileSync('tarjetas/montanini.html','utf8');
const code=fs.readFileSync('tarjetas/montanini-ra.js','utf8');
test('ancla HTTPS estable e intent ARCore exacto con fallback codificado',()=>{
  const index=html.indexOf('id="ra"');
  assert(index>0);
  // El QR abre la experiencia; la invitación no debe tener un acceso AR directo.
  assert.doesNotMatch(html,/<a[^>]+href="#ra"/);
  assert.match(html,/<a[^>]+id="qr-continue"[^>]+href="\/tarjetas\/montanini-ar"[^>]+hidden/);
  const intent=html.match(/id="ra-android-link" href="([^"]+)"/)[1].replaceAll('&amp;','&');
  const uri=new URL(intent);
  assert.equal(uri.origin,'null');
  assert.equal(uri.hostname,'arvr.google.com');
  assert.equal(uri.pathname,'/scene-viewer/1.0');
  assert.equal(uri.searchParams.get('mode'),'ar_only');
  assert.equal(uri.searchParams.get('file'),'https://colombiabarrista.com.co/tarjetas/montanini-mesa.glb');
  assert(uri.hash.includes(';package=com.google.ar.core;action=android.intent.action.VIEW;'));
  const fallback=uri.hash.match(/;S\.browser_fallback_url=([^;]+);end;/)[1];
  assert.equal(decodeURIComponent(fallback),'https://colombiabarrista.com.co/tarjetas/montanini?ra=no-disponible#ra');
  assert.match(html,/rel="ar"[^>]+href="\/tarjetas\/montanini-mesa\.usdz"/);
  assert.match(html,/href="#visor" id="ra-viewer-link"/);
});
test('detección solo para orientar; no se abre intent automáticamente',()=>{
  const run=(ua,search,hash)=>{
    const byId=new Map();
    const node={focus(){this.focused=true;},addEventListener(k,cb){this[k]=cb;},hidden:true};
    const id=k=>{if(!byId.has(k))byId.set(k,{...node});return byId.get(k);};
    vm.runInNewContext(code,{navigator:{userAgent:ua},location:{search,hash},URLSearchParams,requestAnimationFrame:f=>f(),document:{readyState:'complete',getElementById:id}});
    return id;
  };
  let id=run('Chrome/159 Linux','','#ra');assert(id('ra-android').hidden&&id('ra-fallback').hidden);
  id=run('Android 14 Chrome/159','','#ra');assert(!id('ra-android').hidden&&!id('ra-android-recovery').open);
  id=run('Android 14; Pixel; wv) Version/4.0 Chrome/159','','#ra');assert(id('ra-android-recovery').open);
  id=run('Android 14 Chrome/159','?ra=no-disponible','#ra');assert(!id('ra-fallback').hidden&&id('ra-android-recovery').open&&id('ra-titulo').focused);
  id=run('Android 14 Chrome/159','?ra=otro','#ra');assert(id('ra-fallback').hidden);
});

test('la tarjeta vertical preserva el enlace y el acceso al visor interno',()=>{
  assert.match(html,/rel="canonical" href="https:\/\/colombiabarrista\.com\.co\/tarjetas\/montanini"/);
  assert.match(html,/id="coleccion-abrir-visor" aria-label="Abrir maqueta 3D"/);
  const body=html.indexOf('id="coleccion-cuerpo"'), access=html.indexOf('Entrar a Colombia Barrista');
  assert(body>=0 && access>body);
  const css=fs.readFileSync('tarjetas/montanini-vertical.css','utf8');
  assert.match(css,/aspect-ratio:83\/108/);
  assert.match(css,/\.coleccion-visor \.cb-stadium-dialog \.mont-stage canvas\{touch-action:none/);
});
