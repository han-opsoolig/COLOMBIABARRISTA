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
let view;
function supportsWebGL2(){
 let context;
 try{context=document.createElement('canvas').getContext('webgl2',{failIfMajorPerformanceCaveat:false});return !!context;}
 catch{return false;}
 finally{try{context?.getExtension('WEBGL_lose_context')?.loseContext();}catch{}}
}
const setStatus=text=>{$('status').textContent=text;};
const exit=()=>{
 document.body.classList.remove('full');
 $('preview').focus();
};
$('close').addEventListener('click',exit);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('full'))exit();});
$('preview').addEventListener('click',async()=>{
 $('figure').scrollIntoView({block:'start'});
 if(!view&&!supportsWebGL2()){$('viewer').hidden=true;$('cover').hidden=false;setStatus('El visor 3D WebGL no está disponible en este navegador. Ves la imagen del estadio; abre en un dispositivo compatible o usa las opciones de cámara arriba.');return;}
 $('viewer').hidden=false;
 $('cover').hidden=true;
 if(matchMedia('(max-width: 800px), (pointer: coarse)').matches){
  document.body.classList.add('full');$('close').focus();
 }
 if(view)return;
 setStatus('Cargando el estadio 3D…');
 try{
  await import('./model-viewer-4.4.0.min.js');
  view=document.createElement('model-viewer');
  for(const [k,v] of Object.entries({alt:'Estadio Américo Montanini, modelo visual R02','camera-controls':'','touch-action':'none','interaction-prompt':'none','camera-orbit':'37deg 56deg 2.1m','shadow-intensity':'.55','ar':'','ar-modes':'webxr','ar-placement':'floor'}))view.setAttribute(k,v);
  const ctl=document.createElement('button');
  ctl.slot='ar-button';ctl.type='button';ctl.textContent='Abrir cámara · RA WebXR';
  view.append(ctl);
  view.addEventListener('load',()=>setStatus(view?.canActivateAR?'Estadio 3D listo. Toca el botón RA si quieres usar la cámara.':'Estadio 3D listo. La RA del navegador depende de compatibilidad.'),{once:true});
  view.addEventListener('ar-status',e=>{if(e.detail?.status==='failed'){ $('fallback').hidden=false;setStatus('No se abrió WebXR. El visor 3D sigue disponible.');}});
  view.addEventListener('error',()=>{view?.remove();view=null;$('viewer').hidden=true;$('cover').hidden=false;exit();setStatus('El visor no carga aquí. Ves la imagen del estadio. Abre el enlace en Chrome o Safari.');},{once:true});
  $('viewer').append(view);
  view.src='./montanini-ar-r02.glb';
 }catch{
  view?.remove();view=null;$('viewer').hidden=true;$('cover').hidden=false;exit();setStatus('No se pudo cargar el visor. Ves la imagen del estadio. Abre en Chrome o Safari.');
 }
});
