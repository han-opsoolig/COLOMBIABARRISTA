(() => {
 'use strict';
 const LIMIT=280,POLL_MS=12000,$=id=>document.getElementById('cb-chat-'+id);
 const clock=new Intl.DateTimeFormat('es-CO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Bogota'});
 let db=null,ui=null,userId=null,dj=false,version=0,reading=null,posting=false,signature=null;
 const size=value=>[...value].length;
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const say=text=>{ui.feedback.textContent=text;};
 function count(){const raw=ui.message.value,n=size(raw);ui.count.textContent=n+' de '+LIMIT+' caracteres';ui.submit.disabled=!userId||posting||!raw.trim()||n>LIMIT;}
 function renderAccount(){ui.guest.hidden=Boolean(userId);ui.form.hidden=!userId;ui.moderator.hidden=!dj;count();}
 function draw(rows){
  const next=JSON.stringify(rows);if(next===signature)return;signature=next;
  const stick=ui.window.scrollHeight-ui.window.scrollTop-ui.window.clientHeight<32;
  const focused=document.activeElement?.dataset?.cbChatMod,out=document.createDocumentFragment();let restoreFocus;
  for(const row of rows){
   if(!row||typeof row.id!=='string'||typeof row.message!=='string')continue;
   const item=node('li'),meta=node('div');meta.className='cb-chat-meta';const alias=typeof row.display_name==='string'&&row.display_name?row.display_name:'Oyente';meta.append(node('strong',alias));
   const date=new Date(row.created_at);if(!Number.isNaN(date.valueOf())){const t=node('time',clock.format(date));t.dateTime=date.toISOString();meta.append(t);}
   const body=node('p',row.message);body.className='cb-chat-message';
   if(dj){const hidden=row.hidden===true;item.dataset.hidden=String(hidden);if(hidden)meta.append(node('span','Oculto al público'));
    const action=node('button',hidden?'Mostrar':'Ocultar');action.type='button';action.dataset.cbChatMod=row.id;
    action.setAttribute('aria-label',(hidden?'Mostrar':'Ocultar')+' mensaje de '+alias);
    action.addEventListener('click',()=>moderate(row.id,!hidden,action));if(focused===row.id)restoreFocus=action;meta.append(action);}
   item.append(meta,body);out.append(item);
  }
  ui.feed.replaceChildren(out);if(restoreFocus)restoreFocus.focus({preventScroll:true});if(stick)ui.window.scrollTop=ui.window.scrollHeight;
 }
 function refresh(){
  if(!db||!ui||!userId||document.hidden)return Promise.resolve();if(reading)return reading;const stamp=version;
  reading=Promise.resolve().then(async()=>{
   try{const {data,error}=await db.rpc(dj?'cb_chat_read_moderation':'cb_chat_read');if(stamp!==version)return;
    if(error||!Array.isArray(data))throw new Error('chat');draw(data);ui.state.textContent=data.length?'':'Todavía no hay mensajes.';
   }catch{if(stamp===version)ui.state.textContent='No se pudo actualizar el chat. Volveremos a intentar.';}
   finally{reading=null;if(stamp!==version)queueMicrotask(refresh);}
  });return reading;
 }
 async function freshAfterWrite(){if(reading)await reading;await refresh();}
 async function post(event){
  event.preventDefault();const raw=ui.message.value,text=raw.trim();if(!userId||posting||!text||size(raw)>LIMIT)return;
  const stamp=version;posting=true;count();say('Enviando…');
  try{const {error}=await db.rpc('cb_chat_post',{p_message:text});if(stamp!==version)return;
   if(error){say(error.code==='P0001'||error.code==='429'?'Estás enviando mensajes muy rápido. Espera un momento.':'No se pudo enviar el mensaje. Inténtalo de nuevo.');return;}
   if(ui.message.value===raw)ui.message.value='';say('Mensaje publicado.');await freshAfterWrite();
  }catch{if(stamp===version)say('No se pudo enviar el mensaje. Inténtalo de nuevo.');}
  finally{if(stamp===version){posting=false;count();}}
 }
 async function moderate(id,hidden,button){
  if(!userId||!dj||button.disabled)return;const stamp=version;button.disabled=true;
  try{const {data,error}=await db.rpc('cb_chat_moderate',{p_id:id,p_hidden:hidden});if(stamp!==version)return;
   if(error||data!==true)throw new Error('moderation');say(hidden?'Mensaje ocultado al público.':'Mensaje visible de nuevo.');await freshAfterWrite();
  }catch{if(stamp===version)say('No se pudo aplicar la moderación.');}finally{button.disabled=false;}
 }
 function mount(client){
  if(db||!client?.rpc||!$('feed'))return;
  ui={feed:$('feed'),window:$('window'),state:$('state'),feedback:$('feedback'),guest:$('guest'),form:$('form'),message:$('message'),count:$('count'),submit:$('submit'),moderator:$('moderator')};
  db=client;renderAccount();ui.form.addEventListener('submit',post);ui.message.addEventListener('input',count);
  ui.form.querySelectorAll('[data-chat-emoji]').forEach(button=>button.addEventListener('click',()=>{
   if(!userId)return;const {value,selectionStart:s,selectionEnd:e}=ui.message,emoji=button.dataset.chatEmoji;
   if(size(value.slice(0,s)+emoji+value.slice(e))>LIMIT){say('Llegaste al límite de 280 caracteres.');return;}
   ui.message.setRangeText(emoji,s,e,'end');ui.message.focus();count();
  }));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(refresh,POLL_MS);refresh();
 }
 function setAccount(user,role){
  const next=typeof user?.id==='string'&&user.id?user.id:null,nextDj=Boolean(next)&&role==='dj';
  if(next===userId&&nextDj===dj)return;const changedUser=next!==userId;userId=next;dj=nextDj;version++;posting=false;signature=null;
  if(ui){if(changedUser)ui.message.value='';ui.feed.replaceChildren();ui.state.textContent='Actualizando mensajes…';say('');renderAccount();refresh();}
 }
 window.CBLiveChat=Object.freeze({mount,setAccount});
})();
