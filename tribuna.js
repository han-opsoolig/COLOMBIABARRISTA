/* Reproductor de la tribuna para miembros; no inicia audio automáticamente. */
(() => {
  'use strict';
  const cfg=window.RADIO_CONFIG, $=id=>document.getElementById(id);
  const audio=$('trib-audio'), button=$('trib-play'), mode=$('trib-mode'), title=$('trib-track'), artist=$('trib-artist'), status=$('trib-status');
  if (!audio || !button || !cfg?.liveUrl?.startsWith('https://') || !cfg?.statusUrl?.startsWith('https://')) return;
  const accountButton=$('trib-account-play'), accountStatus=$('trib-account-status');
  const canPlay=()=>document.getElementById('member-tribuna')?.hidden===false && document.getElementById('radio-al-aire')?.hidden===false;
  const canReadStation=()=>canPlay()||document.getElementById('cabina-dj')?.hidden===false;
  const icecastPublicMount='https://radio.colombiabarrista.com.co/listen/colombiabarrista/radio.mp3';
  const icecastStatusUrl='https://radio.colombiabarrista.com.co/radio/8000/status-json.xsl';
  let wantsAudio=false, pending=false, countPending=false;
  let icecastCheckedAt=-Infinity, icecastTrack=null;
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
  function icecastTimestamp(value){
    if(typeof value!=='string')return NaN;
    const part=/^(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}:\d{2}:\d{2}) ([+-]\d{4})$/.exec(value);
    if(!part)return NaN;
    return Date.parse(part[1]+' '+part[2]+' '+part[3]+' '+part[4]+' '+part[5]);
  }
  function freshIcecastTrack(track,now){
    const age=now-track?.updatedAt;
    // Icecast does not report duration; allow mixes, but never keep an old track indefinitely.
    return Number.isFinite(age)&&age>=-60000&&age<=20*60000?track:null;
  }
  async function readIcecastTrack(){
    if(cfg.liveUrl!==icecastPublicMount||!canPlay()||document.hidden)return null;
    const now=Date.now();
    if(now-icecastCheckedAt>=30000||now<icecastCheckedAt){
      icecastCheckedAt=now;
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),3000);
      try{
        const response=await fetch(icecastStatusUrl,{
          cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal
        });
        if(!response.ok)throw Error('título no disponible');
        const source=(await response.json())?.icestats?.source;
        const match=(Array.isArray(source)?source:[source]).filter(item=>item?.listenurl===cfg.liveUrl);
        const title=match.length===1?safeText(match[0].title):'';
        icecastTrack=title?{title,updatedAt:icecastTimestamp(match[0].metadata_updated)}:null;
      }catch{icecastTrack=null;}
      finally{clearTimeout(timer);}
    }
    return freshIcecastTrack(icecastTrack,Date.now());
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
      let data=null;
      try{
        const r=await fetch(cfg.statusUrl,{cache:'no-store',credentials:'omit',signal:controller.signal});
        if(!r.ok)throw Error('estado no disponible');
        const candidate=await r.json();
        if(typeof candidate?.is_online==='boolean')data=candidate;
      }catch{/* Icecast can supply the title, not the station mode. */}
      finally{clearTimeout(timer);}
      if(!canReadStation()||document.hidden)return;
      window.dispatchEvent(new CustomEvent('cb-station-mode',{detail:data?(data.is_online?(data.live?.is_live===true?'live':'auto'):'off'):'unknown'}));
      mode.dataset.live=String(data?.is_online===true);
      mode.textContent=data?(data.is_online?(data.live?.is_live===true?'DJ en directo':'Al aire · AutoDJ'):'Fuera del aire'):'Estado sin confirmar';
      if(data?.is_online===false){
        renderTrack(null);
        return;
      }
      const track=freshTrack(data?.now_playing,Date.now()/1000)||await readIcecastTrack();
      if(!canReadStation()||document.hidden)return;
      renderTrack(track,'Tema sin confirmar');
    }finally{pending=false;}
  }
  refresh();
  setInterval(refresh,30000);
  window.addEventListener('cb-radio-refresh',refresh);
  document.addEventListener('visibilitychange',refresh);
})();
