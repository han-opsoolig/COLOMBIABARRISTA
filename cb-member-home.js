/* Mi perfil: preferencias propias, nunca roles, permisos, monedas ni datos de otras cuentas. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const avatars = Object.freeze({'hincha-hombre':'/hincha_hombre-320.webp','hincha-mujer':'/hincha_mujer-320.webp',balon:'/ball-1970.svg'});
  const text = (value, limit) => typeof value==='string' && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(value) ? value.trim().slice(0,limit) : '';
  const key = value => text(value,180).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/^\s*\d+\.\s*/, '').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const imagePath = value => Object.hasOwn(avatars,value) ? avatars[value] : '';
  let client=null, clubs=[], current=null, epoch=0, pending=false, dirty=false, snapshot='';
  const fields = () => ['cb-member-nickname','cb-member-city','cb-member-avatar','cb-member-team','cb-member-barra'].map(byId).filter(Boolean);
  const setStatus = value => { const target=byId('cb-member-status'); if(target)target.textContent=value; };
  const option = (value,label) => { const o=document.createElement('option');o.value=value;o.textContent=label;return o; };
  function preview(value, fallback=true) {
    const img=byId('cb-member-avatar-preview'); if(!img)return;
    const path=imagePath(value)||(fallback?avatars.balon:'');
    img.hidden=!path;
    if(path)img.setAttribute('src',path); else img.removeAttribute('src');
  }
  function teamFor(value) {return clubs.find(([id,name])=>key(id)===key(value)||key(name)===key(value));}
  function renderGroups(teamId, groupKey='') {
    const select=byId('cb-member-barra'); if(!select)return;
    const team=clubs.find(([id])=>id===teamId);
    select.replaceChildren(option('','Sin barra'),...(team?.[2]||[]).map(([id,name])=>option(id,name)));
    select.value=(team?.[2]||[]).some(([id])=>id===groupKey)?groupKey:'';
  }
  function lock(value) {
    for(const field of fields())field.disabled=value;
    const button=byId('cb-member-form')?.querySelector('button[type="submit"]'); if(button)button.disabled=value;
  }
  function clear(){
    ++epoch; current=null; pending=false; dirty=false; snapshot='';
    const panel=byId('cb-member-home'); if(panel)panel.hidden=true;
    for(const field of fields()){if(field.type==='checkbox')field.checked=true;else field.value='';}
    renderGroups('');preview('',false);setStatus('');lock(true);
    const name=byId('cb-member-display-name');if(name)name.textContent='';
    const summary=byId('cb-member-summary');if(summary)summary.textContent='';
  }
  function values(user){
    const m=user?.user_metadata||{}, team=teamFor(m.equipo_favorito);
    const group=(team?.[2]||[]).find(([id,name,...aliases])=>m.barra_key?m.barra_key===id:!!key(m.barra_oficial)&&[name,...aliases].some(v=>key(v)===key(m.barra_oficial)));
    return [text(m.cb_member_nickname,40),text(m.cb_member_city,80),imagePath(m.cb_member_avatar)?m.cb_member_avatar:'',team?.[0]||'',group?.[0]||''];
  }
  function setAccount(user, allowed) {
    if(!client||allowed!==true||!user?.id||user.is_anonymous){clear();return;}
    const panel=byId('cb-member-home');if(!panel)return;
    if(current?.id!==user.id){clear();current=user;}
    else current=user;
    const next=values(user), serial=JSON.stringify(next);
    if(serial!==snapshot&&!dirty&&!pending){
      const [nick,city,avatar,team,group]=next;
      for(const [id,value] of [['cb-member-nickname',nick],['cb-member-city',city],['cb-member-avatar',avatar],['cb-member-team',team]]){
        const f=byId(id);if(f)f.value=value;
      }
      renderGroups(team,group);preview(avatar);
      const name=byId('cb-member-display-name');if(name)name.textContent='¡Hola, '+(nick||'barrista')+'!';
      const summary=byId('cb-member-summary');
      const teamName=clubs.find(([id])=>id===team)?.[1];
      if(summary)summary.textContent=[teamName&&('Equipo: '+teamName),city&&('Ciudad: '+city)].filter(Boolean).join(' · ');
      snapshot=serial;
    }
    panel.hidden=false;
    lock(pending);
  }
  function payload(){
    const nick=byId('cb-member-nickname'),city=byId('cb-member-city'),av=byId('cb-member-avatar');
    const data={};
    for(const [field,prop,max] of [[nick,'cb_member_nickname',40],[city,'cb_member_city',80]]){
      if(!field)continue;
      const raw=field.value.trim(),clean=text(raw,max);
      if(clean!==raw)throw Error('invalid');
      data[prop]=clean;
    }
    if(av){if(av.value&&!imagePath(av.value))throw Error('invalid');data.cb_member_avatar=av.value;}
    const teamEl=byId('cb-member-team'),groupEl=byId('cb-member-barra');
    if(teamEl?.value){
      const team=clubs.find(([id])=>id===teamEl.value);
      if(!team)throw Error('invalid');
      const group=team[2].find(([id])=>id===groupEl?.value);
      if(groupEl?.value&&!group)throw Error('invalid');
      // Existing team/barra preferences; preserve unrelated and legacy metadata unless these actually changed.
      const previous=values(current);
      if(team[0]!==previous[3]||(group?.[0]||'')!==previous[4]){
        data.equipo_favorito=team[0];data.barra_oficial=group?.[1]||'Sin barra';data.barra_key=group?.[0]||'';
      }
    }else if(groupEl?.value)throw Error('invalid');
    else if(teamEl&&values(current)[3]){
      // Optional means the member can also remove a previous valid preference.
      data.equipo_favorito='';data.barra_oficial='Sin barra';data.barra_key='';
    }
    return data;
  }
  async function save(event){
    event.preventDefault();
    if(!current||!client||pending||byId('cb-member-home')?.hidden!==false)return;
    const marker=epoch, owner=current.id;
    const active=()=>marker===epoch&&owner===current?.id;
    let data;
    try{data=payload();}catch{setStatus('Revisa los datos: texto válido, longitud y opciones del catálogo.');return;}
    pending=true;lock(true);setStatus('Guardando preferencias…');
    try{
      const verified=await client.auth.getUser();
      if(!active())return;
      if(verified.error||verified.data?.user?.id!==owner||verified.data.user.is_anonymous)throw Error('session');
      const result=await client.auth.updateUser({data});
      if(!active())return;
      if(result.error||result.data?.user?.id!==owner||result.data.user.is_anonymous)throw Error('save');
      pending=false;dirty=false;snapshot='';
      setAccount(result.data.user,true);
      setStatus('Preferencias guardadas.');
    }catch{
      if(active())setStatus('No se guardaron las preferencias. Comprueba tu sesión y vuelve a intentarlo.');
    }finally{
      if(active()){pending=false;lock(false);}
    }
  }
  function mount(auth, catalog){
    if(client)return;
    client=auth;clubs=Array.isArray(catalog)?catalog:[];
    const form=byId('cb-member-form');
    if(!form)return;
    const team=byId('cb-member-team');
    if(team)team.replaceChildren(option('','Prefiero no elegir todavía'),...clubs.map(([id,name])=>option(id,name)));
    team?.addEventListener('change',()=>{renderGroups(team.value);dirty=true;});
    byId('cb-member-avatar')?.addEventListener('change',e=>preview(e.currentTarget.value));
    form.addEventListener('input',()=>{dirty=true;});
    form.addEventListener('change',()=>{dirty=true;});
    form.addEventListener('submit',save);
    window.addEventListener('pagehide',clear);
    clear();
  }
  window.CBMemberHome=Object.freeze({mount,setAccount,clear});
})();

/* First confirmed signup: UI-only onboarding, no authorization or role changes. */
(() => {
  'use strict';
  const destinations=new Set(['#inicio','#tribuna-publica','#guia-radio','#ecosistema','#noticias-barristas','#agenda-nacional','#emprendimientos-barristas','#participacion-ciudadana','#explora-barrismo','#cultura-tribuna','#redes','#proyecto','#lanzamiento']);
  const balls=new Set(['cuju','stirling','1930','1934','1938','1950','1954','1958','1962','1966','1970','1974','1978','1982','1986','1990','1994','1998','2002','2006','2010','2014','2018','2022','2026']);
  const storageKey='cb-member-return-v1', lifetime=30*60*1000;
  let memory=null;
  const inFlight=new Set(), completed=new Set();
  const normalize=(target,ball='')=>{
    if(!destinations.has(target))return {target:'',ball:''};
    return {target,ball:target==='#inicio'&&balls.has(ball)?ball:''};
  };
  const clear=()=>{memory=null;try{sessionStorage.removeItem(storageKey);}catch{}};
  const resetAccount=()=>{clear();delete window.__CB_MEMBER_UNLOCK_PENDING;delete window.__CB_MEMBER_RETURN_PENDING;};
  function read(){
    let value=memory;
    try{value=JSON.parse(sessionStorage.getItem(storageKey)||'null')||value;}catch{}
    const now=Date.now();
    if(!value||!Number.isFinite(value.at)||value.at>now||now-value.at>lifetime){clear();return {target:'',ball:''};}
    const result=normalize(value.target,value.ball);
    if(!result.target){clear();return result;}
    return result;
  }
  function capture(target,ball=''){
    const next=normalize(target,ball);
    if(!next.target)return;
    const previous=read();
    if(previous.target===next.target&&!next.ball)next.ball=previous.ball;
    memory={...next,at:Date.now()};
    try{sessionStorage.setItem(storageKey,JSON.stringify(memory));}catch{}
  }
  function signupMetadata(){
    const {target,ball}=read();
    return {cb_member_welcome_pending:true,cb_member_return:target,cb_member_return_ball:ball};
  }
  function greeting(user){
    const nick=user?.user_metadata?.cb_member_nickname;
    const safe=typeof nick==='string'&&!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(nick)?nick.trim().slice(0,40):'';
    return '¡Hola, '+(safe||'barrista')+'!';
  }
  function verified(user,owner){
    return !!user&&user.id===owner&&!user.is_anonymous&&typeof user.email_confirmed_at==='string'&&Number.isFinite(Date.parse(user.email_confirmed_at));
  }
  async function settle(client,owner,isCurrent,possiblePending=false){
    if(!owner||!isCurrent()||inFlight.has(owner))return;
    const initial=read();
    if(!possiblePending&&!initial.target)return;
    inFlight.add(owner);
    try{
      const result=await client.auth.getUser();
      const user=result?.data?.user;
      if(result?.error||!verified(user,owner)||!isCurrent())return;
      const metadata=user.user_metadata||{};
      if(metadata.cb_member_welcome_pending===true&&!completed.has(owner)){
        // Consume the one-time marker on the authenticated account BEFORE emitting the visual event.
        // Only own UI preferences are changed; user metadata does not enable services or permissions.
        const remote=normalize(metadata.cb_member_return,metadata.cb_member_return_ball);
        const destination=remote.target?remote:initial;
        const cleared=await client.auth.updateUser({data:{cb_member_welcome_pending:false,cb_member_return:'',cb_member_return_ball:''}});
        if(cleared?.error||!verified(cleared?.data?.user,owner)||!isCurrent())return;
        completed.add(owner);clear();
        const detail={greeting:greeting(user),target:destination.target,ball:destination.ball};
        window.__CB_MEMBER_UNLOCK_PENDING=detail;
        window.dispatchEvent(new CustomEvent('cb-member-unlocked',{detail}));
      }else{
        // Routine login has no celebration, but can return to the exact requested public content.
        const requested=read();
        clear();
        if(requested.target&&isCurrent()){
          window.__CB_MEMBER_RETURN_PENDING=requested;
          window.dispatchEvent(new CustomEvent('cb-member-return-request',{detail:requested}));
        }
      }
    }catch{/* Account access must never depend on optional animation or return-path metadata. */}
    finally{inFlight.delete(owner);}
  }
  window.CBMemberEntry=Object.freeze({capture,signupMetadata,settle,clear:resetAccount});
})();
