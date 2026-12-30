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
  let wantsAudio=false, pending=false, countPending=false,callHold=null;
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
  const retryDelays=[1000,3000,7000], waitLimit=15000, stableDelay=30000;
  let attempt=0, retries=0, watchdog=null, retryTimer=null, stableTimer=null;
  const failed='No se pudo mantener la señal. Pulsa Escuchar en vivo para volver a intentar.';
  const unauthenticated='La sesión de la tribuna se cerró.';
  function clearConnectionTimers(){
    clearTimeout(watchdog);clearTimeout(retryTimer);clearTimeout(stableTimer);
    watchdog=retryTimer=stableTimer=null;
  }
  function stop(message){
    wantsAudio=false;
    countPending=false;
    attempt++;
    clearConnectionTimers();
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    setButton('Escuchar en vivo','▶');
    say(message);
  }
  function reconnect(){
    if(!wantsAudio||retryTimer!==null)return;
    if(!canPlay()){stop(unauthenticated);return;}
    clearConnectionTimers();
    if(retries>=retryDelays.length){stop(failed);return;}
    attempt++;
    const wait=retryDelays[retries++];
    say('Se interrumpió la señal. Reconectando ('+retries+' de '+retryDelays.length+')…');
    retryTimer=setTimeout(()=>{
      retryTimer=null;
      if(wantsAudio&&canPlay())connect(true);
      else if(wantsAudio)stop(unauthenticated);
    },wait);
  }
  function watch(){
    if(watchdog===null)watchdog=setTimeout(()=>{
      watchdog=null;
      reconnect();
    },waitLimit);
  }
  async function connect(retrying){
    const current=++attempt;
    if(!retrying)say('Conectando con la emisora…');
    if(retrying){
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    watch();
    audio.src=cfg.liveUrl;
    try{await audio.play();}catch(error){
      if(!wantsAudio||current!==attempt||retryTimer!==null)return;
      if(error?.name==='NotAllowedError')stop('El navegador bloqueó el audio. Pulsa Escuchar en vivo para volver a intentar.');
      else if(error?.name==='NotSupportedError')stop(failed);
      else reconnect();
    }
  }
  button.hidden=false;
  const toggle=event=>{
    if(event?.isTrusted!==true||!canPlay()||callHold)return;
    if(wantsAudio){stop('Reproducción pausada.');return;}
    wantsAudio=true;
    retries=0;
    countPending=event?.isTrusted===true;
    setButton('Pausar radio','Ⅱ');
    return connect(false);
  };
  window.CBRadioCallHold=Object.freeze({hold(){if(callHold)return null;const token=Symbol('caller-radio-hold'),wasListening=wantsAudio&&!audio.paused&&audio.hasAttribute('src');callHold={token,wasListening};stop('Radio pausada durante tu llamada.');button.disabled=true;if(accountButton)accountButton.disabled=true;return token;},release(token,{restore=true}={}){if(!callHold||callHold.token!==token)return false;const prior=callHold;callHold=null;button.disabled=false;if(accountButton)accountButton.disabled=false;if(!restore||!prior.wasListening||!canPlay()||document.hidden){setButton('Escuchar en vivo','▶');say('Llamada terminada. Pulsa Escuchar en vivo si quieres volver a la radio.');return false;}wantsAudio=true;retries=0;countPending=false;setButton('Pausar radio','Ⅱ');void connect(false);return true;}});
  button.addEventListener('click',toggle);
  if(accountButton){accountButton.hidden=false;accountButton.addEventListener('click',toggle);}
  window.addEventListener('cb-radio-stop',()=>{if(wantsAudio)stop('Reproducción detenida.');});
  audio.addEventListener('playing',event=>{
    if(!wantsAudio||!canPlay()||retryTimer!==null)return;
    clearTimeout(watchdog);watchdog=null;
    if(stableTimer===null)stableTimer=setTimeout(()=>{
      retries=0;stableTimer=null;
    },stableDelay);
    say('Reproduciendo en vivo.');
    if(event.isTrusted===true&&countPending){
      countPending=false;window.CBCounts?.radioStart();
    }
  });
  audio.addEventListener('waiting',()=>{
    if(!wantsAudio||retryTimer!==null)return;
    clearTimeout(stableTimer);stableTimer=null;
    say('Cargando la señal…');
    watch();
  });
  audio.addEventListener('error',()=>{
    if(audio.getAttribute?.('src')===null)return;
    reconnect();
  });
  audio.addEventListener('ended',reconnect);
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
      const label=data?(data.is_online?(data.live?.is_live===true?'DJ en directo':'Al aire · AutoDJ'):'Fuera del aire'):'Estado sin confirmar';
      const publicLabel=value=>{
        const s=safeText(value);
        return /[\x00-\x1f\x7f-\x9f@]/u.test(s)?'':s.slice(0,100);
      };
      const fresh=data?.is_online===true&&freshTrack(data?.now_playing,Date.now()/1000);
      // Public labels already in the existing NowPlaying response; no new
      // endpoint, identity, credentials, listener data or stale programme claim.
      window.dispatchEvent(new CustomEvent('cb-station-info',{detail:{
        mode:label,
        program:fresh?publicLabel(data?.now_playing?.playlist):'',
        dj:data?.is_online===true&&data?.live?.is_live===true?publicLabel(data.live.streamer_name):''
      }}));
      window.dispatchEvent(new CustomEvent('cb-station-mode',{detail:data?(data.is_online?(data.live?.is_live===true?'live':'auto'):'off'):'unknown'}));
      mode.dataset.live=String(data?.is_online===true);
      mode.textContent=label;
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
