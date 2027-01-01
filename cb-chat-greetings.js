(() => {
 'use strict';
 const MAX=1920044,PATH='/api/radio/greetings',CVER='CB08-GREETING-1';
 function makeGreetingWav(samples){
  const n=samples.length;if(n<4000||n>960000)throw Error('duration');
  const ab=new ArrayBuffer(44+n*2),view=new DataView(ab);
  const tag=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
  tag(0,'RIFF');view.setUint32(4,ab.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);tag(36,'data');view.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){const x=Math.max(-1,Math.min(1,Number.isFinite(samples[i])?samples[i]:0));view.setInt16(44+i*2,Math.round(x*(x<0?32768:32767)),true);}
  return new Blob([ab],{type:'audio/wav'});
 }
 async function toWav(blob){
  const AudioCtx=window.AudioContext||window.webkitAudioContext,OfflineCtx=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!AudioCtx||!OfflineCtx)throw Error('audio');const ctx=new AudioCtx();
  try{const decoded=await ctx.decodeAudioData(await blob.arrayBuffer());const length=Math.ceil(decoded.duration*16000);
   if(length<4000||length>960000)throw Error('duration');
   const mono=ctx.createBuffer(1,decoded.length,decoded.sampleRate),dst=mono.getChannelData(0);
   for(let c=0;c<decoded.numberOfChannels;c++){const input=decoded.getChannelData(c);for(let i=0;i<input.length;i++)dst[i]+=input[i]/decoded.numberOfChannels;}
   const offline=new OfflineCtx(1,length,16000),source=offline.createBufferSource();source.buffer=mono;source.connect(offline.destination);source.start();const result=await offline.startRendering();
   return makeGreetingWav(result.getChannelData(0));
  }finally{try{await ctx.close();}catch{}}
 }
 let db=null,ui=null,owner=null,generation=0,seq=0,phase='idle',controller=null,recorder=null,stream=null,timer=null,startAt=0,chunks=[],recordBytes=0,localWav=null,localUrl=null,remote=null,checking=false;
 const element=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const button=(label,fn)=>{const b=element('button',label);b.type='button';b.addEventListener('click',fn);return b;};
 const supported=()=>window.isSecureContext&&typeof MediaRecorder==='function'&&!!navigator.mediaDevices?.getUserMedia&&!!(window.AudioContext||window.webkitAudioContext)&&!!(window.OfflineAudioContext||window.webkitOfflineAudioContext);
 function tell(t){ui.status.textContent=t;}
 function cleanupTrack(){if(timer)clearInterval(timer);timer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;}
 function cleanupClip(){ui.preview.pause();ui.preview.removeAttribute('src');ui.preview.load();if(localUrl)URL.revokeObjectURL(localUrl);localUrl=null;localWav=null;ui.preview.hidden=true;ui.share.checked=false;}
 function view(){const allowed=!!owner&&remote?.status==='ok'&&remote.canSend===true&&!remote.pending;
  ui.record.disabled=!allowed||!ui.recordConsent.checked||!supported()||phase!=='idle'||checking;
  ui.stop.disabled=phase!=='recording';ui.send.disabled=!allowed||phase!=='ready'||!ui.share.checked||!localWav||checking;
  ui.cancel.disabled=!['requesting','recording','processing','ready'].includes(phase);ui.recordConsent.disabled=phase!=='idle';ui.share.disabled=phase!=='ready';
  ui.revoke.hidden=!remote?.pending?.id;ui.revoke.disabled=phase!=='idle'||checking;ui.refresh.disabled=checking||phase!=='idle';
  ui.pending.textContent=checking?'Consultando cola…':remote?.pending?'Tienes un saludo recibido, pendiente de decisión del DJ.':remote?.status==='ok'?(remote.canSend?'Puedes enviar un saludo.':'La cola no está disponible por ahora.'):'No se ha confirmado disponibilidad.';
 }
 async function request(path,method='GET',body,extra={}){const stamp=generation,id=owner;if(!id)throw Error('session');const {data,error}=await db.auth.getSession();if(stamp!==generation||owner!==id||error||data.session?.user?.id!==id||!data.session.access_token)throw Error('session');
  controller=new AbortController();const mine=controller,t=setTimeout(()=>mine.abort(),45000);
  try{const response=await fetch(path,{method,body,headers:{Authorization:'Bearer '+data.session.access_token,...extra},credentials:'same-origin',cache:'no-store',redirect:'error',signal:mine.signal});let result=null;try{result=await response.json();}catch{}if(stamp!==generation||owner!==id)throw Error('session');return {response,result};}finally{clearTimeout(t);if(controller===mine)controller=null;}
 }
 async function check(){if(!owner||checking||phase==='sending'||phase==='revoking'||document.hidden)return;const stamp=generation;checking=true;view();try{const {response,result}=await request(PATH);if(stamp!==generation)return;
  if(!response.ok||result?.status!=='ok'||typeof result.canSend!=='boolean'||(result.pending!==null&&typeof result.pending?.id!=='string'))throw Error('state');remote=result;
 }catch{if(stamp===generation)remote=null;}finally{if(stamp===generation){checking=false;view();}}}
 function cancel(e){if(e&&!e.isTrusted)return;seq++;if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;try{recorder.stop();}catch{}}recorder=null;cleanupTrack();chunks=[];recordBytes=0;cleanupClip();phase='idle';ui.elapsed.textContent='00:00 / 01:00';ui.recordConsent.checked=false;tell('Grabación cancelada. No se envió nada.');view();void check();}
 function stop(e){if(e&&!e.isTrusted)return;if(phase!=='recording'||!recorder)return;phase='processing';if(timer)clearInterval(timer);timer=null;try{recorder.stop();}catch{cancel();tell('No se pudo completar la grabación.');}view();}
 async function record(e){if(!e.isTrusted||ui.record.disabled)return;const stamp=generation,attempt=++seq;phase='requesting';tell('Esperando permiso de micrófono…');view();
  try{const s=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});if(stamp!==generation||attempt!==seq||!ui.scope.open||document.hidden){s.getTracks().forEach(t=>t.stop());return;}stream=s;const formats=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4'];const mimeType=formats.find(m=>MediaRecorder.isTypeSupported?.(m));const rec=new MediaRecorder(s,mimeType?{mimeType}:{});recorder=rec;chunks=[];recordBytes=0;
   rec.ondataavailable=ev=>{if(stamp!==generation||attempt!==seq)return;if(ev.data?.size){recordBytes+=ev.data.size;if(recordBytes>8*1024*1024){cancel();tell('Grabación demasiado grande, intenta de nuevo.');return;}chunks.push(ev.data);}};
   rec.onerror=()=>{if(stamp===generation&&attempt===seq){cancel();tell('El micrófono dejó de grabar.');}};
   rec.onstop=async()=>{if(stamp!==generation||attempt!==seq)return;cleanupTrack();recorder=null;phase='processing';view();const blob=new Blob(chunks,{type:rec.mimeType});chunks=[];recordBytes=0;
    try{const wav=await toWav(blob);if(stamp!==generation||attempt!==seq)return;if(wav.size>MAX)throw Error('duration');localWav=wav;localUrl=URL.createObjectURL(wav);ui.preview.src=localUrl;ui.preview.hidden=false;phase='ready';tell('Escucha tu saludo antes de enviarlo.');}
    catch{if(stamp===generation&&attempt===seq){phase='idle';tell('No se pudo preparar el audio, o superó 60 segundos. Vuelve a grabar.');}}
    finally{if(stamp===generation&&attempt===seq)view();}
   };
   for(const t of s.getTracks())t.addEventListener('ended',()=>{if(phase==='recording'&&stamp===generation&&attempt===seq)stop();},{once:true});
   rec.start(250);startAt=performance.now();phase='recording';tell('Grabando. Detén la grabación cuando termines.');
   timer=setInterval(()=>{const millis=performance.now()-startAt,seconds=Math.min(60,Math.floor(millis/1000));ui.elapsed.textContent='00:'+String(seconds).padStart(2,'0')+' / 01:00';if(millis>=59000)stop();},100);view();
  }catch{if(stamp===generation&&attempt===seq){cleanupTrack();recorder=null;phase='idle';tell('No se pudo acceder al micrófono. Revisa el permiso del navegador.');view();}}
 }
 async function send(e){if(!e.isTrusted||ui.send.disabled)return;const stamp=generation;phase='sending';ui.preview.pause();tell('Enviando al DJ…');view();try{const {response,result}=await request(PATH,'POST',localWav,{'Content-Type':'audio/wav','X-CB-Consent-Version':CVER,'X-CB-Recorded':'1','X-CB-Send':'1','X-CB-Broadcast-Consent':'1'});if(stamp!==generation)return;
  if(response.status===201&&result?.status==='received'&&typeof result.id==='string'){cleanupClip();ui.recordConsent.checked=false;phase='idle';remote=null;tell('Saludo recibido por el servidor. El DJ decide si sale al aire.');}
  else if(response.status===409){phase='ready';remote=null;tell('Ya tienes un saludo en cola. Consulta su estado.');}
  else{phase='ready';remote=null;tell(response.status===429?'Límite temporal de envíos. Espera antes de intentarlo.':response.status===413||response.status===415?'El servidor no aceptó el formato o duración del audio.':'No se confirmó el envío. Consulta el estado antes de reintentar.');}
 }catch{if(stamp===generation){phase='ready';remote=null;tell('No se confirmó el envío. Consulta la cola antes de volver a enviar.');}}
 finally{if(stamp===generation){view();await check();if(remote?.pending&&localWav){cleanupClip();phase='idle';view();}}}}
 async function revoke(e){if(!e.isTrusted||ui.revoke.disabled||!remote?.pending?.id)return;const id=remote.pending.id,stamp=generation;phase='revoking';view();try{const {response,result}=await request(PATH+'/'+encodeURIComponent(id),'DELETE');if(stamp!==generation)return;tell(response.ok&&result?.status==='revoked'?'Saludo retirado.':'No se confirmó el retiro; revisa la cola.');}catch{if(stamp===generation)tell('No se confirmó el retiro; revisa la cola.');}finally{if(stamp===generation){remote=null;phase='idle';view();void check();}}}
 function mount(client){if(db||!client?.auth?.getSession)return;const root=document.getElementById('chat-en-vivo');if(!root||root.dataset.greetingsEnabled!=='1')return;db=client;const scope=element('details');scope.className='cb-greeting-recorder';scope.hidden=true;scope.append(element('summary','🎙 Enviar un saludo de voz al DJ'));const pane=element('div');pane.className='cb-greeting-panel';pane.append(element('p','Graba hasta 60 segundos. Puedes escuchar tu saludo antes de enviarlo. Nunca se transmite automáticamente.'));
  const status=element('p');status.role='status';const pending=element('p');pending.role='status';const elapsed=element('output','00:00 / 01:00');elapsed.className='cb-greeting-time';const consentLabel=element('label');const recordConsent=element('input');recordConsent.type='checkbox';consentLabel.append(recordConsent,document.createTextNode(' Autorizo grabar mi micrófono localmente.'));
  const actions=element('div');actions.className='cb-greeting-actions';const rec=button('Grabar',record),stopBtn=button('Detener',stop),cancelBtn=button('Cancelar',cancel);actions.append(rec,stopBtn,cancelBtn,elapsed);
  const preview=element('audio');preview.controls=true;preview.preload='none';preview.hidden=true;preview.setAttribute('aria-label','Escuchar tu saludo grabado');const share=element('input');share.type='checkbox';const shareLabel=element('label');shareLabel.append(share,document.createTextNode(' Autorizo enviar este saludo al DJ y su posible emisión pública en Radio Barrista.'));
  const sendBtn=button('Enviar saludo',send),revokeBtn=button('Retirar saludo pendiente',revoke),refreshBtn=button('Consultar cola',()=>{void check();});
  pane.append(pending,consentLabel,actions,preview,shareLabel,sendBtn,revokeBtn,refreshBtn,status);scope.append(pane);root.querySelector('#cb-chat-feedback')?.after(scope);ui={scope,status,pending,elapsed,recordConsent,record:rec,stop:stopBtn,cancel:cancelBtn,preview,share,send:sendBtn,revoke:revokeBtn,refresh:refreshBtn};
  for(const input of [recordConsent,share])input.addEventListener('change',view);scope.addEventListener('toggle',()=>{if(scope.open)void check();else if(['requesting','recording','processing'].includes(phase))cancel();});document.addEventListener('visibilitychange',()=>{if(document.hidden&&phase==='requesting')cancel();else if(document.hidden&&phase==='recording')stop();else if(!document.hidden&&scope.open)void check();});window.addEventListener('pagehide',()=>{generation++;seq++;controller?.abort();controller=null;checking=false;remote=null;if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;try{recorder.stop();}catch{}}recorder=null;cleanupTrack();cleanupClip();chunks=[];recordBytes=0;phase='idle';ui.scope.open=false;ui.recordConsent.checked=false;view();});window.addEventListener('pageshow',()=>{if(owner&&ui.scope.open)void check();});window.addEventListener('hashchange',()=>{if(!['#member-tribuna','#member-chat','#chat-en-vivo','#radio-al-aire'].includes(location.hash)&&['requesting','recording','processing','ready'].includes(phase))cancel();});setInterval(()=>{if(scope.open&&phase==='idle')void check();},12000);view();}
 function setAccount(user,role){if(!ui)return;const next=role==='listener'&&typeof user?.id==='string'?user.id:null;if(next===owner)return;generation++;seq++;controller?.abort();controller=null;owner=next;checking=false;remote=null;phase='idle';if(recorder&&recorder.state!=='inactive'){recorder.onstop=null;try{recorder.stop();}catch{}}recorder=null;cleanupTrack();cleanupClip();chunks=[];ui.recordConsent.checked=false;ui.elapsed.textContent='00:00 / 01:00';ui.scope.hidden=!owner;ui.scope.open=false;tell(owner?'Consulta la cola para comenzar.':'');view();}
 window.CBChatGreetings=Object.freeze({mount,setAccount});
})();
