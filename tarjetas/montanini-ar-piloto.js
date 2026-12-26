const $=id=>document.getElementById(id);
const u=navigator.userAgent;
const android=navigator.userAgentData?.platform==='Android'||/Android/i.test(u);
const ios=/iPhone|iPad|iPod/i.test(u)||(/Macintosh/i.test(u)&&navigator.maxTouchPoints>1);
const apple=typeof $('apple').relList?.supports==='function'&&$('apple').relList.supports('ar');
const embedded=/;\s*wv\)|FBAN|FBAV|Instagram|WhatsApp|ChatGPT|\bVersion\/4\.0\b.*\bChrome\//i.test(u);
const unavailable=new URLSearchParams(location.search).get('ra')==='no-disponible';
$('android').hidden=!android;
$('apple').hidden=!apple;
if(embedded||unavailable||(ios&&!apple)) $('fallback').hidden=false;
if(android) $('platform').textContent='En Android compatible, abre en Chrome y usa el botón de abajo.';
else if(apple) $('platform').textContent='En iPhone o iPad, abre en Safari y usa el botón de abajo.';
else if(ios) $('platform').textContent='Este navegador no ofrece Quick Look. Abre esta página en Safari para usar la cámara; puedes seguir con el modelo 3D.';
else $('platform').textContent='Para usar la cámara, necesitas un celular compatible. Aquí puedes ver el estadio en 3D.';
// Keep native Scene Viewer on the canonical HTTPS R02 asset, even on previews.
let view, threeD, loading=false;
function supportsWebGL2(){
 let context;
 try{context=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:false});return !!context;}
 catch{return false;}
 finally{try{context?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}}
}
const setStatus=text=>{$('status').textContent=text;const notice=$('viewer-status');if(notice){notice.textContent=text;notice.hidden=$('viewer').hidden||!text;}};
const exit=()=>{document.body.classList.remove('full');$('preview').focus();};
$('close').addEventListener('click',exit);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('full'))exit();});
const reveal=()=>{
 $('figure').scrollIntoView({block:'start'});$('viewer').hidden=false;setStatus($('status').textContent);
 if(matchMedia('(max-width: 800px), (pointer: coarse)').matches){
  document.body.classList.add('full');$('close').focus();
 }
};
function restore(text){
 view?.remove();view=null;threeD?.dispose();threeD=null;$('r02-canvas').hidden=true;$('r02-tools').hidden=true;$('viewer').hidden=true;$('cover').hidden=false;exit();setStatus(text);
}
$('r02-tools').addEventListener('click',event=>{const key=event.target.closest('button[data-r02]')?.dataset.r02;if(key)threeD?.adjust(key);});
$('preview').addEventListener('click',async()=>{
 if(loading)return;
 reveal();
 if(threeD){$('r02-canvas').hidden=false;$('r02-tools').hidden=false;if(view)view.hidden=true;try{if(!threeD.draw())throw Error('fotograma');}catch{restore('No se pudo mostrar el modelo R02. La imagen sigue disponible.');}return;}
 loading=true;$('preview').disabled=true;$('xr-preview').disabled=true;
 setStatus('Cargando el mismo modelo R02 de la realidad aumentada…');
 try{
  if(view){view.remove();view=null;}$('r02-canvas').hidden=false;
  const {mount}=await import('/montanini-r02-viewer.mjs?v=1');
  threeD=await mount($('r02-canvas'),()=>restore('Se interrumpió el visor R02. La imagen sigue disponible.'));
  if(threeD.draw()!==true)throw Error('Sin primer fotograma');
  $('cover').hidden=true;$('r02-tools').hidden=false;
  setStatus(threeD.mode==='canvas2d'?'Modelo 3D R02 listo · modo de compatibilidad. Gira y acerca con los controles.':'Modelo 3D R02 listo. Arrastra para girar y usa los controles.');
 }catch{restore('No se pudo abrir el visor 3D R02. Ves la imagen del estadio; las opciones de cámara siguen disponibles en un dispositivo compatible.');}
 finally{loading=false;$('preview').disabled=false;$('xr-preview').disabled=false;}
});
if(navigator.xr?.isSessionSupported){navigator.xr.isSessionSupported('immersive-ar').then(ok=>{$('xr-preview').hidden=!(ok&&supportsWebGL2());}).catch(()=>{});}
$('xr-preview').addEventListener('click',async()=>{
 if(loading)return;
 if(!supportsWebGL2()){setStatus('WebXR no está disponible. Puedes seguir con el modelo R02 en 3D sin cámara.');return;}
 reveal();$('r02-canvas').hidden=true;$('r02-tools').hidden=true;
 if(threeD){threeD.dispose();threeD=null;}
 if(view){view.hidden=false;return;}
 loading=true;$('preview').disabled=true;$('xr-preview').disabled=true;setStatus('Preparando WebXR…');
 try{
  await import('./model-viewer-4.4.0.min.js');
  view=document.createElement('model-viewer');
  for(const [k,v] of Object.entries({alt:'Estadio Américo Montanini, modelo visual R02','camera-controls':'','touch-action':'none','interaction-prompt':'none','camera-orbit':'37deg 56deg 2.1m','shadow-intensity':'.55','ar':'','ar-modes':'webxr','ar-placement':'floor'}))view.setAttribute(k,v);
  const ctl=document.createElement('button');ctl.slot='ar-button';ctl.type='button';ctl.textContent='Abrir cámara · RA WebXR';view.append(ctl);
  view.addEventListener('load',()=>{ $('cover').hidden=true;setStatus(view?.canActivateAR?'Modelo R02 listo. Toca el botón RA para usar la cámara.':'Modelo R02 disponible sin cámara; usa los botones de tu plataforma.');},{once:true});
  view.addEventListener('ar-status',e=>{if(e.detail?.status==='failed'){ $('fallback').hidden=false;setStatus('No se abrió WebXR. Puedes seguir con el modelo 3D R02.');}});
  view.addEventListener('error',()=>restore('WebXR no está disponible. Puedes volver a abrir el modelo sin cámara.'),{once:true});
  $('viewer').append(view);view.src='./montanini-ar-r02.glb';
 }catch{restore('WebXR no está disponible. Puedes volver a abrir el modelo sin cámara.');}
 finally{loading=false;$('preview').disabled=false;$('xr-preview').disabled=false;}
});
