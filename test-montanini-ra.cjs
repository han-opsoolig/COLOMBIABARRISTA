const assert=require('node:assert/strict'),fs=require('node:fs'),test=require('node:test'),vm=require('node:vm');
const html=fs.readFileSync('tarjetas/montanini.html','utf8');
const code=fs.readFileSync('tarjetas/montanini-ra.js','utf8');
test('ancla HTTPS estable e intent ARCore exacto con fallback codificado',()=>{
  const index=html.indexOf('id="ra"');
  assert(index>0);
  // El QR permanece funcional, pero el acceso directo ya no obliga a cargar una foto.
  assert.match(html,/<a[^>]+id="ra-directo"[^>]+href="#ra"/);
  assert.match(html,/<a[^>]+id="qr-directo-ra"[^>]+href="\/tarjetas\/montanini-ar"/);
  assert.match(html,/<a[^>]+id="visor-directo"[^>]+href="#visor"/);
  assert.match(html,/<a[^>]+id="qr-continue"[^>]+href="\/tarjetas\/montanini-ar"[^>]+hidden/);
  const intent=html.match(/id="ra-android-link" href="([^"]+)"/)[1].replaceAll('&amp;','&');
  const uri=new URL(intent);
  assert.equal(uri.origin,'null');
  assert.equal(uri.hostname,'arvr.google.com');
  assert.equal(uri.pathname,'/scene-viewer/1.0');
  assert.equal(uri.searchParams.get('mode'),'ar_only');
  assert.equal(uri.searchParams.get('file'),'https://colombiabarrista.com.co/tarjetas/montanini-ar-r02.glb');
  assert(uri.hash.includes(';package=com.google.ar.core;action=android.intent.action.VIEW;'));
  const fallback=uri.hash.match(/;S\.browser_fallback_url=([^;]+);end;/)[1];
  assert.equal(decodeURIComponent(fallback),'https://colombiabarrista.com.co/tarjetas/montanini?ra=no-disponible#ra');
  assert.match(html,/rel="ar"[^>]+href="\/tarjetas\/montanini-ar-r02\.usdz"/);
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
  id=run('Android 14; Pixel; wv) Version/4.0 Chrome/159','','#ra');assert(id('ra-android-recovery').open&&!id('ra-fallback').hidden);
  id=run('Android 14 Chrome/159','?ra=no-disponible','#ra');assert(!id('ra-fallback').hidden&&id('ra-android-recovery').open&&id('ra-titulo').focused);
  id=run('Android 14 Chrome/159','?ra=otro','#ra');assert(id('ra-fallback').hidden);
  id=run('iPhone Safari','','#ra');assert(id('ra-android').hidden&&id('ra-fallback').hidden);assert.match(id('ra-platform').textContent,/Safari/);
  id=run('iPhone ChatGPT','','#ra');assert(id('ra-android').hidden&&!id('ra-fallback').hidden);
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

test('same-card R02 WebXR is lazy, gesture-triggered and the original 3D viewer remains',()=>{
 const pilot=fs.readFileSync('tarjetas/montanini-ar.html','utf8');
 const pilotCode=fs.readFileSync('tarjetas/montanini-ar-piloto.js','utf8');
 assert.match(html,/id="ra-r02-start"[^>]+aria-controls="visor"/);
 assert.match(html,/id="ra-r02-view" hidden/);
 assert.match(html,/id="mont-canvas"[^>]+hidden/);
 assert.match(code,/r02Btn\?\.addEventListener\('click',\(\)=>/);
 assert.match(code,/xrBtn\?\.addEventListener\('click',async/);
 assert.match(code,/r02View.src='\/tarjetas\/montanini-ar-r02.glb'/);
 assert.match(code,/'ar-modes':'webxr'/);
 assert.match(code,/ar-status/);
 assert.doesNotMatch(code,/getUserMedia|requestSession|activateAR\(/);
 assert.match(pilot,/montanini-ar-r02\.glb/);
 assert.match(pilot,/rel="ar" href="\.\/montanini-ar-r02\.usdz"/);
 assert.doesNotMatch(pilotCode,/replaceAll\(encodeURIComponent\(base\)/);
});

test('QR landing chooses native camera option, supports embedded fallback, and never auto-launches',()=>{
 const pilot=fs.readFileSync('tarjetas/montanini-ar.html','utf8');
 const script=fs.readFileSync('tarjetas/montanini-ar-piloto.js','utf8');
 const intent=new URL(pilot.match(/id="android" href="([^"]+)"/)[1].replaceAll('&amp;','&'));
 assert.equal(intent.searchParams.get('file'),'https://colombiabarrista.com.co/tarjetas/montanini-ar-r02.glb');
 assert.equal(intent.searchParams.get('mode'),'ar_only');
 assert.match(pilot,/id="android"[^>]+>Abrir cámara · Android<\/a>/);
 const runPilot=(ua,ar,search='',platform)=>{const map=new Map();const get=id=>{if(!map.has(id))map.set(id,{hidden:true,relList:{supports:()=>ar},addEventListener(){}});return map.get(id);};vm.runInNewContext(script,{navigator:{userAgent:ua,userAgentData:platform?{platform}:undefined},location:{search},URLSearchParams,document:{getElementById:get,addEventListener(){}}});return get;};
 let id=runPilot('Chrome',false,'','Android');assert(!id('android').hidden&&id('apple').hidden&&id('fallback').hidden);
 id=runPilot('Android 14; Pixel; wv) Chrome',false);assert(!id('android').hidden&&!id('fallback').hidden);
 id=runPilot('iPhone Safari',true);assert(id('android').hidden&&!id('apple').hidden&&id('fallback').hidden);
 id=runPilot('iPhone ChatGPT',false);assert(id('apple').hidden&&!id('fallback').hidden);
 id=runPilot('Android Chrome',false,'?ra=no-disponible');assert(!id('fallback').hidden);
 id=runPilot('Desktop Linux',false);assert(id('android').hidden&&id('apple').hidden&&id('fallback').hidden);
});

test('same R02 on card and QR, optional WebXR only on compatible device',()=>{
 const pilot=fs.readFileSync('tarjetas/montanini-ar-piloto.js','utf8');
 const main=fs.readFileSync('tarjetas/montanini-ar.html','utf8');
 const visor=fs.readFileSync('montanini-visor.js','utf8');
 assert.match(html,/id="mont-canvas" data-mont-model="r02"/);
 assert.match(html,/montanini-ar-r02\.jpg/);
 assert.match(visor,/useR02\?await import\('\.\/montanini-r02-viewer\.mjs\?v=1'\):await import\('\.\/montanini-webgl\.js/);
 assert.match(html,/id="ra-xr-start"[^>]+hidden/);
 assert.match(main,/id="xr-preview"[^>]+hidden/);
 assert.match(pilot,/mount\(\$\('r02-canvas'\)/);
 assert.match(code,/isSessionSupported\('immersive-ar'\)/);
 assert.match(pilot,/isSessionSupported\('immersive-ar'\)/);
 assert.doesNotMatch(code+pilot,/getUserMedia|requestSession|activateAR\(/);
 assert.match(pilot,/threeD\.draw\(\)!==true/);
});

test('full screen status is above orbit controls, visible and avoids duplicate live announcements',()=>{
 const h=fs.readFileSync('tarjetas/montanini-ar.html','utf8'),s=fs.readFileSync('tarjetas/montanini-ar-piloto.js','utf8'),c=fs.readFileSync('tarjetas/montanini-ar-piloto.css','utf8'),card=fs.readFileSync('tarjetas/montanini-edicion-neon.css','utf8');
 assert.match(h,/id="viewer-status" aria-hidden="true" hidden/);
 assert.match(s,/notice\.hidden=\$\('viewer'\)\.hidden\|\|!text/);
 assert.match(c,/body\.full #viewer-status\{top:/);
 assert.match(card,/\.coleccion \.coleccion-visor \.cb-stadium-dialog \.mont-status\{\s*inset:max\(3\.4rem/);
});
