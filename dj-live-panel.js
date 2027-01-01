(() => {'use strict';
const BASE='/api/dj/live',KNOWN=new Set(['auto','live','connecting','off','unknown']),ID=/^[A-Za-z0-9_-]{8,80}$/;
function mount(root,{client,userId,studio,onRevoked=()=>{},onCallInvalid=()=>{},fetcher=fetch}){
 const q=id=>root.querySelector('#'+id),start=q('dj-live-start'),stop=q('dj-live-stop'),status=q('dj-live-status'),rights=q('dj-live-rights'),badge=q('dj-live-badge'),auto=q('dj-activate-auto'),toggle=q('dj-mode-toggle');
 if(!start||!stop||!status||!rights||!badge||!auto||!toggle||!client?.auth?.getSession||!studio?.prepareBroadcast)throw Error('Emisión no disponible');
 auto.hidden=true;auto.tabIndex=-1;auto.setAttribute('aria-hidden','true');
 let active=true,lease=null,tap=null,seq=0,generation=0,busy=false,chunkBusy=false,pollBusy=false,poll=null,grant=null,confirmed=null,requests=new Set(),playlistRevision=null,autoTransition=false,transitionAudioLost=false,greetingClaim=null,dropGreetingTail=false,callPermit=null,dropCallTail=false;
 const validGrant=g=>g&&Array.isArray(g.sourceIds)&&g.sourceIds.length<=200&&g.sourceIds.every(x=>ID.test(x))&&typeof g.approvalRevision==='string'&&g.approvalRevision.length>0&&g.approvalRevision.length<=100&&typeof g.microphone==='boolean';
 function show(msg){status.textContent=msg;badge.textContent=confirmed?.mode==='live'&&confirmed.ownLease===true&&confirmed.leaseId===lease&&lease?'EN VIVO · CONFIRMADO':'NO ESTÁ AL AIRE';start.disabled=!active||busy||autoTransition||!!lease||!grant||!rights.checked||!confirmed||['live','connecting','unknown'].includes(confirmed.mode);stop.disabled=!active||busy||!lease;const ownLive=confirmed?.mode==='live'&&confirmed.ownLease===true&&confirmed.leaseId===lease&&!!lease,autoReady=confirmed?.mode==='auto'&&confirmed.autoDjReady===true;const ball=q('dj-live-ball'),ballText=q('dj-live-ball-text');if(ball)ball.dataset.live=ownLive?'1':'0';if(ballText){const label=ownLive?'EN VIVO · confirmado':autoReady?'AutoDJ · balón apagado':'Sin emisión propia confirmada';if(ballText.textContent!==label)ballText.textContent=label;}const offReady=confirmed?.mode==='off'&&confirmed.ownLease===false&&!lease;auto.disabled=!active||busy||autoTransition||!!greetingClaim||!!callPermit||!playlistRevision||confirmed?.autoDjAvailable!==true||autoReady||(!ownLive&&!offReady);toggle.disabled=!active||busy||autoTransition||(!ownLive&&!autoReady&&!offReady)||(autoReady?start.disabled:auto.disabled);toggle.setAttribute('aria-checked',String(autoReady));toggle.textContent=autoTransition?'Conmutando…':autoReady?'AutoDJ ON':ownLive||offReady?'AutoDJ OFF':'AutoDJ sin confirmar';}
 function describe(s){if(!s||!KNOWN.has(s.mode))return 'Estado de emisión sin confirmar.';if(s.mode==='live'){if(s.ownLease===true&&s.leaseId===lease&&lease)return 'EN VIVO · señal confirmada por servidor.';return 'La emisora tiene otra sesión en directo; esta mesa no está al aire.';}if(s.mode==='auto'&&s.autoDjReady===true)return 'AutoDJ · rotación confirmada.';if(s.mode==='off'||s.mode==='auto'&&s.autoDjReady!==true)return 'SIN PROGRAMA · AutoDJ no confirmado.';if(s.mode==='connecting')return 'Conectando · todavía no está al aire.';return 'Estado de emisión sin confirmar.';}
 async function request(path,{method='GET',body,headers={},gen=generation,cleanup=false,timeout=1900}={}){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout);requests.add(ctl);
  try{const {data,error}=await client.auth.getSession();const session=data?.session;if(error||session?.user?.id!==userId||session.user.is_anonymous||!session.access_token||(!cleanup&&(!active||gen!==generation)))throw Error('Sesión no disponible');const res=await fetcher(path==='/api/dj/autodj/activate'?path:BASE+path,{method,body,signal:ctl.signal,headers:{Authorization:'Bearer '+session.access_token,...headers},credentials:'omit',redirect:'error',cache:'no-store',mode:'same-origin'});if(res.status===403&&path.endsWith('/chunk')){let detail=null;try{detail=await res.json();}catch{}if(detail?.status==='greeting_claim_invalid'){const err=Error('Autorización de saludo retirada');err.greetingInvalid=detail;throw err;}if(detail?.status==='call_claim_invalid'){const err=Error('Autorización de llamada retirada');err.callInvalid=detail;throw err;}if(!cleanup)onRevoked();throw Error('Acceso DJ revocado');}if(res.status===401||res.status===403){if(!cleanup)onRevoked();throw Error('Acceso DJ revocado');}if(!res.ok)throw Error('Servicio no confirmado');const dataOut=await res.json();if(!cleanup&&(!active||gen!==generation))throw Error('Operación cancelada');return dataOut;}finally{clearTimeout(timer);requests.delete(ctl);}
 }
 async function disconnect(message='Comprobando retorno a AutoDJ…',dispose=false){
  const old=lease;lease=null;grant=null;confirmed=null;autoTransition=false;transitionAudioLost=false;dropGreetingTail=false;clearGreeting(false);studio.stopGadgetSpeech?.();dropCallTail=false;const hadCall=!!callPermit;clearCall(false);studio.detachCallAudio?.();if(hadCall)onCallInvalid();const gen=++generation;busy=true;chunkBusy=false;for(const c of requests)c.abort();requests.clear();tap?.close();tap=null;studio.closeBroadcast();show(message);
  try{if(old)await request('/stop',{method:'POST',body:JSON.stringify({leaseId:old}),headers:{'Content-Type':'application/json'},cleanup:true,timeout:2800});}catch{/* backend lease expiry is authoritative; no claim of success */}
  if(gen!==generation)return;busy=false;if(!dispose&&active){show('Emisión local detenida; verificando señal…');await refresh();}else show('Mesa cerrada; señal no confirmada.');
 }
 async function refresh(){
  if(!active||busy||autoTransition||pollBusy)return;pollBusy=true;const gen=generation;
  try{const s=await request('/status',{gen});if(!active||gen!==generation||autoTransition)return;if(!KNOWN.has(s?.mode)||typeof s.ownLease!=='boolean')throw Error('Estado inválido');grant=validGrant(s.authorization)?s.authorization:null;
   if(lease&&(!s.ownLease||s.leaseId!==lease||s.mode==='off'||s.mode==='unknown'||s.mode==='auto')){void disconnect('Se perdió la confirmación de la sesión. Deteniendo…');return;}
   if(!lease&&s.ownLease===true){grant=null;confirmed=null;show('Ya existe una sesión activa en otra pestaña. Espera su cierre.');return;}
   confirmed=s;show(describe(s));
  }catch{if(active&&gen===generation){grant=null;confirmed=null;if(lease)void disconnect('Estado no confirmado. Deteniendo por seguridad…');else show('Servicio de emisión no disponible.');}}finally{pollBusy=false;}
 }
 function currentOwnedLease(){return active&&lease&&confirmed?.mode==='live'&&confirmed.ownLease===true&&confirmed.leaseId===lease&&!autoTransition?lease:null;}
 function clearGreeting(ok){const g=greetingClaim;greetingClaim=null;if(!g)return;clearTimeout(g.timer);clearTimeout(g.hardTimer);g.resolve(ok===true);show(describe(confirmed));}
 function enterGreetingTail(g){if(greetingClaim!==g)return;if(g.phase==='prepared'){clearGreeting(false);return;}if(g.phase==='active'){g.phase='tail';g.remaining=2;}}
 function prepareGreetingClaim(data,expectedLease){
  const exp=Date.parse(data?.expiresAt),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(!currentOwnedLease()||currentOwnedLease()!==expectedLease||greetingClaim||callPermit||dropGreetingTail||dropCallTail||!uuid.test(data?.claimId||'')||!uuid.test(data?.sourceId||'')||!Number.isFinite(exp)||exp<=Date.now()+3000||exp>Date.now()+75000)throw Error('Permiso temporal de saludo inválido.');
  let resolve;const promise=new Promise(r=>resolve=r);const g={claimId:data.claimId,sourceId:data.sourceId,leaseId:expectedLease,exp,phase:'prepared',remaining:0,resolve,timer:null,hardTimer:null};greetingClaim=g;g.timer=setTimeout(()=>{if(greetingClaim===g){enterGreetingTail(g);studio.stopGadgetSpeech?.();}},Math.max(0,exp-Date.now()-3000));g.hardTimer=setTimeout(()=>{if(greetingClaim===g)void disconnect('Permiso de saludo vencido y flujo no confirmado.');},exp-Date.now()+2500);show(describe(confirmed));
  const valid=()=>greetingClaim===g&&active&&lease===g.leaseId&&Date.now()<g.exp&&['prepared','active'].includes(g.phase);
  return Object.freeze({sourceId:g.sourceId,claimId:g.claimId,leaseId:g.leaseId,valid,arm(){if(!valid()||g.phase!=='prepared'||Date.now()>=g.exp-3000)throw Error('Permiso temporal de saludo vencido.');g.phase='active';},finish(){if(greetingClaim===g)enterGreetingTail(g);return promise;}});
 }
 async function recoverGreeting(g,owned,gen,detail=null){
  if(!g||greetingClaim!==g||lease!==owned||gen!==generation)throw Error('No se puede recuperar saludo');
  if(detail&&(detail.leaseId!==owned||detail.ownLease!==true||detail.nextSeq!==seq))throw Error('Secuencia de saludo incierta');
  clearGreeting(false);studio.stopGadgetSpeech?.();dropGreetingTail=true;confirmed=null;show('Saludo retirado. Verificando continuidad de música…');
  const s=await request('/status',{gen,timeout:800});if(!active||gen!==generation||lease!==owned||s?.leaseId!==owned||s.ownLease!==true||s.nextSeq!==seq||!['connecting','live'].includes(s.mode))throw Error('La sesión no se confirmó tras retirar el saludo');
  confirmed=s;tap?.ack();show(describe(s));
 }
 function clearCall(ok){const c=callPermit;callPermit=null;if(!c)return;clearTimeout(c.timer);clearTimeout(c.hardTimer);c.resolve(ok===true);show(describe(confirmed));}
 function callTail(c){if(callPermit!==c)return;if(c.phase==='prepared'){clearCall(false);return;}if(c.phase==='active'){c.phase='tail';c.remaining=2;}}
 function prepareCallPermit(data,expectedLease){
  const id=data?.id,exp=Date.parse(data?.expiresAt),uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if(!currentOwnedLease()||currentOwnedLease()!==expectedLease||callPermit||greetingClaim||dropGreetingTail||dropCallTail||data?.status!=='connected'||data?.role!=='dj'||!uuid.test(id||'')||!Number.isFinite(exp)||exp<=Date.now()+3000||exp>Date.now()+600000)throw Error('Permiso de llamada no confirmado.');
  let resolve;const promise=new Promise(r=>resolve=r),c={id,leaseId:expectedLease,exp,phase:'prepared',remaining:0,resolve,timer:null,hardTimer:null};callPermit=c;
  function schedule(){clearTimeout(c.timer);clearTimeout(c.hardTimer);c.timer=setTimeout(()=>{if(callPermit===c){callTail(c);studio.detachCallAudio?.();onCallInvalid();}},Math.max(0,c.exp-Date.now()-3000));c.hardTimer=setTimeout(()=>{if(callPermit===c)void disconnect('Llamada vencida y flujo sin confirmar.');},Math.max(0,c.exp-Date.now()+2500));}schedule();show(describe(confirmed));
  const valid=()=>callPermit===c&&active&&lease===c.leaseId&&Date.now()<c.exp&&['prepared','active'].includes(c.phase);
  return Object.freeze({id:c.id,leaseId:c.leaseId,valid,arm(){if(!valid()||c.phase!=='prepared'||Date.now()>=c.exp-3000)throw Error('Permiso de llamada vencido.');c.phase='active';},updateExpiry(value){const next=Date.parse(value);if(callPermit!==c||c.phase==='tail'||!Number.isFinite(next)||next<=Date.now()+3000||next>Date.now()+600000)return;c.exp=next;schedule();},finish(){if(callPermit===c)callTail(c);return promise;}});
 }
 async function recoverCall(c,owned,gen,detail=null){
  if(!c||callPermit!==c||lease!==owned||gen!==generation)throw Error('No se puede recuperar audio de llamada');if(detail&&(detail.leaseId!==owned||detail.ownLease!==true||detail.nextSeq!==seq))throw Error('Secuencia de llamada incierta');
  studio.detachCallAudio?.();clearCall(false);onCallInvalid();dropCallTail=true;confirmed=null;show('Llamada retirada. Verificando continuidad de música…');
  const s=await request('/status',{gen,timeout:800});if(!active||gen!==generation||lease!==owned||s?.leaseId!==owned||s.ownLease!==true||s.nextSeq!==seq||!['connecting','live'].includes(s.mode))throw Error('La sesión no se confirmó tras retirar llamada');confirmed=s;tap?.ack();show(describe(s));
 }
 async function chunk(buffer){
  if(!active||!lease||busy||chunkBusy||!(buffer instanceof ArrayBuffer)||buffer.byteLength!==192000){if(lease)void disconnect('Flujo de audio interrumpido.');return;}
  chunkBusy=true;const gen=generation,owned=lease,expected=seq+1,g=greetingClaim&&['active','tail'].includes(greetingClaim.phase)?greetingClaim:null,tail=g?.phase==='tail',v=callPermit&&['active','tail'].includes(callPermit.phase)?callPermit:null,callTailSnapshot=v?.phase==='tail';
  try{if(dropGreetingTail||dropCallTail){dropGreetingTail=dropCallTail=false;tap?.ack();return;}if(v&&Date.now()>=v.exp){await recoverCall(v,owned,gen);return;}if(g&&Date.now()>=g.exp){await recoverGreeting(g,owned,gen);return;}const headers={'Content-Type':'application/octet-stream','X-CB-Sequence':String(seq),...(g?{'X-CB-Greeting-Claim':g.claimId,'X-CB-Greeting-Source':g.sourceId}:{}),...(v?{'X-CB-Call-Id':v.id}:{})};const res=await request('/'+owned+'/chunk',{method:'POST',body:buffer,headers,gen,timeout:1800});if(gen!==generation||lease!==owned)return;if(res?.nextSeq!==expected||res.ownLease!==true||!['connecting','live'].includes(res.mode))throw Error('Confirmación de audio inválida');seq=expected;if(g&&greetingClaim===g&&tail&&g.phase==='tail'&&--g.remaining<=0)clearGreeting(true);if(v&&callPermit===v&&callTailSnapshot&&v.phase==='tail'&&--v.remaining<=0)clearCall(true);tap?.ack();}
  catch(err){if(active&&gen===generation){if(v&&err.callInvalid){try{await recoverCall(v,owned,gen,err.callInvalid);return;}catch{/* ambiguity closes lease */}}if(g&&err.greetingInvalid){try{await recoverGreeting(g,owned,gen,err.greetingInvalid);return;}catch{/* ambiguous recovery closes lease */}}if(autoTransition){transitionAudioLost=true;tap?.close();tap=null;studio.closeBroadcast();show('Esperando confirmación del cambio; captura local detenida.');}else void disconnect('Se perdió el envío de audio. No se reintenta un bloque ambiguo.');}}
  finally{if(gen===generation)chunkBusy=false;}
 }
 async function begin(){
  if(start.disabled||!active||!grant||busy||autoTransition||lease)return;
  const g=grant,gen=++generation;busy=true;confirmed=null;show('Preparando el bus de emisión autorizado…');
  try{const manifest=studio.broadcastManifest(g);const prepared=await studio.prepareBroadcast({grant:g,manifest,onChunk:chunk,onError:()=>void disconnect('Audio saturado o interrumpido. Deteniendo…')});if(!active||gen!==generation){prepared.close();throw Error('Operación cancelada');}tap=prepared;
   const r=await request('/start',{method:'POST',body:JSON.stringify({codec:'pcm_s16le',sampleRate:48000,channels:2,sourceIds:manifest.sourceIds,approvalRevision:g.approvalRevision,microphone:manifest.microphone}),headers:{'Content-Type':'application/json'},gen,timeout:2800});
   if(!r||!ID.test(r.leaseId||'')||r.uploadUrl!==BASE+'/'+r.leaseId+'/chunk'||r.mode!=='connecting'||r.ownLease!==true||r.chunkBytes!==192000||r.chunkMs!==1000||r.nextSeq!==0)throw Error('Contrato de emisión inválido');
   lease=r.leaseId;seq=0;busy=false;tap.start();show('Conectando · todavía no está al aire.');void refresh();
  }catch{if(active&&gen===generation)await disconnect('No se pudo iniciar la emisión autorizada.');}
 }
 async function activateAuto(){
  if(auto.disabled||!active||!playlistRevision||busy||autoTransition)return;
  const revision=playlistRevision,old=lease,gen=generation;autoTransition=true;transitionAudioLost=false;confirmed=null;show('Verificando lista y cambio de señal al AutoDJ…');
  try{const r=await request('/api/dj/autodj/activate',{method:'POST',body:JSON.stringify({revision,...(old?{leaseId:old}:{})}),headers:{'Content-Type':'application/json'},gen,timeout:10000});
   if(!active||gen!==generation)return;if(r?.status!=='ok'||r.mode!=='auto'||r.autoDjReady!==true||r.ownLease!==false)throw Error('No se confirmó AutoDJ');
   ++generation;lease=null;grant=null;autoTransition=false;transitionAudioLost=false;chunkBusy=false;for(const ctl of requests)ctl.abort();requests.clear();tap?.close();tap=null;studio.closeBroadcast();confirmed=r;show('AutoDJ ON · señal automática confirmada.');void refresh();
  }catch{if(active&&gen===generation){autoTransition=false;confirmed=null;if(transitionAudioLost){void disconnect('Cambio no confirmado y audio interrumpido. Deteniendo…');return;}show('Cambio a AutoDJ no confirmado; consultando señal actual.');void refresh();}}
 }
 const toggleMode=()=>{if(toggle.disabled)return;if(confirmed?.mode==='auto'&&confirmed.autoDjReady===true)void begin();else if(confirmed?.mode==='live'&&confirmed.ownLease===true||confirmed?.mode==='off'&&confirmed.ownLease===false)void activateAuto();};
 toggle.addEventListener('click',toggleMode);
 start.addEventListener('click',begin);const end=()=>void disconnect();stop.addEventListener('click',end);const change=()=>{if(!rights.checked&&(lease||busy))void disconnect('Autorización retirada.');else show(describe(confirmed));};rights.addEventListener('change',change);
 const hide=()=>{if(document.hidden&&(lease||busy||autoTransition))void disconnect('Mesa en segundo plano; emisión detenida por seguridad.');};const pagehide=()=>{if(lease||busy||autoTransition)void disconnect('Página cerrada.');};document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pagehide);
 poll=setInterval(()=>{if(!document.hidden)void refresh();},5000);show('Verificando permiso y estado de la emisora…');void refresh();
 return Object.freeze({getAuthorizedLease(){return callPermit||dropCallTail?null:currentOwnedLease();},getCallLease(){return greetingClaim||dropGreetingTail||dropCallTail?null:currentOwnedLease();},prepareCallPermit,prepareGreetingClaim,setPlaylistRevision(value){playlistRevision=typeof value==='string'&&value.length>0&&value.length<=100?value:null;if(!busy&&!autoTransition)show(describe(confirmed));},destroy(){if(!active)return;active=false;clearInterval(poll);start.removeEventListener('click',begin);stop.removeEventListener('click',end);toggle.removeEventListener('click',toggleMode);rights.removeEventListener('change',change);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pagehide);rights.checked=false;void disconnect('Mesa cerrada.',true);},refresh});
}
window.CBDjLive=Object.freeze({mount});
})();
