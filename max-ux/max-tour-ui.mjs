import {createBallFlight} from './max-ball-flight.mjs';
import {within,rectOf} from '/max-caiman/max-layout.mjs';
const mk=(d,tag,cls,text)=>{const x=d.createElement(tag);x.className=cls;if(text)x.textContent=text;return x};
export function createTourUI({d=document,w=window,dock,launch,slot,model,voice,onPause,onSkip,onClose,onVoice,onNext,onPrevious,allowClose=()=>false}){
 let current=null,previousTarget=null,modelVisible=false,revealed=false;const flight=createBallFlight(d,w);
 const card=mk(d,'div','cb-max-tour-card');card.hidden=true;
 const canvasHost=mk(d,'div','cb-max-tour-model'),count=mk(d,'strong','cb-max-tour-count'),caption=mk(d,'p','cb-max-tour-caption'),full=mk(d,'span','cb-max-tour-sr');
 full.setAttribute('role','status');full.setAttribute('aria-live','polite');full.setAttribute('aria-atomic','true');
 canvasHost.setAttribute('aria-hidden','true');card.append(canvasHost,count,caption,full);slot.append(card);
 const controls=mk(d,'div','cb-max-tour-controls');controls.hidden=true;controls.setAttribute('role','group');controls.setAttribute('aria-label','Controles del recorrido de Max');
 const previous=mk(d,'button','cb-max-tour-control','‹ Anterior');previous.type='button';previous.setAttribute('aria-label','Volver al paso anterior');const next=mk(d,'button','cb-max-tour-control','Sig. ›');next.type='button';next.setAttribute('aria-label','Continuar recorrido');const pause=mk(d,'button','cb-max-tour-control','Pausa'),skip=mk(d,'button','cb-max-tour-control','Sig.'),close=mk(d,'button','cb-max-tour-control cb-max-tour-close','×'),voiceBtn=mk(d,'button','cb-max-tour-control','Voz OFF');
 for(const b of [pause,skip,close,voiceBtn])b.type='button';
 pause.setAttribute('aria-label','Pausar recorrido');skip.setAttribute('aria-label','Siguiente explicación');close.setAttribute('aria-label','Omitir y cerrar el recorrido de Max');close.title='Omitir tutorial';voiceBtn.setAttribute('aria-label','Activar voz local pregrabada');voiceBtn.setAttribute('aria-pressed','false');
 skip.hidden=true;close.hidden=true;previous.hidden=true;controls.append(close,previous,next,pause,voiceBtn);d.body.append(controls);
 const halo=mk(d,'div','cb-max-tour-halo');halo.hidden=true;halo.setAttribute('aria-hidden','true');d.body.append(halo);
 const guardLayer=mk(d,'div','cb-max-tour-guard');guardLayer.id='cb-max-tour-guard';guardLayer.hidden=true;guardLayer.setAttribute('aria-hidden','true');d.body.append(guardLayer);
 const modal=mk(d,'section','cb-max-tour-modal');modal.hidden=true;modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label','Recorrido obligatorio de Colombia Barrista');
 const modalClose=mk(d,'button','cb-max-modal-close','×');modalClose.type='button';modalClose.hidden=true;modalClose.setAttribute('aria-label','Omitir y cerrar el recorrido de Max');modalClose.addEventListener('click',()=>{if(allowClose())onClose?.()});const mt=mk(d,'h2','cb-max-tour-modal-title'),mp=mk(d,'p','cb-max-tour-modal-description'),ml=mk(d,'div','cb-max-tour-modal-content');modal.append(modalClose,mt,mp,ml);d.body.append(modal);
 const inertSnapshot=new Map();let guardActive=false,guardObserver=null,priorFocus=null,priorOverflow='',priorScroll=null,summaryTimer=null;
 const allowed=target=>target&&[dock,controls,modal,halo,guardLayer].some(e=>e===target||e.contains(target));
 const visibleControl=e=>visible(e)&&!e.disabled;
 const focusables=()=>[...controls.querySelectorAll('button'),...modal.querySelectorAll('button,a[href]')].filter(visibleControl);
 const trap=e=>{
  if(!guardActive)return;
  if(e.type==='keydown'&&e.key==='Tab'){
   e.preventDefault();const list=[...new Set(focusables())];if(!list.length)return;
   const at=list.indexOf(d.activeElement),n=e.shiftKey?(at<=0?list.length-1:at-1):(at>=list.length-1?0:at+1);list[n].focus({preventScroll:true});return;
  }
  if(e.type==='focusin'&&!allowed(e.target)){focusables()[0]?.focus({preventScroll:true});return}
  if(!allowed(e.target)){if(e.cancelable)e.preventDefault();e.stopImmediatePropagation()}
 };
 const trapped=['keydown','click','pointerdown','touchstart','touchmove','wheel','focusin'];
 function protectChildren(){
  for(const el of d.body.children){
   if(allowed(el)||['SCRIPT','STYLE','LINK'].includes(el.tagName))continue;
   if(!inertSnapshot.has(el))inertSnapshot.set(el,el.hasAttribute('inert'));
   el.setAttribute('inert','');
  }
 }
 function guard(){
  if(guardActive)return;guardActive=true;priorFocus=d.activeElement;priorOverflow=d.body.style.overflow;priorScroll={x:w.scrollX||0,y:w.scrollY||0};d.body.style.overflow='hidden';guardLayer.hidden=false;launch.disabled=true;
  protectChildren();guardObserver=new w.MutationObserver(protectChildren);guardObserver.observe(d.body,{childList:true});
  for(const name of trapped)d.addEventListener(name,trap,{capture:true,passive:false});
 }
 function unguard(){
  if(!guardActive)return;guardActive=false;guardObserver?.disconnect();for(const name of trapped)d.removeEventListener(name,trap,true);
  for(const [el,had] of inertSnapshot)if(!had)el.removeAttribute('inert');inertSnapshot.clear();d.body.style.overflow=priorOverflow;guardLayer.hidden=true;launch.disabled=false;if(priorScroll&&w.scrollTo){w.scrollTo({top:priorScroll.y,left:priorScroll.x,behavior:'instant'});priorScroll=null}
  if(priorFocus?.isConnected&&visible(priorFocus))priorFocus.focus?.({preventScroll:true});else if(visible(launch))launch.focus({preventScroll:true});
 }
 function fallback(view){
  card.hidden=true;dock.style.visibility='visible';controls.hidden=false;modal.hidden=false;modalClose.hidden=!allowClose();close.hidden=true;modal.classList.add('cb-max-tour-modal--step');mt.textContent=(view.index+1)+'/'+view.total+' · '+view.step.title;mp.textContent=view.step.speech;ml.replaceChildren();modal.append(controls);
  controls.style.position='static';controls.style.top='';controls.style.right='';controls.style.width='100%';controls.style.display='flex';halo.hidden=true;
  modelVisible=view.displayModel&&w.innerHeight>=640;canvasHost.hidden=!modelVisible;
  if(modelVisible){ml.append(canvasHost);model.attach(canvasHost)}
  if(view.target&&visible(view.target)){const t=rectOf(view.target.getBoundingClientRect()),m=rectOf(modal.getBoundingClientRect());if(t.x+t.w<m.x||t.x>m.x+m.w||t.y+t.h<m.y||t.y>m.y+m.h){halo.style.left=(t.x-3)+'px';halo.style.top=(t.y-3)+'px';halo.style.width=(t.w+6)+'px';halo.style.height=(t.h+6)+'px';halo.classList.toggle('cb-max-tour-halo--static',view.reduced);halo.hidden=!revealed}}
  const t=view.target?.getBoundingClientRect(),m=canvasHost.getBoundingClientRect();
  // Every step keeps its own readable speech window. Place it away from the
  // highlighted control when the viewport allows; no unguarded clicks.
  modal.dataset.placement=view.step.id==='00-bienvenida'||!t?'center':w.innerWidth>=900?(t.left+t.width/2<w.innerWidth/2?'right':'left'):(t.top+t.height/2<w.innerHeight/2?'bottom':'top');
  return {modelVisible,direction:t&&t.left+t.width/2<m.left+m.width/2?-1:1};
 }
 function summary(steps,reason,finish){flight.stop();
  card.hidden=true;controls.hidden=true;halo.hidden=true;modal.hidden=false;modalClose.hidden=true;modal.dataset.placement='center';mt.textContent='Resumen de todos los servicios';mp.textContent='La parte gráfica no pudo continuar. Estos son los servicios que puedes explorar. Pulsa Continuar para usar el portal.';
  const list=mk(d,'ol','cb-max-tour-summary');for(const step of steps){const li=mk(d,'li','',step.title+' — '+step.caption);list.append(li)}
  const done=mk(d,'button','cb-max-tour-control','Continuar a la página');done.type='button';const exit=mk(d,'button','cb-max-tour-control cb-max-summary-exit','× Omitir');exit.type='button';exit.setAttribute('aria-label','Omitir y cerrar el recorrido de Max');exit.hidden=!allowClose();ml.replaceChildren(exit,list,done);
  let finished=false;const complete=()=>{if(finished)return;finished=true;if(summaryTimer!==null)w.clearTimeout(summaryTimer);summaryTimer=null;finish()};
  exit.addEventListener('click',()=>{if(allowClose())complete()},{once:true});done.addEventListener('click',complete,{once:true});done.focus({preventScroll:true});summaryTimer=w.setTimeout(complete,60000);
 }

 const visible=e=>e&&!e.hidden&&e.getClientRects().length&&w.getComputedStyle(e).visibility!=='hidden';
 const vRect=()=>{const v=w.visualViewport;return v?{x:v.offsetLeft,y:v.offsetTop,w:v.width,h:v.height}:{x:0,y:0,w:w.innerWidth,h:w.innerHeight}};
 const findTarget=step=>{
  let fallback=null;
  for(const sel of step.selectors)for(const x of d.querySelectorAll(sel)){if(visible(x)){
   const r=rectOf(x.getBoundingClientRect()),v=vRect();
   if(r.w>0&&r.h>0){if(within(r,v))return x;if(!fallback)fallback=x}
  }}
  // Detailed tour may explain progressive home content below the first screen.
  // No synthetic clicks or role changes; restore the starting scroll on exit.
  if(fallback){fallback.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'});return fallback}
  return null;
 };
 const navBounds=()=>{const nav=d.querySelector('.cb-ball-nav:not([hidden])');if(!nav)return null;const boxes=[nav,...nav.querySelectorAll('a,button')].filter(visible).map(x=>x.getBoundingClientRect());if(!boxes.length)return null;return {top:Math.min(...boxes.map(x=>x.top)),bottom:Math.max(...boxes.map(x=>x.bottom))}};
 function locate(){
  if(!current||!current.target||!visible(current.target))return false;
  const v=vRect(),head=d.querySelector('#public-header,header'),bottom=d.querySelector('.cb-bottom-nav'),nav=navBounds(),t=rectOf(current.target.getBoundingClientRect());
  if(!within(t,v))return false;
  const top=Math.max(8,Math.ceil(head?.getBoundingClientRect().bottom??0)+5);
  const floor=Math.min(v.y+v.h-8,visible(bottom)?bottom.getBoundingClientRect().top-5:v.y+v.h-8);
  if(!nav||floor<=top)return false;
  const upper={y:top,h:Math.max(0,Math.floor(nav.top-6-top))},lower={y:Math.ceil(nav.bottom+6),h:Math.max(0,Math.floor(floor-nav.bottom-6))};
  const wide=w.innerWidth>=1376,width=wide?68:60,edge=wide?4:2;
  dock.style.setProperty('--cb-max-width',width+'px');dock.style.setProperty('--cb-max-edge',edge+'px');
  controls.style.right=edge+'px';controls.style.width=width+'px';dock.hidden=false;controls.hidden=false;card.hidden=false;
  dock.style.visibility='hidden';controls.style.visibility='hidden';
  const prefersLower=t.y+t.h/2>nav.bottom;
  let chosen=null;const tryPlacement=()=>{
   const h=dock.offsetHeight,c=controls.offsetHeight,order=prefersLower?[[lower,upper],[upper,lower]]:[[upper,lower],[lower,upper]];
   return order.find(([a,b])=>h<=a.h&&c<=b.h)||null;
  };
  canvasHost.hidden=!current.displayModel;modelVisible=!canvasHost.hidden;
  chosen=tryPlacement();
  if(!chosen&&modelVisible){canvasHost.hidden=true;modelVisible=false;chosen=tryPlacement()}
  if(!chosen){dock.style.visibility='visible';controls.style.visibility='visible';return false}
  dock.style.setProperty('--cb-max-top',chosen[0].y+'px');dock.style.maxHeight=chosen[0].h+'px';controls.style.top=chosen[1].y+'px';
  dock.style.visibility='visible';controls.style.visibility='visible';
  // The halo adds only a border around the real control, pointer-events:none.
  halo.style.left=(t.x-3)+'px';halo.style.top=(t.y-3)+'px';halo.style.width=(t.w+6)+'px';halo.style.height=(t.h+6)+'px';
  halo.classList.toggle('cb-max-tour-halo--static',current.reduced);halo.hidden=!revealed;
  if(modelVisible&&model&&model.renderer?.domElement?.parentNode!==canvasHost)model.attach(canvasHost);
  return true;
 }
 function show(view){
  revealed=false;halo.hidden=true;flight.stop();current=view;card.hidden=false;controls.hidden=false;modal.hidden=true;modalClose.hidden=true;card.prepend(canvasHost);ml.replaceChildren();if(controls.parentNode!==d.body)d.body.append(controls);controls.style.position='';controls.style.display='';previousTarget?.classList.remove('cb-max-tour-target');previousTarget=view.target;
  count.textContent=(view.index+1)+'/'+view.total;caption.textContent=view.step.caption;full.textContent=view.step.speech;
  voiceBtn.hidden=view.index!==0;pause.hidden=view.index!==0;voiceBtn.setAttribute('aria-pressed',String(view.consent));voiceBtn.textContent=view.consent?'Voz ON':'Voz OFF';
  previous.hidden=view.index===0;next.textContent=view.index===view.total-1?'Finalizar':'Siguiente';pause.textContent='Pausa';pause.setAttribute('aria-label','Pausar recorrido');pause.setAttribute('aria-pressed','false');
  dock.dataset.tourActive='true';launch.textContent='MAX';launch.setAttribute('aria-label','Repetir recorrido completo de Max Caimán');
  const f=fallback(view);if(!allowed(d.activeElement))focusables()[0]?.focus({preventScroll:true});return f
 }
 function hide(){flight.stop();previousTarget?.classList.remove('cb-max-tour-target');previousTarget=null;current=null;halo.hidden=true;card.hidden=true;controls.hidden=true;modal.hidden=true;ml.replaceChildren();delete dock.dataset.tourActive;modelVisible=false;launch.textContent='MAX · Tour';launch.setAttribute('aria-label','Abrir recorrido de Max Caimán');if(summaryTimer!==null)w.clearTimeout(summaryTimer);summaryTimer=null;unguard()}
 function setPaused(v,reason){pause.textContent=v?'Seguir':'Pausa';pause.setAttribute('aria-label',v?'Continuar recorrido':'Pausar recorrido');pause.setAttribute('aria-pressed',String(v));if(v){flight.stop();halo.hidden=true;canvasHost.hidden=true}}
 function reflow(){if(!current)return true;if(!modal.hidden){if(current.target&&visible(current.target)&&revealed){const t=current.target.getBoundingClientRect();halo.style.left=(t.left-3)+'px';halo.style.top=(t.top-3)+'px';halo.style.width=(t.width+6)+'px';halo.style.height=(t.height+6)+'px'}return true;}const ok=locate();if(!ok)fallback(current);return true}
 close.addEventListener('click',()=>{if(allowClose())onClose?.()});previous.addEventListener('click',onPrevious);next.addEventListener('click',onNext);pause.addEventListener('click',onPause);voiceBtn.addEventListener('click',e=>{if(!e.isTrusted)return;const consent=onVoice();voiceBtn.textContent=consent?'Voz ON':'Voz OFF';voiceBtn.setAttribute('aria-pressed',String(consent))});
 function dispose(){flight.dispose();hide();card.remove();controls.remove();halo.remove();modal.remove();guardLayer.remove()}
 function presentBall(opts){flight.present({...opts,modelReady:opts.modelVisible,source:()=>model.footPoint?.(),slot:canvasHost})}
 function preCaption(s){caption.textContent=s;full.textContent=s;mp.textContent=s}
 function postCaption(c,s){caption.textContent=c;full.textContent=s;mp.textContent=s}
 function kick(opts){if(opts.modelVisible&&!opts.reduced){void Promise.resolve(model.play?.('kickBall',{signal:opts.signal,direction:opts.direction})).catch(()=>{})}return flight.run({...opts,modelReady:opts.modelVisible,source:()=>model.footPoint?.(),slot:canvasHost})}
 function reveal(){revealed=true;current?.target?.classList.add('cb-max-tour-target');if(current){if(modal.hidden)locate();else{const t=current.target?.getBoundingClientRect();if(t&&t.width>0&&t.height>0){halo.style.left=(t.left-3)+'px';halo.style.top=(t.top-3)+'px';halo.style.width=(t.width+6)+'px';halo.style.height=(t.height+6)+'px';halo.hidden=false}}}}
 return {presentBall,preCaption,postCaption,kick,reveal,cancelKick:()=>flight.stop(),show,hide,guard,summary,setPaused,findTarget,reflow,dispose,controls,card,contains:e=>dock.contains(e)||controls.contains(e),active:()=>!!current};
}
