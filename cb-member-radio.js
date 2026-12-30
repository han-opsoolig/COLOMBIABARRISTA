/* Member radio continuity: one existing stream controller and media element.
 * No second audio, network request, provider change, autoplay or stored user data. */
(() => {
 'use strict';
 const mount=()=>{
  const d=document,w=window,get=id=>d.getElementById(id);
  const card=get('cb-member-radio-card'),player=get('account-radio-player'),audio=get('trib-audio'),preference=get('account-radio-enabled');
  const mainPlay=get('trib-account-play');
  if(!card||!player||!audio||!preference||!mainPlay||get('cb-member-radio-dock'))return;
  const session=get('sessionPanel'),listener=get('account-listener'),tribuna=get('member-tribuna'),radio=get('radio-al-aire');
  const mode=get('trib-mode'),track=get('trib-track'),artist=get('trib-artist');
  if(!session||!listener||!tribuna||!radio||!mode||!track||!artist)return;
  const node=(tag,cls,text='')=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
  const button=(cls,label)=>{const b=node('button',cls,label);b.type='button';return b;};
  const clean=v=>typeof v==='string'?v.trim().slice(0,180):'';
  const eligible=()=>preference.checked&&!session.hidden&&!listener.hidden&&!tribuna.hidden&&!radio.hidden&&!player.hidden;
  const source=()=>audio.hasAttribute('src');
  const anchor=node('div','cb-radio-inline-slot');
  player.before(anchor);
  const radioAnchor=node('div','cb-radio-room-anchor');radio.querySelector('.trib-radio__actions')?.after(radioAnchor);
  const dock=node('aside','cb-member-radio-dock');
  dock.id='cb-member-radio-dock';dock.hidden=true;dock.setAttribute('aria-label','Radio Barrista minimizada');
  const dockHeading=node('h2','cb-radio-dock-heading','Radio Barrista');
  const dockClose=button('cb-radio-dock-close','×');
  dockClose.setAttribute('aria-label','Cerrar reproductor y detener radio');
  dock.append(dockHeading,dockClose);d.body.append(dock);
  const more=button('cb-radio-inline-open','Mostrar controles');
  more.hidden=true;
  const note=node('p','cb-radio-continuity-note','La radio continúa al cambiar de sección dentro de esta página. Al abrir otra página, cerrar sesión o recargar, se detiene.');
  anchor.append(more,note);
  const transport=node('div','cb-radio-transport');
  const controls=node('div','cb-radio-extra-controls');
  const volumeLabel=node('label','cb-radio-volume','Volumen');
  const volume=node('input','cb-radio-volume-slider');volume.type='range';volume.min='0';volume.max='100';volume.step='1';
  volume.value=String(Math.round(audio.volume*100));volume.setAttribute('aria-label','Volumen de Radio Barrista');
  const volumeValue=node('output','cb-radio-volume-value',volume.value+'%');volumeLabel.append(volume,volumeValue);
  const minimize=button('cb-radio-minimize','Minimizar');minimize.hidden=true;
  const metadata=node('div','cb-radio-member-meta');
  const current=node('strong','cb-radio-track');
  const station=node('span','cb-radio-station');
  const details=node('span','cb-radio-program');
  metadata.append(current,station,details);
  transport.append(mainPlay,volumeLabel);
  controls.append(minimize);
  player.prepend(metadata,transport);player.append(controls);
  let engaged=false,manualDock=false,inlineVisible=true,extraInfo=null;
  const setVolume=()=>{
   volume.value=String(Math.round(audio.muted?0:audio.volume*100));
   volumeValue.textContent=volume.value+'%';
  };
  function renderMeta(){
   if(!eligible()){
    current.textContent=station.textContent=details.textContent='';return;
   }
   current.textContent=clean(track.textContent)||'Tema sin confirmar';
   station.textContent=[clean(mode.textContent)||'Estado sin confirmar',!artist.hidden&&clean(artist.textContent)].filter(Boolean).join(' · ');
   const info=extraInfo?.mode===clean(mode.textContent)?extraInfo:null;
   details.textContent=[info?.program&&('Programación: '+info.program),info?.dj&&('DJ: '+info.dj)].filter(Boolean).join(' · ');
  }
  function radioVisible(){return d.documentElement.dataset.cbMemberView!=='public'&&['#member-tribuna','#member-chat','#radio-al-aire','#chat-en-vivo'].includes(w.location.hash)&&!!radioAnchor.parentElement;}
  function homeVisible(){
   return d.documentElement.dataset.cbMemberView!=='public'&&
    ['', '#cb-member-home','#cb-member-radio-card','#account-listener','#sessionPanel','#auth-section'].includes(w.location.hash);
  }
  function restore(){
   const target=eligible()&&radioVisible()?radioAnchor:anchor;
   if(player.previousElementSibling!==target)target.after(player);
   radio.classList.toggle('cb-radio-controls-here',target===radioAnchor);
   dock.hidden=true;more.hidden=true;
   d.body.classList.remove('cb-radio-docked');
   minimize.textContent='Minimizar';
   minimize.setAttribute('aria-pressed','false');
  }
  function showDock(){
   if(player.parentElement!==dock)dock.append(player);
   radio.classList.remove('cb-radio-controls-here');
   dock.hidden=false;more.hidden=false;
   d.body.classList.add('cb-radio-docked');
   minimize.textContent='Ampliar';
   minimize.setAttribute('aria-pressed','true');
  }
  function reset(){
   engaged=false;manualDock=false;extraInfo=null;
   minimize.hidden=true;restore();renderMeta();
  }
  function reconcile(){
   if(!eligible()){
    // Existing role logic already stops media. Fail closed even if its DOM
    // authorization changes independently before its stop event is delivered.
    if(engaged||source())w.dispatchEvent(new Event('cb-radio-stop'));
    reset();return;
   }
   if(source())engaged=true;
   minimize.hidden=!engaged;
   renderMeta();
   if(engaged&&(manualDock||(!homeVisible()&&!radioVisible())||(homeVisible()&&!inlineVisible)))showDock();
   else restore();
  }
  function expand(){
   if(!eligible())return;
   manualDock=false;inlineVisible=true;
   if(!homeVisible()&&!radioVisible())w.location.hash='#cb-member-home';
   restore();
   // Keep focus on the same reused play button; do not restart playback.
   requestAnimationFrame(()=>{if(eligible()&&player.parentElement!==dock){(radioVisible()?radio:card).scrollIntoView({block:'start'});mainPlay.focus({preventScroll:true});}});
  }
  minimize.addEventListener('click',e=>{
   if(!e.isTrusted||!eligible()||!engaged)return;
   if(player.parentElement===dock){expand();return;}
   manualDock=true;reconcile();minimize.focus({preventScroll:true});
  });
  more.addEventListener('click',e=>{if(e.isTrusted)expand();});
  dockClose.addEventListener('click',e=>{
   if(!e.isTrusted)return;
   w.dispatchEvent(new Event('cb-radio-stop'));
   reset();
   if(homeVisible()&&eligible())mainPlay.focus({preventScroll:true});
  });
  volume.addEventListener('input',()=>{
   if(!eligible())return;
   audio.volume=Math.max(0,Math.min(1,Number(volume.value)/100));audio.muted=false;setVolume();
  });
  audio.addEventListener('volumechange',setVolume);
  audio.addEventListener('playing',reconcile);
  preference.addEventListener('change',()=>{
   if(!preference.checked)w.dispatchEvent(new Event('cb-radio-stop'));
   reconcile();
  });
  w.addEventListener('cb-radio-stop',reset);
  w.addEventListener('cb-radio-refresh',reconcile);
  w.addEventListener('cb-station-info',e=>{
   if(!eligible()){extraInfo=null;renderMeta();return;}
   const i=e.detail;
   extraInfo={mode:clean(i?.mode),program:clean(i?.program),dj:clean(i?.dj)};
   renderMeta();
  });
  w.addEventListener('hashchange',reconcile);
  w.addEventListener('pagehide',()=>{
   if(engaged||source())w.dispatchEvent(new Event('cb-radio-stop'));
   reset();
  });
  w.addEventListener('pageshow',reconcile);
  const observer=new MutationObserver(reconcile);
  for(const el of [session,listener,tribuna,radio,player])observer.observe(el,{attributes:true,attributeFilter:['hidden']});
  observer.observe(d.documentElement,{attributes:true,attributeFilter:['data-cb-member-view']});
  observer.observe(audio,{attributes:true,attributeFilter:['src']});
  const infoObserver=new MutationObserver(renderMeta);
  for(const el of [mode,track,artist])infoObserver.observe(el,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden']});
  if(typeof IntersectionObserver==='function'){
   const visibleObserver=new IntersectionObserver(([entry])=>{inlineVisible=entry.isIntersecting;reconcile();},{threshold:0});
   visibleObserver.observe(anchor);
  }
  reconcile();
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
