(() => {
 'use strict';
 const get=id=>document.getElementById(id);
 const here=get('sos-ubicacion'), remove=get('sos-borrar-ubicacion'), place=get('sos-lugar');
 const note=get('sos-ubicacion-estado'), message=get('sos-texto');
 if(!here||!remove||!place||!note||!message)return;
 const toReport=get('relato-copiar-ubicacion'), placeReport=get('lugar'), reportStatus=get('relato-ubicacion-estado');
 const base='Necesito ayuda. Por favor llámame ahora.';
 let coordinates='', request=0;
 function render(){
  const manual=place.value.trim().replace(/\s+/g,' ');
  const lines=[base];
  if(manual)lines.push('Punto de referencia: '+manual);
  if(coordinates)lines.push(coordinates);
  message.value=lines.join('\n');
 }
 function clear(){
  ++request;place.value='';coordinates='';here.disabled=false;render();
 }
 place.addEventListener('input',render);
 remove.addEventListener('click',()=>{
  clear();note.textContent='Se quitó la ubicación del aviso. Las copias o mensajes compartidos antes no cambian.';
 });
 here.addEventListener('click',()=>{
  if(!globalThis.navigator?.geolocation||!globalThis.isSecureContext){
   note.textContent='Aquí no se puede pedir la ubicación del dispositivo. Escribe el estadio, la puerta o un punto de referencia.';
   return;
  }
  const marker=++request;
  coordinates='';render();here.disabled=true;
  note.textContent='Buscando una ubicación puntual. No esperes si necesitas llamar al 123.';
  function failure(code){
   if(marker!==request)return;
   here.disabled=false;
   note.textContent=code===1?
    'No diste permiso de ubicación. Puedes escribir un punto de referencia o seguir sin ubicación.':
    'No se pudo obtener la ubicación a tiempo. Escribe el estadio o la puerta, o continúa sin ubicación.';
  }
  try{
   navigator.geolocation.getCurrentPosition(position=>{
    if(marker!==request)return;
    const {latitude,longitude,accuracy}=position.coords;
    if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180){failure(2);return;}
    coordinates='Ubicación aproximada: '+latitude.toFixed(4)+', '+longitude.toFixed(4)+
     (Number.isFinite(accuracy)&&accuracy>=0?' (margen estimado por el dispositivo: '+Math.ceil(accuracy)+' m)':'');
    here.disabled=false;render();
    note.textContent='Ubicación añadida al texto de esta pestaña. Revísala antes de compartir. No se ha enviado.';
   },error=>failure(error.code),{enableHighAccuracy:false,maximumAge:0,timeout:6500});
  }catch{failure(2);}
 });
 if(toReport&&placeReport&&reportStatus){
  toReport.addEventListener('click',()=>{
   const copy=[place.value.trim().replace(/\s+/g,' '),coordinates].filter(Boolean).join(' · ');
   if(!copy){reportStatus.textContent='No hay ubicación en el aviso. También puedes escribir el lugar aquí.';return;}
   if(placeReport.value.trim()){reportStatus.textContent='No se reemplazó el lugar que ya escribiste. Si prefieres traer la ubicación del aviso, borra este campo primero.';return;}
   placeReport.value=copy;
   placeReport.dispatchEvent(new Event('input',{bubbles:true}));
   reportStatus.textContent='Ubicación copiada al borrador local. Puedes revisarla o borrarla antes de descargar.';
  });
  get('resumen-form')?.addEventListener('reset',()=>{reportStatus.textContent='Solo se incluirá la ubicación que quede escrita en «Lugar del hecho y ciudad».';});
 }
 window.addEventListener('pagehide',()=>{
  clear();note.textContent='No hay ubicación añadida al aviso.';
 });
 render();
})();
