// Visual welcome only. The host has already verified the account/session.
const allowed=new Set(['#contenido-principal','#cb-home-categories','#cb-member-home','#auth-section','#inicio','#guia-radio','#member-tribuna','#member-chat','#tribuna-publica','#noticias-barristas','#agenda-nacional','#emprendimientos-barristas','#participacion-ciudadana','#ecosistema','#cultura-tribuna','#explora-barrismo','#redes','#proyecto','#lanzamiento','#cards-profile','#team-route','#weekly-travel']);
const ballId=/^(?:cuju|stirling|1930|1934|1938|1950|1954|1958|1962|1966|1970|1974|1978|1982|1986|1990|1994|1998|2002|2006|2010|2014|2018|2022|2026)$/;
export function normalizeMemberReturn(value){
 const target=typeof value?.target==='string'&&allowed.has(value.target)?value.target:'';
 const ball=target==='#inicio'&&typeof value?.ball==='string'&&ballId.test(value.ball)?value.ball:'';
 return {target,ball};
}
export function mountMemberUnlock({d=document,w=window,isMember=()=>d.documentElement.dataset.cbAuthState==='member',onSpeak=()=>{},onStop=()=>{},canSpeak=()=>false}={}){
 const css=d.createElement('link');css.rel='stylesheet';css.href='/max-ux/unlock.css';d.head.append(css);
 const mk=(tag,text,cls)=>{const n=d.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
 const modal=mk('dialog',null,'cb-world-unlock');modal.id='cb-world-unlock';modal.setAttribute('aria-labelledby','cb-world-unlock-title');
 const close=mk('button','×','cb-world-unlock-close');close.type='button';close.setAttribute('aria-label','Cerrar bienvenida de miembro');
 const stage=mk('div',null,'cb-world-stage');stage.setAttribute('aria-hidden','true');
 const lights=mk('div',null,'cb-world-lights'),flags=mk('div',null,'cb-world-flags'),left=mk('div',null,'cb-world-door cb-world-door-left'),right=mk('div',null,'cb-world-door cb-world-door-right');
 const max=mk('img');max.alt='';max.width=96;max.height=112;max.src='/max-caiman/fallback/portrait.webp';
 stage.append(lights,flags,max,left,right);
 const kicker=mk('p','DESBLOQUEA EL MUNDO BARRISTA','cb-world-kicker'),title=mk('h2','¡Te damos la bienvenida!');title.id='cb-world-unlock-title';
 const message=mk('p','Has desbloqueado el Mundo Barrista. Ahora puedes disfrutar de los contenidos y servicios de nuestra comunidad.');message.setAttribute('role','status');
 const items=mk('ul',null,'cb-world-categories');for(const s of ['Radio y comunidad','Equipo y rutas','Cultura y colecciones','Servicios y orientación'])items.append(mk('li','✓ '+s));
 const enter=mk('button','ENTRAR A MI MUNDO BARRISTA','cb-world-enter');enter.type='button';
 modal.append(close,stage,kicker,title,message,items,enter);d.body.append(modal);
 let intent={},presented=false,animationTimer=null,focusTimer=null;
 const clear=()=>{if(animationTimer!==null)w.clearTimeout(animationTimer);if(focusTimer!==null)w.clearInterval(focusTimer);animationTimer=focusTimer=null;max.src='/max-caiman/fallback/portrait.webp'};
 function navigate(value){
  if(!isMember())return false;
  const {target,ball}=normalizeMemberReturn(value);clear();
  w.location.hash=target||'#cb-member-home';
  if(ball){
   let attempts=0;focusTimer=w.setInterval(()=>{
    if(!isMember()||++attempts>40){w.clearInterval(focusTimer);focusTimer=null;return}
    const root=d.querySelector('#cb-ball-collection');const button=root?.querySelector('[data-cb-collect-id="'+ball+'"]');
    if(!button||root.dataset.collectionAccess!=='registered')return;
    w.clearInterval(focusTimer);focusTimer=null;button.scrollIntoView?.({block:'center',behavior:'instant'});button.focus?.({preventScroll:true});
    // The user's explicit registration/entry selection is restored. Existing
    // collection handler still validates the actual API for this exact item.
    if(!button.disabled)button.click();
   },200);
  }
  return true;
 }
 function closeDialog(){clear();if(modal.open){onStop();modal.close()}}
 function present(value){if(!isMember()||presented||modal.open)return false;
  presented=true;intent=normalizeMemberReturn(value);const g=typeof value?.greeting==='string'?value.greeting.trim().slice(0,75):'';
  const name=g.replace(/^¡?Hola,\s*/i,'').replace(/[!¡]+$/,'').trim();title.textContent=name?'¡Te damos la bienvenida, '+name+'!':'¡Te damos la bienvenida!';
  const reduced=w.matchMedia('(prefers-reduced-motion: reduce)').matches;max.src=reduced?'/max-caiman/fallback/portrait.webp':'/max-caiman/fallback/jump.webp';
  modal.showModal();enter.focus({preventScroll:true});animationTimer=w.setTimeout(()=>{max.src='/max-caiman/fallback/portrait.webp';animationTimer=null},2100);
  if(canSpeak())void Promise.resolve(onSpeak()).catch(()=>{});return true;
 }
 enter.addEventListener('click',()=>{const next=intent;closeDialog();navigate(next)});
 close.addEventListener('click',()=>{const next=intent;closeDialog();navigate(next)});
 modal.addEventListener('cancel',e=>{e.preventDefault();const next=intent;closeDialog();navigate(next)});
 const onUnlock=e=>{const value=e.detail;delete w.__CB_MEMBER_UNLOCK_PENDING;present(value)};
 const onReturn=e=>{const value=e.detail;delete w.__CB_MEMBER_RETURN_PENDING;if(isMember()&&!modal.open)navigate(value)};
 w.addEventListener('cb-member-unlocked',onUnlock);w.addEventListener('cb-member-return-request',onReturn);
 const check=()=>{if(!isMember()){closeDialog();presented=false;return}
 if(w.__CB_MEMBER_UNLOCK_PENDING){const value=w.__CB_MEMBER_UNLOCK_PENDING;delete w.__CB_MEMBER_UNLOCK_PENDING;present(value)}
 if(w.__CB_MEMBER_RETURN_PENDING&&!modal.open){const value=w.__CB_MEMBER_RETURN_PENDING;delete w.__CB_MEMBER_RETURN_PENDING;navigate(value)}};
 const observer=new MutationObserver(check);observer.observe(d.documentElement,{attributes:true,attributeFilter:['data-cb-auth-state']});check();
 w.addEventListener('pagehide',()=>closeDialog());
 return {present,navigate,dispose(){observer.disconnect();w.removeEventListener('cb-member-unlocked',onUnlock);w.removeEventListener('cb-member-return-request',onReturn);closeDialog();modal.remove();css.remove()}};
}
