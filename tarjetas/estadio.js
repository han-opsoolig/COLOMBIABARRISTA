/* Entrada de invitado; solo fichas con estado editorial publicado y medios locales verificados. */
(() => {
  'use strict';
  const catalog=window.CBStadiumCatalog, byId=id=>document.getElementById(id);
  const id=new URL(location.href).searchParams.get('ficha');
  const card=catalog?.get(id), path=catalog?.pagePath(id);
  const title=byId('venue-title'), summary=byId('venue-summary');
  if(!card)return;
  title.textContent=card.name;
  if(!path){summary.textContent=card.city+'. La tarjeta todavía está en preparación.';return;}
  if(id==='montanini'){
    byId('venue-legacy').href=path;byId('venue-legacy').hidden=false;
    summary.textContent='La tarjeta del Montanini conserva su enlace original.';
    return;
  }
  const imageURL=catalog.mediaPath(id,'preview'), glb=catalog.mediaPath(id,'glb'), usdz=catalog.mediaPath(id,'usdz');
  const image=byId('venue-image'), canvas=byId('venue-canvas');
  const start=byId('venue-start'), tools=byId('venue-tools'), status=byId('venue-load-status');
  summary.textContent=card.city;
  image.alt='Vista previa del modelo de '+card.name;
  image.src=imageURL;
  byId('venue-view').hidden=false;
  let scene, busy=false;
  function reset(message){
    scene?.dispose();scene=null;
    canvas.hidden=true;tools.hidden=true;image.hidden=false;
    start.textContent='Abrir vista 3D';
    status.textContent=message;
  }
  start.addEventListener('click',async()=>{
    if(busy)return;
    if(scene){reset('Vista previa disponible.');return;}
    busy=true;
    start.setAttribute('aria-disabled','true');
    status.textContent='Cargando el modelo…';
    try{
      if(card.viewer==='textured-v1'){
        const {mountTextured}=await import('./textured-visor.js');
        scene=await mountTextured(byId('venue-stage'),glb,'Modelo texturizado de '+card.name);
      }else{
        const {mount}=await import('/montanini-webgl.js');
        scene=await mount(canvas,()=>reset('Se interrumpió el visor. Puedes conservar la imagen o volver a intentarlo.'),glb);
        canvas.hidden=false;
      }
      tools.hidden=false;image.hidden=true;
      start.textContent='Volver a la imagen';scene.draw();
      status.textContent='Modelo listo. Arrastra para girar o usa los controles.';
    }catch{reset('No se pudo abrir el modelo 3D. La imagen sigue disponible.');}
    finally{busy=false;start.removeAttribute('aria-disabled');}
  });
  tools.addEventListener('click',event=>{
    const action=event.target.closest('button[data-action]')?.dataset.action;
    if(['left','right','in','out','reset'].includes(action))scene?.adjust(action);
  });
  const android=byId('venue-android'), ios=byId('venue-ios');
  if(/Android/i.test(navigator.userAgent)){
    const params=new URLSearchParams({file:new URL(glb,location.origin).href,mode:'ar_preferred',resizable:'true',title:card.name});
    android.href='intent://arvr.google.com/scene-viewer/1.0?'+params+'#Intent;scheme=https;package=com.google.android.googlequicksearchbox;S.browser_fallback_url='+encodeURIComponent(new URL(path,location.origin).href)+';end;';
    android.hidden=false;
  }
  if(ios.relList?.supports('ar')){
    ios.href=usdz;
    byId('venue-ios-image').src=imageURL;
    ios.hidden=false;
  }
  byId('venue-ar').hidden=android.hidden&&ios.hidden;
})();
