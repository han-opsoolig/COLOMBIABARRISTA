'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function element(data={}){return {dataset:data,attrs:new Map(),handlers:{},hidden:false,focused:false,setAttribute(k,v){this.attrs.set(k,v)},getAttribute(k){return this.attrs.get(k)},removeAttribute(k){this.attrs.delete(k)},addEventListener(k,f){this.handlers[k]=f},click(){this.handlers.click?.({})},focus(){this.focused=true}}}
function load(saved){const theme=element(),menu=element(),nav=element(),header=element(),root=element(),body=element(),a=element(),slides=[0,1,2].map(n=>element({slide:n})),dots=[0,1,2].map(n=>element({cbSlideDot:String(n)})),steps=[element({cbSlideStep:'-1'}),element({cbSlideStep:'1'})];menu.setAttribute('aria-expanded','false');header.querySelector=s=>({'.cb-theme-toggle':theme,'.cb-nav-toggle':menu,'#cb-public-nav':nav}[s]);nav.querySelectorAll=()=>[a];root.querySelectorAll=s=>({'[data-slide]':slides,'[data-cb-slide-dot]':dots,'[data-cb-slide-step]':steps}[s]);const storage=new Map(saved?[['cb-public-theme-v1',saved]]:[]);vm.runInNewContext(fs.readFileSync('cb-portada-nacional.js','utf8'),{document:{body,querySelector:s=>s==='#public-header'?header:root},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}});return {theme,menu,nav,header,root,body,a,slides,dots,steps,storage}}
test('tema oscuro por defecto, persistencia y estado accesible',()=>{let x=load();assert.equal(x.body.dataset.cbTheme,'dark');x.theme.click();assert.equal(x.body.dataset.cbTheme,'light');assert.equal(x.theme.getAttribute('aria-pressed'),'false');assert.equal(x.storage.get('cb-public-theme-v1'),'light');x=load('light');assert.equal(x.body.dataset.cbTheme,'light');x.theme.click();assert.equal(x.body.dataset.cbTheme,'dark');assert.equal(load('dark').body.dataset.cbTheme,'dark')});
test('menú móvil abre, Escape devuelve foco y enlaces lo cierran',()=>{const x=load();x.menu.click();assert.equal(x.nav.dataset.expanded,'true');x.header.handlers.keydown({key:'Escape'});assert.equal(x.nav.dataset.expanded,'false');assert.equal(x.menu.focused,true);x.menu.click();x.a.click();assert.equal(x.menu.getAttribute('aria-expanded'),'false')});
test('carrusel avanza/retrocede, selección directa y sin rotación automática',()=>{const x=load();assert.deepEqual(x.slides.map(y=>y.hidden),[false,true,true]);x.steps[0].click();assert.deepEqual(x.slides.map(y=>y.hidden),[true,true,false]);x.steps[1].click();assert.deepEqual(x.slides.map(y=>y.hidden),[false,true,true]);x.dots[1].click();assert.deepEqual(x.slides.map(y=>y.hidden),[true,false,true]);assert.equal(x.dots[1].getAttribute('aria-current'),'true');assert.equal(x.dots[0].getAttribute('aria-current'),undefined)});
test('deslizamiento horizontal táctil, vertical libre, teclado y cancelación de tap accidental',()=>{
 const x=load(),target={closest:()=>null};
 const event=(x,y)=>({isPrimary:true,pointerType:'touch',pointerId:1,clientX:x,clientY:y,target});
 x.root.handlers.pointerdown(event(210,70));x.root.handlers.pointerup(event(80,75));
 assert.deepEqual(x.slides.map(y=>y.hidden),[true,false,true]);
 let prevented=false;x.root.handlers.click({target,preventDefault(){prevented=true},stopPropagation(){}});assert.equal(prevented,true);
 x.root.handlers.pointerdown(event(130,100));x.root.handlers.pointerup(event(120,220));assert.deepEqual(x.slides.map(y=>y.hidden),[true,false,true]);
 x.root.handlers.pointerdown(event(80,70));x.root.handlers.pointercancel();x.root.handlers.pointerup(event(210,75));assert.deepEqual(x.slides.map(y=>y.hidden),[true,false,true]);
 x.root.handlers.keydown({key:'ArrowRight',preventDefault(){}});assert.deepEqual(x.slides.map(y=>y.hidden),[true,true,false]);
 x.root.handlers.pointerdown(event(80,70));x.root.handlers.pointerup(event(210,75));assert.deepEqual(x.slides.map(y=>y.hidden),[true,false,true]);
});
test('portada y secciones exclusivas conservan enlaces profundos, regreso y acceso',()=>{
 const theme=element(),menu=element(),nav=element(),header=element(),root=element(),body=element(),intro=element(),detail=element(),auth=element(),home=element();
 const radio=element(),history=element(),heading=element(),inside=element();
 [radio,history].forEach(x=>{x.contains=n=>x===radio&&n===inside;x.querySelector=()=>heading;x.toggleAttribute=(k,v)=>v?x.setAttribute(k,''):x.removeAttribute(k)});
 const links=['#contenido-principal','#guia-radio','#lanzamiento','#auth-section'].map(h=>{const a=element();a.setAttribute('href',h);return a});
 header.querySelector=s=>({'.cb-theme-toggle':theme,'.cb-nav-toggle':menu,'#cb-public-nav':nav}[s]);nav.querySelectorAll=()=>[];
 const slides=[element(),element()],dots=[element(),element()];
 root.querySelectorAll=s=>({'[data-slide]':slides,'[data-cb-slide-dot]':dots,'[data-cb-slide-step]':[]}[s]);
 intro.querySelector=s=>s==='[data-cb-detail]'?detail:null;intro.querySelectorAll=()=>links;detail.querySelectorAll=()=>[radio,history];
 const ids={'guia-radio':radio,'inicio':history,'guide-title':inside,'auth-section':auth};
 const w={location:{hash:''},handlers:{},addEventListener(k,f){this.handlers[k]=f},scrollTo(){}};
 auth.scrollIntoView=()=>{auth.scrolled=true};
 const doc={body,querySelector:s=>({'#public-header':header,'#public-intro .cb-home-carousel':root,'#public-intro':intro}[s]),getElementById:i=>ids[i]};
 vm.runInNewContext(fs.readFileSync('cb-portada-nacional.js','utf8'),{document:doc,window:w,MutationObserver:class{observe(){}},localStorage:{getItem(){return null}}});
 assert.equal(intro.dataset.cbView,'home');
 w.location.hash='#guia-radio';w.handlers.hashchange();assert.equal(intro.dataset.cbView,'detail');assert.equal(radio.getAttribute('data-cb-current'),'');assert.equal(history.getAttribute('data-cb-current'),undefined);assert.equal(heading.focused,true);
 w.location.hash='#guide-title';w.handlers.hashchange();assert.equal(radio.getAttribute('data-cb-current'),'');
 w.location.hash='#inicio';w.handlers.hashchange();assert.equal(history.getAttribute('data-cb-current'),'');
 w.location.hash='#auth-section';w.handlers.hashchange();assert.equal(intro.dataset.cbView,'auth');assert.equal(auth.scrolled,true);
 w.location.hash='#contenido-principal';w.handlers.hashchange();assert.equal(intro.dataset.cbView,'home');assert.equal(history.getAttribute('data-cb-current'),undefined);
});
test('veinte balones distribuidos en secciones públicas, sin sección exclusiva y con retorno',()=>{
 const pages=['index.html','juego-de-barrismo.html','barrismo-social.html','ayuda-juridica.html','violencia-en-el-futbol.html','tarjetas/estadio.html','tarjetas/montanini.html'];
 const all=[];for(const p of pages){const html=fs.readFileSync(p,'utf8');all.push(...[...html.matchAll(/data-ball-order="(\d+)"/g)].map(x=>Number(x[1])));assert.match(html,/cb-ball-history\.css/);if(p!=='index.html')assert.match(html,/class="cb-return-strip"[^>]*><a href="\/#contenido-principal"/)}
 assert.deepEqual(all.sort((a,b)=>a-b),Array.from({length:20},(_,i)=>i+1));
 const home=fs.readFileSync('index.html','utf8');assert.match(home,/cb-ball-home" data-ball-order="1"/);assert.match(home,/href="#inicio"[^>]*>[\s\S]*?<b>Balones históricos<\/b>/);assert.match(home,/class="cb-history-route"/);assert.match(home,/data-ball-order="20"/);
 const assets=[...pages.flatMap(p=>[...fs.readFileSync(p,'utf8').matchAll(/src="\/(ball-[^"]+\.svg)"/g)].map(x=>x[1]))];assert.equal(new Set(assets).size,20);for(const a of assets)assert.ok(fs.existsSync(a),a);
});

test('vitrina: publicaciones originales, destino directo y carga diferida sin clips sustitutos',()=>{const html=fs.readFileSync('index.html','utf8');const slides=[...html.matchAll(/<article class="cb-home-slide" data-slide="(\d+)" data-cb-topic="([^"]+)"[\s\S]*?<\/article>/g)];assert.equal(slides.length,19);let clips=0;for(const s of slides){assert.match(s[0],/class="cb-home-cta" href="[^"]+"/);const media=s[0].match(/data-video-src="\/cb-publicaciones\/([^"]+\.mp4)"/);if(media){clips++;assert.match(s[0],/preload="none"/);assert.ok(fs.existsSync("cb-publicaciones/"+media[1]));assert.doesNotMatch(s[0],/<video[^>]*\ssrc=/)}}assert.equal(clips,9);assert.deepEqual(slides.filter(s=>s[0].includes('data-video-src=')).map(s=>s[2]),['juego','estadio','memoria','comunidad','redes','convivencia','cultura','lanzamiento','explora']);for(const s of slides){const match=s[0].match(/data-video-src="\/cb-publicaciones\/([^"]+)"/);if(match)assert.equal(match[1],s[2]+'.mp4');}assert.doesNotMatch(html,/\/cb-vitrina\/[^"]+\.mp4/);for(const id of ['noticias-barristas','agenda-nacional','emprendimientos-barristas','participacion-ciudadana'])assert.match(html,new RegExp('<section id="'+id+'"'));});

test('navegación global: 20 hitos, mismas rutas y ciclo ilimitado al crecer',()=>{
 const b=require('./cb-ball-navigation.js'),pages=['index.html','juego-de-barrismo.html','barrismo-social.html','ayuda-juridica.html','violencia-en-el-futbol.html','tarjetas/estadio.html','tarjetas/montanini.html'];
 assert.equal(b.balls.length,20);assert.equal(b.originalRoutes.length,20);assert.equal(b.balls[0].name,'Cuju');assert.match(b.balls[19].name,/Trionda/);
 for(const p of pages){
   const html=fs.readFileSync(p,'utf8');
   if(p!=='ayuda-juridica.html'){assert.match(html,/src="\/cb-ball-navigation\.js"/);continue;}
   // The legal route must keep the same chrono-ball navigation without its
   // dynamic homepage fetch, because sensitive local drafts require connect-src none.
   assert.match(html,/connect-src 'none'/);
   assert.match(html,/form-action 'none'/);
   assert.match(html,/img-src 'self'/);
   assert.doesNotMatch(html,/src="\/cb-ball-navigation\.js"/);
   assert.match(html,/class="legal-local-ball"[^>]*data-ball-order="13"/);
   const legalIndex=b.activeIndex(b.originalRoutes,{pathname:'/ayuda-juridica',hash:''},null);
   assert.ok(legalIndex>0);
   for(const neighbor of [b.originalRoutes[b.mod(legalIndex-1,b.originalRoutes.length)],b.originalRoutes[b.mod(legalIndex+1,b.originalRoutes.length)]]){
      assert.ok(html.includes('href="'+neighbor.href+'"'),neighbor.href);
   }
   assert.ok(html.includes(b.withBall(b.originalRoutes,legalIndex).name));
   assert.ok(html.includes(b.withBall(b.originalRoutes,legalIndex).date));
   assert.ok(html.includes('¿Tienes un problema jurídico y necesitas ayuda?'));
   assert.match(html,/href="#rutas" class="legal-hero-cta">Solicitar ayuda jurídica/);
 }
 assert.equal(b.mod(-1,20),19);assert.equal(b.mod(20,20),0);
 const children=Array.from({length:47},(_,i)=>({tagName:'SECTION',hidden:false,id:'seccion-nueva-'+i,hasAttribute:()=>false,querySelector:()=>({textContent:'Sección '+i}),getAttribute:()=>null}));
 children.unshift({tagName:'SECTION',hidden:false,id:'guia-radio',hasAttribute:()=>false,querySelector:()=>({textContent:'Radio'}),getAttribute:()=>null});
 const doc={querySelector:()=>({children}),querySelectorAll:()=>[]};const r=b.mergeRoutes(doc);assert.equal(r.length,67);assert.equal(r[20].href,'/#seccion-nueva-0');assert.equal(b.withBall(r,20).name,'Cuju');assert.equal(b.withBall(r,39).name,b.balls[19].name);assert.equal(b.withBall(r,40).name,'Cuju');assert.equal(b.withBall(r,66).name,b.balls[6].name);assert.equal(b.activeIndex(r,{pathname:'/',hash:'#seccion-nueva-0'},doc),20);assert.equal(b.activeIndex(r,{pathname:'/tarjetas/montanini.html',hash:''},doc),4);assert.equal(b.activeIndex(r,{pathname:'/',hash:'#auth-section'},doc),-1);
 const h=fs.readFileSync('index.html','utf8');assert.match(h,/id="panel-admin"[\s\S]*id="cb-ball-admin"/);assert.match(h,/id="cb-ball-admin-refresh"/);assert.match(h,/Automática · cronológica · circular/);
});

test('fichas históricas: 18 campeones acreditados, dos antecedentes sin Mundial',()=>{
 const b=require('./cb-ball-navigation.js');assert.equal(b.balls.filter(x=>x.champion).length,18);assert.equal(b.balls[0].champion,null);assert.equal(b.balls[1].champion,null);
 assert.deepEqual(b.balls.slice(2).map(x=>x.champion),['Uruguay','Italia','Italia','Uruguay','Alemania Federal','Brasil','Brasil','Argentina','Italia','Argentina','Alemania Federal','Brasil','Francia','Brasil','Italia','Francia','Argentina','España']);
 for(const v of b.balls.slice(2)){assert.ok(v.host&&v.result);assert.match(v.championSource,/^https:\/\/www\.fifa\.com\//);}
 const html=fs.readFileSync('index.html','utf8');assert.deepEqual([...html.matchAll(/data-cb-ball-index="(\d+)"/g)].map(x=>Number(x[1])),Array.from({length:20},(_,i)=>i));
});


test('controles de imagen y guía de violencia visibles sin perder las 19 publicaciones',()=>{const h=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('cb-portada-nacional.css','utf8'),g=fs.readFileSync('violencia-en-el-futbol.html','utf8');assert.match(h,/class="cb-vitrina-label"[^>]*>Cambiar imagen/);assert.match(h,/class="cb-home-violence" href="\/violencia-en-el-futbol#libro"/);assert.equal((h.match(/data-cb-topic="/g)||[]).length,19);assert.match(css,/\.cb-home-shortcuts \.cb-home-violence/);assert.match(g,/cb-violence-guide/);assert.match(g,/id="cb-book-scene"/);assert.equal((g.match(/form data-scene=/g)||[]).length,6);assert.match(g,/id="empezar">Empezar el libro/);});
