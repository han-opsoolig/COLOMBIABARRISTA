'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('node:http'),fs=require('node:fs'),path=require('node:path');
const ROOT=__dirname;
test('existing single audio, preference and controls remain wired and first service',()=>{
 const html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
 for(const id of ['trib-audio','trib-play','trib-account-play','trib-account-status','account-radio-enabled','account-radio-status','account-radio-player','cb-member-radio-card'])
  assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
 assert.match(html,/id="account-radio-enabled"[^>]*> Activar la radio en mi cuenta/);
 assert.match(html,/id="cb-member-home"[\s\S]*?id="cb-member-radio-card"[\s\S]*?class="cb-member-hero"/);
 assert.match(html,/src="\.\/tribuna\.js[^"]*"[^>]*><\/script>[\s\S]*src="\.\/cb-member-radio\.js"/);
 assert.match(html,/id="trib-audio" preload="none"/);
 assert.doesNotMatch(fs.readFileSync(path.join(ROOT,'cb-member-radio.js'),'utf8'),/\bfetch\s*\(|new\s+Audio\s*\(|\.play\s*\(/);
});
const fixture=`<!doctype html><html data-cb-member-view="account"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/cb-member-radio.css"><style>.wide{height:900px}.cb-bottom-nav{position:fixed;bottom:0;height:56px;width:100%;background:#123;color:#fff} [hidden]{display:none!important}</style>
<body data-cb-theme="dark"><div id="sessionPanel"><section id="cb-member-home"><section id="cb-member-radio-card"><label><input id="account-radio-enabled" type="checkbox" checked> Activar la radio en mi cuenta</label><p id="account-radio-status"></p><div id="account-radio-player"><button id="trib-account-play" hidden>Escuchar en vivo</button><p id="trib-account-status" role="status"></p></div></section></section><section id="account-listener"></section></div>
<section id="member-tribuna"><section id="radio-al-aire"><p id="trib-mode">Radio</p><p id="trib-track"></p><p id="trib-artist" hidden></p><audio id="trib-audio" preload="none"></audio><button id="trib-play" hidden><span id="trib-icon"></span><span id="trib-button-label"></span></button><p id="trib-status"></p></section></section>
<section class="wide" id="other">Otra sección</section><nav class="cb-bottom-nav">Navegación</nav>
<script>window.RADIO_CONFIG={liveUrl:'https://radio.example.test/silence.wav',statusUrl:'https://radio.example.test/status'};</script><script src="/tribuna.js" defer></script><script src="/cb-member-radio.js" defer></script></body></html>`;
function wave(){
 const samples=8000*60, bytes=samples*2;
 const b=Buffer.alloc(44+bytes);
 b.write('RIFF',0);b.writeUInt32LE(36+bytes,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(bytes,40);
 return b;
}
test('Chromium: silent synthetic stream, real gesture, continuity, dock, pause/resume, volume and logout', {timeout:90000}, async()=>{
 const {chromium}=require('playwright');
 const server=createServer((req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'}).end(fixture);return;}
  if(!['/cb-member-radio.css','/cb-member-radio.js','/tribuna.js'].includes(pathname)){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':pathname.endsWith('.css')?'text/css':'text/javascript'}).end(fs.readFileSync(path.join(ROOT,pathname)));
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const silence=wave();let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CB_CHROMIUM||'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:360,height:800}});
  let mediaRequests=0,metaRequests=0;const unknown=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{
   const url=route.request().url();
   if(url.startsWith(origin))return route.continue();
   if(url==='https://radio.example.test/status'){metaRequests++;return route.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({is_online:true,live:{is_live:true,streamer_name:'DJ ficticio'},now_playing:{played_at:Math.floor(Date.now()/1000)-10,duration:180,playlist:'Programa ficticio',song:{title:'Tema ficticio',artist:'Artista ficticio'}}})});}
   if(url==='https://radio.example.test/silence.wav'){
    mediaRequests++;
    const range=/bytes=(\d+)-(\d*)/.exec(route.request().headers().range||'');
    if(range){const start=Number(range[1]),end=range[2]?Math.min(Number(range[2]),silence.length-1):silence.length-1;return route.fulfill({status:206,contentType:'audio/wav',headers:{'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${silence.length}`},body:silence.subarray(start,end+1)});}
    return route.fulfill({contentType:'audio/wav',headers:{'Accept-Ranges':'bytes'},body:silence});
   }
   unknown.push(url);return route.abort();
  });
  await page.goto(origin+'/#cb-member-home');
  const play=page.locator('#trib-account-play'),audio=page.locator('#trib-audio'),dock=page.locator('#cb-member-radio-dock');
  await play.waitFor();
  await page.waitForFunction(()=>document.querySelector('.cb-radio-program')?.textContent.includes('DJ ficticio'));
  assert.equal(await audio.getAttribute('src'),null);
  assert.equal(mediaRequests,0);
  await play.evaluate(b=>b.click()); // Programmatic input cannot begin playback.
  assert.equal(mediaRequests,0);
  assert.equal(await audio.getAttribute('src'),null);
  await page.evaluate(()=>{window.initialAudio=document.getElementById('trib-audio');});
  await play.click();
  await page.waitForFunction(()=>document.getElementById('trib-status').textContent==='Reproduciendo en vivo.');
  assert.ok(mediaRequests>0);
  await page.getByRole('button',{name:'Minimizar',exact:true}).click();
  await dock.waitFor();
  assert.equal(await dock.locator('#trib-account-play').count(),1);
  assert.equal(await audio.evaluate(e=>e===window.initialAudio&&!e.paused),true);
  await page.evaluate(()=>{document.documentElement.dataset.cbMemberView='public';location.hash='#other';});
  await dock.waitFor();
  assert.equal(await audio.evaluate(e=>e===window.initialAudio&&!e.paused),true);
  for(const width of [360,768,1440]){
   await page.setViewportSize({width,height:800});
   const rect=await dock.boundingBox();assert.ok(rect.width<=width&&rect.x>=0&&rect.x+rect.width<=width);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await play.click();assert.equal(await audio.getAttribute('src'),null);
  await play.click();await page.waitForFunction(()=>document.getElementById('trib-status').textContent==='Reproduciendo en vivo.');
  await page.locator('.cb-radio-volume-slider').evaluate(e=>{e.value='30';e.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await audio.evaluate(e=>e.volume),0.3);
  await page.getByRole('button',{name:'Cerrar reproductor y detener radio'}).click();
  await dock.waitFor({state:'hidden'});
  assert.equal(await audio.getAttribute('src'),null);
  assert.equal(await play.evaluate(e=>e.closest('#cb-member-radio-card')!==null),true);
  await page.evaluate(()=>{document.documentElement.dataset.cbMemberView='account';location.hash='#cb-member-home';});
  await play.click();await page.waitForFunction(()=>document.getElementById('trib-status').textContent==='Reproduciendo en vivo.');
  await page.locator('#account-radio-enabled').uncheck();
  assert.equal(await audio.getAttribute('src'),null);
  await page.locator('#account-radio-enabled').check();
  assert.equal(await audio.getAttribute('src'),null); // persisted preference is not auto-play permission
  await play.click();await page.waitForFunction(()=>document.getElementById('trib-status').textContent==='Reproduciendo en vivo.');
  await page.evaluate(()=>{document.getElementById('sessionPanel').hidden=true;document.getElementById('member-tribuna').hidden=true;});
  await page.waitForFunction(()=>!document.getElementById('trib-audio').hasAttribute('src'));
  await dock.waitFor({state:'hidden'});
  assert.equal(await page.locator('.cb-radio-track').innerText(),'');
  assert.deepEqual(unknown,[]);assert.deepEqual(errors,[]);
  assert.ok(metaRequests>0);
 }finally{if(browser)await browser.close();server.close();}
});
test('Chromium caller-only radio hold and numeric server call contract; two other local players continue', {timeout:90000},async()=>{
 const {chromium}=require('playwright');const markup=fixture.replace('</body>','<section id="call-fixture"><button id="cb-radio-call" type="button">Llamar</button><input id="cb-call-consent" type="checkbox"><button id="cb-call-end" type="button">Colgar</button><button id="cb-call-connect" type="button">Conectar micrófono</button><button id="cb-call-hear" type="button">Escuchar retorno</button><p id="cb-call-status"></p></section><script src="/cb-radio-call.js"></script></body>');
 const server=createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;if(p==='/')return res.writeHead(200,{'content-type':'text/html'}).end(markup);if(!['/cb-member-radio.css','/cb-member-radio.js','/tribuna.js','/cb-radio-call.js'].includes(p))return res.writeHead(404).end();res.writeHead(200,{'content-type':p.endsWith('.css')?'text/css':'text/javascript'}).end(fs.readFileSync(path.join(ROOT,p)));});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,silence=wave();const browser=await chromium.launch({executablePath:process.env.CB_CHROMIUM||'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});const errors=[],pages=[];
 try{for(const name of ['caller','observer','dj-simulation']){const p=await browser.newPage({viewport:{width:360,height:800}});p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',async r=>{const url=r.request().url();if(url.startsWith(origin))return r.continue();if(url==='https://radio.example.test/status')return r.fulfill({contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({is_online:true,live:{is_live:true,streamer_name:'fixture'},now_playing:{played_at:Math.floor(Date.now()/1000)-10,duration:180,song:{title:'Sintético'}}})});if(url==='https://radio.example.test/silence.wav')return r.fulfill({contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'},body:silence});return r.abort();});await p.goto(origin+'/#cb-member-home');await p.locator('#trib-account-play').click();await p.waitForFunction(()=>!document.getElementById('trib-audio').paused);pages.push(p);}
 const [caller,observer,dj]=pages;await caller.evaluate(()=>{window.fixtureState=null;window.fixtureCalls=[];const user='fixture-listener';const fetcher=async(path,o)=>{fixtureCalls.push([path,o.method]);if(path.endsWith('/request')){fixtureState={id:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',revision:1,status:'requested',role:'listener',expiresAt:Date.now()+30000};return Response.json({enabled:true,call:fixtureState},{status:201});}if(path.endsWith('/end')){if(JSON.parse(o.body).revision!==1)throw Error('numeric revision lost');fixtureState=null;}return Response.json({enabled:true,call:fixtureState});};window.callUI=CBRadioCall.mount(document.getElementById('call-fixture'),{role:'listener',userId:user,client:{auth:{getSession:async()=>({data:{session:{user:{id:user},access_token:'fixture'}}})}},fetcher});});
 await caller.locator('#cb-call-consent').check();await caller.locator('#cb-radio-call').click();await caller.waitForFunction(()=>document.getElementById('cb-call-status').textContent.includes('Solicitud enviada'));
 assert.equal(await caller.locator('#trib-audio').evaluate(e=>e.paused),false,'request does not pause player or open mic');
 await caller.evaluate(()=>{window.callerHold=CBRadioCallHold.hold();});assert.equal(await caller.locator('#trib-audio').evaluate(e=>e.paused),true);
 for(const p of [observer,dj])assert.equal(await p.locator('#trib-audio').evaluate(e=>e.paused),false);
 await caller.evaluate(()=>CBRadioCallHold.release(callerHold,{restore:true}));await caller.waitForFunction(()=>!document.getElementById('trib-audio').paused);
 await caller.locator('#cb-call-end').click();await caller.waitForFunction(()=>document.getElementById('cb-call-status').textContent.includes('terminada'));assert.equal(await caller.evaluate(()=>fixtureCalls.some(x=>x[0].endsWith('/end'))),true);for(const p of [observer,dj])assert.equal(await p.locator('#trib-audio').evaluate(e=>e.paused),false);
 assert.deepEqual(errors,[]);console.log('PASS 3 independent browser pages: caller radio hold/restoration only, request/end numeric protocol; no TURN or live transmission');
 }finally{await browser.close();server.close();}
});
