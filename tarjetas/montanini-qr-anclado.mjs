import {mountAnchor} from '/tarjetas/montanini-qr-renderer.mjs';import {fromDetection,QR_URL} from '/tarjetas/montanini-qr-pose.mjs';
const $=id=>document.getElementById(id),video=$('video'),overlay=$('overlay'),stage=$('stage'),start=$('start'),stop=$('stop'),status=$('status');
let stream=null,renderer=null,abort=null,run=0,frame=0,lastScan=0,busy=false,permissionPending=false,previous=null;const full=$('full');const sample=document.createElement('canvas'),ctx=sample.getContext('2d',{willReadFrequently:true});
const say=s=>status.textContent=s;
function hide(){previous=null;overlay.hidden=true;renderer?.clear();stage.dataset.tracking='lost';}
function close(message='Cámara cerrada.'){run++;if(frame)cancelAnimationFrame(frame);frame=0;abort?.abort();abort=null;stream?.getTracks().forEach(t=>t.stop());stream=null;video.pause();video.srcObject=null;renderer?.dispose();renderer=null;hide();stage.hidden=true;document.body.classList.remove('full');full.disabled=true;full.textContent='Vista completa';busy=false;start.disabled=permissionPending;stop.disabled=true;say(message);}
function schedule(g){frame=requestAnimationFrame(t=>tick(t,g));}
function tick(t,g){if(g!==run||!stream)return;schedule(g);if(t-lastScan<85||video.readyState<2||!renderer)return;lastScan=t;try{
 const vw=video.videoWidth,vh=video.videoHeight;if(!vw||!vh){hide();return;}const s=Math.min(1,960/Math.max(vw,vh)),w=Math.round(vw*s),h=Math.round(vh*s);if(sample.width!==w||sample.height!==h){sample.width=w;sample.height=h;}ctx.drawImage(video,0,0,w,h);const image=ctx.getImageData(0,0,w,h);const qr=window.jsQR(image.data,w,h,{inversionAttempts:'dontInvert'});let filtered=qr;if(qr?.data===QR_URL&&qr.location){const names=['topLeftCorner','topRightCorner','bottomRightCorner','bottomLeftCorner'],now=names.map(k=>qr.location[k]);if(previous&&Math.max(...now.map((p,i)=>Math.hypot(p.x-previous[i].x,p.y-previous[i].y)))<8){const smooth=now.map((p,i)=>({x:.7*p.x+.3*previous[i].x,y:.7*p.y+.3*previous[i].y}));filtered={...qr,location:{...qr.location,...Object.fromEntries(names.map((k,i)=>[k,smooth[i]]))}};previous=smooth;}else previous=now;}const pose=fromDetection(filtered,w,h);
 if(!pose){hide();say(qr&&qr.data!==QR_URL?'QR distinto: apunta al código RA de Montanini.':'Busca el QR completo de la tarjeta impresa.');return;}
 overlay.hidden=false;renderer.draw(pose.matrix,w,h);stage.dataset.tracking='tracked';say('Estadio anclado. Mantén el QR visible.');
 }catch{close('No se pudo mantener el anclaje 3D. La cámara se cerró.');}}
async function requestCamera(g){
 permissionPending=true;
 try{const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});if(g!==run){media.getTracks().forEach(t=>t.stop());return null;}return media;}
 finally{permissionPending=false;if(g!==run&&!stream&&!busy)start.disabled=false;}
}
start.addEventListener('click',async()=>{if(busy||stream||permissionPending)return;busy=true;start.disabled=true;stop.disabled=false;const g=++run;const controller=new AbortController();abort=controller;try{
 if(!navigator.mediaDevices?.getUserMedia||!isSecureContext)throw Error('Cámara no disponible.');say('Solicitando permiso de cámara…');const media=await requestCamera(g);if(!media)return; if(g!==run){media.getTracks().forEach(t=>t.stop());return;}stream=media;for(const track of media.getTracks())track.addEventListener("ended",()=>{if(g===run)close("La cámara se desconectó.")},{once:true});video.srcObject=media;await video.play();if(g!==run)return;stage.hidden=false;full.disabled=false;say('Cargando modelo real R02…');const mounted=await mountAnchor(overlay,()=>{if(g===run)close('Se perdió el contexto 3D.')},controller.signal);if(g!==run){mounted.dispose();return;}renderer=mounted;lastScan=0;say('Busca el QR completo de la tarjeta impresa.');schedule(g);
 }catch(e){if(g===run)close('No se abrió la cámara o el visor 3D. Revisa permisos y compatibilidad.');}finally{if(g===run)busy=false;}});
stop.addEventListener('click',()=>close());window.addEventListener('pagehide',()=>close());document.addEventListener('visibilitychange',()=>{if(document.hidden&&(stream||busy))close('Cámara cerrada al salir de la página.');});

full.addEventListener('click',()=>{if(!stream)return;const on=document.body.classList.toggle('full');full.textContent=on?'Salir de vista completa':'Vista completa';});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(stream||busy))close();});$('back').addEventListener('click',()=>close());
