(() => {
'use strict';
const e=id=>document.getElementById(id);
const status=e('review-status'), login=e('review-login'), area=e('review-actions'), enroll=e('review-enroll');
const keyArea=e('review-key-area'), keyRow=e('review-key-row'), keyText=e('review-key');
const reveal=e('review-reveal'), copy=e('review-copy'), form=e('review-form'), code=e('review-code'), choices=e('review-factor'), verify=e('review-verify');
const PROJECT='https://cubrswxcnhvmltlnbmtg.supabase.co';
const cfg=window.CBAdminMfaConfig;
const ready=cfg?.enabled===true&&location.protocol==='https:'&&location.origin===cfg.origin&&cfg.projectUrl===PROJECT&&/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(cfg.publishableKey||'');
let client,owner='',seed='',newId='',epoch=0,busy=false;
const validId=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
const tell=s=>{status.textContent=s;};
function clearSeed(){seed='';keyText.textContent='';keyRow.hidden=keyArea.hidden=true;reveal.textContent='Mostrar clave de configuración';}
function hide(){
 epoch++;owner='';newId='';busy=false;clearSeed();code.value='';
 area.hidden=form.hidden=enroll.hidden=true;choices.replaceChildren();
}
function setBusy(on){busy=on;for(const x of [enroll,reveal,copy,verify])x.disabled=on;}
async function eligibility(){
 const {data,error}=await client.auth.getUser();
 const user=data?.user;
 if(error||!user?.id||user.is_anonymous)return '';
 const check=await client.rpc('cb_staff_me');
 const rows=check.data;
 const role=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 return !check.error&&role?.is_admin===true&&typeof role?.is_dj==='boolean'?user.id:'';
}
async function factors(){
 const {data,error}=await client.auth.mfa.listFactors();
 if(error||!Array.isArray(data?.all))throw Error('unavailable');
 return data.all.filter(f=>f?.factor_type==='totp'&&validId(f.id));
}
function affectFactor(rows){
 choices.replaceChildren();
 rows.forEach((row,i)=>{
  const option=document.createElement('option');option.value=row.id;option.textContent='Autenticador '+(i+1);choices.append(option);
 });
 form.hidden=!rows.length;
}
async function inspect(marker,say=true){
 const items=await factors();
 const aal=await client.auth.mfa.getAuthenticatorAssuranceLevel();
 if(marker!==epoch)return;
 if(aal.error)throw Error('unavailable');
 const confirmed=items.filter(f=>f.status==='verified');
 area.hidden=false;
 if(confirmed.length&&aal.data?.currentLevel==='aal2'){
  clearSeed();newId='';enroll.hidden=form.hidden=true;
  if(say)tell('Tu autenticador está verificado y esta sesión alcanzó AAL2.');
  return;
 }
 if(confirmed.length){
  clearSeed();newId='';enroll.hidden=true;affectFactor(confirmed);
  if(say)tell('Ya tienes un autenticador. Escribe su código para verificar esta sesión.');
 }else if(items.length){
  enroll.hidden=true;
  if(newId&&items.some(f=>f.id===newId))affectFactor([{id:newId}]);
  else{form.hidden=true;if(say)tell('Hay una configuración sin terminar. No se creó otra. Pide soporte al responsable para resolverla.');}
 }else{
  form.hidden=true;enroll.hidden=false;
  if(say)tell('Puedes vincular un autenticador. La clave se mostrará solo si tú lo pides.');
 }
}
function expired(){hide();login.hidden=false;tell('No se pudo confirmar la autorización de esta sesión. No se hicieron cambios.');}
enroll.addEventListener('click',async()=>{
 if(!ready||!owner||busy||enroll.hidden)return;
 const marker=epoch, originOwner=owner;setBusy(true);
 try{
  const actor=await eligibility();if(marker!==epoch)return;
  if(actor!==originOwner){expired();return;}
  const items=await factors();if(marker!==epoch)return;
  if(items.length){await inspect(marker);return;}
  const {data,error}=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Colombia Barrista'});
  if(marker!==epoch)return;
  if(error||!validId(data?.id)||typeof data?.totp?.secret!=='string'||!/^[A-Z2-7]{16,128}={0,6}$/.test(data.totp.secret))throw Error('unavailable');
  newId=data.id;seed=data.totp.secret;keyArea.hidden=false;enroll.hidden=true;
  affectFactor([{id:newId}]);tell('Vincula la clave manualmente y luego verifica el código del autenticador.');
 }catch{if(marker===epoch){enroll.hidden=true;tell('No se pudo confirmar la configuración. No se reintentará automáticamente. Recarga para comprobar si quedó pendiente.');}}
 finally{if(marker===epoch)setBusy(false);}
});
reveal.addEventListener('click',()=>{
 if(!seed||!owner)return;
 if(keyRow.hidden){keyText.textContent=seed;keyRow.hidden=false;reveal.textContent='Ocultar clave';}
 else{keyText.textContent='';keyRow.hidden=true;reveal.textContent='Mostrar clave de configuración';}
});
copy.addEventListener('click',async()=>{
 if(!seed||!owner||keyRow.hidden)return;
 try{await navigator.clipboard.writeText(seed);tell('Clave copiada al portapapeles de este dispositivo. No la compartas y bórrala del portapapeles después de usarla.');}
 catch{tell('No se pudo copiar. Escríbela manualmente en tu aplicación de autenticación.');}
});
form.addEventListener('submit',async event=>{
 event.preventDefault();
 const digits=code.value, candidate=choices.value;
 if(!ready||!owner||busy||form.hidden||!validId(candidate)||!/^[0-9]{6}$/.test(digits))return;
 const marker=epoch, originOwner=owner;code.value='';setBusy(true);
 try{
  const actor=await eligibility();if(marker!==epoch)return;
  if(actor!==originOwner){expired();return;}
  const items=await factors();if(marker!==epoch)return;
  if(!items.some(f=>f.id===candidate&&(f.status==='verified'||f.id===newId)))throw Error('unavailable');
  const done=await client.auth.mfa.challengeAndVerify({factorId:candidate,code:digits});
  if(marker!==epoch)return;
  if(done.error){tell('No se verificó el código. Revisa que sea reciente y vuelve a intentarlo.');return;}
  const refreshed=await factors();
  const aal=await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if(marker!==epoch)return;
  if(aal.error||aal.data?.currentLevel!=='aal2'||!refreshed.some(f=>f.id===candidate&&f.status==='verified'))throw Error('unavailable');
  clearSeed();newId='';form.hidden=enroll.hidden=true;
  tell('Autenticador verificado. Esta sesión alcanzó AAL2. Puedes volver a Administración; no se cambió ningún permiso.');
 }catch{if(marker===epoch)tell('No se pudo confirmar que el autenticador y la sesión quedaran verificados.');}
 finally{if(marker===epoch)setBusy(false);}
});
async function boot(){
 hide();login.hidden=true;
 if(!ready){tell('La configuración de seguridad no está habilitada.');return;}
 const marker=epoch;
 try{
  if(!window.supabase?.createClient)await new Promise((resolve,reject)=>{
    const tag=document.createElement('script');tag.src='./supabase-js-2.120.1.js';tag.onload=resolve;tag.onerror=reject;document.head.append(tag);
  });
  if(marker!==epoch)return;
  if(!client){
   client=window.supabase.createClient(cfg.projectUrl,cfg.publishableKey);
   client.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'||(owner&&session?.user?.id&&session.user.id!==owner))expired();
   });
  }
  const next=await eligibility();
  if(marker!==epoch)return;
  if(!next){expired();return;}
  owner=next;setBusy(false);
  await inspect(marker);
 }catch{if(marker===epoch)expired();}
}
window.addEventListener('pagehide',hide);
window.addEventListener('pageshow',event=>{if(event.persisted)void boot();});
void boot();
})();
