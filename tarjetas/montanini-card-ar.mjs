// MindAR 1.2.5 pinned WebAR. Same-origin assets, rear video only, user gesture only.
// The adapter owns the MediaStream because the upstream stop() assumes a fully initialized
// controller; it also stops late-granted tracks on dismissal or tab exit.
import {installModelGestures} from './montanini-card-gestures.mjs?v=1';
export const TARGET='/tarjetas/montanini-card-r02.mind';
export const TARGET_SHA='917aae5a58be7bc36e98b5992f8adce7c4a4c9665f7c29842ff83a7ea7775d94';
export const MODEL='/tarjetas/montanini-ar-r02.glb';
export const MODEL_SHA='e3054a6ff4b7cbb804dc843439a75c3c33c97f56a851fecc46fa4621e2473781';
const TARGET_BYTES=792642, MODEL_BYTES=6029556;
const ABORT=()=>new DOMException('Sesión cerrada','AbortError');
function check(signal){if(signal.aborted)throw ABORT();}
export function stopTracks(stream){for(const t of stream?.getTracks?.()??[])try{if(t.readyState!=='ended')t.stop();}catch{}}
function supportsGL(){
 let gl;
 try{const c=document.createElement('canvas');gl=c.getContext('webgl2')||c.getContext('webgl');return !!gl;}catch{return false;}
 finally{try{gl?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}}
}
async function loadExact(url,size,sha,signal){
 const r=await fetch(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
 if(!r.ok||Number(r.headers.get('content-length'))>size||typeof r.body?.getReader!=='function')throw Error('Recurso no disponible');
 const out=new Uint8Array(size),rd=r.body.getReader();let n=0;
 try{for(;;){const {done,value}=await rd.read();if(done)break;if(n+value.length>size){await rd.cancel();throw Error('Tamaño inválido');}out.set(value,n);n+=value.length;}}finally{rd.releaseLock();}
 if(n!==size)throw Error('Tamaño inválido');
 const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',out))].map(v=>v.toString(16).padStart(2,'0')).join('');
 if(actual!==sha)throw Error('Integridad del recurso');check(signal);return out.buffer;
}
function withTimeout(p,ms,signal){
 return new Promise((resolve,reject)=>{
  let done=false;
  const settle=(fn,x)=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',cancel);fn(x);};
  const cancel=()=>settle(reject,ABORT()),timer=setTimeout(()=>settle(reject,Error('El reconocimiento tardó demasiado')),ms);
  if(signal.aborted){cancel();return;}
  signal.addEventListener('abort',cancel,{once:true});
  Promise.resolve(p).then(x=>settle(resolve,x),e=>settle(reject,e));
 });
}
export async function requestRearCamera(ctx,engine,container,{media=navigator.mediaDevices,doc=document}={}){
 const signal=ctx.abort.signal;check(signal);
 const video=doc.createElement('video');
 video.autoplay=true;video.muted=true;video.playsInline=true;
 video.setAttribute('autoplay','');video.setAttribute('muted','');video.setAttribute('playsinline','');
 video.style.position='absolute';video.style.top='0';video.style.left='0';video.style.zIndex='0';
 engine.video=video;ctx.video=video;container.appendChild(video);
 // This is the sole camera request. No microphone, enumeration, upload, or automatic start.
 const stream=await media.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}}});
 if(signal.aborted){stopTracks(stream);throw ABORT();}
 ctx.stream=stream;
 for(const track of stream.getVideoTracks?.()??[])track.addEventListener?.('ended',()=>ctx.onEnded?.(),{once:true});
 const metadata=new Promise((resolve,reject)=>{
  const loaded=()=>{if(video.videoWidth>0&&video.videoHeight>0)resolve();};
  video.addEventListener('loadedmetadata',loaded,{once:true});
  video.addEventListener('error',()=>reject(Error('Cámara no disponible')),{once:true});
  video.srcObject=stream;if(video.readyState>=1)loaded();
 });
 try{
  await withTimeout(metadata,10000,signal);check(signal);
  video.setAttribute('width',String(video.videoWidth));video.setAttribute('height',String(video.videoHeight));
  await withTimeout(video.play(),5000,signal);check(signal);
 }catch(e){stopTracks(stream);throw e;}
 return video;
}
function releaseModel(model){
 const geometries=new Set(),materials=new Set(),textures=new Set();
 model?.traverse?.(obj=>{if(obj.geometry)geometries.add(obj.geometry);for(const mat of Array.isArray(obj.material)?obj.material:[obj.material])if(mat){materials.add(mat);for(const value of Object.values(mat))if(value?.isTexture)textures.add(value);}});
 for(const x of [...textures,...materials,...geometries])try{x.dispose();}catch{}
}
function cleanup(ctx,force=false){
 if(!ctx)return;
 if(!ctx.abort.signal.aborted)ctx.abort.abort();
 const engine=ctx.engine;try{engine?.renderer?.setAnimationLoop(null);}catch{}
 if(ctx.anchor){ctx.anchor.group.visible=false;ctx.anchor.onTargetFound=null;ctx.anchor.onTargetLost=null;ctx.anchor.onTargetUpdate=null;}
 if(ctx.gestures){ctx.gestures.dispose();ctx.gestures=null;}
 if(ctx.pose)ctx.pose.visible=false;
 if(ctx.model)ctx.model.visible=false;
 // Always stop camera even if upstream stop cannot run (pending consent or initialization).
 for(const stream of new Set([ctx.stream,ctx.video?.srcObject,engine?.video?.srcObject]))stopTracks(stream);ctx.stream=null;
 // While upstream is preparing its tracker, keep the stopped video object/dimensions in memory
 // until its promise settles, so the pinned async initializer cannot use a destroyed object.
 if(ctx.initializing&&!force){if(!ctx.finalizer)ctx.finalizer=setTimeout(()=>cleanup(ctx,true),5000);return;}
 clearTimeout(ctx.finalizer);ctx.finalizer=null;
 if(ctx.model){releaseModel(ctx.model);ctx.model=null;}
 if(ctx.video){try{ctx.video.pause();ctx.video.srcObject=null;ctx.video.remove();}catch{}}
 if(engine){
   try{engine.controller?.stopProcessVideo?.();engine.controller?.dispose?.();engine.controller?.worker?.terminate?.();}catch{}
   try{engine.renderer?.dispose?.();engine.renderer?.forceContextLoss?.();}catch{}
   try{engine.renderer?.domElement?.remove();engine.cssRenderer?.domElement?.remove();}catch{}
   // Upstream registers a resize callback; null video makes it a safe no-op after teardown.
   engine.video=null;engine.controller=null;
 }
 if(ctx.targetURL){try{URL.revokeObjectURL(ctx.targetURL);}catch{}ctx.targetURL=null;}
}
async function loadModel(runtime,bytes){
 return new Promise((resolve,reject)=>new runtime.GLTFLoader().parse(bytes,'',gltf=>resolve(gltf.scene),reject));
}
export function installCardAR(doc=document,{loadRuntime=()=>import('./webar-vendor/mindar-runtime.mjs'),read=loadExact,media=globalThis.navigator?.mediaDevices,hasGL=supportsGL,secure=()=>globalThis.isSecureContext===true}={}){
 const $=id=>doc.getElementById(id),start=$('card-ar-start'),dialog=$('card-ar-dialog'),stage=$('card-ar-stage'),outside=$('card-ar-status'),inside=$('card-ar-live'),close=$('card-ar-close'),fallback=$('card-ar-qr-fallback');
 if(!start||!dialog||!stage||!outside||!inside||!close)return;
 let current=null,starting=false,generation=0;
 const controls=$('card-ar-controls');
 const say=(text,state)=>{outside.textContent=text;inside.textContent=text;dialog.dataset.cardState=state;};
 const show=()=>{if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');doc.body.classList.add('cb-card-ar-open');close.focus();};
 const conceal=()=>{if(dialog.open&&typeof dialog.close==='function')dialog.close();else dialog.removeAttribute('open');doc.body.classList.remove('cb-card-ar-open');};
 function end(message='Cámara cerrada. El modelo 3D permanece disponible.',restoreFocus=true){
  generation++;const ctx=current;current=null;cleanup(ctx);if(controls)controls.hidden=true;stage.replaceChildren();conceal();say(message,'stopped');if(!starting)start.disabled=false;
  if(restoreFocus)start.focus({preventScroll:true});
 }
 function errorMessage(err){
  if(err?.name==='NotAllowedError'||err?.name==='PermissionDeniedError')return 'No se autorizó la cámara. Puedes permitirla en el navegador o usar el modelo 3D sin cámara.';
  if(err?.name==='NotFoundError'||err?.name==='NotReadableError')return 'No se pudo usar la cámara de este dispositivo. Cierra otras aplicaciones o usa el modelo 3D.';
  return 'No se pudo iniciar el reconocimiento de la tarjeta en este navegador. Prueba el modo QR central o el modelo 3D.';
 }
 start.addEventListener('click',async()=>{
  if(starting||current)return;
  if(!secure()||!media?.getUserMedia){say('La cámara sólo se puede abrir en un navegador compatible y seguro (HTTPS). Usa Chrome o Safari.','unsupported');return;}
  if(!hasGL()){say('El reconocimiento de imagen necesita WebGL en este navegador. Puedes probar el modo QR central o abrir el modelo 3D sin cámara.','unsupported');return;}
  starting=true;start.disabled=true;const id=++generation,ctx={abort:new AbortController(),engine:null,video:null,stream:null,anchor:null,model:null,targetURL:null};current=ctx;
  const active=()=>current===ctx&&id===generation&&!ctx.abort.signal.aborted;
  ctx.onEnded=()=>{if(active())end('La cámara se desconectó. Puedes volver a abrirla.');};
  let engine,engineTask;
  try{
   show();say('Cargando reconocimiento y modelo R02…','loading');
   const [runtime,targetBytes,modelBytes]=await Promise.all([loadRuntime(),read(TARGET,TARGET_BYTES,TARGET_SHA,ctx.abort.signal),read(MODEL,MODEL_BYTES,MODEL_SHA,ctx.abort.signal)]);
   if(!active())throw ABORT();
   ctx.targetURL=URL.createObjectURL(new Blob([targetBytes],{type:'application/octet-stream'}));
   engine=new runtime.MindARThree({container:stage,imageTargetSrc:ctx.targetURL,maxTrack:1,uiLoading:'no',uiScanning:'no',uiError:'no',warmupTolerance:4,missTolerance:4});
   ctx.engine=engine;
   if(typeof engine._startVideo!=='function'||typeof engine.start!=='function')throw Error('Runtime inesperado');
   engine.renderer.domElement.style.zIndex='1';engine.renderer.domElement.style.pointerEvents='none';
   engine.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();if(active())end('Se perdió el renderizado RA; la cámara se cerró. Prueba el modo QR central.');},{once:true});
   engine.cssRenderer.domElement.style.zIndex='2';engine.cssRenderer.domElement.style.pointerEvents='none';
   engine.renderer.setPixelRatio(Math.min(1.5,globalThis.devicePixelRatio||1));
   const anchor=engine.addAnchor(0);ctx.anchor=anchor;
   const model=await loadModel(runtime,modelBytes);if(!active()){releaseModel(model);throw ABORT();}ctx.model=model;
   // MindAR clears the tracker anchor on loss. A separate scene group retains only the last
   // verified matrix; never present a lost/frozen pose as live tracking.
   const pose=new runtime.THREE.Group();pose.matrixAutoUpdate=false;pose.visible=false;ctx.pose=pose;ctx.hasPose=false;
   const placement=new runtime.THREE.Group();pose.add(placement);engine.scene.add(pose);
   model.rotation.x=Math.PI/2;model.position.set(0,0,.012);model.visible=true;placement.add(model);
   function apply(p){placement.position.set(p.x,p.y,0);placement.rotation.z=p.angle;placement.scale.setScalar(p.scale);}
   function syncPose(){if(!active()||!anchor.visible)return;pose.matrix.copy(anchor.group.matrix);pose.matrixWorldNeedsUpdate=true;pose.visible=true;ctx.hasPose=true;}
   function recalibrate(){pose.visible=false;ctx.hasPose=false;say('Recalibrando… encuadra toda la cara impresa, no sólo el QR.','searching');
     if(anchor.visible){syncPose();say('Tarjeta reconocida · arrastra, gira o acerca el estadio.','found');}
   }
   function enableGestures(){if(ctx.gestures)return;
     ctx.gestures=installModelGestures({doc,stage,controls,engine,pose,placement,THREE:runtime.THREE,isReady:()=>active()&&ctx.hasPose,apply,recalibrate});
   }
   const light=new runtime.THREE.HemisphereLight(0xffffff,0x54634e,2.1),sun=new runtime.THREE.DirectionalLight(0xffffff,2.1);sun.position.set(-2,3,4);engine.scene.add(light,sun);
   anchor.onTargetFound=()=>{if(active()){syncPose();enableGestures();say('Tarjeta reconocida · arrastra, gira o acerca el estadio.','found');}};
   anchor.onTargetUpdate=()=>{if(active()&&anchor.visible){syncPose();if(dialog.dataset.cardState!=='found'){enableGestures();say('Tarjeta reconocida · arrastra, gira o acerca el estadio.','found');}}};
   anchor.onTargetLost=()=>{if(active()){say('Tarjeta fuera de vista · última posición fija, sin seguimiento. Vuelve a encuadrar toda la tarjeta.','lost');}};
   say('Permite la cámara posterior. Después apunta a la cara completa de la tarjeta, no sólo al QR.','permission');
   // Pinned 1.2.5 wrapper calls _startVideo then its genuine image tracker _startAR.
   // Own the camera phase so denied/late permissions can be cleaned deterministically.
   await requestRearCamera(ctx,engine,stage,{media,doc});if(!active())throw ABORT(); 
   engine._startVideo=async()=>{}; // Already obtained the one stream above; avoid double request.
   say('Busca toda la cara impresa dentro del marco. No centres sólo el QR.','searching');
   ctx.initializing=true;engineTask=engine.start();
   engineTask.then(()=>{ctx.initializing=false;if(!active())cleanup(ctx,true);},()=>{ctx.initializing=false;if(!active())cleanup(ctx,true);});
   await withTimeout(engineTask,20000,ctx.abort.signal);if(!active())throw ABORT();
   engine.renderer.setAnimationLoop(()=>{if(active())try{engine.renderer.render(engine.scene,engine.camera);}catch{end('El renderizado RA se interrumpió; la cámara se cerró. Prueba el modo QR central.');}});
   if(dialog.dataset.cardState!=='found')say('Busca toda la cara impresa dentro del marco. Mantén buena luz y evita reflejos.','searching');
  }catch(err){if(active())end(errorMessage(err));else cleanup(ctx);}
  finally{starting=false;start.disabled=!!current;}
 });
 close.addEventListener('click',()=>end());
 dialog.addEventListener('cancel',event=>{event.preventDefault();end();});
 dialog.addEventListener('close',()=>{if(current)end(undefined,false);});
 fallback?.addEventListener('click',()=>end('Cámara cerrada. Abriendo el modo QR central.',false));
 globalThis.addEventListener?.('pagehide',()=>end('Cámara cerrada.',false));
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden&&current)end('Cámara cerrada al cambiar de aplicación.',false);});
 return {stop:end};
}
if(typeof document!=='undefined')installCardAR();
