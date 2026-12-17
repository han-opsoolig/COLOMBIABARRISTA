'use strict';
const cfg=window.RADIO_CONFIG, $=id=>document.getElementById(id), audio=$('audio'), source=$('source');
const stationName='Colombia Barrista Radio';
const hints={android:'Escucha en Chrome. Para usar Bluetooth, enlaza tu salida de audio desde Android.',iphone:'Escucha en Safari. Ajusta el volumen y la salida Bluetooth o AirPlay desde iOS.',pc:'Escucha en tu navegador y elige la salida de audio en el sistema operativo.',esp32:'Copia la dirección HTTPS del MP3. El firmware y la conexión física aún no están implementados.'};
let device='pc', timer=null, pending=null;
const live=()=>source.value==='live';
const activeUrl=()=>live()?cfg.liveUrl:new URL(cfg.demoUrl,location.href).href;
const status=message=>{$('status').textContent=message;};
const text=(value,fallback)=>typeof value==='string'&&value.trim()?value.trim():fallback;
function selectDevice(next){
  device=next;
  document.querySelectorAll('[data-device]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.device===next)));
  $('hint').textContent=hints[next]; $('esp').hidden=next!=='esp32'; audio.hidden=next==='esp32';
  if(next==='esp32'){audio.pause();status('ESP32 seleccionado; conexión física pendiente.');}
  else if(audio.paused){status('Pulsa reproducir para escuchar.');}
  $('url').value=activeUrl();
}
function updateSession(){
  if('mediaSession' in navigator && 'MediaMetadata' in window){
    try{navigator.mediaSession.metadata=new MediaMetadata({title:$('title').textContent,artist:$('artist').textContent,artwork:[{src:new URL('portada.webp',location.href).href,type:'image/webp'}]});}catch{}
  }
}
function setTrack(mode,title,artist,details){
  $('mode').textContent=mode; $('title').textContent=title; $('artist').textContent=artist; $('metadata').textContent=details; updateSession();
}
async function refreshStation(){
  if(!live()||pending)return;
  const controller=new AbortController(); pending=controller;
  const deadline=setTimeout(()=>controller.abort(),6000);
  try{
    const response=await fetch(cfg.statusUrl,{signal:controller.signal,cache:'no-store',credentials:'omit'});
    if(!response.ok)throw new Error('Estado no disponible');
    const data=await response.json();
    if(pending!==controller||!live())return;
    if(typeof data?.is_online!=='boolean')throw new Error('Formato inesperado');
    if(!data.is_online){
      setTrack('EMISIÓN NO DISPONIBLE',stationName,'Colombia Barrista','La emisora reporta que está fuera del aire. Puedes intentar de nuevo o elegir el archivo de prueba.'); return;
    }
    const dj=data.live?.is_live===true, track=data.now_playing?.song;
    const name=text(data.live?.streamer_name,'');
    setTrack(dj?'DJ EN DIRECTO · MP3':'AL AIRE · PROGRAMACIÓN AUTOMÁTICA',text(track?.title,text(track?.text,stationName)),text(track?.artist,'Colombia Barrista'),dj?'Locutor en directo'+(name?': '+name:'.'):'Programación automática de la emisora.');
  }catch{
    if(pending===controller&&live())setTrack('RADIO · ESTADO SIN CONFIRMAR',stationName,'Colombia Barrista','No se pudo consultar la programación. Puedes intentar reproducir la señal igualmente.');
  }finally{clearTimeout(deadline);if(pending===controller)pending=null;}
}
function loadSource(){
  clearInterval(timer); timer=null; pending?.abort(); pending=null; audio.pause(); audio.src=activeUrl(); audio.loop=!live();
  if(live()){
    setTrack('RADIO · CONSULTANDO ESTADO',stationName,'Colombia Barrista',''); refreshStation(); timer=setInterval(refreshStation,15000);
  }else{setTrack('MODO PRUEBA · ARCHIVO MP3','Canción de inicio','Colombia Barrista','Archivo local de prueba. No es una transmisión de la emisora.');}
  selectDevice(device);
}
document.querySelectorAll('[data-device]').forEach(button=>button.addEventListener('click',()=>selectDevice(button.dataset.device)));
source.addEventListener('change',loadSource);
audio.addEventListener('playing',()=>{status('Reproduciendo.');updateSession();});
audio.addEventListener('pause',()=>{if(device!=='esp32'&&!audio.error)status('En pausa.');});
audio.addEventListener('waiting',()=>{if(!audio.paused)status('Cargando audio…');});
audio.addEventListener('error',()=>{
  if(!audio.error||device==='esp32')return;
  status(live()?'No se pudo reproducir la señal. Intenta de nuevo o elige el archivo de prueba.':'No se pudo cargar el archivo de prueba.');
});
$('copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText($('url').value);status('Dirección copiada.');}
  catch{$('url').select();status('Copia manualmente la dirección seleccionada.');}
});
loadSource();
