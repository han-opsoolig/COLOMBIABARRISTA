// Max for the five existing public destination pages. No identity, storage,
// network operations, user-input inspection, camera/AR activation, or autoplay.
const route=(title,greeting,links)=>Object.freeze({title,greeting,links:Object.freeze(links.map(Object.freeze))});
const home={label:'Volver a la portada',href:'/#contenido-principal'};
export const PUBLIC_CONTEXTS=Object.freeze({
 '/juego-de-barrismo':route('Videojuego Colombia Barrista','¡Hola, barrista! Aquí puedes descubrir el proyecto Colombia Barrista 3D. Está en desarrollo: aún no hay una versión pública para jugar ni descargar.',[
  {label:'Explorar la maqueta del Montanini',href:'#mont-titulo'},
  {label:'Ver la presentación del proyecto',href:'/#lanzamiento'},
  {label:'Conocer la comunidad',href:'/#tribuna-publica'},home]),
 '/barrismo-social':route('Barrismo social','¡Bienvenido! En esta sección aprendemos cómo las hinchadas cuidan el barrio, construyen comunidad y conviven con otros colores.',[
  {label:'Guía de violencia y convivencia',href:'#guia-violencia-titulo'},
  {label:'Explorar cultura de tribuna',href:'/#cultura-tribuna'},
  {label:'Conocer Radio Barrista',href:'/#guia-radio'},home]),
 '/violencia-en-el-futbol':route('Convivencia y prevención','Hola, barrista. Aquí encontrarás una guía documental y un libro interactivo de seis escenas sobre la convivencia. El fútbol se disfruta cuidando la vida.',[
  {label:'Abrir el libro interactivo',href:'#libro'},
  {label:'Consultar la guía',href:'#guia'},
  {label:'Qué hacer ante una pelea',href:'#actuar'},
  {label:'Ayuda jurídica pública',href:'/ayuda-juridica.html'},home]),
 '/tarjetas/estadio':route('Estadios de Colombia','¡Vamos al estadio! Consulta el catálogo. La tarjeta del Montanini tiene una ficha disponible; los demás estadios señalados están en preparación.',[
  {label:'Explorar el catálogo',href:'#venue-catalogue'},
  {label:'Ver la tarjeta Montanini',href:'/tarjetas/montanini.html'},home]),
 '/tarjetas/montanini':route('Tarjeta Montanini','¡Este es el Montanini! Puedes consultar su tarjeta, recorrer la maqueta 3D sin cámara o conocer las opciones de realidad aumentada si tu dispositivo es compatible.',[
  {label:'Ver la maqueta 3D sin cámara',href:'#visor'},
  {label:'Conocer las opciones de realidad aumentada',href:'#ra'},
  {label:'Volver al catálogo de estadios',href:'/tarjetas/estadio.html'},home]),
});
export function publicContext(path){
 return PUBLIC_CONTEXTS[String(path||'').replace(/\/+$/,'').replace(/\.html$/,'')]||null;
}
const IDLE='/max-caiman/fallback/idle.webp',PORTRAIT='/max-caiman/fallback/portrait.webp';
const make=(d,tag,text='')=>{const el=d.createElement(tag);if(text)el.textContent=text;return el};
const editingSelector='input,textarea,select,[contenteditable="true"]';
const OTHER_DIALOG='dialog[open]:not(#cb-public-max-dialog),[role="dialog"][aria-modal="true"]:not([hidden]),.cb-ball-nav-facts:not([hidden])';
export function mountPublicCompanion(d=globalThis.document,w=globalThis.window){
 const context=publicContext(w?.location?.pathname);
 if(!context||!d?.body||!w||d.getElementById('cb-public-max')||d.getElementById('cb-legal-max')||d.getElementById('cb-max-dock'))return null;
 const nav=d.querySelector('.cb-return-strip');if(!nav)return null;
 const launcher=make(d,'button');launcher.id='cb-public-max';launcher.type='button';launcher.className='cb-public-max-launch';
 launcher.setAttribute('aria-label','Pregúntale a Max: '+context.title);launcher.setAttribute('aria-controls','cb-public-max-dialog');launcher.setAttribute('aria-haspopup','dialog');launcher.setAttribute('aria-expanded','false');
 const art=make(d,'picture'),source=make(d,'source');source.media='(prefers-reduced-motion: reduce)';source.srcset=PORTRAIT;
 const img=make(d,'img');img.alt='';img.width=48;img.height=56;img.decoding='async';img.src=IDLE;img.addEventListener('error',()=>{art.hidden=true},{once:true});
 art.append(source,img);launcher.append(art,make(d,'span','Max'));nav.append(launcher);
 const dialog=make(d,'dialog');dialog.id='cb-public-max-dialog';dialog.className='cb-public-max-dialog';dialog.setAttribute('aria-labelledby','cb-public-max-title');dialog.setAttribute('aria-modal','false');
 const heading=make(d,'h2','Max · '+context.title);heading.id='cb-public-max-title';heading.tabIndex=-1;
 const closeButton=make(d,'button','×');closeButton.type='button';closeButton.className='cb-public-max-exit';closeButton.setAttribute('aria-label','Cerrar Max');
 const intro=make(d,'p',context.greeting);
 const routes=make(d,'ul');routes.className='cb-public-max-routes';
 for(const route of context.links){
  const li=make(d,'li'),a=make(d,'a',route.label);a.href=route.href;a.addEventListener('click',()=>close(false));li.append(a);routes.append(li);
 }
 const pause=make(d,'button','Pausar movimiento de Max');pause.type='button';pause.className='cb-public-max-motion';pause.setAttribute('aria-pressed','false');
 let paused=false,ar=false,scheduled=false,disposed=false;
 pause.addEventListener('click',()=>{paused=!paused;img.src=paused?PORTRAIT:IDLE;pause.textContent=paused?'Reanudar movimiento de Max':'Pausar movimiento de Max';pause.setAttribute('aria-pressed',String(paused))});
 dialog.append(heading,closeButton,intro,routes,pause);d.body.append(dialog);
 const openState=()=>dialog.hasAttribute('open');
 const expanded=v=>launcher.setAttribute('aria-expanded',String(v));
 function close(restore=true){if(openState()){if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open')}expanded(false);if(restore&&!launcher.hidden&&launcher.isConnected)launcher.focus({preventScroll:true})}
 const viewport=()=>({width:w.visualViewport?.width||w.innerWidth||1024,height:w.visualViewport?.height||w.innerHeight||768});
 function unsafe(){
  const v=viewport();
  return v.width<240||v.height<240||d.visibilityState==='hidden'||!!d.fullscreenElement||ar||d.body.classList.contains('cb-stadium-scroll-lock')||
    !!d.querySelector(OTHER_DIALOG)||!!d.querySelector('model-viewer[ar-status="session-started"],model-viewer[ar-status="object-placed"]')||!!d.activeElement?.matches?.(editingSelector);
 }
 function sync(){
  scheduled=false;if(disposed)return;
  const blocked=unsafe();
  if(blocked){if(openState())close(false);if(!launcher.hidden)launcher.hidden=true;return}
  if(launcher.hidden)launcher.hidden=false;
  const v=viewport(),rail= d.querySelector('.cb-ball-nav:not([hidden])');
  // If a reserved lane is unavailable or the ball nav is too close, use the
  // existing return strip; do not overlap any content/controls on small screens.
  let inline=v.height<500||v.width<360;
  if(rail?.getBoundingClientRect){
   const bottom=rail.getBoundingClientRect().bottom;
   if(Number.isFinite(bottom)&&bottom>v.height-112)inline=true;
  }
  if(launcher.classList.contains('cb-public-max-inline')!==inline)launcher.classList.toggle('cb-public-max-inline',inline);
 }
 function schedule(){if(scheduled||disposed)return;scheduled=true;if(w.requestAnimationFrame)w.requestAnimationFrame(sync);else w.setTimeout(sync,0)}
 function open(){
  if(unsafe())return;if(openState()){close();return}
  try{if(typeof dialog.show==='function')dialog.show();else dialog.setAttribute('open','')}catch{dialog.setAttribute('open','')}
  expanded(true);heading.focus({preventScroll:true});
 }
 launcher.addEventListener('click',open);closeButton.addEventListener('click',()=>close());dialog.addEventListener('close',()=>expanded(false));
 d.addEventListener('keydown',e=>{if(e.key==='Escape'&&openState()&&(dialog.contains(d.activeElement)||d.activeElement===launcher)){e.preventDefault();close()}});
 // Observe public display state only; never inspect field values or session data.
 const observer=typeof w.MutationObserver==='function'?new w.MutationObserver(schedule):null;
 observer?.observe(d.body,{subtree:true,childList:true,attributes:true,attributeFilter:['open','class','hidden','aria-modal','ar-status']});
 for(const event of ['fullscreenchange','focusin','focusout','visibilitychange'])d.addEventListener(event,schedule);
 d.addEventListener('ar-status',e=>{const status=e.detail?.status;if(status==='session-started'||status==='object-placed')ar=true;else if(status==='not-presenting'||status==='failed')ar=false;schedule()},true);
 w.addEventListener('resize',schedule);w.visualViewport?.addEventListener('resize',schedule);w.addEventListener('hashchange',schedule);
 w.addEventListener('pagehide',()=>{close(false);if(!paused)img.src=PORTRAIT});
 w.addEventListener('pageshow',()=>{if(!paused)img.src=IDLE;schedule()});
 sync();
 return Object.freeze({launcher,dialog,open,close,sync,dispose(){disposed=true;observer?.disconnect();close(false);launcher.remove();dialog.remove()}});
}
if(typeof document!=='undefined'&&typeof window!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mountPublicCompanion(),{once:true});
 else mountPublicCompanion();
}
