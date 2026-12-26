/* Un enlace oficial por gesto; la etiqueta Android no confirma compatibilidad con ARCore. */
const get=id=>document.getElementById(id);
const recovery=get('ra-android-recovery'), fallback=get('ra-fallback');
const ua=navigator.userAgent;
const android=navigator.userAgentData?.platform==='Android'||/Android/i.test(ua);
const embedded=/;\s*wv\)|FBAN|FBAV|Instagram|WhatsApp|ChatGPT|\bVersion\/4\.0\b.*\bChrome\//i.test(ua);
const returned=new URLSearchParams(location.search).get('ra')==='no-disponible';
if((returned||embedded)&&fallback){
  fallback.hidden=false;
  const focusFallback=()=>requestAnimationFrame(()=>{
    if(location.hash==='#ra'&&(document.activeElement===document.body||document.activeElement===get('ra')))get('ra-titulo')?.focus({preventScroll:true});
  });
  if(returned&&document.readyState==='complete')focusFallback();
  else if(returned)window.addEventListener('load',focusFallback,{once:true});
}

const viewerLink=get('ra-viewer-link'), viewerStart=get('mont-start');
viewerLink?.addEventListener('click',event=>{
  // Keep the HTTPS anchor as a fallback when the interactive viewer is not ready.
  if(viewerStart?.closest('.mont-actions')?.hidden!==false)return;
  event.preventDefault();
  if(location.hash!=='#visor')history.replaceState(history.state,'','#visor');
  get('visor')?.scrollIntoView({block:'start',behavior:'instant'});
  viewerStart.focus({preventScroll:true});
  if(get('mont-canvas')?.hidden!==false)viewerStart.click();
});
const ios=/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1);
if(android&&recovery){
  get('ra-android').hidden=false;
  recovery.open=embedded||returned;
  const copy=get('ra-copy'), address=get('ra-address'), status=get('ra-copy-status');
  if(navigator.clipboard?.writeText)copy.hidden=false;
  copy.addEventListener('click',async()=>{
    try{
      await navigator.clipboard.writeText(address.value);
      status.textContent='Enlace copiado. Pégalo en Chrome y toca el botón de realidad aumentada.';
    }catch{
      address.focus();address.select();
      status.textContent='Seleccionamos el enlace para que lo copies manualmente.';
    }
  });
}

const platform=get('ra-platform');
if(platform){
 if(android)platform.textContent='Android: abre en Chrome y toca Abrir cámara. Se requiere ARCore compatible.';
 else if(ios)platform.textContent='iPhone o iPad: abre en Safari y toca la maqueta de Quick Look si está disponible.';
 else platform.textContent='Para usar la cámara de RA, usa un teléfono compatible. En esta pantalla puedes ver el estadio en 3D sin cámara.';
}
const r02Btn=get('ra-r02-start'),xrBtn=get('ra-xr-start'),r02Host=get('ra-r02-view'),r02Status=get('ra-r02-status'),r02Poster=get('ra-r02-poster');
function supportsWebGL2(){
 let context;
 try{context=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:false});return !!context;}
 catch{return false;}
 finally{try{context?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}}
}

let r02View=null,r02Loading=false;
const r02Message=message=>{if(r02Status)r02Status.textContent=message;};
r02Btn?.addEventListener('click',()=>{
 if(viewerStart?.closest('.mont-actions')?.hidden===false){
   get('visor')?.scrollIntoView({block:'start'});
   r02Message('El visor de esta tarjeta utiliza el mismo modelo R02, sin cámara.');
   if(get('mont-canvas')?.hidden!==false)viewerStart.click();
   else viewerStart.focus({preventScroll:true});
 }else{r02Message('El visor no está listo. Abre el enlace de la experiencia RA del QR para ver el mismo modelo.');}
});
if(xrBtn&&navigator.xr?.isSessionSupported){navigator.xr.isSessionSupported('immersive-ar').then(ok=>{xrBtn.hidden=!(ok&&supportsWebGL2());}).catch(()=>{});}
xrBtn?.addEventListener('click',async()=>{
 if(r02Loading||!r02Host)return;
 if(r02View){r02Host.scrollIntoView({block:'nearest'});return;}
 r02Host.hidden=false;if(r02Poster)r02Poster.hidden=false;
 if(!supportsWebGL2()){r02Message('El visor 3D WebGL no está disponible en este navegador. Ves la imagen del R02; usa un dispositivo compatible o las opciones RA de arriba.');return;}
 r02Loading=true;xrBtn.disabled=true;
 r02Message('Cargando el modelo R02…');
 try{
   await import('/tarjetas/model-viewer-4.4.0.min.js');
   r02View=document.createElement('model-viewer');
   for(const [key,value] of Object.entries({alt:'Maqueta 3D del estadio Américo Montanini R02','camera-controls':'','touch-action':'none','interaction-prompt':'none','camera-orbit':'37deg 56deg 2.1m','ar':'','ar-modes':'webxr','ar-placement':'floor','shadow-intensity':'.55'}))r02View.setAttribute(key,value);
   const launch=document.createElement('button');
   launch.type='button';launch.slot='ar-button';launch.className='ra-r02-xr';launch.textContent='Abrir cámara · RA WebXR';r02View.append(launch);
   r02View.addEventListener('load',()=>{if(r02Poster)r02Poster.hidden=true;r02Message(r02View?.canActivateAR?'Modelo listo. Puedes tocar el botón RA del visor para usar la cámara.':'Modelo listo en 3D. Si la RA WebXR no está disponible, usa Android o iPhone arriba.');},{once:true});
   r02View.addEventListener('ar-status',e=>{if(e.detail?.status==='failed')r02Message('No se abrió la RA WebXR. Sigue con el visor 3D o usa Chrome/Safari y el botón de tu plataforma.');});
   r02View.addEventListener('error',()=>{r02View?.remove();r02View=null;if(r02Poster)r02Poster.hidden=false;r02Message('No se pudo cargar el modelo R02. Ves su imagen; usa el enlace RA del QR o vuelve a intentar.');},{once:true});
   r02Host.append(r02View);
   r02View.src='/tarjetas/montanini-ar-r02.glb';
 }catch{
   r02View?.remove();r02View=null;if(r02Poster)r02Poster.hidden=false;r02Message('El visor no está disponible en este navegador. Ves su imagen; usa la experiencia RA del QR o el visor 3D original.');
 }finally{r02Loading=false;xrBtn.disabled=false;}
});
