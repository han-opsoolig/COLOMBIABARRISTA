'use strict';
(function(){
const balls=[{"name":"Cuju","date":"China antigua","image":"/ball-cuju.svg","info":"Una de las primeras prácticas de juego con balón y pie documentadas; no existe certeza acerca del primer balón jamás fabricado.","source":"https://inside.fifa.com/news/from-the-pitch-to-the-canvas-2847060"},{"name":"Balón de Stirling","date":"Escocia · ca. 1540–1570","image":"/ball-stirling.svg","info":"El ejemplar de cuero conservado en Stirling es el fútbol más antiguo reconocido por su museo; las costuras muestran reparaciones.","source":"https://www.smithmuseum.scot/objects/the-worlds-oldest-football/"},{"name":"Cuero y cordón","date":"Uruguay · 1930","image":"/ball-1930.svg","info":"La final del primer Mundial masculino utilizó dos balones, uno en cada mitad, aportados por los finalistas.","source":"https://inside.fifa.com/es/tournaments/mens/worldcup/1970mexico/news/la-historia-de-los-balones-mundialistas"},{"name":"Federale 102","date":"Italia · 1934","image":"/ball-1934.svg","info":"El segundo Mundial masculino pertenece a la etapa de balones de cuero cosidos.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Allen","date":"Francia · 1938","image":"/ball-1938.svg","info":"Se disputó el Mundial con un modelo de cuero fabricado en Francia y cierre cosido.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Superball Duplo T","date":"Brasil · 1950","image":"/ball-1950.svg","info":"La válvula de inflado permitió prescindir del cordón exterior en este balón mundialista.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Swiss World Champion","date":"Suiza · 1954","image":"/ball-1954.svg","info":"El balón de la final incorporó una construcción de 18 piezas de cuero.","source":"https://inside.fifa.com/es/tournaments/mens/worldcup/1970mexico/news/la-historia-de-los-balones-mundialistas"},{"name":"Mr. Crack","date":"Chile · 1962","image":"/ball-1962.svg","info":"Forma de cuero de la etapa de los balones cosidos; FIFA documenta que también se utilizaron otros modelos durante el torneo.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Telstar","date":"México · 1970","image":"/ball-1970.svg","info":"El contraste blanco y negro facilitaba su identificación en las transmisiones televisivas de la época.","source":"https://inside.fifa.com/es/tournaments/mens/worldcup/1970mexico/news/la-historia-de-los-balones-mundialistas"},{"name":"Tango","date":"Argentina · 1978","image":"/ball-1978.svg","info":"Su diseño geométrico inspiró varios modelos de los siguientes mundiales.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Tango España","date":"España · 1982","image":"/ball-1982.svg","info":"Combinó cuero y poliuretano, un paso en la transición tecnológica de los balones mundialistas.","source":"https://support.tickets.fifa.com/tournament-organisation/partners/adidas"},{"name":"Azteca","date":"México · 1986","image":"/ball-1986.svg","info":"Primer modelo mundialista elaborado completamente con materiales sintéticos.","source":"https://inside.fifa.com/es/tournaments/mens/worldcup/1970mexico/news/la-historia-de-los-balones-mundialistas"},{"name":"Etrusco Unico","date":"Italia · 1990","image":"/ball-1990.svg","info":"El diseño de la época evocaba la cultura etrusca y avanzó en el uso de materiales sintéticos.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Questra","date":"Estados Unidos · 1994","image":"/ball-1994.svg","info":"Se incorporó espuma de poliuretano a la construcción del balón.","source":"https://support.tickets.fifa.com/tournament-organisation/partners/adidas"},{"name":"Tricolore","date":"Francia · 1998","image":"/ball-1998.svg","info":"Primer balón multicolor de la Copa Mundial masculina.","source":"https://inside.fifa.com/es/tournaments/mens/worldcup/1970mexico/news/la-historia-de-los-balones-mundialistas"},{"name":"Fevernova","date":"Corea/Japón · 2002","image":"/ball-2002.svg","info":"El modelo introdujo una nueva identidad gráfica en la Copa Mundial de 2002.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"+Teamgeist","date":"Alemania · 2006","image":"/ball-2006.svg","info":"Nueva construcción de paneles y una forma más uniforme.","source":"https://inside.fifa.com/es/tournaments/mens/worldcup/1970mexico/news/la-historia-de-los-balones-mundialistas"},{"name":"Telstar 18","date":"Rusia · 2018","image":"/ball-2018.svg","info":"Homenaje al Telstar de 1970, con una nueva construcción de paneles.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Al Rihla","date":"Catar · 2022","image":"/ball-2022.svg","info":"El balón incorporó una nueva geometría de paneles y tecnología de seguimiento en los partidos.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/ball-balls-history"},{"name":"Trionda / Trionda Final","date":"Mundial · 2026","image":"/ball-2026.svg","info":"La edición de 2026 presentó Trionda y un diseño especial para los cuatro últimos partidos: Trionda Final.","source":"https://www.fifa.com/en/tournaments/mens/worldcup/canadamexicousa2026/articles/trionda-final-official-match-ball-final-four-matches"}];
const originalRoutes=[{"href":"/","label":"Inicio"},{"href":"/#inicio","label":"Memoria histórica"},{"href":"/#tribuna-publica","label":"Comunidad"},{"href":"/tarjetas/estadio.html","label":"Estadios 3D"},{"href":"/tarjetas/montanini.html","label":"Tarjetas coleccionables"},{"href":"/#explora-barrismo","label":"Explora el barrismo"},{"href":"/juego-de-barrismo","label":"Videojuego"},{"href":"/#agenda-nacional","label":"Agenda nacional"},{"href":"/#lanzamiento","label":"Video oficial"},{"href":"/#noticias-barristas","label":"Noticias barristas"},{"href":"/barrismo-social","label":"Barrismo social"},{"href":"/#cultura-tribuna","label":"Cultura de tribuna"},{"href":"/ayuda-juridica","label":"Ayuda jurídica"},{"href":"/violencia-en-el-futbol#libro","label":"Libro interactivo"},{"href":"/#proyecto","label":"Nuestro proyecto"},{"href":"/#emprendimientos-barristas","label":"Economía popular"},{"href":"/#ecosistema","label":"Consola y gadget"},{"href":"/#participacion-ciudadana","label":"Participación ciudadana"},{"href":"/#guia-radio","label":"Radio Barrista"},{"href":"/#redes","label":"Redes oficiales"}];
const normPath=p=>p.replace(/\.html$/,'').replace(/\/$/,'')||'/';
const mod=(i,n)=>((i%n)+n)%n;
const withBall=(routes,i)=>balls[mod(i,balls.length)];
function mergeRoutes(doc){
 const list=originalRoutes.map(x=>({...x})),seen=new Set(list.map(x=>x.href));
 const detail=doc?.querySelector('[data-cb-detail]');
 if(detail)for(const section of detail.children){
  if(!['SECTION','ASIDE'].includes(section.tagName)||section.hidden||section.hasAttribute('data-cb-ball-exclude'))continue;
  const heading=section.querySelector('h2,h3,h1'),id=section.id||heading?.id||section.getAttribute('aria-labelledby');
  if(!id||!/^[-\w]+$/.test(id))continue;
  const href='/#'+id;if(seen.has(href))continue;seen.add(href);
  list.push({href,label:(heading?.textContent||id).trim().slice(0,100)});
 }
 for(const a of doc?.querySelectorAll('a[data-cb-ball-route]')||[]){
  const raw=a.getAttribute('href');if(!raw||!/^\/(?!\/)[\w/-]+(?:\.html)?(?:#[-\w]+)?$/.test(raw)||seen.has(raw))continue;
  seen.add(raw);list.push({href:raw,label:(a.textContent||raw).trim().slice(0,100)});
 }
 return list;
}
function activeIndex(routes,loc,doc){
 const path=normPath(loc.pathname),hash=loc.hash;
 if(path==='/'){
  if(hash==='#auth-section')return -1;
  const exact=routes.findIndex(x=>x.href==='/'+hash);if(exact>=0)return exact;
  const target=hash&&doc?.getElementById(hash.slice(1));
  if(target){const section=target.closest('[data-cb-detail] > section,[data-cb-detail] > aside');if(section){const id=section.id||section.querySelector('h2,h3,h1')?.id||section.getAttribute('aria-labelledby');const k=routes.findIndex(x=>x.href==='/#'+id);if(k>=0)return k;}}
  return 0;
 }
 return routes.findIndex(x=>normPath(x.href.split('#')[0])===path);
}
const control={balls,originalRoutes,mergeRoutes,activeIndex,withBall,mod};
if(typeof module==='object'&&module.exports){module.exports=control;return;}
const doc=document, intro=doc.getElementById('public-intro'),base=mergeRoutes(doc);
let routes=base,at=0,suppress=0,gesture=null;
const make=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
const nav=make('nav','cb-ball-nav');nav.setAttribute('aria-label','Recorrido cronológico de balones y secciones');nav.hidden=true;
const rail=make('div','cb-ball-nav-rail');
const prev=make('a','cb-ball-nav-arrow','‹'),next=make('a','cb-ball-nav-arrow','›');
const center=make('button','cb-ball-nav-center');center.type='button';center.setAttribute('aria-expanded','false');
const img=make('img','cb-ball-nav-image');img.alt='';img.width=52;img.height=52;img.draggable=false;
const text=make('span','cb-ball-nav-text'),title=make('strong'),num=make('small'),more=make('span','cb-ball-nav-more','Ver historia +');text.append(title,num,more);center.append(img,text);
rail.append(prev,center,next);nav.append(rail);
const info=make('div','cb-ball-nav-facts');info.hidden=true;const desc=make('p'),note=make('small',null,'Ilustración del proyecto, no fotografía del original.'),source=make('a',null,'Fuente histórica ↗');source.target='_blank';source.rel='noopener noreferrer';info.append(desc,note,source);nav.append(info);doc.body.append(nav);doc.body.classList.add('cb-ball-nav-ready');
function closeFacts(){info.hidden=true;center.setAttribute('aria-expanded','false');more.textContent='Ver historia +';}
function updatePanel(){
 const status=doc.getElementById('cb-ball-admin-status'),list=doc.getElementById('cb-ball-admin-list');if(!status||!list)return;
 status.textContent=routes.length+' secciones · '+balls.length+' balones · '+Math.ceil(routes.length/balls.length)+' ciclo(s).';
 list.replaceChildren(...routes.map((r,i)=>{const li=make('li',null,(i+1)+'. '+r.label+' · '+withBall(routes,i).name);return li;}));
}
function render(){
 at=activeIndex(routes,location,doc);const isPublic=!intro||(!intro.hidden&&intro.dataset.cbView!=='auth');nav.hidden=at<0||!isPublic;doc.body.classList.toggle('cb-ball-nav-visible',!nav.hidden);closeFacts();updatePanel();if(nav.hidden)return;
 const b=withBall(routes,at),p=routes[mod(at-1,routes.length)],n=routes[mod(at+1,routes.length)];
 img.src=b.image;title.textContent=b.name;num.textContent=(mod(at,balls.length)+1).toString().padStart(2,'0')+'/'+balls.length+' · '+b.date;
 center.setAttribute('aria-label','Historia del balón: '+b.name+'; desliza para navegar');prev.href=p.href;next.href=n.href;
 prev.setAttribute('aria-label','Sección anterior: '+p.label);next.setAttribute('aria-label','Siguiente sección: '+n.label);
 desc.textContent=b.info;source.href=b.source;
}
const go=direction=>{if(at<0||nav.hidden)return;location.assign(routes[mod(at+direction,routes.length)].href);};
center.addEventListener('click',e=>{if(Date.now()<suppress){e.preventDefault();return;}info.hidden=!info.hidden;center.setAttribute('aria-expanded',String(!info.hidden));more.textContent=info.hidden?'Ver historia +':'Cerrar historia −';});
rail.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.pointerType==='mouse'||e.target.closest('a'))return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY};});
window.addEventListener('pointercancel',()=>gesture=null);
window.addEventListener('pointerup',e=>{if(!gesture||gesture.id!==e.pointerId)return;const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;gesture=null;if(Math.abs(dx)>=36&&Math.abs(dx)>1.35*Math.abs(dy)){suppress=Date.now()+500;go(dx<0?1:-1);}});
nav.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(e.key==='ArrowRight'?1:-1);}else if(e.key==='Escape')closeFacts();});
function refresh(){routes=mergeRoutes(doc);render();}
window.addEventListener('hashchange',render);window.addEventListener('pageshow',render);
if(intro){new MutationObserver(render).observe(intro,{attributes:true,attributeFilter:['hidden','data-cb-view']});const d=doc.querySelector('[data-cb-detail]');if(d)new MutationObserver(refresh).observe(d,{childList:true});}
else fetch('/',{credentials:'same-origin'}).then(r=>r.ok?r.text():null).then(t=>{if(t){routes=mergeRoutes(new DOMParser().parseFromString(t,'text/html'));render();}}).catch(()=>{});
doc.getElementById('cb-ball-admin-refresh')?.addEventListener('click',refresh);
render();
})();
