/* Reproductor de la tribuna para miembros; no inicia audio automáticamente. */
(() => {
  'use strict';
  const cfg=window.RADIO_CONFIG, $=id=>document.getElementById(id);
  const audio=$('trib-audio'), button=$('trib-play'), mode=$('trib-mode'), title=$('trib-track'), artist=$('trib-artist'), status=$('trib-status');
  if (!audio || !button || !cfg?.liveUrl?.startsWith('https://') || !cfg?.statusUrl?.startsWith('https://')) return;
  const accountButton=$('trib-account-play'), accountStatus=$('trib-account-status');
  const canPlay=()=>document.getElementById('member-tribuna')?.hidden===false && document.getElementById('radio-al-aire')?.hidden===false;
  const canReadStation=()=>canPlay()||document.getElementById('cabina-dj')?.hidden===false;
  let wantsAudio=false, pending=false, countPending=false;
  const safeText=(value,fallback='')=>typeof value==='string'&&value.trim()?value.trim().slice(0,180):fallback;
  const titleOf=track=>safeText(track?.title,safeText(track?.text));
  function renderTrack(track,fallback='Colombia Barrista Radio'){
    title.textContent=titleOf(track)||fallback;
    artist.textContent=safeText(track?.artist);
    artist.hidden=!artist.textContent;
  }
  function freshTrack(playing,now){
    const start=playing?.played_at, duration=playing?.duration;
    if(!Number.isFinite(start)||start<=0||!Number.isFinite(now))return null;
    const age=now-start;
    // Metadata is advisory: be conservative for missing duration or skewed clocks.
    const windowSeconds=Number.isFinite(duration)&&duration>0?Math.min(duration,86400)+90:300;
    if(age < -60||age>windowSeconds||!titleOf(playing.song))return null;
    return playing.song;
  }
  const say=message=>{status.textContent=message;if(accountStatus)accountStatus.textContent=message;};
  const setButton=(label,icon)=>{$('trib-button-label').textContent=label;$('trib-icon').textContent=icon;if(accountButton)accountButton.textContent=label;};
  function stop(message){
    wantsAudio=false;
    countPending=false;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setButton('Escuchar en vivo','▶');
    say(message);
  }
  button.hidden=false;
  const toggle=async event=>{
    if(!canPlay())return;
    if(wantsAudio){stop('Reproducción pausada.');return;}
    wantsAudio=true;
    countPending=event?.isTrusted===true;
    setButton('Pausar radio','Ⅱ');
    say('Conectando con la emisora…');
    audio.src=cfg.liveUrl;
    try{await audio.play();}catch(error){
      if(wantsAudio && error?.name!=='AbortError') stop('No se pudo abrir la señal. Intenta de nuevo desde tu tribuna.');
    }
  };
  button.addEventListener('click',toggle);
  if(accountButton){accountButton.hidden=false;accountButton.addEventListener('click',toggle);}
  window.addEventListener('cb-radio-stop',()=>{if(wantsAudio)stop('Reproducción detenida.');});
  audio.addEventListener('playing',event=>{
    if(wantsAudio)say('Reproduciendo en vivo.');
    if(event.isTrusted===true&&wantsAudio&&countPending&&canPlay()){
      countPending=false;window.CBCounts?.radioStart();
    }
  });
  audio.addEventListener('waiting',()=>{if(wantsAudio)say('Cargando la señal…');});
  audio.addEventListener('error',()=>{if(wantsAudio)stop('No se pudo abrir la señal. Intenta de nuevo desde tu tribuna.');});
  async function refresh(){
    if (!canReadStation() || pending || document.hidden) return;
    pending=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),6000);
    try{
      const r=await fetch(cfg.statusUrl,{cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!r.ok)throw Error('estado no disponible');
      const data=await r.json();
      if(!canReadStation())return;
      if(typeof data?.is_online!=='boolean')throw Error('estado inesperado');
      window.dispatchEvent(new CustomEvent('cb-station-mode',{detail:data.is_online?(data.live?.is_live===true?'live':'auto'):'off'}));
      mode.dataset.live=String(data.is_online);
      mode.textContent=data.is_online?(data.live?.is_live===true?'DJ en directo':'Al aire · AutoDJ'):'Fuera del aire';
      const track=data.is_online?freshTrack(data.now_playing,Date.now()/1000):null;
      renderTrack(track,data.is_online?'Tema sin confirmar':'Colombia Barrista Radio');
    }catch{
      if(!canReadStation())return;
      window.dispatchEvent(new CustomEvent('cb-station-mode',{detail:'unknown'}));
      mode.dataset.live='false';
      mode.textContent='Estado sin confirmar';
      renderTrack(null,'Tema sin confirmar');
    }finally{clearTimeout(timer);pending=false;}
  }
  refresh();
  setInterval(refresh,30000);
  window.addEventListener('cb-radio-refresh',refresh);
  document.addEventListener('visibilitychange',refresh);
})();
