import {HISTORICAL_BALLS} from '/max-caiman/world-cup-balls.mjs';
// MAX public home tour: approved phrases, only real candidate targets; no synthetic clicks.
const s=(id,title,caption,speech,selectors)=>Object.freeze({id,title,caption,speech,selectors});
export const TOUR_STEPS=Object.freeze([{"id": "01-inicio", "title": "Bienvenida", "caption": "¡Bienvenido! Soy Max Caimán.", "speech": "¡Bienvenido a Colombia Barrista! Soy Max Caimán. Nací en marzo de mil novecientos noventa y cuatro para acompañar a nuestra Selección en el Mundial de Estados Unidos; mi historia llegó a los aficionados en historietas y álbumes. Hoy te voy a mostrar el portal.", "selectors": ["#public-header .club-brand", ".cb-bottom-nav a[href=\"#contenido-principal\"]"]}, {"id": "02-menu", "title": "Menú", "caption": "Menú: todas las secciones.", "speech": "Aquí está el menú con todas las secciones.", "selectors": ["#public-header .cb-nav-toggle"]}, {"id": "03-tema", "title": "Apariencia", "caption": "Modo claro u oscuro.", "speech": "Cambia entre modo claro y oscuro.", "selectors": ["#public-header .cb-theme-toggle"]}, {"id": "04-buscar", "title": "Búsqueda", "caption": "Busca una sección.", "speech": "Busca la sección que necesites.", "selectors": ["#public-header .cb-search-toggle"]}, {"id": "05-vitrina", "title": "Vitrina", "caption": "Flechas o swipe; Conoce más.", "speech": "Explora los destacados con las flechas o desliza el banner; Conoce más abre su sección.", "selectors": [".cb-home-slide:not([hidden]) .cb-home-cta", ".cb-home-carousel .cb-vitrina-control"]}, {"id": "05a-anterior", "title": "Publicación anterior", "caption": "Flecha anterior", "speech": "Pulsa esta flecha para volver a la publicación anterior.", "selectors": [".cb-home-carousel-controls button[data-cb-slide-step=\"-1\"]"]}, {"id": "05b-siguiente", "title": "Publicación siguiente", "caption": "Flecha siguiente", "speech": "Pulsa esta flecha para ver la publicación siguiente.", "selectors": [".cb-home-carousel-controls button[data-cb-slide-step=\"1\"]"]}, {"id": "05c-puntos", "title": "Puntos del carrusel", "caption": "Elige una publicación", "speech": "Toca un punto para elegir otra publicación de la vitrina.", "selectors": [".cb-home-dots button[data-cb-slide-dot=\"0\"]", ".cb-home-dots button", "#cb-vitrina-select"]}, {"id": "06-juego", "title": "Videojuego", "caption": "Avances del videojuego.", "speech": "Conoce nuestro videojuego y sus avances de desarrollo.", "selectors": [".cb-home-shortcuts a[href=\"/juego-de-barrismo\"]"]}, {"id": "07-estadios", "title": "Estadios 3D", "caption": "Catálogo de estadios 3D.", "speech": "Explora los estadios disponibles en el catálogo tres D.", "selectors": [".cb-home-shortcuts a[href=\"/tarjetas/estadio.html\"]"]}, {"id": "08-tarjetas", "title": "Tarjetas", "caption": "Tarjetas de estadios.", "speech": "Descubre y colecciona las tarjetas de estadios.", "selectors": [".cb-home-shortcuts a[href=\"/tarjetas/montanini.html\"]"]}, {"id": "09-radio", "title": "Radio Barrista", "caption": "Radio: ingresa para escuchar.", "speech": "Conoce Radio Barrista. Ingresa a tu cuenta para escuchar y participar.", "selectors": [".cb-home-shortcuts a[href=\"#guia-radio\"]"]}, {"id": "10-historia", "title": "Historia", "caption": "Historia del barrismo social.", "speech": "Descubre la historia y cultura del barrismo social.", "selectors": [".cb-home-shortcuts a[href=\"/barrismo-social\"]"]}, {"id": "11-balones", "title": "Balones históricos", "caption": "Fichas históricas de balones.", "speech": "Abre una ficha para conocer la historia de cada balón.", "selectors": [".cb-home-shortcuts a[href=\"#inicio\"]"]}, {"id": "12-comunidad", "title": "Comunidad", "caption": "Iniciativas y comunidad.", "speech": "Conoce las iniciativas y los espacios de la comunidad.", "selectors": [".cb-home-shortcuts a[href=\"#tribuna-publica\"]", ".cb-bottom-nav a[href=\"#tribuna-publica\"]"]}, {"id": "13-consola", "title": "Consola y gadget", "caption": "Consola y gadgets en desarrollo.", "speech": "Explora la consola y los gadgets en desarrollo.", "selectors": [".cb-home-shortcuts a[href=\"#ecosistema\"]"]}, {"id": "14-recorrido", "title": "Recorrido", "caption": "Balón: anterior y siguiente.", "speech": "El balón del lado derecho te lleva a la siguiente o anterior sección.", "selectors": [".cb-ball-nav:not([hidden]) .cb-ball-nav-center"]}, {"id": "15-noticias", "title": "Noticias", "caption": "Actualidad barrista.", "speech": "Consulta la actualidad y las novedades barristas.", "selectors": ["#cb-preview-noticias-barristas .cb-home-cta", ".cb-bottom-nav a[href=\"#noticias-barristas\"]"]}, {"id": "16-agenda", "title": "Agenda", "caption": "Torneos y agenda oficial.", "speech": "Revisa la agenda y los torneos con programación oficial.", "selectors": ["#cb-preview-agenda-nacional a"]}, {"id": "17-emprendimientos", "title": "Emprendimientos", "caption": "Economía popular y oficios.", "speech": "Conoce las iniciativas de economía popular y los oficios del barrio.", "selectors": ["#cb-preview-emprendimientos-barristas a"]}, {"id": "18-participacion", "title": "Participación", "caption": "Siete pilares de convivencia.", "speech": "Descubre los siete pilares de participación y convivencia.", "selectors": ["#cb-preview-participacion-ciudadana a"]}, {"id": "19-redes", "title": "Redes oficiales", "caption": "Sigue las redes del proyecto.", "speech": "Sigue nuestros contenidos en las redes oficiales.", "selectors": [".cb-social-band .cb-social-band-title"]}, {"id": "20-perfil", "title": "Mi perfil", "caption": "Regístrate o inicia sesión.", "speech": "Y esta es la parte más importante: Mi perfil. Regístrate o inicia sesión para mantenerte al día, participar y acceder a los regalos y beneficios disponibles. Ahora que conoces el portal, ¡disfruta tu recorrido!", "selectors": [".cb-bottom-nav a[href=\"#auth-section\"]", "#public-header a[href=\"#auth-section\"]"]}, {"id": "21-lanzamiento", "title": "Video oficial", "caption": "Video oficial de lanzamiento.", "speech": "Y aquí tienes el video del lanzamiento de Colombia Barrista. Elige si quieres verlo. Ya puedes navegar libremente.", "selectors": ["#cb-home-official-launch"]}].map(Object.freeze));
const realClock={setTimeout:(f,ms)=>setTimeout(f,ms),clearTimeout:id=>clearTimeout(id),now:()=>Date.now()};
export function createTour({steps=TOUR_STEPS,clock=realClock,ui,findTarget,context=()=>({home:true,visible:true,reducedMotion:false}),model,voice,preVoice,stepMs=3200,onEnd=()=>{},onEvent=()=>{}}){
 const defaultSteps=steps;
 let index=-1,active=false,paused=false,disposed=false,timer=null,run=null,consent=false,hiddenPaused=false,started=0,watchdog=null;
 const clearWatchdog=()=>{if(watchdog!==null)clock.clearTimeout(watchdog);watchdog=null};
 const clear=()=>{if(timer!==null)clock.clearTimeout(timer);timer=null;run?.abort();run=null;voice?.stop?.();preVoice?.stop?.();ui.cancelKick?.();model?.stop?.()};
 const legal=()=>!disposed&&context().home&&context().visible;
 const current=()=>active&&index>=0&&index<steps.length?steps[index]:null;
 const setConsent=v=>{const changed=consent!==(v===true);consent=v===true;if(changed&&active&&!paused&&legal())show(index);else if(!consent)voice?.stop?.();return consent};
 function stop(reason='closed'){
  const wasActive=active;clear();clearWatchdog();active=false;paused=false;hiddenPaused=false;ui.hide();model?.setVisible?.(false);if(wasActive){onEvent('tour-end',{reason,index});onEnd(reason)}
 }
 function advance(){
  if(!active||paused||!legal())return;show(index+1);
 }
 function show(i){
  clear();if(!active||!legal()){stop('outside-home');return false}
  if(i>=steps.length){stop('complete');return false}index=i;
  const target=findTarget(steps[i]);if(!target)onEvent('tour-text-fallback',{id:steps[i].id});
  const step=steps[i],reduced=context().reducedMotion===true;
  const displayModel=model?.isReady?.()===true;
  let result;try{result=ui.show({step,index:i,total:steps.length,target,paused:false,consent,displayModel,reduced})}catch{result=false}
  if(result===false){critical('ui-failure');return false}
  const showModel=result?.modelVisible===true&&displayModel;
  model?.setVisible?.(showModel);
  const ac=new AbortController();run=ac;const signal=ac.signal;
  onEvent('tour-step',{id:step.id,index:i,target:target?.id||null,modelVisible:showModel});
  const ballIndex=HISTORICAL_BALLS.findIndex(x=>x.target===step.id);const b=HISTORICAL_BALLS[ballIndex];
  if(b&&ui.presentBall)ui.presentBall({index:Math.max(0,ballIndex),target,modelVisible:showModel,reduced,signal});
  const next=()=>{if(run===ac&&!signal.aborted&&!paused)advance()};
  const clearTimer=()=>{if(timer!==null)clock.clearTimeout(timer);timer=null};
  let postStarted=false,preDone=false;
  const dwell=Math.max(stepMs,Math.min(18000,Math.ceil(step.speech.trim().split(/\s+/).length/3*1000)+600));
  const delay=()=>{clearTimer();if(run===ac&&!signal.aborted&&!paused)timer=clock.setTimeout(next,dwell)};
  function beginSpeech(){
   if(postStarted||run!==ac||signal.aborted||paused)return;
   postStarted=true;clearTimer();ui.reveal?.();
   ui.postCaption?.(step.caption,step.speech);
   if(ballIndex>=0)onEvent('ball-impact',{id:step.id,ball:b?.id});
   if(showModel&&!reduced&&step.id==='21-lanzamiento')void Promise.resolve(model.play?.('pointRight',{signal,hold:true,holdAt:1.35})).catch(()=>{});
   if(consent&&voice?.has?.(step.id)){
    const voiceLimit=Math.max(15000,dwell+3000,(voice.duration?.(step.id)||0)*1000+5000);
    timer=clock.setTimeout(next,voiceLimit);
    void Promise.resolve(voice.play(step,{signal})).then(played=>{
     if(run!==ac||signal.aborted)return;clearTimer();if(played)next();else delay()
    },delay);
   }else delay();
  }
  function afterPre(){
   if(preDone||run!==ac||signal.aborted||paused)return;
   preDone=true;clearTimer();preVoice?.stop?.();
   if(ui.kick&&!reduced&&target){
    onEvent('ball-kick',{id:step.id,ball:b.id});
    timer=clock.setTimeout(()=>{ui.cancelKick?.();beginSpeech()},1800);
    void Promise.resolve(ui.kick({index:ballIndex,target,reduced,signal,modelVisible:showModel,direction:result.direction})).then(beginSpeech,beginSpeech);
   }else beginSpeech();
  }
  const fallbackRead=()=>{if(preDone||run!==ac||signal.aborted)return;clearTimer();timer=clock.setTimeout(afterPre,Math.max(2200,Math.min(9000,b.speech.split(/\s+/).length*275)))};
  if(!b){beginSpeech()}
  else{
   ui.preCaption?.(b.speech);
   if(consent&&preVoice?.has?.(b.id)){
    timer=clock.setTimeout(afterPre,Math.max(5000,(preVoice.duration?.(b.id)||0)*1000+3500));
    void Promise.resolve(preVoice.play(b,{signal})).then(ok=>ok?afterPre():fallbackRead(),fallbackRead);
   }else fallbackRead();
  }
  return true;
 }
 function start(selectedSteps=defaultSteps){
  if(!legal()||active||!Array.isArray(selectedSteps)||!selectedSteps.length)return false;
  steps=selectedSteps;
  clearWatchdog();
  active=true;paused=false;hiddenPaused=false;started++;onEvent('tour-start',{visit:started});
  try{ui.guard?.()}catch{critical('guard-failure');return false}
  watchdog=clock.setTimeout(()=>{if(active)critical('watchdog')},720000);
  return show(0);
 }
 function critical(reason){
   if(!active)return;clear();clearWatchdog();active=false;paused=false;hiddenPaused=false;model?.setVisible?.(false);onEvent('tour-critical',{reason,index});
   try{ui.summary?.(steps,reason,()=>{ui.hide();onEnd('critical-summary')})}catch{ui.hide();onEnd('critical-summary-unavailable')}
 }
 function pause(reason='user'){
  if(!active||paused)return false;clear();paused=true;hiddenPaused=reason==='hidden';ui.setPaused?.(true,reason);model?.setVisible?.(false);onEvent('tour-pause',{reason,index});return true;
 }
 function resume(){
  if(!active||!paused||!legal())return false;paused=false;hiddenPaused=false;return show(index)
 }
 function skip(){if(!active)return false;stop('skipped');return true}
 function next(){if(!active||!legal())return false;paused=false;return show(index+1)}
 function previous(){if(!active||index<=0||!legal())return false;paused=false;return show(index-1)}
 function visibility(){if(!active)return;if(!context().visible){clearWatchdog();pause('hidden');return}if(!context().home){critical('outside-home');return}if(hiddenPaused){watchdog=clock.setTimeout(()=>{if(active)critical('watchdog')},720000);resume()}}
 function dispose(){stop('disposed');disposed=true}
 return {start,stop,pause,resume,skip,next,previous,visibility,setConsent,dispose,critical,current,state:()=>({active,paused,index,total:steps.length,started,consent,hiddenPaused})}
}
