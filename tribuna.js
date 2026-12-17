/* Reproductor público integrado. No pide cuenta ni inicia audio automáticamente. */
(() => {
  'use strict';
  const cfg=window.RADIO_CONFIG, $=id=>document.getElementById(id);
  const audio=$('trib-audio'), button=$('trib-play'), mode=$('trib-mode'), title=$('trib-track'), artist=$('trib-artist'), status=$('trib-status');
  if (!audio || !button || !cfg?.liveUrl?.startsWith('https://') || !cfg?.statusUrl?.startsWith('https://')) return;
  let wantsAudio=false, pending=false;
  const safeText=(value,fallback='')=>typeof value==='string'&&value.trim()?value.trim().slice(0,180):fallback;
  const say=message=>{status.textContent=message;};
  const setButton=(label,icon)=>{$('trib-button-label').textContent=label;$('trib-icon').textContent=icon;};
  function stop(message){
    wantsAudio=false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setButton('Escuchar en vivo','▶');
    say(message);
  }
  button.hidden=false;
  button.addEventListener('click',async()=>{
    if(wantsAudio){stop('Reproducción pausada.');return;}
    wantsAudio=true;
    setButton('Pausar radio','Ⅱ');
    say('Conectando con la emisora…');
    audio.src=cfg.liveUrl;
    try{await audio.play();}catch(error){
      if(wantsAudio && error?.name!=='AbortError') stop('No se pudo abrir la señal. Intenta de nuevo o abre el reproductor.');
    }
  });
  audio.addEventListener('playing',()=>{if(wantsAudio)say('Reproduciendo en vivo.');});
  audio.addEventListener('waiting',()=>{if(wantsAudio)say('Cargando la señal…');});
  audio.addEventListener('error',()=>{if(wantsAudio)stop('No se pudo abrir la señal. Intenta de nuevo o abre el reproductor.');});
  async function refresh(){
    if (pending || document.hidden) return;
    pending=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),6000);
    try{
      const r=await fetch(cfg.statusUrl,{cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!r.ok)throw Error('estado no disponible');
      const data=await r.json();
      if(typeof data?.is_online!=='boolean')throw Error('estado inesperado');
      mode.dataset.live=String(data.is_online);
      mode.textContent=data.is_online?(data.live?.is_live===true?'DJ en directo':'Al aire · AutoDJ'):'Fuera del aire';
      const track=data.is_online?data.now_playing?.song:null;
      title.textContent=safeText(track?.title,safeText(track?.text,'Colombia Barrista Radio'));
      artist.textContent=safeText(track?.artist);
      artist.hidden=!artist.textContent;
    }catch{
      mode.dataset.live='false';
      mode.textContent='Estado sin confirmar';
    }finally{clearTimeout(timer);pending=false;}
  }
  refresh();
  setInterval(refresh,20000);
  document.addEventListener('visibilitychange',refresh);
})();
