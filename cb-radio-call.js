(()=>{'use strict';
const BASE='/api/radio/call',ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,STATES=new Set(['requested','accepted','connected','ended']),rank={requested:0,accepted:1,connected:2,ended:3};
function mount(root,{client,userId,role,studio,getLiveLease=()=>null,prepareCallPermit=()=>null,onRevoked=()=>{},fetcher=fetch}){
 const q=id=>root.querySelector('#'+id),listener=role==='listener',requestBtn=q(listener?'cb-radio-call':'dj-call-accept'),endBtn=q(listener?'cb-call-end':'dj-call-end'),reject=listener?null:q('dj-call-reject'),connectBtn=listener?q('cb-call-connect'):null,hearBtn=listener?q('cb-call-hear'):null,consent=listener?q('cb-call-consent'):q('dj-call-consent'),status=q(listener?'cb-call-status':'dj-call-status');
 if(!['listener','dj'].includes(role)||!requestBtn||!endBtn||!consent||!status||!client?.auth?.getSession)throw Error('Llamada no disponible.');
 let active=true,enabled=false,call=null,epoch=0,busy=false,pollBusy=false,pc=null,mic=null,remote=null,permit=null,attached=false,hold=null,seq=0,lastHeartbeat=0,localSent=false,localIce=[],remoteIce=[],signalChain=Promise.resolve(),requests=new Set(),timer=null,closing=false,attaching=null,heartbeatBusy=false,lastPoll=0;
 const returnAudio=listener?document.createElement('audio'):null;if(returnAudio){returnAudio.hidden=true;returnAudio.setAttribute('playsinline','');root.append(returnAudio);}
 const msg=t=>{if(active)status.textContent=t;};
 const connected=()=>!!pc&&(['connected','completed'].includes(pc.iceConnectionState))&&(!pc.connectionState||pc.connectionState==='connected');
 const canTalk=()=>connected()&&call?.status==='connected'&&Date.parse(call.expiresAt)>Date.now()&&remote&&active&&!closing&&consent.checked;
 function render(){
  if(!active)return;const s=call?.status;
  requestBtn.disabled=busy||closing||!enabled||!consent.checked||(listener?!!call&&s!=='ended':s!=='requested'||!getLiveLease());
  endBtn.disabled=busy||closing||!call||s==='ended';
  if(reject)reject.disabled=busy||closing||!enabled||s!=='requested';
  if(connectBtn)connectBtn.disabled=busy||closing||!enabled||s!=='accepted'||!!pc;
  if(hearBtn)hearBtn.disabled=!canTalk()||!returnAudio?.paused;
 }
 async function api(path='',{method='GET',body,cleanup=false,timeout=6500}={}){
  const gen=epoch,ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),timeout);requests.add(ctl);
  try{const {data,error}=await client.auth.getSession(),session=data?.session;if(error||session?.user?.id!==userId||session.user.is_anonymous||!session.access_token||ctl.signal.aborted||!cleanup&&(!active||gen!==epoch))throw Error('Sesión no disponible.');
   const r=await fetcher(BASE+path,{method,signal:ctl.signal,body:body===undefined?undefined:JSON.stringify(body),headers:{Authorization:'Bearer '+session.access_token,...(body===undefined?{}:{'Content-Type':'application/json'})},credentials:'omit',redirect:'error',cache:'no-store',mode:'same-origin'});if(r.status===401||r.status===403){if(!cleanup)onRevoked();throw Error('Permiso de llamada revocado.');}if(!r.ok)throw Error('Llamada no confirmada por servidor.');const d=await r.json();if(!cleanup&&(!active||gen!==epoch))throw Error('Llamada cancelada.');return d;
  }finally{clearTimeout(t);requests.delete(ctl);}
 }
 const post=(p,b,cleanup=false)=>api(p,{method:'POST',body:b,cleanup});
 function validateState(d){if(d?.enabled!==true)return null;const c=d.call;if(c===null)return null;if(!c||!ID.test(c.id||'')||!Number.isSafeInteger(c.revision)||c.revision<1||!STATES.has(c.status)||c.role!==role||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=0||c.expiresAt>8640000000000000)throw Error('Estado de llamada inválido.');return {...c,expiresAt:new Date(c.expiresAt).toISOString()};}
 function relayConfig(c){if(c?.iceTransportPolicy!=='relay'||!Array.isArray(c.iceServers)||!c.iceServers.length||c.iceServers.length>4)throw Error('Servicio TURN autorizado no disponible.');for(const s of c.iceServers){const urls=Array.isArray(s.urls)?s.urls:[s.urls];if(!urls.length||urls.some(u=>typeof u!=='string'||!/^turns?:[^\s@]+$/i.test(u))||typeof s.username!=='string'||!s.username||typeof s.credential!=='string'||!s.credential)throw Error('Configuración TURN no válida.');}return {iceServers:c.iceServers,iceTransportPolicy:'relay',bundlePolicy:'max-bundle'};}
 function stopLocal(restore){const oldPc=pc;pc=null;attaching=null;if(oldPc){oldPc.ondatachannel=oldPc.ontrack=oldPc.onicecandidate=oldPc.onconnectionstatechange=oldPc.oniceconnectionstatechange=null;try{oldPc.close();}catch{}}mic?.getTracks().forEach(t=>t.stop());mic=null;remote=null;localIce=[];remoteIce=[];localSent=false;seq=0;lastHeartbeat=0;attached=false;if(!listener){try{studio?.detachCallAudio?.();}catch{}}if(returnAudio){returnAudio.pause();returnAudio.srcObject=null;}if(hold){try{window.CBRadioCallHold?.release(hold,{restore});}catch{}hold=null;}}
 async function finish({notifyServer=true,restore=true}={}){
  if(closing)return;closing=true;const old=call,oldPermit=permit;permit=null;++epoch;for(const ctl of requests)ctl.abort();requests.clear();stopLocal(restore&&active);call=null;busy=false;render();
  try{if(oldPermit)await oldPermit.finish();}catch{}try{if(notifyServer&&old&&old.status!=='ended'){let revision=old.revision;try{const latest=validateState(await api('',{cleanup:true}));if(latest?.id===old.id)revision=latest.revision;}catch{}await post('/'+old.id+'/end',{revision},true);}}catch{/* server heartbeat expiry still closes */}closing=false;msg('Llamada terminada.');render();
 }
 function fail(s){msg(s);void finish({restore:true});}
 async function applyState(d){
  if(!active||closing)return;enabled=d?.enabled===true;const next=validateState(d);
  // Check monotonicity before terminal processing; stale ended frames cannot end a newer state.
  if(call&&next?.id===call.id){if(next.revision<call.revision)return;if(next.revision===call.revision&&next.status!==call.status){await finish({restore:true});return;}}
  if(!enabled||!next||next.status==='ended'||Date.parse(next.expiresAt)<=Date.now()){
   if(call||pc){await finish({notifyServer:false,restore:true});}else{call=null;msg(enabled?'Sin llamada activa.':'Llamadas no habilitadas.');render();}return;
  }
  if(call&&call.id!==next.id){await finish({notifyServer:false,restore:true});return;}
  if(call&&next.revision>call.revision&&rank[next.status]<rank[call.status]){call=next;await finish({restore:true});return;}call=next;if(!listener&&next.status!=='requested'&&!ownLease()){await finish({restore:true});return;}
  if(permit)permit.updateExpiry?.(next.expiresAt);
  if(next.status==='requested')msg(listener?'Solicitud enviada. Espera al DJ.':'Llamada solicitada por un oyente. Aceptar activa tu micrófono con consentimiento.');
  else if(next.status==='accepted')msg(listener&&!pc?'DJ aceptó. Pulsa Conectar micrófono para hablar.':'Estableciendo conexión privada…');
  else if(next.status==='connected'&&!canTalk())msg('Conexión pendiente de confirmación de audio…');
  await maybeAttach();render();
 }
 function ownLease(){return role==='dj'?getLiveLease():null;}
 function relayCandidate(value){return typeof value==='string'&&value.length<=1024&&/\btyp relay\b/.test(value)&&(!/\braddr\s+/i.test(value)||/\braddr\s+(?:0\.0\.0\.0|::)(?:\s|$)/i.test(value));}
 function cleanCandidate(value){if(typeof value!=='string'||!(/\btyp relay\b/.test(value)))return null;const c=value.replace(/\braddr\s+\S+/gi,'raddr 0.0.0.0').replace(/\brport\s+\d+/gi,'rport 0');return relayCandidate(c)?c:null;}
 function cleanSdp(sdp){if(typeof sdp!=='string'||sdp.length>16384)throw Error('SDP no permitido.');const out=[];for(let line of sdp.split(/\r?\n/)){if(line.startsWith('a=remote-candidates:'))continue;if(line.startsWith('a=candidate:')){const c=cleanCandidate(line.slice(2));if(!c)continue;line='a='+c;}if(line.startsWith('c=IN IP'))line=line.replace(/^(c=IN IP[46])\s+\S+/,'$1 '+(line.startsWith('c=IN IP6')?'::':'0.0.0.0'));if(line.startsWith('o='))line=line.replace(/(IN IP[46])\s+\S+$/,'$1 '+(line.includes('IP6')?'::':'0.0.0.0'));out.push(line);}return out.join('\r\n');}
 function validSdp(s){return typeof s==='string'&&s.length<=16384&&s.split(/\r?\n/).filter(x=>x.startsWith('m=audio ')).length===1&&!s.split(/\r?\n/).some(x=>x.startsWith('m=')&&!x.startsWith('m=audio '))&&!s.split(/\r?\n/).some(x=>x.startsWith('a=remote-candidates:')||x.startsWith('a=candidate:')&&!relayCandidate(x)||x.startsWith('c=')&&!/^c=IN (?:IP4 0\.0\.0\.0|IP6 ::)$/.test(x)||x.startsWith('o=')&&!/IN (?:IP4 (?:0\.0\.0\.0|127\.0\.0\.1)|IP6 (?:::|::1))$/.test(x));}
 function sendSignal(type,payload){const id=call?.id,gen=epoch;if(!id||!active||closing)return Promise.reject(Error('Llamada cerrada'));const p=signalChain.then(async()=>{if(gen!==epoch||!active||call?.id!==id)throw Error('Llamada cerrada');await post('/'+id+'/signal',{type,payload});});signalChain=p.catch(()=>{});return p;}
 async function flushIce(){while(localSent&&localIce.length){const ice=localIce.shift();await sendSignal('ice',ice);}}
 async function sendDescription(type){const sdp=cleanSdp(pc?.localDescription?.sdp);if(!validSdp(sdp))throw Error('SDP no permitido.');await sendSignal(type,{sdp});localSent=true;await flushIce();}
 async function openPeer(){
  if(!active||!call||call.status!=='accepted'||pc||typeof RTCPeerConnection!=='function'||!navigator.mediaDevices?.getUserMedia||!window.isSecureContext)throw Error('Llamada/WebRTC no disponible.');
  const gen=epoch,config=relayConfig(call);if(!listener&&!ownLease())throw Error('La cabina ya no está al aire.');
  const stream=(!listener&&studio?.getCallMic?.())||await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  if(!active||gen!==epoch||closing||call?.status!=='accepted'){stream.getTracks().forEach(t=>t.stop());throw Error('Llamada cancelada.');}
  const tracks=stream.getAudioTracks();if(tracks.length!==1||stream.getVideoTracks().length){stream.getTracks().forEach(t=>t.stop());throw Error('Se requiere un solo micrófono.');}
  tracks[0].enabled=false;mic=stream;pc=new RTCPeerConnection(config);const peer=pc;pc.addTrack(tracks[0],stream);tracks[0].addEventListener('ended',()=>{if(pc===peer)fail('Micrófono desconectado.');},{once:true});
  pc.ontrack=e=>{if(pc!==peer||!active||e.track.kind!=='audio'||remote){if(e.track.kind!=='audio'||remote)fail('Pista remota no permitida.');return;}remote=new MediaStream([e.track]);e.track.addEventListener('ended',()=>{if(pc===peer)fail('Audio remoto desconectado.');},{once:true});void maybeAttach().catch(()=>fail('No se pudo conectar audio.'));};
  pc.ondatachannel=e=>{e.channel?.close();fail('Canal de datos no permitido.');};
  pc.onicecandidate=e=>{const a=e.candidate;if(!a||pc!==peer)return;const sanitized=cleanCandidate(a.candidate);if(!sanitized)return;const candidate={candidate:sanitized,sdpMid:a.sdpMid??null,sdpMLineIndex:a.sdpMLineIndex??null,usernameFragment:a.usernameFragment??null};if(localIce.length>=64){fail('Límite de señalización.');return;}localIce.push(candidate);if(localSent)void flushIce().catch(()=>fail('No se confirmó ICE.'));};
  const changed=()=>{if(pc!==peer)return;if(['failed','closed','disconnected'].includes(pc.connectionState)||['failed','closed','disconnected'].includes(pc.iceConnectionState)){fail('Conexión de llamada interrumpida.');return;}if(connected())void heartbeat(true).catch(()=>fail('No se confirmó la llamada.'));};pc.onconnectionstatechange=changed;pc.oniceconnectionstatechange=changed;
  if(listener){await pc.setLocalDescription(await pc.createOffer());await sendDescription('offer');}msg('Micrófono autorizado. Conectando…');render();
 }
 async function heartbeat(force=false){if(!call||!pc||!active||closing||heartbeatBusy||!force&&Date.now()-lastHeartbeat<2500)return;heartbeatBusy=true;lastHeartbeat=Date.now();try{await applyState(await post('/'+call.id+'/heartbeat',{iceConnected:connected()}));}finally{heartbeatBusy=false;}}
 async function receive(){
  if(!pc||!call||!active||closing)return;const id=call.id,peer=pc;const d=await api('/'+id+'/signals?after='+seq);if(pc!==peer||call?.id!==id)return;await applyState(d);if(pc!==peer||call?.id!==id)return;if(!Array.isArray(d.signals)||d.signals.length>128)throw Error('Señalización inválida.');
  for(const s of d.signals){if(!Number.isSafeInteger(s.seq)||s.seq<=seq||!['offer','answer','ice'].includes(s.type))throw Error('Señal inválida.');seq=s.seq;if(s.type==='offer'||s.type==='answer'){if((listener&&s.type!=='answer')||(!listener&&s.type!=='offer')||peer.remoteDescription||!validSdp(s.payload?.sdp))throw Error('SDP no permitido.');await peer.setRemoteDescription({type:s.type,sdp:s.payload.sdp});while(remoteIce.length)await peer.addIceCandidate(remoteIce.shift());if(!listener){await peer.setLocalDescription(await peer.createAnswer());await sendDescription('answer');}}else{const p=s.payload;if(!relayCandidate(p?.candidate)||remoteIce.length>=64)throw Error('ICE no permitido.');const ice={candidate:p.candidate,sdpMid:p.sdpMid??null,sdpMLineIndex:p.sdpMLineIndex??null,usernameFragment:p.usernameFragment??null};if(peer.remoteDescription)await peer.addIceCandidate(ice);else remoteIce.push(ice);}}
 }
 async function maybeAttach(){
  if(attached||attaching||!canTalk())return;const token={};attaching=token;const current=call,peer=pc,gen=epoch;const currentAttachment=()=>attaching===token&&active&&epoch===gen&&pc===peer&&call?.id===current.id&&canTalk();try{
  if(listener){if(!window.CBRadioCallHold?.hold)throw Error('No se puede aislar tu reproductor de radio.');hold=window.CBRadioCallHold.hold();if(!hold)throw Error('Radio ya ocupada.');returnAudio.srcObject=remote;attached=true;try{await returnAudio.play();if(!currentAttachment())return;mic?.getAudioTracks().forEach(t=>t.enabled=true);}catch{if(currentAttachment()){msg('Llamada conectada. Pulsa Escuchar retorno del DJ.');render();}return;}}
  else{const lease=ownLease();if(!lease)throw Error('La cabina ya no está al aire.');permit=prepareCallPermit(current,lease);if(!permit)throw Error('Permiso de audio no confirmado.');await studio.attachCallAudio({remoteStream:remote,djStream:mic,permit});if(!currentAttachment())return;mic?.getAudioTracks().forEach(t=>t.enabled=true);attached=true;}
  if(currentAttachment()){msg('Llamada conectada · servidor y enlace de audio confirmados.');render();}}finally{if(attaching===token)attaching=null;}
 }
 async function requestCall(event){if(event?.isTrusted!==true||requestBtn.disabled||busy||!consent.checked)return;busy=true;render();try{if(listener){await applyState(await post('/request',{consentVersion:'CB08-CALL-1',consentBroadcast:true}));}else{const lease=ownLease();if(!lease||call?.status!=='requested')throw Error('No hay emisión propia confirmada.');await applyState(await post('/'+call.id+'/decision',{revision:call.revision,decision:'accept',leaseId:lease}));if(call?.status==='accepted')await openPeer();}}catch(err){msg(err.message||'Llamada no confirmada.');if(!listener&&call?.status==='accepted')await finish({restore:true});}finally{busy=false;render();}}
 async function rejectCall(){if(!reject||reject.disabled||!call)return;busy=true;render();try{await applyState(await post('/'+call.id+'/decision',{revision:call.revision,decision:'reject',leaseId:ownLease()}));}catch(err){msg(err.message||'Rechazo no confirmado.');}finally{busy=false;render();}}
 async function connectCaller(event){if(event?.isTrusted!==true||!listener||connectBtn.disabled||busy)return;busy=true;render();try{await openPeer();}catch(err){msg(err.message||'Micrófono no disponible.');await finish({restore:true});}finally{busy=false;render();}}
 async function poll(){if(!active||closing||busy||pollBusy||document.hidden)return;pollBusy=true;lastPoll=Date.now();try{await applyState(await api());if(pc&&call){await receive();await heartbeat();}}catch(err){enabled=false;if(call||pc)await finish({restore:true});else msg('Llamadas no disponibles.');}finally{pollBusy=false;render();}}
 const change=()=>{if(!consent.checked&&call)void finish({restore:true});render();},end=()=>void finish({restore:true}),hear=event=>{if(event?.isTrusted===true&&listener&&attached&&canTalk()){const peer=pc,gen=epoch,id=call.id;const still=()=>active&&attached&&epoch===gen&&pc===peer&&call?.id===id&&canTalk();void returnAudio.play().then(()=>{if(still()){mic?.getAudioTracks().forEach(t=>t.enabled=true);msg('Llamada conectada.');}}).catch(()=>{if(still())msg('Retorno de voz bloqueado por navegador.');});}},hide=()=>{if(document.hidden&&(call||pc))void finish({restore:false});},pagehide=()=>{if(call||pc)void finish({restore:false});};
 requestBtn.addEventListener('click',requestCall);endBtn.addEventListener('click',end);consent.addEventListener('change',change);reject?.addEventListener('click',rejectCall);connectBtn?.addEventListener('click',connectCaller);hearBtn?.addEventListener('click',hear);document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',pagehide);render();void poll();timer=setInterval(()=>{if(call||pc||(!listener&&ownLease())||Date.now()-lastPoll>=15000)void poll();},2500);
 return Object.freeze({endFromBridge(){void finish({restore:true});},destroy(){if(!active)return;active=false;clearInterval(timer);void finish({restore:false});requestBtn.removeEventListener('click',requestCall);endBtn.removeEventListener('click',end);consent.removeEventListener('change',change);reject?.removeEventListener('click',rejectCall);connectBtn?.removeEventListener('click',connectCaller);hearBtn?.removeEventListener('click',hear);document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',pagehide);returnAudio?.remove();for(const x of [requestBtn,endBtn,reject,connectBtn,hearBtn])if(x)x.disabled=true;status.textContent='Llamada cerrada.';}});
}
window.CBRadioCall=Object.freeze({mount});
})();
