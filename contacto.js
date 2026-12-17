(() => {
'use strict';
const e=id=>document.getElementById(id), text=(node,v)=>{node.textContent=v;};
const ORIGIN='https://colombiabarrista.com.co', PROJECT='https://cubrswxcnhvmltlnbmtg.supabase.co', POLICY='cb-contacto-v1';
const state=e('contact-state'), box=e('contact-user'), login=e('contact-login'), form=e('contact-form');
const consent=e('contact-consent'), send=e('contact-send'), cancel=e('contact-cancel'), out=e('contact-out');
const opAccess=e('contact-op-access'), opLoad=e('contact-op-load'), opStatus=e('contact-op-status'), panel=e('contact-bandeja'), rows=e('contact-op-results');
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
let client, owner='', serial=0, working=false, reading=false, pending='', current='';
function clear(){
 serial++;owner='';working=reading=false;pending=current='';
 box.hidden=opAccess.hidden=panel.hidden=cancel.hidden=true;form.reset();consent.checked=false;
 consent.disabled=send.disabled=cancel.disabled=opLoad.disabled=false;
 text(out,'');text(opStatus,'');rows.replaceChildren();
}
function signIn(message){clear();login.hidden=false;text(state,message);}
async function activeUser(){
 const {data,error}=await client.auth.getUser();
 return !error&&data?.user?.id&&!data.user.is_anonymous&&data.user.email_confirmed_at?data.user.id:'';
}
async function init(){
 clear();login.hidden=true;
 if(location.origin!==ORIGIN||location.protocol!=='https:'||!window.supabase?.createClient){
  text(state,'La solicitud privada no está disponible aquí.');return;
 }
 const marker=serial;
 try{
  if(!client){
   client=window.supabase.createClient(PROJECT,'sb_publishable_A4k9IfdLCFGd9eA4kQw_0A_rpZUFH7p');
   client.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'||(owner&&session?.user?.id&&session.user.id!==owner))signIn('La sesión cambió. Vuelve a iniciar sesión o recarga.');
   });
  }
  const {data,error}=await client.auth.getSession();
  if(error||!data?.session)throw Error();
  const uid=await activeUser();
  if(marker!==serial)return;
  if(!uid)throw Error();
  owner=uid;box.hidden=opAccess.hidden=false;text(state,'Sesión y correo de cuenta verificados.');
 }catch{if(marker===serial)signIn('Inicia sesión con un correo confirmado para pedir contacto.');}
}
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(!owner||working||current||!consent.checked||!globalThis.crypto?.randomUUID)return;
 const marker=serial, uid=owner;
 working=send.disabled=consent.disabled=true;
 try{
  if(await activeUser()!==uid){if(marker===serial)signIn('No se pudo verificar la sesión.');return;}
  if(marker!==serial)return;
  pending ||= crypto.randomUUID();
  const id=pending;
  const {data,error}=await client.rpc('cb_contacto_solicitar',{p_request_id:id,p_policy_version:POLICY});
  if(marker!==serial)return;
  if(error||!Array.isArray(data)||data.length!==1||data[0]?.request_id!==id)throw Error();
  pending='';current=id;consent.checked=false;cancel.hidden=false;
  text(out,'Solicitud de contacto registrada. No es un radicado oficial. Referencia: '+id+'.');
 }catch{if(marker===serial)text(out,'No se pudo confirmar la solicitud. Si reintentas en esta página, se usa la misma referencia.');}
 finally{if(marker===serial){working=false;send.disabled=consent.disabled=!!current;}}
});
cancel.addEventListener('click',async()=>{
 if(!owner||working||!uuid(current))return;
 const marker=serial,uid=owner,id=current;
 working=cancel.disabled=true;
 try{
  if(await activeUser()!==uid){if(marker===serial)signIn('No se pudo verificar la sesión.');return;}
  if(marker!==serial)return;
  const {data,error}=await client.rpc('cb_contacto_cancelar',{p_request_id:id});
  if(marker!==serial)return;
  if(error||data!==true)throw Error();
  current='';cancel.hidden=true;consent.checked=false;
  text(out,'Solicitud cancelada. Esto no revoca un correo que ya se hubiera enviado.');
 }catch{if(marker===serial)text(out,'No se pudo confirmar la cancelación. Usa el canal de privacidad si necesitas ayuda.');}
 finally{if(marker===serial){working=cancel.disabled=false;send.disabled=consent.disabled=!!current;}}
});
opLoad.addEventListener('click',async()=>{
 if(!owner||reading)return;
 const marker=serial,uid=owner;
 reading=opLoad.disabled=true;panel.hidden=true;rows.replaceChildren();text(opStatus,'Comprobando acceso…');
 try{
  if(await activeUser()!==uid)throw Error();
  if(marker!==serial)return;
  const aal=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(marker!==serial)return;
  if(aal.error||aal.data?.currentLevel!=='aal2')throw Error();
  const {data,error}=await client.rpc('cb_contacto_bandeja');
  if(marker!==serial)return;
  if(error||!Array.isArray(data))throw Error();
  for(const row of data.slice(0,100)){
   if(!uuid(row?.request_id)||typeof row.contact_email!=='string'||row.contact_email.length>254)continue;
   const card=document.createElement('article'), h=document.createElement('h3'), p=document.createElement('p'), when=document.createElement('p');
   text(h,'Referencia: '+row.request_id);text(p,row.contact_email);
   const date=new Date(row.created_at);
   if(!Number.isNaN(+date))text(when,new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',dateStyle:'medium',timeStyle:'short'}).format(date)+' (Colombia)');
   card.append(h,p,when);rows.append(card);
  }
  panel.hidden=false;text(opStatus,rows.children.length?'Solicitudes disponibles.':'No hay solicitudes para mostrar.');
 }catch{if(marker===serial)text(opStatus,'Bandeja no disponible. Se requiere autorización de revisor y segundo factor en esta sesión.');}
 finally{if(marker===serial){reading=opLoad.disabled=false;}}
});
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',event=>{if(event.persisted)void init();});
void init();
})();
