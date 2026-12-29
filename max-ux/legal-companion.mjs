// Max on the legal page: fixed, public route options only.
// No narrative, identity, account, storage, analytics, geolocation, or form access.
export const LEGAL_ROUTES=Object.freeze([
 Object.freeze({label:'Peligro inmediato o alguien está herido',href:'#urgente',description:'Busca primero la ayuda de emergencia y un lugar seguro.'}),
 Object.freeze({label:'Detención, intervención policial o abuso de autoridad',href:'#grupo-juridico',description:'Consulta la ruta de apoyo independiente.'}),
 Object.freeze({label:'Comparendo, sanción o ingreso a un estadio',href:'#rutas',description:'Elige la situación en el orientador de la página.'}),
 Object.freeze({label:'Agresión, vulneración de derechos o problema de viaje',href:'#rutas',description:'Conoce las opciones disponibles de orientación.'}),
 Object.freeze({label:'Solicitar ayuda jurídica',href:'/pedir-contacto',description:'Canal de contacto privado con sesión y autorización; no es una denuncia ni garantiza atención.'}),
 Object.freeze({label:'Leer la guía jurídica del hincha',href:'/guia-juridica.html',description:'Consulta los recursos y las fuentes de la biblioteca.'}),
]);
const ANIM='/max-caiman/fallback/idle.webp',STILL='/max-caiman/fallback/portrait.webp';
const node=(d,tag,text='')=>{const el=d.createElement(tag);if(text)el.textContent=text;return el};
export function mountLegalCompanion(d=globalThis.document,w=globalThis.window){
 if(!d?.body||!w||d.getElementById('cb-legal-max'))return null;
 const nav=d.querySelector('.cb-return-strip')||d.body;
 const launcher=node(d,'button');launcher.id='cb-legal-max';launcher.type='button';launcher.className='cb-legal-max-launch';
 launcher.setAttribute('aria-label','Pregúntale a Max, orientación jurídica');
 launcher.setAttribute('aria-haspopup','dialog');launcher.setAttribute('aria-controls','cb-legal-max-dialog');launcher.setAttribute('aria-expanded','false');
 const art=node(d,'picture'),still=node(d,'source');still.media='(prefers-reduced-motion: reduce)';still.srcset=STILL;
 const img=node(d,'img');img.alt='';img.src=ANIM;img.width=48;img.height=56;img.decoding='async';img.addEventListener('error',()=>{art.hidden=true},{once:true});
 art.append(still,img);launcher.append(art,node(d,'span','Max'));nav.append(launcher);
 const dialog=node(d,'dialog');dialog.id='cb-legal-max-dialog';dialog.className='cb-legal-max-dialog';dialog.setAttribute('aria-labelledby','cb-legal-max-title');dialog.setAttribute('aria-modal','false');
 const heading=node(d,'h2','Max · Orientación jurídica');heading.id='cb-legal-max-title';heading.tabIndex=-1;
 const exit=node(d,'button','×');exit.type='button';exit.className='cb-legal-max-exit';exit.setAttribute('aria-label','Cerrar orientación de Max');
 const intro=node(d,'p','Estoy aquí para orientarte. Elige el tipo de situación y te mostraré las opciones de ayuda disponibles.');
 const caution=node(d,'p','No soy abogado ni despacho emergencias. No escribas aquí datos personales ni detalles privados de tu caso.');
 caution.className='cb-legal-max-caution';
 const emergency=node(d,'a','Emergencia ahora: llamar al 123');emergency.className='cb-legal-max-emergency';emergency.href='tel:123';
 const list=node(d,'ul');list.className='cb-legal-max-routes';
 for(const route of LEGAL_ROUTES){
  const li=node(d,'li'),a=node(d,'a',route.label),desc=node(d,'small',route.description);a.href=route.href;
  a.append(desc);li.append(a);list.append(li);
  a.addEventListener('click',()=>close(false));
 }
 const motion=node(d,'button','Pausar movimiento de Max');motion.type='button';motion.className='cb-legal-max-motion';motion.setAttribute('aria-pressed','false');
 let paused=false;
 motion.addEventListener('click',()=>{paused=!paused;img.src=paused?STILL:ANIM;motion.setAttribute('aria-pressed',String(paused));motion.textContent=paused?'Reanudar movimiento de Max':'Pausar movimiento de Max'});
 dialog.append(heading,exit,intro,caution,emergency,list,motion);d.body.append(dialog);
 const isOpen=()=>dialog.hasAttribute('open');
 function setExpanded(v){launcher.setAttribute('aria-expanded',String(v))}
 function close(restore=true){
  if(isOpen()){if(typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open')}
  setExpanded(false);if(restore&&launcher.isConnected)launcher.focus({preventScroll:true});
 }
 function open(){
  if(isOpen()){close();return}
  // Deliberately nonmodal. Never lock scrolling, block the rest of the page,
  // or make the SOS action depend on finishing the assistant.
  try{if(typeof dialog.show==='function')dialog.show();else dialog.setAttribute('open','')}
  catch{dialog.setAttribute('open','')}
  setExpanded(true);heading.focus({preventScroll:true});
 }
 launcher.addEventListener('click',open);exit.addEventListener('click',()=>close());dialog.addEventListener('close',()=>setExpanded(false));
 emergency.addEventListener('click',()=>close(false));
 d.addEventListener('keydown',e=>{if(e.key==='Escape'&&isOpen()&&(dialog.contains(d.activeElement)||d.activeElement===launcher)){e.preventDefault();close()}});
 w.addEventListener('pagehide',()=>close(false));
 return Object.freeze({launcher,dialog,open,close});
}
if(typeof document!=='undefined'&&typeof window!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mountLegalCompanion(),{once:true});
 else mountLegalCompanion();
}
