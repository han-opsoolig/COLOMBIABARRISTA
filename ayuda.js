(() => {
'use strict';
const get=id=>document.getElementById(id);
const inputs=['archivos','archivo-foto','archivo-video'].map(get);
const list=get('archivo-lista'), filesStatus=get('archivos-status');
const form=get('resumen-form'), result=get('resultado'), preview=get('texto-resumen');
const summaryStatus=get('resumen-status'), include=get('con-huellas'), zone=get('zona-documento');
const caseField=get('caso'), docStatus=get('documento-status');
const labels={riesgo:'Peligro inmediato (cuando ya estés a salvo)',autoridad:'Posible abuso de autoridad',
 logistica:'Logística o acceso',sancion:'Restricción de acceso o comparendo',respuesta:'Seguimiento sin respuesta'};
get('documento-si').addEventListener('click',()=>{
 const chosen=get('orientacion-documento').dataset.case;
 if(!Object.hasOwn(labels,chosen))return;
 if(draftCase&&draftCase!==chosen&&hasDraft()){
  zone.hidden=false;
  summaryStatus.textContent='Ya tienes un borrador de otra consulta. No se cambió el caso ni se mezclaron tus datos. Descárgalo si deseas conservarlo o usa «Borrar mis datos de esta página» antes de empezar otro.';
  docStatus.textContent='No se mezcló este caso con tu borrador anterior.';
  get('borrador').focus();return;
 }
 if(caseField.value!==chosen&&brief)clearResult(true);
 draftCase=chosen;
 caseField.value=chosen;zone.hidden=false;docStatus.textContent='Zona de documento abierta. Puedes continuar sin archivos.';
 get('borrador').focus();
});
get('documento-no').addEventListener('click',()=>{
 const chosen=get('orientacion-documento').dataset.case;
 if(draftCase&&draftCase!==chosen&&hasDraft()){
  docStatus.textContent='No se inició ningún documento para esta consulta. Tu borrador anterior sigue disponible más abajo.';
  return;
 }
 if(hasDraft()){
  docStatus.textContent='No se inició otro documento. Tu borrador anterior sigue disponible. Si quieres eliminarlo, selecciona «Borrar mis datos de esta página».';
  return;
 }
 form.reset();clearInventory();clearResult();draftCase='';zone.hidden=true;
 summaryStatus.textContent='';docStatus.textContent='No se inició un documento ni se enviaron datos.';
});
let generation=0, inventory=[], brief='', downloadUrl=null, draftCase='';
function hasDraft(){
 return !!brief||inventory.length>0||inputs.some(i=>i.disabled)||['fecha-hora','lugar','hechos','peticion'].some(id=>get(id).value.trim());
}
const LIMIT=32_000_000, COUNT=15;
const alertText=get('sos-texto'), alertStatus=get('sos-status');
get('sos-compartir').addEventListener('click',async()=>{
 const share=globalThis.navigator?.share;
 if(typeof share!=='function'){
  alertStatus.textContent='Este dispositivo no ofrece un menú para compartir. Puedes seleccionar el texto y copiarlo a tu aplicación.';
  return;
 }
 try{
  await share.call(navigator,{text:alertText.value});
  alertStatus.textContent='Verifica en la aplicación que elegiste si el mensaje se envió. Este sitio no puede confirmarlo.';
 }catch(error){
  alertStatus.textContent=error?.name==='AbortError'
   ? 'Cerraste el menú. Este sitio no envió ningún mensaje.'
   : 'No se pudo abrir el menú. Puedes copiar el texto manualmente.';
 }
});
get('sos-copiar').addEventListener('click',()=>{
 alertText.focus();alertText.select();
 alertStatus.textContent='Texto seleccionado. Cópialo y pégalo en la aplicación que elijas. No se envió nada.';
});

const refs=Array.isArray(window.CBAyudaFuentes)?window.CBAyudaFuentes:[];
for(const pair of refs){
 if(!Array.isArray(pair)||typeof pair[0]!=='string'||typeof pair[1]!=='string'||!pair[1].startsWith('https://'))continue;
 const item=document.createElement('li'), anchor=document.createElement('a');
 anchor.textContent=pair[0]+' (abre en otra pestaña)';anchor.href=pair[1];anchor.target='_blank';anchor.rel='noopener noreferrer';
 item.append(anchor);get('fuentes-lista').append(item);
}
get('fuentes-region').hidden=get('fuentes-lista').children.length===0;
function clearInventory(){
 generation++;inventory=[];
 for(const i of inputs){i.value='';i.disabled=false;}list.replaceChildren();
 filesStatus.textContent='Sin archivos seleccionados.';
}
const hex=buffer=>Array.from(new Uint8Array(buffer),byte=>byte.toString(16).padStart(2,'0')).join('');
const imageName=/\.(avif|bmp|gif|heic|heif|jpe?g|png|webp)$/i;
const videoName=/\.(mov|mp4|m4v|mkv|webm|avi|3gp)$/i;
function mediaKind(file){
 if(file.type?.startsWith('image/'))return 'Foto';
 if(file.type?.startsWith('video/'))return 'Video';
 if(!file.type||file.type==='application/octet-stream'){
   if(imageName.test(file.name))return 'Foto';
   if(videoName.test(file.name))return 'Video';
 }
 return null;
}
function describe(entry){return entry.kind+' '+entry.number+' · '+entry.size+' bytes · SHA‑256: '+entry.hash;}
async function addPicked(input){
 const files=[...input.files];input.value='';
 if(!files.length||zone.hidden)return;
 if(files.length>COUNT-inventory.length){filesStatus.textContent='El inventario admite hasta 15 archivos. Elige menos o borra el inventario.';return;}
 if(!globalThis.crypto?.subtle){filesStatus.textContent='Este navegador no ofrece verificación local en este entorno. No se enviaron archivos.';return;}
 if(brief)clearResult(true);
 const marker=++generation;
 for(const i of inputs)i.disabled=true;
 let skipped=0,oversized=0,duplicates=0,added=0;
 filesStatus.textContent='Calculando huellas en este dispositivo…';
 for(const file of files){
  if(marker!==generation)return;
  const kind=mediaKind(file);
  if(file.size>LIMIT){oversized++;continue;}
  if(!kind||!file.size){skipped++;continue;}
  try{
   const data=await file.arrayBuffer();
   if(marker!==generation)return;
   const digest=await crypto.subtle.digest('SHA-256',data);
   if(marker!==generation)return;
   const hash=hex(digest);
   if(inventory.some(entry=>entry.hash===hash)){duplicates++;continue;}
   const entry={number:inventory.length+1,size:file.size,kind,hash};
   inventory.push(entry);added++;
   const item=document.createElement('li');item.textContent=describe(entry);list.append(item);
  }catch{if(marker!==generation)return;skipped++;}
 }
 if(marker!==generation)return;
 for(const i of inputs)i.disabled=false;
 filesStatus.textContent=added+' nuevas huellas y '+inventory.length+' en el inventario. '+
  (oversized?oversized+' archivos superan los 32 MB: no se calculó su huella aquí. Conserva esos originales por separado. ':'')+
  (skipped?skipped+' archivos no se procesaron (tipo, vacío o error de lectura). ':'')+
  (duplicates?duplicates+' duplicados omitidos.':'');
}
for(const input of inputs)input.addEventListener('change',()=>addPicked(input));
get('limpiar-inventario').addEventListener('click',()=>{clearInventory();clearResult(true);});
function clearResult(announce=false){
 brief='';preview.textContent='';result.hidden=true;
 if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=null;}
 if(announce)summaryStatus.textContent='Prepara el resumen de nuevo si quieres una copia actualizada.';
}
form.addEventListener('input',()=>{if(brief)clearResult(true);});
form.addEventListener('submit',event=>{
 event.preventDefault();clearResult();
 if(zone.hidden)return;
 const type=labels[caseField.value]||'';
 const timing=get('fecha-hora').value.trim();
 const place=get('lugar').value.trim();
 const facts=get('hechos').value.trim();
 const request=get('peticion').value.trim();
 if(!type&&!timing&&!place&&!facts&&!request&&!(include.checked&&inventory.length)){
  summaryStatus.textContent='Elige una situación o agrega información voluntaria para preparar un resumen.';
  get('caso').focus();return;
 }
 brief=['Resumen personal · Colombia Barrista','Borrador sin radicar. No es asesoría jurídica.'];
 if(type)brief.push('Situación: '+type);
 if(timing)brief.push('Fecha y hora aproximadas indicadas: '+timing);
 if(place)brief.push('Lugar y ciudad indicados: '+place);
 if(facts)brief.push('Hechos que quiero revisar:\n'+facts);
 if(request)brief.push('Qué necesito revisar:\n'+request);
 if(include.checked&&inventory.length)brief.push('Inventario local (no equivale a cadena de custodia):\n'+inventory.map(describe).join('\n'));
 brief=brief.join('\n\n');
 preview.textContent=brief;result.hidden=false;summaryStatus.textContent='Resumen preparado en esta pestaña.';
 get('titulo-resumen').focus();
});
get('borrar-todo').addEventListener('click',()=>{
 form.reset();clearInventory();clearResult();draftCase='';
 summaryStatus.textContent='Se borraron los datos de esta página.';
});
get('imprimir').addEventListener('click',()=>{
 if(!brief)return;
 document.body.classList.add('print-mode');window.print();document.body.classList.remove('print-mode');
});
get('descargar').addEventListener('click',()=>{
 if(!brief)return;
 if(downloadUrl)URL.revokeObjectURL(downloadUrl);
 const url=URL.createObjectURL(new Blob([brief+'\n'],{type:'text/plain;charset=utf-8'}));
 downloadUrl=url;
 const anchor=document.createElement('a');anchor.href=url;anchor.download='resumen-personal-colombia-barrista.txt';
 anchor.click();
 setTimeout(()=>{URL.revokeObjectURL(url);if(downloadUrl===url)downloadUrl=null;},1000);
});
window.addEventListener('pagehide',()=>{
 form.reset();clearInventory();clearResult();draftCase='';zone.hidden=true;
 summaryStatus.textContent='';docStatus.textContent='';
 const orientation=get('orientacion');
 if(orientation){orientation.value='';orientation.dispatchEvent(new Event('change'));}
 get('sos-contacto').open=false;
 alertStatus.textContent='';
});
})();
