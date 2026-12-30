(() => {
 'use strict';
 const LIMIT=280,POLL_MS=12000,$=id=>document.getElementById('cb-chat-'+id);
 const clock=new Intl.DateTimeFormat('es-CO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Bogota'});
 let db=null,ui=null,userId=null,staff=false,dj=false,version=0,reading=null,posting=false,signature=null,feature=false,control=false,roomRev=null,editRev=null,mutedUntil=null,acting=false;
 const size=value=>[...value].length;
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const say=text=>{ui.feedback.textContent=text;};
 const activeMute=()=>Boolean(mutedUntil&&Date.parse(mutedUntil)>Date.now());
 function count(){const raw=ui.message.value,n=size(raw),muted=activeMute();ui.count.textContent=n+' de '+LIMIT+' caracteres';ui.submit.disabled=!userId||posting||muted||!raw.trim()||n>LIMIT;ui.message.disabled=muted;ui.notice.hidden=!muted;ui.notice.textContent=muted?'Chat en silencio hasta '+clock.format(new Date(mutedUntil))+'. Puedes seguir escuchando la radio.':'';}
 function renderAccount(){ui.guest.hidden=Boolean(userId);ui.form.hidden=!userId;ui.moderator.hidden=!staff;ui.moderator.textContent='Moderación: ocultar o volver a mostrar mensajes.';ui.controls.hidden=!feature||!control||!dj;count();}
 function draw(rows){
  const next=JSON.stringify([control,staff,rows]);if(next===signature)return;signature=next;
  const stick=ui.window.scrollHeight-ui.window.scrollTop-ui.window.clientHeight<32;
  const focus=document.activeElement?.dataset,out=document.createDocumentFragment();let restoreFocus;
  for(const row of rows){
   if(!row||typeof row.id!=='string'||typeof row.message!=='string')continue;
   const item=node('li'),meta=node('div');meta.className='cb-chat-meta';const alias=typeof row.display_name==='string'&&row.display_name?row.display_name:'Oyente';meta.append(node('strong',alias));
   const date=new Date(row.created_at);if(!Number.isNaN(date.valueOf())){const t=node('time',clock.format(date));t.dateTime=date.toISOString();meta.append(t);}
   const body=node('p',row.message);body.className='cb-chat-message';
   if(staff){const hidden=row.hidden===true;item.dataset.hidden=String(hidden);if(hidden)meta.append(node('span','Oculto al público'));
    const action=node('button',hidden?'Mostrar':'Ocultar');action.type='button';action.dataset.cbChatMod=row.id;
    action.setAttribute('aria-label',(hidden?'Mostrar':'Ocultar')+' mensaje de '+alias);
    action.addEventListener('click',()=>moderate(row.id,!hidden,action));if(focus?.cbChatMod===row.id)restoreFocus=action;meta.append(action);}
   if(feature&&control&&dj){const b=node('button','Silenciar');b.type='button';b.dataset.cbChatMute=row.id;b.setAttribute('aria-label','Silenciar a '+alias);b.addEventListener('click',()=>controlWrite('cb_chat_mute_message',{p_message_id:row.id,p_minutes:Number(ui.duration.value)},b,'Usuario silenciado.'));if(focus?.cbChatMute===row.id)restoreFocus=b;meta.append(b);}
   item.append(meta,body);out.append(item);
  }
  ui.feed.replaceChildren(out);if(restoreFocus)restoreFocus.focus({preventScroll:true});if(stick)ui.window.scrollTop=ui.window.scrollHeight;
 }
 async function readRoom(stamp){
  if(!feature)return;
  try{const {data,error}=await db.rpc('cb_chat_room_state');if(stamp!==version)return;const r=data?.[0];if(error||typeof r?.title!=='string'||typeof r.revision!=='string'||typeof r.can_control!=='boolean')throw Error('room');
   ui.title.textContent=r.title;roomRev=r.revision;control=dj&&r.can_control===true;mutedUntil=typeof r.muted_until==='string'&&!Number.isNaN(Date.parse(r.muted_until))?r.muted_until:null;
   if(editRev===null){ui.titleInput.value=r.title;}renderAccount();
   if(!control){ui.mutes.replaceChildren();return;}
   const list=await db.rpc('cb_chat_list_mutes');if(stamp!==version)return;if(list.error||!Array.isArray(list.data)){ui.mutes.replaceChildren(node('li','No se pudo actualizar la lista.'));return;}
   const out=document.createDocumentFragment();for(const m of list.data){if(typeof m.display_name!=='string'||typeof m.revision!=='string'||Number.isNaN(Date.parse(m.muted_until)))continue;const li=node('li'),b=node('button','Reactivar');b.type='button';b.setAttribute('aria-label','Reactivar a '+m.display_name);b.addEventListener('click',()=>controlWrite('cb_chat_unmute',{p_alias:m.display_name,p_revision:m.revision},b,'Usuario reactivado.'));li.append(node('span',m.display_name+' · '+clock.format(new Date(m.muted_until))),b);out.append(li);}if(!out.childNodes.length)out.append(node('li','Sin silencios activos.'));ui.mutes.replaceChildren(out);
  }catch{if(stamp===version){control=false;roomRev=null;ui.mutes.replaceChildren();renderAccount();}}
 }
 function refresh(){
  if(!db||!ui||!userId||document.hidden)return Promise.resolve();if(reading)return reading;const stamp=version;
  reading=Promise.resolve().then(async()=>{
   try{await readRoom(stamp);if(stamp!==version)return;const {data,error}=await db.rpc(staff?'cb_chat_read_moderation':'cb_chat_read');if(stamp!==version)return;
    if(error||!Array.isArray(data))throw new Error('chat');draw(data);ui.state.textContent=data.length?'':'Todavía no hay mensajes.';
   }catch{if(stamp===version){ui.state.textContent='No se pudo actualizar el chat. Volveremos a intentar.';if(staff){ui.feed.replaceChildren();signature=null;}}}
   finally{reading=null;if(stamp!==version)queueMicrotask(refresh);}
  });return reading;
 }
 async function freshAfterWrite(){if(reading)await reading;await refresh();}
 async function controlWrite(rpc,args,button,success){
  if(!feature||!userId||!dj||!control||acting||button.disabled)return;const stamp=version;acting=true;button.disabled=true;
  try{const {data,error}=await db.rpc(rpc,args);if(stamp!==version)return;
   if(error){say(error.code==='42501'?'Acción no autorizada o usuario protegido.':'No se pudo guardar el cambio.');if(error.code==='42501')control=false;return;}
   if(data!==true){say('La información cambió. Actualiza y vuelve a intentarlo.');return;}
   if(rpc==='cb_chat_room_set_title')editRev=null;say(success);
  }catch{if(stamp===version)say('No se pudo guardar el cambio.');}
  finally{button.disabled=false;if(stamp===version){acting=false;await freshAfterWrite();}}
 }
 async function post(event){
  event.preventDefault();const raw=ui.message.value,text=raw.trim();if(!userId||posting||activeMute()||!text||size(raw)>LIMIT)return;
  const stamp=version;posting=true;count();say('Enviando…');
  try{const {error}=await db.rpc('cb_chat_post',{p_message:text});if(stamp!==version)return;
   if(error){say(error.code==='CBM01'?'Tienes un silencio activo. Puedes escuchar la radio.':error.code==='P0001'||error.code==='429'?'Estás enviando mensajes muy rápido. Espera un momento.':'No se pudo enviar el mensaje. Inténtalo de nuevo.');if(error.code==='CBM01')await freshAfterWrite();return;}
   if(ui.message.value===raw)ui.message.value='';say('Mensaje publicado.');await freshAfterWrite();
  }catch{if(stamp===version)say('No se pudo enviar el mensaje. Inténtalo de nuevo.');}
  finally{if(stamp===version){posting=false;count();}}
 }
 async function moderate(id,hidden,button){
  if(!userId||!staff||button.disabled)return;const stamp=version;button.disabled=true;
  try{const {data,error}=await db.rpc('cb_chat_moderate',{p_id:id,p_hidden:hidden});if(stamp!==version)return;
   if(error||data!==true)throw new Error('moderation');say(hidden?'Mensaje ocultado al público.':'Mensaje visible de nuevo.');await freshAfterWrite();
  }catch{if(stamp===version)say('No se pudo aplicar la moderación.');}finally{button.disabled=false;}
 }
 function mount(client){
  if(db||!client?.rpc||!$('feed'))return;
  ui={title:$('title'),feed:$('feed'),window:$('window'),state:$('state'),feedback:$('feedback'),guest:$('guest'),form:$('form'),message:$('message'),count:$('count'),submit:$('submit'),moderator:$('moderator')};
  feature=document.getElementById('chat-en-vivo').dataset.chatControlsEnabled==='1';
  ui.controls=node('section');ui.controls.className='cb-chat-controls';ui.controls.setAttribute('aria-label','Controles del DJ');ui.controls.hidden=true;
  const form=node('form');const label=node('label','Título del programa');ui.titleInput=node('input');ui.titleInput.maxLength=160;ui.titleInput.required=true;label.append(ui.titleInput);const save=node('button','Guardar título');save.type='submit';const reset=node('button','Actualizar título');reset.type='button';form.append(label,save,reset);
  const muteLabel=node('label','Duración del silencio');ui.duration=node('select');for(const n of [15,60,240]){const opt=node('option',n===240?'4 horas':n+' min');opt.value=String(n);ui.duration.append(opt);}muteLabel.append(ui.duration);
  ui.mutes=node('ul');ui.mutes.className='cb-chat-mutes';ui.controls.append(form,muteLabel,node('h3','Silencios activos'),ui.mutes);ui.moderator.after(ui.controls);
  ui.notice=node('p');ui.notice.className='cb-chat-mute-notice';ui.notice.role='status';ui.notice.hidden=true;ui.form.before(ui.notice);
  ui.titleInput.addEventListener('input',()=>{if(editRev===null)editRev=roomRev;});
  reset.addEventListener('click',()=>{editRev=null;void refresh();});
  form.addEventListener('submit',event=>{event.preventDefault();const title=ui.titleInput.value.trim();if(!title||size(title)>80||!roomRev){say('Escribe un título de 1 a 80 caracteres.');return;}void controlWrite('cb_chat_room_set_title',{p_title:title,p_revision:editRev??roomRev},save,'Título actualizado.');});
  db=client;renderAccount();ui.form.addEventListener('submit',post);ui.message.addEventListener('input',count);
  ui.form.querySelectorAll('[data-chat-emoji]').forEach(button=>button.addEventListener('click',()=>{
   if(!userId||activeMute())return;const {value,selectionStart:s,selectionEnd:e}=ui.message,emoji=button.dataset.chatEmoji;
   if(size(value.slice(0,s)+emoji+value.slice(e))>LIMIT){say('Llegaste al límite de 280 caracteres.');return;}
   ui.message.setRangeText(emoji,s,e,'end');ui.message.focus();count();
  }));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(refresh,POLL_MS);refresh();
 }
 function setAccount(user,role){
  const next=typeof user?.id==='string'&&user.id?user.id:null,nextDj=Boolean(next)&&role==='dj',nextStaff=Boolean(next)&&(role==='dj'||role==='admin');
  if(next===userId&&nextDj===dj&&nextStaff===staff)return;const changedUser=next!==userId;userId=next;dj=nextDj;staff=nextStaff;version++;posting=false;acting=false;signature=null;control=false;roomRev=null;editRev=null;mutedUntil=null;
  if(ui){if(changedUser)ui.message.value='';ui.title.textContent='Chat en vivo';ui.titleInput.value='';ui.mutes.replaceChildren();ui.feed.replaceChildren();ui.state.textContent='Actualizando mensajes…';say('');renderAccount();refresh();}
 }
 window.CBLiveChat=Object.freeze({mount,setAccount});
})();
