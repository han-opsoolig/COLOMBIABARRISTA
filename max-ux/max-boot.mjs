// Official production companion; existing private R2 media, public-only helper.
import {welcomeState,idleReminder} from './welcome-state.mjs';
import {NEUTRAL_INTRO_STEPS,createNeutralIntroVoice} from './neutral-intro-voice.mjs';
import {mountMemberUnlock} from './unlock.mjs';
const official=location.origin==='https://colombiabarrista.com.co';
const enabled=document.querySelector('meta[name="cb-max-enabled"]')?.content==='1';
let emergencyUnlock=()=>{};
if(official&&enabled)void boot().catch(()=>{try{emergencyUnlock()}catch{};console.error('El recorrido no pudo iniciarse.');});
const media=name=>'/max-caiman/fallback/'+name+'.webp';
async function boot(){
 const loadCSS=href=>new Promise(resolve=>{const css=document.createElement('link');css.rel='stylesheet';css.href=href;css.addEventListener('load',resolve,{once:true});css.addEventListener('error',resolve,{once:true});setTimeout(resolve,2500);document.head.append(css)});
 const [{MaxRenderer},{MaxFallback},{createTour,TOUR_STEPS},{createTourUI},{mountLocalChat},{createRecordedVoice},{voiceFiles},{preVoiceFiles},{extraVoiceFiles}]=await Promise.all([
  import('/max-caiman/max-renderer.mjs?v=release-1'),import('/max-caiman/max-fallback.mjs'),import('./max-tour.mjs?v=20261229-0023'),import('./max-tour-ui.mjs?v=20261229-0023'),import('/max-caiman/max-chat.mjs'),import('/max-caiman/max-recorded-voice.mjs'),import('/max-caiman/voice-manifest.mjs'),import('/max-caiman/pre-voice-manifest.mjs'),import('/max-caiman/world-cup-post-voice.mjs'),loadCSS('/max-caiman/max-caiman.css'),loadCSS('/max-ux/companion.css?v=20261229-0023')
 ]);
 const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el};
 const dock=make('aside');dock.id='cb-max-dock';dock.setAttribute('aria-label','Max Caimán, anfitrión de Colombia Barrista');dock.hidden=true;
 document.getElementById('max-preview-fallback')?.setAttribute('hidden','');
 // Non-visible legacy hook for the tour renderer. The only visible launcher is Max.
 const launch=make('button');launch.type='button';launch.id='cb-max-launch';launch.hidden=true;
 const chatLaunch=make('button');chatLaunch.type='button';chatLaunch.id='cb-max-chat-launch';chatLaunch.setAttribute('aria-label','Pregúntale a Max');chatLaunch.title='Pregúntale a Max';
 const image=make('img');image.alt='';image.width=60;image.height=62;image.src=media('idle');chatLaunch.append(image);
 const slot=make('div');slot.id='cb-max-slot';dock.append(launch,chatLaunch,slot);document.body.append(dock);
 const notice=make('aside');notice.id='cb-max-ux-notice';notice.hidden=true;notice.setAttribute('aria-label','Aviso de Max Caimán');
 const noticeHeading=make('strong','Max Caimán'),noticeText=make('p');noticeText.setAttribute('role','status');noticeText.setAttribute('aria-live','polite');
 const noticeX=make('button','×','cb-max-notice-x');noticeX.type='button';noticeX.setAttribute('aria-label','Cerrar aviso de Max');
 const actions=make('div');notice.append(noticeHeading,noticeX,noticeText,actions);dock.append(notice);
 const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
 const intro=document.querySelector('#public-intro'),sessionPanel=document.querySelector('#sessionPanel');
 const auth=()=>document.documentElement.dataset.cbAuthState||(!sessionPanel?.hidden?'member':'unknown');
 let storage,sessionStorage;try{storage=window.localStorage}catch{}try{sessionStorage=window.sessionStorage}catch{}
 const prefs=welcomeState(storage,sessionStorage);
 const voiceKey='cb-max-voice-consent-v1';const readVoice=()=>{try{return storage?.getItem(voiceKey)==='on'}catch{return false}};
 const saveVoice=on=>{try{storage?.setItem(voiceKey,on?'on':'off')}catch{}return on};
 let animationPaused=false,noticeTimer=null,registrationIntent=false,registrationGuide=null,memberGuideIndex=-1,memberMarker=null,memberGuideSeen=false,memberWelcome=null,opening=false,invited=false,replayRequested=false,authDeadline=false,entryTimer=null,chatOpen=false,disposed=false,modelReady=false,hasStarted=false,lastAuth='unknown';
 const visible=el=>!!(el&&!el.hidden&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
 const isMember=()=>auth()==='member';
 const isHome=()=>!!(intro&&!intro.hidden&&intro.dataset.cbView==='home');
 const publicPage=()=>!!(intro&&!intro.hidden&&!isMember());
 const editing=()=>!!(document.activeElement?.matches('input,textarea,select,[contenteditable="true"],[role="textbox"]')||window.visualViewport?.height<window.innerHeight*.72);
 const authPage=()=>location.hash==='#auth-section'||intro?.dataset.cbView==='auth';
 const privateSensitive=()=>Array.from(document.querySelectorAll('#panel-admin:not([hidden]),dialog[open]:not(.cb-max-chat),[aria-modal="true"]:not([hidden]):not(.cb-max-tour-modal)')).some(visible);
 const context=()=>({home:isHome()&&!isMember(),visible:document.visibilityState==='visible',reducedMotion:mq.matches||animationPaused});
 let model=new MaxFallback(document,window),host=null,wantsModel=false,tour,tourUI,chat;
 const modelProxy={isReady:()=>model?.isReady()===true,get renderer(){return model?.renderer},attach(el){host=el;model?.attach(el)},setVisible(v){wantsModel=!!v;model?.setVisible(v)},stop(){model?.stop()},play:(a,o)=>model?.play(a,o)??Promise.resolve(false),footPoint:()=>model?.footPoint?.()||null,moveToward:(dir,opt)=>model?.moveToward(dir,opt)??Promise.resolve(false)};
 const faceProxy={get coverage(){return model?.face?.coverage||{visemes:[],eyes:0}},setViseme:(...v)=>model?.face?.setViseme(...v),resetVoice:()=>model?.face?.resetVoice()};
 const recorded=createRecordedVoice(window,faceProxy,{...voiceFiles,...extraVoiceFiles}),preVoice=createRecordedVoice(window,faceProxy,preVoiceFiles);
 const voice=createNeutralIntroVoice(window,recorded,{isAuthorized:()=>tour?.state().consent===true});
 function sprite(name){const src=media(mq.matches||animationPaused?'portrait':name);if(image.getAttribute('src')!==src)image.src=src}
 function hideNotice(){memberMarker?.classList.remove('cb-max-member-highlight');memberMarker=null;notice.hidden=true;delete notice.dataset.kind;chatLaunch.dataset.alert='false';if(noticeTimer!==null)clearTimeout(noticeTimer);noticeTimer=null;sprite('idle')}
 function link(text,href,mode){const a=make('a',text);a.href=href;if(mode)a.dataset.authMode=mode;return a}
 function button(text,fn){const b=make('button',text);b.type='button';b.addEventListener('click',fn);return b}
 function requestTour(){chat?.close();if(isMember()){startMemberGuide();return}replayRequested=true;if(!isHome())location.hash='#contenido-principal';else checkEntry()}
 function showNotice(kind){
  if(kind==='member'){
   const home=document.querySelector('#cb-member-home');if(!visible(home)||memberWelcome?.isConnected)return;
   memberWelcome=make('aside',null,'cb-max-member-welcome');const a=make('img');a.src=media('portrait');a.alt='Max Caimán';const copy=make('div');copy.append(make('strong','¡Bienvenido a tu tribuna!'),make('p','Ya eres parte de Colombia Barrista. Explora todos los servicios disponibles.'),button('Recorrer mi perfil',startMemberGuide));const x=button('×',()=>{memberWelcome?.remove();memberWelcome=null});x.setAttribute('aria-label','Cerrar bienvenida de Max');memberWelcome.append(a,copy,x);home.prepend(memberWelcome);return;
  }
  if(!visible(dock)||tour?.state().active||chatOpen||editing()||privateSensitive())return;
  hideNotice();notice.dataset.kind=kind;noticeHeading.textContent=kind==='idle'?'¡Tiempo, barrista!':'Max Caimán';
  if(kind==='idle'){noticeText.textContent='¿Todo bien? ¿En qué te puedo ayudar hoy?';actions.replaceChildren(button('Pregúntame',()=>chat.open()));chatLaunch.dataset.alert='true';sprite('turn');noticeTimer=setTimeout(()=>{if(!notice.hidden){sprite('jump');noticeTimer=setTimeout(()=>{if(!notice.hidden)sprite('idle')},1600)}},1900)}
  else if(kind==='member'){noticeText.textContent='¡Ya estás dentro de Colombia Barrista! Puedo orientarte sobre los servicios de la comunidad.';actions.replaceChildren(button('Recorrer mi perfil',startMemberGuide),button('Necesito ayuda',()=>chat.open()),link('Mi perfil','#auth-section'))}
  else if(kind==='complete'){noticeText.textContent='¡Listo! Ya puedes recorrer Colombia Barrista. Si quieres participar, crea tu cuenta o ingresa.';actions.replaceChildren(link('Registrarme','#auth-section','register'),link('Ya tengo cuenta','#auth-section','login'),button('Explorar la plataforma',()=>idle.dismiss()))}
  else{noticeText.textContent=prefs.knownMember()?'¡Qué bueno verte de nuevo! Ingresa a tu cuenta para disfrutar los servicios.':'¡Bienvenido de nuevo! Ingresa si ya tienes cuenta o regístrate para acceder a los servicios.';actions.replaceChildren(link('Iniciar sesión','#auth-section','login'),link('Registrarme','#auth-section','register'),button('Explorar',()=>idle.dismiss()))}
  notice.hidden=false;
 }
 function fitDock(){
  if(tourUI?.active()){tourUI.reflow();return}
  const head=document.querySelector('#public-header,header'),headBox=head?.getBoundingClientRect(),nav=document.querySelector('.cb-ball-nav:not([hidden])'),bottom=document.querySelector('.cb-bottom-nav:not([hidden])');
  const boxes=nav?[nav,...nav.querySelectorAll('a,button')].map(e=>e.getBoundingClientRect()):[];
  const top=Math.max(8,Math.ceil(headBox?.bottom??0)+5),floor=Math.min(window.visualViewport?.height??innerHeight,visible(bottom)?bottom.getBoundingClientRect().top:innerHeight)-8;
  const upperEnd=boxes.length?Math.min(...boxes.map(b=>b.top))-8:floor;
  const lowerStart=boxes.length?Math.max(...boxes.map(b=>b.bottom))+8:floor;
  const upper=upperEnd-top,lower=floor-lowerStart,useLower=upper<64&&lower>=64;
  dock.style.setProperty('--cb-max-top',(useLower?lowerStart:top)+'px');dock.style.setProperty('--cb-max-width',innerWidth>=1376?'68px':'60px');dock.style.setProperty('--cb-max-edge',innerWidth>=1376?'4px':'2px');
  dock.style.maxHeight=Math.max(0,useLower?lower:upper)+'px';
  // Keep the companion accessible in the member home, not in private admin forms.
  dock.hidden=(!publicPage()&&!isMember())||privateSensitive()||editing()||(useLower?lower:upper)<56;
  if(dock.hidden)hideNotice();
 }
 const playingMedia=()=>Array.from(document.querySelectorAll('audio,video')).some(el=>!el.paused&&!el.ended&&(el.tagName==='AUDIO'||(!el.closest('.cb-home-carousel')||!el.muted))&&el.readyState>1);
 const canIdle=()=>!playingMedia()&&!disposed&&!tour?.state().active&&!tourUI?.active()&&memberGuideIndex<0&&!chatOpen&&document.visibilityState==='visible'&&!editing()&&(!authPage()||isMember())&&!privateSensitive()&&visible(dock);
 const idle=idleReminder({canNotify:canIdle,show:()=>showNotice('idle'),hide:hideNotice});
 const memberSteps=[
  ['#cb-member-title','Este es tu espacio de Colombia Barrista, con la identidad de tu comunidad.'],
  ['#cb-member-home .cb-member-settings','Personaliza tu nombre visible, ciudad, equipo y avatar si quieres.'],
  ['#cb-member-home .cb-member-grid','Estas tarjetas abren las secciones de la plataforma. Radio es solo uno de los servicios.'],
  ['#cb-member-home a[href="/ayuda-juridica"]','Aquí encuentras orientación y rutas oficiales de ayuda jurídica.'],
  ['#cb-member-home .cb-member-service','Desde aquí accedes a la radio y al chat según los permisos de tu cuenta.'],
  ['#sessionPanel .cb-member-return','Con este botón puedes volver a la portada sin cerrar tu sesión.']
 ];
 function endMemberGuide(){memberGuideIndex=-1;memberMarker?.classList.remove('cb-max-member-highlight');memberMarker=null;idle.reset()}
 function renderMemberGuide(i){
  if(!isMember()){endMemberGuide();return}const steps=memberSteps.filter(([sel])=>visible(document.querySelector(sel)));
  if(!steps.length){memberGuideIndex=0;return}if(i>=steps.length){endMemberGuide();return}
  memberGuideIndex=Math.max(0,i);hideNotice();const [sel,copy]=steps[memberGuideIndex];memberMarker=document.querySelector(sel);memberMarker.classList.add('cb-max-member-highlight');
  memberMarker.scrollIntoView?.({block:'nearest',behavior:mq.matches?'instant':'smooth'});
  noticeHeading.textContent='Tu recorrido · '+(memberGuideIndex+1)+'/'+steps.length;noticeText.textContent=copy;
  actions.replaceChildren(button(memberGuideIndex===steps.length-1?'Finalizar':'Siguiente',()=>renderMemberGuide(memberGuideIndex+1)));notice.hidden=false;memberGuideSeen=true;
 }
 function startMemberGuide(){if(!isMember())return;idle.pause();memberGuideIndex=0;if(!visible(document.querySelector('#cb-member-home')))location.hash='#auth-section';else renderMemberGuide(0)}
 noticeX.addEventListener('click',()=>{if(memberGuideIndex>=0)endMemberGuide();else idle.dismiss()});
 function authGuide(mode){
  if(isMember())return;registrationIntent=mode==='register';const form=document.querySelector(mode==='register'?'#formRegister':'#formLogin');if(!form)return;
  registrationGuide?.remove();registrationGuide=make('aside',null,'cb-max-reg-guide');const avatar=make('img');avatar.src=media('portrait');avatar.alt='Max Caimán';avatar.width=45;avatar.height=54;const body=make('div');body.append(make('strong',mode==='register'?'Max te acompaña en tu registro':'Ingresa a tu cuenta'),make('p',mode==='register'?'Escribe tus datos en el formulario oficial. Elige tu equipo; la barra es opcional. Al finalizar, confirma tu correo si te lo solicitan. No compartas contraseñas con Max.':'Usa tu correo y contraseña en el formulario oficial. Si tienes problemas, utiliza las opciones de acceso disponibles.'));
  const dismiss=button('× Cerrar',()=>{registrationGuide.remove();registrationGuide=null});dismiss.setAttribute('aria-label','Cerrar orientación de registro');registrationGuide.append(avatar,body,dismiss);form.prepend(registrationGuide);
 }
 document.addEventListener('click',e=>{const a=e.target.closest?.('#cb-max-ux-notice a[data-auth-mode]');if(!a)return;authGuide(a.dataset.authMode);window.dispatchEvent(new CustomEvent('cb-max-auth-request',{detail:a.dataset.authMode}))});
 window.addEventListener('cb-max-auth-request',e=>{if(['register','login'].includes(e.detail))authGuide(e.detail)});

 tourUI=createTourUI({dock,launch,slot,model:modelProxy,voice,onPause:()=>tour.state().paused?tour.resume():tour.pause(),onSkip:()=>tour.skip(),onClose:()=>{if(isMember())tour.skip()},allowClose:()=>isMember(),onNext:()=>tour.next(),onPrevious:()=>tour.previous(),onVoice:()=>saveVoice(tour.setConsent(!tour.state().consent))});
 emergencyUnlock=()=>{try{tourUI?.dispose();idle.dispose()}finally{dock.remove()}};
 // Preserve the existing historical ball order, audio, and 24 original windows. Registration is
 // offered directly before the tour, via the welcome card actions, not via a fake click.
 const first={id:'00-bienvenida',title:'Bienvenido a Colombia Barrista',caption:'¡Hola! Soy Max Caimán.',speech:NEUTRAL_INTRO_STEPS['00-bienvenida'],selectors:['.cb-national-primary','#public-header a[href="#auth-section"]']};
 // First welcome covers identity, benefits and registration. Keep all 24 original
 // explanations, recorded voices, target mappings and 23 chronological balls.
 const introSteps=[first,...TOUR_STEPS];
 tour=createTour({steps:introSteps,ui:tourUI,findTarget:tourUI.findTarget,context,model:modelProxy,voice,preVoice,
  onEvent(name){if(name==='tour-step')mountWelcomeActions()},
  onEnd(reason){if(reason==='complete'||reason==='critical-summary')prefs.finish('complete');if(reason==='skipped')prefs.finish('skipped');chatLaunch.hidden=false;fitDock();idle.reset();if(reason==='complete')showNotice('complete')},
 });
 tour.setConsent(readVoice());
 const unlock=mountMemberUnlock({isMember,canSpeak:()=>tour.state().consent&&!playingMedia(),onStop:()=>voice.stop(),onSpeak:()=>voice.play({id:'00-desbloqueo',speech:NEUTRAL_INTRO_STEPS['00-desbloqueo']})});
 function startTour(detailed=false){if(!context().home||tour.state().active||opening)return false;opening=true;hasStarted=true;idle.pause();chatLaunch.hidden=true;const ok=tour.start(introSteps);opening=false;if(!ok&&!tourUI.active()){chatLaunch.hidden=false;fitDock();idle.reset()}return ok}
 chat=mountLocalChat({launcher:chatLaunch,onOpen:()=>{chatOpen=true;idle.pause()},onClose:()=>{chatOpen=false;idle.reset()}});
 const chatDialog=document.querySelector('.cb-max-chat');const extra=make('div');extra.append(button('Recorrido completo',requestTour),button('Pausar animación',e=>{animationPaused=!animationPaused;sprite('idle');e.currentTarget.textContent=animationPaused?'Activar animación':'Pausar animación'}));extra.className='cb-max-replay-actions';const maxHistory=make('details');maxHistory.append(make('summary','Conoce la historia de Max'),make('p','Max Caimán nació en marzo de 1994 para acompañar a la Selección Colombia en el Mundial de Estados Unidos. Su historia llegó a los aficionados en historietas y álbumes. Esta es una recreación educativa no oficial.'));chatDialog?.append(extra,maxHistory);
 // The first visitor has exactly the navigation, audio and auth controls.
 // Registration/login only on the first explanation. No guest X.
 const welcomeActions=make('div',null,'cb-max-welcome-actions');
 welcomeActions.append(link('Registrarme','#auth-section','register'),link('Ya tengo cuenta','#auth-section','login'));
 let firstRevealed=false;
 function mountWelcomeActions(){
  const modal=document.querySelector('.cb-max-tour-modal');const active=tour.state().active;
  if(!active||isMember()||tour.state().index!==0){welcomeActions.hidden=true;firstRevealed=false;return}
  if(modal&&modal.lastElementChild!==welcomeActions)modal.append(welcomeActions);
  welcomeActions.hidden=false;
  if(tour.current()?.id==='00-bienvenida'&&!firstRevealed){firstRevealed=true;tourUI.reveal()}
 }
 welcomeActions.addEventListener('click',e=>{const a=e.target.closest?.('a[data-auth-mode]');if(!a)return;const mode=a.dataset.authMode;tour.stop('account-navigation');window.dispatchEvent(new CustomEvent('cb-max-auth-request',{detail:mode}))});
 function checkEntry(){
  if(disposed||opening)return;const state=auth(),previous=lastAuth;lastAuth=state;
  if(state==='member'){registrationGuide?.remove();registrationGuide=null;prefs.decision('member');if(tour.state().active)tour.stop('member');chatLaunch.hidden=false;fitDock();if(registrationIntent)registrationIntent=false;if(memberGuideIndex>=0&&visible(document.querySelector('#cb-member-home'))&&notice.hidden)renderMemberGuide(memberGuideIndex);else if(!invited&&visible(document.querySelector('#cb-member-home'))){invited=true;showNotice('member')}return}
  if(memberGuideIndex>=0)endMemberGuide();memberWelcome?.remove();memberWelcome=null;
  if(state==='unknown'&&!authDeadline)return;
  if(!isHome()||document.visibilityState!=='visible')return;
  if(replayRequested){replayRequested=false;startTour(true);mountWelcomeActions();return}
  if(tour.state().active){mountWelcomeActions();return}
  if(prefs.decision(state)==='first'&&!hasStarted){startTour();mountWelcomeActions()}
  else if(!invited&&!hasStarted){invited=true;chatLaunch.hidden=false;fitDock();idle.reset();showNotice('returning')}
 }
 function reflow(){fitDock();checkEntry()}
 const visibility=()=>{tour.visibility();idle.reset();if(document.visibilityState==='visible')checkEntry()};
 const listeners=[],on=(target,name,fn,opts)=>{target?.addEventListener(name,fn,opts);listeners.push(()=>target?.removeEventListener(name,fn,opts))};
 on(window,'resize',()=>{reflow();idle.reset()});on(window.visualViewport,'resize',()=>{reflow();idle.reset()});
 on(window,'hashchange',()=>{reflow();idle.reset()});for(const name of ['play','pause','ended'])on(document,name,()=>{if(memberGuideIndex<0&&!tour.state().active)idle.reset()},true);on(document,'visibilitychange',visibility);on(window,'focus',()=>idle.reset());on(window,'blur',()=>idle.pause());on(mq,'change',()=>{sprite('idle');idle.reset()});
 let lastPointer=null;on(document,'pointermove',e=>{if(!e.isTrusted||e.pointerType!=='mouse'||dock.contains(e.target)||!notice.hidden)return;const p=[e.clientX,e.clientY];if(!lastPointer||Math.hypot(p[0]-lastPointer[0],p[1]-lastPointer[1])>=5){lastPointer=p;if(!tour.state().active&&memberGuideIndex<0)idle.reset()}},{passive:true});
 for(const name of ['pointerdown','keydown','wheel','touchstart','focusin','scroll'])on(document,name,e=>{if(e.isTrusted&&!dock.contains(e.target)&&!chatDialog?.contains(e.target)&&!tour.state().active&&memberGuideIndex<0)idle.reset()},{passive:true,capture:true});
 const observer=new MutationObserver(records=>{if(records.some(r=>r.target===document.documentElement||r.target===intro||r.target===sessionPanel||(!dock.contains(r.target)&&!r.target.closest?.('.cb-max-tour-modal,#cb-max-tour-guard,.cb-max-tour-halo,.cb-max-chat')))){reflow();if(memberGuideIndex<0){if(!canIdle())idle.pause();else idle.schedule()}}});
 observer.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['hidden','data-cb-view','data-cb-auth-state','open']});
 entryTimer=setTimeout(()=>{authDeadline=true;checkEntry()},2000);
 // Keep the first-only actions synchronized with the transition.
 const welcomeWatch=setInterval(()=>{if(tour.state().active)mountWelcomeActions();else welcomeActions.hidden=true},300);
 fitDock();checkEntry();idle.schedule();
 dock.dataset.modelStatus='fallback-rendered';try{const live=await MaxRenderer.create({document,window});if(disposed){live.dispose();return}model.dispose();model=live;if(host)model.attach(host);model.setVisible(wantsModel);dock.dataset.modelStatus='loaded';modelReady=true}catch{dock.dataset.modelStatus='fallback-rendered'}
 const dispose=()=>{if(disposed)return;disposed=true;clearTimeout(entryTimer);clearInterval(welcomeWatch);observer.disconnect();listeners.forEach(f=>f());idle.dispose();unlock.dispose();tour.dispose();tourUI.dispose();chat.dispose();model?.dispose();dock.remove()};on(window,'pagehide',e=>{if(!e.persisted)dispose()});
}
