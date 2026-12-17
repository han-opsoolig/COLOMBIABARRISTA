/* Staff tools share the homepage auth client and rely on server-enforced roles. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id), text=(n,v)=>{n.textContent=v??'';}, node=(tag,v)=>{const n=document.createElement(tag);if(v!==undefined)text(n,v);return n;};
 const fmt=new Intl.DateTimeFormat('es-CO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Bogota'});
 let db=null,uid=null,role=null,epoch=0,inbox=[],choices=new Map(),dmRead=null,adminRead=null,sending=false,setting=false,viewSignature=null;
 const admin=()=>!!uid&&(role==='admin'||role==='admin-dj'),staff=()=>!!uid&&(admin()||role==='dj');
 const result=r=>{if(r?.error||!Array.isArray(r?.data))throw new Error('No disponible');return r.data;};
 const option=(value,label)=>{const o=node('option',label);o.value=value;return o;};
 const validCount=value=>{const n=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;return Number.isSafeInteger(n)&&n>=0?n:0;};
 function dmValidate(){const raw=$('dm-message').value;$('dm-submit').disabled=!staff()||!choices.has($('dm-thread').value)||sending||!raw.trim()||[...raw].length>280;}
 function renderConversation(){
  const key=$('dm-thread').value,chosen=choices.get(key),feed=$('dm-feed');
  if(!chosen){feed.replaceChildren();viewSignature=null;$('dm-form').hidden=true;dmValidate();return;}
  const rows=chosen.thread?inbox.filter(r=>r.thread_id===chosen.thread):[], signature=JSON.stringify([key,rows]);
  if(viewSignature!==signature){
   viewSignature=signature;
   const list=document.createDocumentFragment(),parent=feed.parentElement,nearBottom=parent.scrollHeight-parent.scrollTop-parent.clientHeight<32;
   for(const row of rows){
    const li=node('li'),meta=node('div');meta.className='cb-chat-meta';meta.append(node('strong',row.is_mine===true?'Tú':row.display_name||'Equipo de la emisora'));
    const d=new Date(row.created_at);if(!Number.isNaN(d.valueOf())){const t=node('time',fmt.format(d));t.dateTime=d.toISOString();meta.append(t);}
    const p=node('p',row.message);p.className='cb-chat-message';li.append(meta,p);list.append(li);
   }
   feed.replaceChildren(list);if(nearBottom)parent.scrollTop=parent.scrollHeight;
  }
  $('dm-form').hidden=false;dmValidate();
 }
 function refreshDm(){
  if(!db||!staff()||document.hidden)return Promise.resolve();if(dmRead)return dmRead;const e=epoch;
  dmRead=Promise.resolve().then(async()=>{
   try{
    const both=await Promise.all([db.rpc('cb_dm_inbox'),db.rpc('cb_dm_staff_directory')]);if(e!==epoch)return;
    inbox=result(both[0]);const previous=$('dm-thread').value,next=new Map();
    for(const r of inbox)if(typeof r.thread_id==='string'&&typeof r.peer_id==='string')next.set('t:'+r.thread_id,{peer:r.peer_id,thread:r.thread_id,label:r.display_name||'Equipo de la emisora'});
    for(const r of result(both[1]))if(typeof r.recipient_id==='string'&&![...next.values()].some(v=>v.peer===r.recipient_id)){
     const job=r.is_admin&&r.is_dj?'Administración y DJ':r.is_admin?'Administración':'DJ';
     next.set('n:'+r.recipient_id,{peer:r.recipient_id,thread:null,label:'Nueva: '+(r.display_name||'Equipo de la emisora')+' · '+job});
    }
    const sel=$('dm-thread'),changed=JSON.stringify([...choices])!==JSON.stringify([...next]);choices=next;
    if(changed){sel.replaceChildren(option('','Elige una conversación'),...[...choices].map(([key,v])=>option(key,v.label)));sel.value=choices.has(previous)?previous:'';}
    if(!$('dm-status').textContent||$('dm-status').dataset.error==='true'){text($('dm-status'),choices.size?'':'Todavía no hay conversaciones ni contactos disponibles.');$('dm-status').dataset.error='false';}
    renderConversation();
   }catch{if(e===epoch){$('dm-status').dataset.error='true';text($('dm-status'),'No se pudo actualizar la bandeja privada.');}}
   finally{dmRead=null;if(e!==epoch)queueMicrotask(refreshDm);}
  });return dmRead;
 }
 async function send(event){
  event.preventDefault();const selection=$('dm-thread').value,chosen=choices.get(selection),raw=$('dm-message').value,value=raw.trim(),e=epoch;
  if(!staff()||sending||!chosen||!value||[...raw].length>280)return;
  sending=true;dmValidate();text($('dm-status'),'Enviando…');
  try{
   const data=result(await db.rpc('cb_dm_send',{p_recipient:chosen.peer,p_message:value,p_thread:chosen.thread}));if(e!==epoch)return;
   if(!data[0]?.thread_id)throw new Error('No disponible');
   if($('dm-thread').value===selection&&$('dm-message').value===raw)$('dm-message').value='';
   text($('dm-status'),'Mensaje enviado en privado.');if(dmRead)await dmRead;if(e!==epoch)return;await refreshDm();if(e!==epoch)return;
   const key='t:'+data[0].thread_id;if($('dm-thread').value===(choices.has(selection)?selection:'')&&choices.has(key))$('dm-thread').value=key;
   renderConversation();
  }catch{if(e===epoch)text($('dm-status'),'No se pudo enviar. Comprueba el destinatario y vuelve a intentarlo.');}
  finally{if(e===epoch){sending=false;dmValidate();}}
 }
 function chartTable(rows,label,fields){
  const max=Math.max(1,...rows.flatMap(r=>fields.map(([key])=>validCount(r[key]))));
  const table=node('table'),head=node('thead'),title=node('tr'),body=node('tbody');table.append(node('caption',label+' · escala de 0 a '+max));
  for(const name of ['Día',...fields.map(([,label])=>label)]){const th=node('th',name);th.scope='col';title.append(th);}head.append(title);
  for(const row of rows){const tr=node('tr'),th=node('th',row.day);th.scope='row';tr.append(th);
   for(const [key] of fields){const count=validCount(row[key]),td=node('td'),meter=node('meter');meter.min=0;meter.max=max;meter.value=count;meter.setAttribute('aria-hidden','true');td.append(meter,document.createTextNode(' '+count));tr.append(td);}body.append(tr);
  }table.append(head,body);return table;
 }
 function chart(rows){
  const root=$('admin-chart');if(!rows.length){root.replaceChildren(node('p','Todavía no hay datos para el período.'));return;}
  const total=node('p'),number=node('strong',validCount(rows[0].registered_users_total).toLocaleString('es-CO'));
  total.append(number,document.createTextNode(' cuentas registradas en total (no equivale a usuarios activos).'));
  const details=node('details');details.append(node('summary','Ver actividad diaria de conversación'),chartTable(rows,'Mensajes por día',[['public_messages','Chat de miembros'],['private_messages','Privados']]));
  root.replaceChildren(total,chartTable(rows,'Registros nuevos por día',[['signups','Registros']]),details);
 }
 function refreshAdmin(){
  if(!db||!admin())return Promise.resolve();if(adminRead)return adminRead;const e=epoch;
  adminRead=Promise.resolve().then(async()=>{
   try{const both=await Promise.all([db.rpc('cb_analytics_summary',{p_days:14}),db.rpc('cb_staff_list')]);if(e!==epoch)return;
    chart(result(both[0]));const roster=result(both[1]);$('admin-roster').replaceChildren(...roster.map(r=>node('li',(r.display_name||'Cuenta del equipo')+' · '+[r.is_admin?'Administración':'',r.is_dj?'DJ':''].filter(Boolean).join(' + '))));
   }catch{if(e===epoch)text($('admin-status'),'No se pudo cargar la vista de administración.');}
   finally{adminRead=null;if(e!==epoch)queueMicrotask(refreshAdmin);}
  });return adminRead;
 }
 async function updateRole(event){
  event.preventDefault();const e=epoch,f=event.currentTarget,email=$('admin-email').value.trim(),kind=$('admin-role').value,action=$('admin-action').value;
  if(!admin()||setting||!f.reportValidity()||!email||!['dj','admin'].includes(kind)||!['give','take'].includes(action))return;
  const grant=action==='give';if(!window.confirm((grant?'Otorgar':'Retirar')+' permiso '+(kind==='dj'?'DJ':'de administración')+' a '+email+'?'))return;
  setting=true;$('admin-submit').disabled=true;
  try{const {data,error}=await db.rpc('cb_staff_set_role',{p_email:email,p_role:kind,p_enabled:grant});if(e!==epoch)return;
   if(error||data!==true)throw new Error('role');f.reset();text($('admin-status'),'Permiso actualizado.');if(adminRead)await adminRead;if(e===epoch)await refreshAdmin();
  }catch{if(e===epoch)text($('admin-status'),'No se aplicó el cambio. Verifica la cuenta y sus permisos.');}
  finally{if(e===epoch){setting=false;$('admin-submit').disabled=!admin();}}
 }
 function clear(){
  inbox=[];choices=new Map();viewSignature=null;sending=setting=false;
  for(const id of ['dm-feed','admin-chart','admin-roster'])$(id).replaceChildren();
  $('dm-thread').replaceChildren(option('','Elige una conversación'));$('dm-form').hidden=true;$('dm-form').reset();$('admin-role-form').reset();
  $('admin-submit').disabled=!admin();text($('dm-status'),'');$('dm-status').dataset.error='false';text($('admin-status'),'');dmValidate();
 }
 function mount(client){
  if(db||!client?.rpc||!$('staff-dm'))return;db=client;
  $('dm-thread').addEventListener('change',()=>{$('dm-message').value='';renderConversation();});
  $('dm-message').addEventListener('input',dmValidate);$('dm-form').addEventListener('submit',send);$('admin-role-form').addEventListener('submit',updateRole);
  setInterval(refreshDm,12000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDm();});clear();refreshDm();refreshAdmin();
 }
 function setAccount(user,verifiedRole){
  const next=typeof user?.id==='string'&&user.id&&['dj','admin','admin-dj'].includes(verifiedRole)?user.id:null,nextRole=next?verifiedRole:null;
  if(uid===next&&role===nextRole)return;
  uid=next;role=nextRole;epoch++;if(db){clear();refreshDm();refreshAdmin();}
 }
 window.CBAccessPanels=Object.freeze({mount,setAccount});
})();
