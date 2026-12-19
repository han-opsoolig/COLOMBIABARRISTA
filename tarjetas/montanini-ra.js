/* Un enlace oficial por gesto; la etiqueta Android no confirma compatibilidad con ARCore. */
const get=id=>document.getElementById(id);
const recovery=get('ra-android-recovery'), fallback=get('ra-fallback');
const ua=navigator.userAgent;
const android=navigator.userAgentData?.platform==='Android'||/Android/i.test(ua);
const embedded=/;\s*wv\)|FBAN|FBAV|Instagram|WhatsApp|ChatGPT|\bVersion\/4\.0\b.*\bChrome\//i.test(ua);
const returned=new URLSearchParams(location.search).get('ra')==='no-disponible';
if(returned&&fallback){
  fallback.hidden=false;
  const focusFallback=()=>requestAnimationFrame(()=>{
    if(location.hash==='#ra'&&(document.activeElement===document.body||document.activeElement===get('ra')))get('ra-titulo')?.focus({preventScroll:true});
  });
  if(document.readyState==='complete')focusFallback();
  else window.addEventListener('load',focusFallback,{once:true});
}

const viewerLink=get('ra-viewer-link'), viewerStart=get('mont-start');
viewerLink?.addEventListener('click',event=>{
  // Keep the HTTPS anchor as a fallback when the interactive viewer is not ready.
  if(viewerStart?.closest('.mont-actions')?.hidden!==false)return;
  event.preventDefault();
  if(location.hash!=='#visor')history.replaceState(history.state,'','#visor');
  get('visor')?.scrollIntoView({block:'start',behavior:'instant'});
  viewerStart.focus({preventScroll:true});
  viewerStart.click();
});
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
