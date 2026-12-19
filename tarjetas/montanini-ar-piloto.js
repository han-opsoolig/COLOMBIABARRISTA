const $=id=>document.getElementById(id);
const u=navigator.userAgent;
const android=navigator.userAgentData?.platform==='Android'||/Android/i.test(u);
const apple=typeof $('apple').relList?.supports==='function'&&$('apple').relList.supports('ar');
const embedded=/;\s*wv\)|FBAN|FBAV|Instagram|WhatsApp|ChatGPT|\bVersion\/4\.0\b.*\bChrome\//i.test(u);
const unavailable=new URLSearchParams(location.search).get('ra')==='no-disponible';
$('android').hidden=!android;
$('apple').hidden=!apple;
if(embedded||unavailable) $('fallback').hidden=false;
if(android) $('platform').textContent='En Android compatible, abre en Chrome y usa el botón de abajo.';
else if(apple) $('platform').textContent='En iPhone o iPad, abre en Safari y usa el botón de abajo.';
else $('platform').textContent='Para usar la cámara, escanea el QR con un celular compatible. Aquí puedes ver el estadio en 3D.';
if(android&&location.hostname!=='colombiabarrista.com.co'){
 const here=location.origin;
 const base='https://colombiabarrista.com.co';
 $('android').href=$('android').getAttribute('href').replaceAll(encodeURIComponent(base),encodeURIComponent(here));
}
let view;
const setStatus=text=>{$('status').textContent=text;};
const exit=()=>{
 document.body.classList.remove('full');
 $('preview').focus();
};
$('close').addEventListener('click',exit);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('full'))exit();});
$('preview').addEventListener('click',async()=>{
 $('figure').scrollIntoView({block:'start'});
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
  ctl.slot='ar-button';ctl.type='button';ctl.textContent='RA en este navegador';
  view.append(ctl);
  view.addEventListener('load',()=>setStatus('Estadio 3D listo.'),{once:true});
  view.addEventListener('error',()=>setStatus('El visor no carga aquí. Abre el enlace en Chrome o Safari.'),{once:true});
  $('viewer').append(view);
  view.src='./montanini-ar-r02.glb';
 }catch{
  setStatus('No se pudo cargar el visor. Recarga la página en Chrome o Safari.');
 }
});
