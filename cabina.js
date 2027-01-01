(()=>{'use strict';
function mount(root,{client:db,userId,demoUrl='./radio/intro.mp3'}){
 if(!root||!db||!userId||!window.CBDjPro)throw Error('No se pudo preparar el estudio.');
 const pro=window.CBDjPro;window.CBStadiumSpectrum?.mountStudio(root);
 const $=id=>root.querySelector('#'+id), say=t=>{if(authorized)$('message').textContent=t};
 const num=(el,lo,hi,f=0)=>{const n=Number(el?.value);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):f};
 const fmt=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'--:--';
 const activeContext=window.AudioContext||window.webkitAudioContext;
 let ctx,master,masterLow,masterMid,masterHigh,preLimiter,analyser,limiter,ceiling,instruments,micStream,micNode,micGain,talking=false,authorized=true,queue=[],cursor=-1,animation=0,micPending=false,micEpoch=0;
 let pOutput,cOutput,cGain,splitMerger,splitGain,splitProgramL,splitProgramR,splitActive=false,splitMuteProgram=false,programLost=false,programId='',cueId='',outputBusy=false,deviceEpoch=0;
 let recorder=null,recordDest=null,recordKind='',recorded=null,voiceRecorded=null,recordURL=null,voiceURL=null,recordTimer=0,recordStarted=0,history=[],sampleBuffers={a:null,b:null},sampleEpoch={a:0,b:0},sampleCatalogIds={a:null,b:null},sampleLabels={a:'',b:''},cloudUpload=null,greetingBuffer=null,greetingCatalogId=null,greetingLabel='',greetingEpoch=0,greetingNode=null,greetingGain=null;
 const pAudio=document.createElement('audio'), cAudio=document.createElement('audio'),gadgetPreviewAudio=document.createElement('audio');
 let gadgetPreviewEpoch=0,gadgetPreviewUrl=null,gadgetPreviewDone=null,gadgetSpeech=null,gadgetSpeechGain=null,gadgetSpeechDone=null,gadgetSpeechEpoch=0;
 for(const a of [pAudio,cAudio,gadgetPreviewAudio]){a.hidden=true;a.setAttribute('playsinline','');root.append(a);}
 let broadcastTap=null,broadcastEpoch=0,workletLoaded=null,broadcastLock=null;
 let callActive=false,callEpoch=0,callRemoteNode=null,callRemoteGain=null,callMicNode=null,callMicGain=null;
 const catalogMarker=Symbol('approved-cloud-source');
 let cloudChoices=[],cloudLoader=null;
 const decks={};
 const stationStatus=()=>{const n=$('dj-console-station'),v=document.getElementById('dj-station-status');if(n&&v)n.textContent=v.textContent;};stationStatus();window.addEventListener('cb-station-mode',stationStatus);
 const outputStatus=t=>{if(!authorized)return;const node=$('output-status');if(node)node.textContent=t;else say(t);};
 function stopBeat(d){d.monitor=false;d.q('.monitor').setAttribute('aria-pressed','false');d.q('.monitor').textContent='Preescuchar';}
 function clearCue(){
   stopGadgetPreview();
   for(const d of Object.values(decks))stopBeat(d);
   cueId='';splitActive=false;cAudio.pause();if(splitMuteProgram){splitMuteProgram=false;if(!programLost)try{analyser?.connect(ctx.destination);}catch{}}levels();renderOutputs();
 }
 function splitSelection(){const v=$('split-mode')?.value;return ['ab','program-b','a-program','mono-a','mono-b'].includes(v)?v:'ab';}
 function splitSources(mode){return ({ab:['A','B'],'program-b':['program','B'],'a-program':['A','program'],'mono-a':['A','A'],'mono-b':['B','B']})[mode]||['A','B'];}
 function splitLabels(){const [l,r]=splitSources(splitSelection());const name=k=>k==='program'?'Programa':k;for(const [id,key] of [['split-left-label',l],['split-right-label',r]]){const n=$(id);if(n)n.textContent=(id==='split-left-label'?'Izquierda · ':'Derecha · ')+name(key);}return 'Izquierda: '+name(l)+' / derecha: '+name(r);}
 function renderOutputs(){
   const routing=window.isSecureContext && typeof pAudio.setSinkId==='function' && Boolean(navigator.mediaDevices?.enumerateDevices);
   for(const [id,disabled] of [['program-output',!routing],['cue-output',!routing||!programId],['cue-level',!cueId],['split-output',!routing||!!ctx&&!splitMerger],['split-system',!activeContext||!!ctx&&!splitMerger||!!programId],['split-mode',!splitActive],['split-a-level',!splitActive],['split-b-level',!splitActive],['split-stop',!splitActive],['program-restore',!programLost||splitActive]]){
     const el=$(id);if(el)el.disabled=disabled||outputBusy;
   }
   splitLabels();for(const d of Object.values(decks))d.q('.monitor').disabled=!cueId||outputBusy||!d.track||splitActive;
 }
 function deckUI(d){
   const {q,a}=d;
   q('.play').setAttribute('aria-pressed',String(!a.paused));
   q('.play').textContent=a.paused?'Reproducir':'Pausar';
   q('.disc').classList.toggle('playing',!a.paused);
   q('.track-clock').textContent=fmt(a.currentTime)+' / '+fmt(a.duration);
   const seek=q('.seek');
   const finite=Number.isFinite(a.duration)&&a.duration>0;
   if(finite){seek.max=String(a.duration);if(!d.seeking)seek.value=String(a.currentTime);}
   seek.disabled=!finite;
   q('.cue-set').disabled=!finite;
   q('.cue').disabled=!finite;
   q('.play').disabled=!d.track||!!d.drag;
   q('.scratch-prepare').disabled=!d.track?.blobData||!!d.buffer||d.decoding||!finite||a.duration>300||d.track.blobData.size>32*1024*1024;
   q('.jog').disabled=!d.buffer; q('.scratch-back').disabled=q('.scratch-forward').disabled=!d.buffer;
   q('.scratch-state').textContent=d.decoding?'Decodificando pista…':d.buffer?'Plato listo · arrastra para scratch':d.track?.blobData?'Prepara el plato para scratch (≤32 MiB/5 min).':'Scratch: carga archivo local o pista privada autorizada.';
   q('.loop').setAttribute('aria-pressed',String(a.loop));
   q('.loop').textContent=a.loop?'Bucle activo':'Bucle inactivo';
   q('.cue-time').textContent='Marca CUE: '+fmt(d.cue);drawWave(d);
   renderOutputs();
 }
 for(const key of ['A','B']){
   const el=$('deck'+key);
   el.innerHTML='<div class="cb-dj-deck-head"><h2>DISCO '+key+'</h2><meter class="deck-meter" min="0" max="1" value="0" aria-label="Nivel del disco '+key+'"></meter></div>'
    +'<div class="pro-dj-platter"><button type="button" class="disc jog" disabled aria-label="Plato scratch, arrastra a la izquierda o derecha"><span>⚽</span></button><div><button type="button" class="scratch-prepare" disabled>Preparar plato</button><output class="scratch-state"></output><div class="bar"><button type="button" class="scratch-back" disabled>↶ Scratch</button><button type="button" class="scratch-forward" disabled>Scratch ↷</button></div></div></div><canvas class="waveform" width="320" height="64" aria-label="Forma de onda de pista decodificada"></canvas><p class="track">Sin canción</p>'
    +'<label>Buscar en biblioteca nube '+key+'<input class="cloud-search" type="search" maxlength="120" disabled placeholder="Título o artista"></label><label>Elegir de biblioteca '+key+'<select class="cloud-select" disabled><option value="">Biblioteca aún no disponible</option></select></label><button type="button" class="cloud-load" disabled>Cargar desde nube '+key+'</button>'
    +'<label>Archivo local (no se sube)<input class="file" type="file" accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg,.opus,.aac,.aif,.aiff,.webm"></label><audio hidden preload="metadata" crossorigin="anonymous"></audio>'
    +'<label>Posición <output class="track-clock">--:-- / --:--</output><input class="seek" type="range" min="0" max="1" step="0.1" value="0" disabled></label>'
    +'<div class="bar"><button type="button" class="play" disabled>Reproducir</button><button type="button" class="cue-set" disabled>Marcar CUE</button><button type="button" class="cue" disabled>Volver a CUE</button><button type="button" class="loop">Bucle inactivo</button><button type="button" class="deck-clear">Vaciar disco</button><button type="button" class="monitor" aria-pressed="false" disabled>Preescuchar</button></div><output class="cue-time">Marca CUE: 0:00</output>'
    +'<div class="cb-dj-deck-options"><label>Ganancia de entrada<input class="gain" type="range" min="0" max="100" value="80"></label><label>Nivel del disco<input class="volume" type="range" min="0" max="100" value="100"></label>'
    +'<label>Graves<input class="low" type="range" min="-12" max="12" value="0"></label><label>Medios<input class="mid" type="range" min="-12" max="12" value="0"></label><label>Agudos<input class="high" type="range" min="-12" max="12" value="0"></label>'
    +'<label>Filtro pasaaltos<input class="highpass" type="range" min="0" max="100" value="0"></label><label>Eco<input class="echo" type="range" min="0" max="100" value="0"></label>'
    +'<label>Tempo / velocidad <output class="rate-value">1.00×</output><input class="rate" type="range" min="0.8" max="1.2" step="0.01" value="1"></label><label class="pro-dj-check"><input type="checkbox" class="preserve-pitch" checked> Mantener tono al variar tempo</label><button type="button" class="tap-bpm">Marcar pulso BPM</button><output class="tap-value">BPM manual —</output></div>';
   const q=s=>el.querySelector(s),a=q('audio'),d=decks[key]={el,q,a,blob:null,track:null,cue:0,monitor:false,seeking:false,epoch:0,buffer:null,peaks:null,decoding:false,drag:null,scratch:null,taps:[]};
   for(const event of ['play','pause','loadedmetadata','durationchange','timeupdate','ended'])a.addEventListener(event,()=>{if(authorized)deckUI(d);});
   a.addEventListener('error',()=>{if(d.track)say('No se pudo reproducir el disco '+key+'. El navegador exige un formato compatible y permiso CORS para audio de otra web.');});
   q('.file').onchange=()=>run(()=>{
      const f=q('.file').files[0];if(!f)return;
      q('.file').value='';
      if(f.size>250*1024*1024||f.size===0||!(f.type.startsWith('audio/')||/\.(mp3|wav|flac|m4a|ogg|opus|aac|aiff?|webm)$/i.test(f.name)))throw Error('Selecciona un archivo de audio de hasta 250 MB.');
      if(broadcastLock)throw Error('Archivos locales solo en ensayo.');
      setTrack(key,{name:f.name.slice(0,120),url:URL.createObjectURL(f),local:true,blobData:f});
      if(key==='A')cursor=-1;
   });
   q('.cloud-search').oninput=()=>renderCloudChoices(d);q('.cloud-select').onchange=()=>{q('.cloud-load').disabled=!cloudLoader||!q('.cloud-select').value;};q('.cloud-load').onclick=()=>run(async()=>{const choice=q('.cloud-select').value;if(!cloudLoader||!cloudChoices.some(t=>t.id===choice))throw Error('Pista no disponible');await cloudLoader(key,choice);});
   q('.deck-clear').onclick=()=>run(()=>clearDeck(key));
   q('.play').onclick=()=>run(async()=>{if(!d.track)return;await init();if(a.paused)await a.play();else a.pause();});
   q('.seek').oninput=()=>{if(!authorized||!Number.isFinite(a.duration))return;d.seeking=true;a.currentTime=num(q('.seek'),0,a.duration);q('.track-clock').textContent=fmt(a.currentTime)+' / '+fmt(a.duration);};
   q('.seek').onchange=()=>{d.seeking=false;deckUI(d);};
   q('.cue-set').onclick=()=>{if(authorized&&Number.isFinite(a.duration)){d.cue=a.currentTime;deckUI(d);}};
   q('.cue').onclick=()=>{if(authorized&&Number.isFinite(a.duration)){a.pause();a.currentTime=Math.min(a.duration,d.cue);deckUI(d);}};
   q('.loop').onclick=()=>{if(authorized&&d.track){a.loop=!a.loop;if(a.loop&&key==='A')cursor=-1;deckUI(d);}};
   q('.monitor').onclick=()=>run(async()=>{
      if(!cueId||!d.track||outputBusy||splitActive)throw Error('Configura la preescucha CUE; en modo separado cada disco ocupa un oído.');
      if(d.monitor){stopBeat(d);levels();return;}
      try{await cAudio.play();}catch{throw Error('No se pudo iniciar la salida de preescucha.');}
      if(!authorized||!cueId||outputBusy||splitActive)return;
      d.monitor=true;q('.monitor').setAttribute('aria-pressed','true');q('.monitor').textContent='Quitar preescucha';levels();
   });
   q('.rate').oninput=()=>{if(authorized){a.playbackRate=num(q('.rate'),.8,1.2,1);q('.rate-value').textContent=a.playbackRate.toFixed(2)+'×';}};
   const pitch=q('.preserve-pitch');if(!('preservesPitch' in a)&&!('webkitPreservesPitch' in a))pitch.disabled=true;pitch.onchange=()=>{if(authorized){if('preservesPitch' in a)a.preservesPitch=pitch.checked;else if('webkitPreservesPitch' in a)a.webkitPreservesPitch=pitch.checked;}};
   q('.tap-bpm').onclick=()=>{if(!authorized)return;const now=performance.now();if(d.taps.length&&now-d.taps.at(-1)>2200)d.taps=[];d.taps.push(now);d.taps=d.taps.slice(-6);if(d.taps.length>=3){const gaps=d.taps.slice(1).map((t,i)=>t-d.taps[i]).sort((a,b)=>a-b),v=gaps[Math.floor(gaps.length/2)];q('.tap-value').textContent=v>0?'BPM manual '+Math.round(60000/v):'Marca el pulso';}else q('.tap-value').textContent='Marca otra vez…';};
   q('.scratch-prepare').onclick=()=>run(()=>prepareScratch(d));
   q('.scratch-back').onclick=()=>run(()=>stepScratch(d,-.20));q('.scratch-forward').onclick=()=>run(()=>stepScratch(d,.20));
   const jog=q('.jog');jog.addEventListener('pointerdown',e=>{if(!authorized||!d.buffer||d.drag||e.button!==0)return;e.preventDefault();try{jog.setPointerCapture(e.pointerId);}catch{}beginDrag(d,e);});
   jog.addEventListener('pointermove',e=>{if(!d.drag||e.pointerId!==d.drag.id)return;e.preventDefault();moveDrag(d,e);});
   for(const ev of ['pointerup','pointercancel','lostpointercapture'])jog.addEventListener(ev,e=>{if(d.drag?.id===e.pointerId)finishDrag(d,ev==='pointerup');});
   q('.waveform').addEventListener('click',e=>{if(!authorized||!d.buffer||!Number.isFinite(a.duration))return;const r=q('.waveform').getBoundingClientRect();a.currentTime=pro.clamp((e.clientX-r.left)/Math.max(1,r.width),0,1)*a.duration;deckUI(d);});
   for(const s of ['gain','volume','low','mid','high','highpass','echo'])q('.'+s).oninput=levels;
   deckUI(d);
 }
 async function run(fn){try{if(!authorized)throw Error('Acceso DJ requerido');return await fn();}catch(e){say(e?.message||'No se completó esta acción.');}}
 function param(p,v,t=.025){p.setTargetAtTime(v,ctx.currentTime,t);}
 async function init(){
   if(!authorized)throw Error('Acceso DJ requerido');
   if(!activeContext)throw Error('El navegador no admite el mezclador Web Audio.');
   if(!ctx){
     try{ctx=new activeContext({sampleRate:48000});}catch{ctx=new activeContext();}
     master=ctx.createGain();masterLow=ctx.createBiquadFilter();masterLow.type='lowshelf';masterLow.frequency.value=220;masterMid=ctx.createBiquadFilter();masterMid.type='peaking';masterMid.frequency.value=1100;masterMid.Q.value=.8;masterHigh=ctx.createBiquadFilter();masterHigh.type='highshelf';masterHigh.frequency.value=4200;
     preLimiter=ctx.createAnalyser();preLimiter.fftSize=2048;analyser=ctx.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=.72;
     limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-12;limiter.knee.value=8;limiter.ratio.value=8;limiter.attack.value=.003;limiter.release.value=.22;
     ceiling=ctx.createWaveShaper();ceiling.curve=pro.ceilingCurve();try{ceiling.oversample='2x';}catch{}
     master.connect(masterLow).connect(masterMid).connect(masterHigh).connect(preLimiter).connect(limiter).connect(ceiling).connect(analyser).connect(ctx.destination);
     instruments=pro.instrumentBank(ctx,master);
     if(typeof ctx.createMediaStreamDestination==='function'){
       pOutput=ctx.createMediaStreamDestination();cOutput=ctx.createMediaStreamDestination();cGain=ctx.createGain();
       cGain.gain.value=0;
       const cLimiter=ctx.createDynamicsCompressor();
       cLimiter.threshold.value=-12;cLimiter.ratio.value=10;
       cGain.connect(cLimiter).connect(cOutput);pAudio.srcObject=pOutput.stream;cAudio.srcObject=cOutput.stream;
       try{splitMerger=ctx.createChannelMerger(2);splitGain=ctx.createGain();splitGain.gain.value=0;const safety=ctx.createWaveShaper();safety.curve=pro.ceilingCurve();splitMerger.connect(splitGain).connect(safety).connect(cOutput);
       const fold=ctx.createGain();fold.channelCount=1;fold.channelCountMode='explicit';fold.channelInterpretation='speakers';splitProgramL=ctx.createGain();splitProgramR=ctx.createGain();splitProgramL.gain.value=splitProgramR.gain.value=0;analyser.connect(fold);fold.connect(splitProgramL).connect(splitMerger,0,0);fold.connect(splitProgramR).connect(splitMerger,0,1);
       }catch{splitMerger=null;splitGain=null;splitProgramL=null;splitProgramR=null;}
     }
     for(const d of Object.values(decks)){
       d.source=ctx.createMediaElementSource(d.a);
       d.trim=ctx.createGain();d.low=ctx.createBiquadFilter();d.low.type='lowshelf';d.low.frequency.value=220;
       d.mid=ctx.createBiquadFilter();d.mid.type='peaking';d.mid.frequency.value=1100;d.mid.Q.value=.8;
       d.high=ctx.createBiquadFilter();d.high.type='highshelf';d.high.frequency.value=4200;
       d.filter=ctx.createBiquadFilter();d.filter.type='highpass';d.filter.frequency.value=20;
       d.tap=ctx.createGain();d.tap.gain.value=0;
       d.dry=ctx.createGain();d.wet=ctx.createGain();d.wet.gain.value=0;
       d.delay=ctx.createDelay(1);d.delay.delayTime.value=.33;
       d.feedback=ctx.createGain();d.feedback.gain.value=0;
       d.level=ctx.createGain();d.fader=ctx.createGain();d.meter=ctx.createAnalyser();d.meter.fftSize=256;
       d.scratch=pro.scratchVoice(ctx,d.trim);d.source.connect(d.trim).connect(d.low).connect(d.mid).connect(d.high).connect(d.filter);
       d.filter.connect(d.dry).connect(d.level);d.filter.connect(d.delay).connect(d.wet).connect(d.level);
       d.delay.connect(d.feedback).connect(d.delay);
       if(cGain)d.filter.connect(d.tap).connect(cGain);
       if(splitMerger){d.splitFold=ctx.createGain();d.splitFold.channelCount=1;d.splitFold.channelCountMode='explicit';d.splitFold.channelInterpretation='speakers';d.splitCeiling=ctx.createWaveShaper();d.splitCeiling.curve=pro.ceilingCurve();d.splitL=ctx.createGain();d.splitR=ctx.createGain();d.splitL.gain.value=d.splitR.gain.value=0;d.filter.connect(d.splitFold).connect(d.splitCeiling);d.splitCeiling.connect(d.splitL).connect(splitMerger,0,0);d.splitCeiling.connect(d.splitR).connect(splitMerger,0,1);}
       d.level.connect(d.meter).connect(d.fader).connect(master);
       d.samples=new Float32Array(d.meter.fftSize);
     }
     const samples=new Float32Array(analyser.fftSize),preSamples=new Float32Array(preLimiter.fftSize);
     const rms=(node,ar)=>{node.getFloatTimeDomainData(ar);let peak=0;for(const v of ar)peak=Math.max(peak,Math.abs(v));return clamp(peak,0,1);};
     const tick=()=>{if(!authorized)return;window.CBStadiumSpectrum?.readStudio(root,analyser,ctx);
        const outPeak=rms(analyser,samples);$('meter').value=outPeak;const inputPeak=rms(preLimiter,preSamples);
        $('master-readout').textContent='Pico '+(outPeak>0?(20*Math.log10(outPeak)).toFixed(1):'−∞')+' dBFS · Reducción '+Number(limiter.reduction||0).toFixed(1)+' dB'+(inputPeak>=.99?' · Entrada alta':'');
        if(recorder&&recorder.state!=='inactive')$('record-clock').textContent=fmt((performance.now()-recordStarted)/1000);
        for(const d of Object.values(decks))d.q('.deck-meter').value=rms(d.meter,d.samples);
        animation=requestAnimationFrame(tick);
     };tick();
   }
   await ctx.resume();if(!authorized)throw Error('Sesión DJ cerrada');const ms=(ctx.baseLatency||0)+(ctx.outputLatency||0);$('latency-status').textContent='Motor '+ctx.sampleRate+' Hz · '+(ms>0?'Latencia Web Audio estimada '+Math.round(ms*1000)+' ms (sin medición física).':'Latencia de salida no informada por el navegador.');levels();
 }
 function clamp(v,lo,hi){return Math.min(hi,Math.max(lo,v));}
 function levels(){
   if(!ctx||ctx.state==='closed')return;
   const x=num($('cross'),0,100,50)/100,xf=pro.crossGains(x,$('cross-curve').value,$('cross-reverse').checked);
   const [leftSrc,rightSrc]=splitSources(splitSelection()),activeSplit=Boolean(splitActive&&cueId&&!gadgetPreviewUrl),leftGain=.66*num($('split-a-level'),0,100,75)/100,rightGain=.66*num($('split-b-level'),0,100,75)/100;
   for(const [key,d] of Object.entries(decks)){
     if(!d.trim)continue;
     const amount=num(d.q('.echo'),0,100)/100;
     param(d.trim.gain,num(d.q('.gain'),0,100,80)/100);
     param(d.level.gain,num(d.q('.volume'),0,100,100)/100);
     param(d.fader.gain,xf[key==='A'?0:1]*(callActive&&$('dj-call-duck')?.checked?.45:talking&&$('duck').checked?.25:1));
     param(d.tap.gain,d.monitor&&cueId&&!splitActive?0.66:0);if(d.splitL){param(d.splitL.gain,activeSplit&&d.track&&leftSrc===key?leftGain:0);param(d.splitR.gain,activeSplit&&d.track&&rightSrc===key?rightGain:0);}
     param(d.filter.frequency,20*Math.pow(60,num(d.q('.highpass'),0,100)/100));
     param(d.dry.gain,1-amount*.25);param(d.wet.gain,amount*.36);param(d.feedback.gain,amount*.34);
     for(const h of ['low','mid','high'])param(d[h].gain,num(d.q('.'+h),-12,12));
   }
   param(master.gain,num($('master'),0,100,80)/100);for(const [id,node] of [['master-low',masterLow],['master-mid',masterMid],['master-high',masterHigh]])param(node.gain,num($(id),-12,6,0));param(limiter.threshold,num($('comp-threshold'),-40,-3,-12));param(limiter.ratio,num($('comp-ratio'),1,20,8));instruments?.setLevel(num($('instrument-level'),0,100,38)/100);
   if(cGain)param(cGain.gain,cueId&&!splitActive&&!gadgetPreviewUrl?num($('cue-level'),0,100,65)/100:0);if(splitGain)param(splitGain.gain,activeSplit?num($('cue-level'),0,100,65)/100:0);if(splitProgramL){param(splitProgramL.gain,activeSplit&&leftSrc==='program'?leftGain:0);param(splitProgramR.gain,activeSplit&&rightSrc==='program'?rightGain:0);}
   if(micGain)param(micGain.gain,!callActive&&talking?num($('micgain'),0,100,50)/100:0);if(callRemoteGain)param(callRemoteGain.gain,callActive?num($('dj-call-remote-level'),0,100,65)/100:0);if(callMicGain)param(callMicGain.gain,callActive?num($('dj-call-mic-level'),0,100,65)/100:0);
 }
 for(const id of ['cross','cross-curve','cross-reverse','master','master-low','master-mid','master-high','comp-threshold','comp-ratio','instrument-level','micgain','duck','cue-level','split-a-level','split-b-level','dj-call-remote-level','dj-call-mic-level','dj-call-duck']){const el=$(id);if(el)el.oninput=levels;}
 const sm=$('split-mode');if(sm)sm.onchange=()=>{levels();outputStatus(splitLabels()+' · solo monitor local. Confirma físicamente ambos oídos.');};
 $('enable').onclick=()=>run(init);$('master-reset').onclick=()=>{for(const [id,v] of [['master-low',0],['master-mid',0],['master-high',0],['comp-threshold',-12],['comp-ratio',8]])$(id).value=v;levels();};
 function cleanURL(v){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}
 function clearDeck(key){if(!authorized)return;const d=decks[key];if(!d)return;if(key==='A')cursor=-1;finishDrag(d,false);d.epoch++;d.scratch?.stop();d.a.pause();d.a.removeAttribute('src');d.a.load();if(d.blob)URL.revokeObjectURL(d.blob);d.blob=null;d.track=null;d.buffer=null;d.peaks=null;d.decoding=false;d.taps=[];d.q('.tap-value').textContent='BPM manual —';d.cue=0;d.seeking=false;d.a.loop=false;stopBeat(d);d.q('.track').textContent='Sin canción';levels();deckUI(d);}
 function setTrack(key,t){
   if(!authorized)return;
   if(broadcastLock&&(!t[catalogMarker]||!broadcastLock.ids.has(t[catalogMarker])))throw Error('Pista no autorizada para esta emisión.');
   const d=decks[key];d.epoch++;finishDrag(d,false);d.scratch?.stop();d.buffer=null;d.peaks=null;d.decoding=false;d.taps=[];d.q('.tap-value').textContent='BPM manual —';d.track=null;d.a.pause();d.a.removeAttribute('src');d.a.load();
   if(d.blob)URL.revokeObjectURL(d.blob);
   d.blob=t.local?t.url:null;d.cue=0;d.seeking=false;d.a.loop=false;d.track=t;stopBeat(d);levels();
   d.a.src=t.url;d.q('.track').textContent=t.name;recordHistory(key,t.name);deckUI(d);
 }
 $('mic').onclick=()=>run(async()=>{if(callActive)throw Error('Micrófono de llamada activo.');
   if(recorder&&recordKind==='master')throw Error('Detén la grabación master antes de activar el micrófono.');if(micStream){stopMic();return;}if(broadcastLock&&!broadcastLock.microphone)throw Error('Micrófono no permitido para esta emisión.');if(micPending)return;
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('El micrófono requiere HTTPS y un navegador compatible.');
   micPending=true;const epoch=++micEpoch;recordControls();
   try{
      await init();
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      if(!authorized||epoch!==micEpoch||document.hidden||(broadcastLock&&!broadcastLock.microphone)){stream.getTracks().forEach(t=>t.stop());return;}
      micStream=stream;
      micNode=ctx.createMediaStreamSource(stream);micGain=ctx.createGain();micGain.gain.value=0;
      micNode.connect(micGain).connect(master);
      for(const t of stream.getAudioTracks())t.addEventListener('ended',()=>{if(micStream===stream)stopMic();},{once:true});
      $('mic').textContent='Desactivar micrófono';$('mute').disabled=false;
      recordControls();say('Micrófono autorizado y silenciado. Comprueba estado de emisión antes de hablar.');
   }catch{stopMic();throw Error('Micrófono no disponible o permiso no concedido.');}
   finally{micPending=false;if(authorized)recordControls();}
 });
 function stopMic(){
   micEpoch++;if(recordKind==='voice')stopRecording();
   talking=false;const old=micStream;micStream=null;old?.getTracks().forEach(t=>t.stop());
   micNode?.disconnect();micGain?.disconnect();micNode=micGain=null;
   $('mic').textContent='Activar micrófono';$('mute').disabled=true;$('mute').textContent='Hablar';levels();if(authorized)recordControls();
 }
 $('mute').onclick=()=>{if(!authorized||callActive||!micStream||recordKind==='voice')return;talking=!talking;$('mute').textContent=talking?'Silenciar':'Hablar';levels();};

 function drawWave(d){const c=d.q('.waveform');if(!c)return;const x=c.getContext('2d');if(!x)return;const w=c.width,h=c.height;x.clearRect(0,0,w,h);x.fillStyle='#0b1220';x.fillRect(0,0,w,h);if(!d.peaks){x.fillStyle='#7d8eaa';x.font='12px sans-serif';x.fillText('Forma de onda disponible al preparar el plato',8,h/2);return;}x.strokeStyle='#71d8ff';x.beginPath();for(let i=0;i<d.peaks.length;i++){let a=i*w/d.peaks.length,v=d.peaks[i]*(h*.46);x.moveTo(a,h/2-v);x.lineTo(a,h/2+v);}x.stroke();const pos=d.drag?d.drag.pos:d.a.currentTime;const cursor=pro.clamp(pos/d.buffer.duration,0,1)*w;x.strokeStyle='#fff';x.beginPath();x.moveTo(cursor,0);x.lineTo(cursor,h);x.stroke();}
 async function prepareScratch(d){if(!d.track?.blobData||d.decoding||d.buffer||!Number.isFinite(d.a.duration)||d.a.duration>300)throw Error('Scratch requiere una pista local aprobada de hasta 32 MiB/5 min.');const token=d.epoch,blob=d.track.blobData;d.decoding=true;deckUI(d);try{await init();const b=await pro.decodeBlob(ctx,blob);if(!authorized||d.epoch!==token)return;d.buffer=b;d.peaks=pro.peakEnvelope(b);say('Plato preparado: scratch bidireccional y forma de onda real.');}finally{if(d.epoch===token){d.decoding=false;deckUI(d);}}}
 function beginDrag(d,e){if(!authorized||!d.buffer||!ctx||ctx.state!=='running')return;const a=d.a;d.drag={id:e.pointerId,last:e.clientX,t:performance.now(),pos:a.currentTime,playing:!a.paused,epoch:d.epoch};a.pause();deckUI(d);}
 function moveDrag(d,e){const g=d.drag;if(!authorized||!g||g.epoch!==d.epoch||!d.buffer)return;const now=performance.now(),dx=e.clientX-g.last,dt=Math.max(8,now-g.t);g.last=e.clientX;g.t=now;if(Math.abs(dx)<1)return;const ds=dx*.011;g.pos=pro.clamp(g.pos+ds,0,Math.min(d.buffer.duration,d.a.duration));d.scratch.trigger(d.buffer,g.pos,ds<0?-1:1,Math.abs(ds)/(dt/1000));d.q('.track-clock').textContent=fmt(g.pos)+' / '+fmt(d.a.duration);drawWave(d);}
 function finishDrag(d,resume){const g=d.drag;if(!g)return;d.drag=null;d.scratch?.stop();if(g.epoch!==d.epoch||!authorized)return;if(Number.isFinite(d.a.duration))d.a.currentTime=pro.clamp(g.pos,0,d.a.duration);deckUI(d);if(resume&&g.playing&&authorized)d.a.play().catch(()=>say('Reanuda la pista con Reproducir.'));}
 async function stepScratch(d,delta){if(!d.buffer)return;await init();if(!authorized||!d.buffer)return;d.a.pause();const p=pro.clamp(d.a.currentTime+delta,0,Math.min(d.buffer.duration,d.a.duration));d.a.currentTime=p;d.scratch.trigger(d.buffer,p,delta<0?-1:1,1);deckUI(d);}
 function recordHistory(key,name){history.unshift({key,name:String(name).slice(0,120),time:new Date().toLocaleTimeString()});history=history.slice(0,12);const ol=$('deck-history');ol.replaceChildren();for(const h of history){const li=document.createElement('li');li.textContent=h.time+' · Disco '+h.key+' · '+h.name;ol.append(li);}}
 for(const b of root.querySelectorAll('[data-pad]'))b.onclick=()=>run(async()=>{await init();if(!['kick','snare','hat','tom'].includes(b.dataset.pad))throw Error('Efecto original no válido.');if(instruments&&!instruments.pad(b.dataset.pad))say('Límite de sonidos simultáneos.');});
 const keys=$('dj-keys');for(let i=0;i<13;i++){const midi=60+i,key='k'+i,b=document.createElement('button');b.type='button';b.className=[1,3,6,8,10].includes(i)?'black-key':'white-key';b.textContent=['Do','Do♯','Re','Re♯','Mi','Fa','Fa♯','Sol','Sol♯','La','La♯','Si','Do'][i];b.setAttribute('aria-label','Nota '+b.textContent);let held=false;
 const release=()=>{held=false;instruments?.release(key);b.removeAttribute('aria-pressed');};
 b.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();held=true;try{b.setPointerCapture(e.pointerId);}catch{}void run(async()=>{await init();if(held&&authorized&&instruments.tone(key,midi))b.setAttribute('aria-pressed','true');});});
 for(const ev of ['pointerup','pointercancel','lostpointercapture','blur'])b.addEventListener(ev,release);
 b.addEventListener('keydown',e=>{if(![' ','Enter'].includes(e.key)||e.repeat)return;e.preventDefault();held=true;void run(async()=>{await init();if(held&&authorized&&instruments.tone(key,midi))b.setAttribute('aria-pressed','true');});});
 b.addEventListener('keyup',e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();release();}});keys.append(b);}
 for(const k of ['a','b']){$('sample-'+k).onchange=()=>run(async()=>{const f=$('sample-'+k).files[0];$('sample-'+k).value='';if(!f)return;if(broadcastLock)throw Error('Importación local solo fuera de emisión.');const epoch=++sampleEpoch[k];sampleBuffers[k]=null;sampleCatalogIds[k]=null;sampleLabels[k]='';refreshCloudSaves();$('sample-play-'+k).disabled=true;await init();const b=await pro.decodeBlob(ctx,f,{maxBytes:2*1024*1024,maxSeconds:10});if(!authorized||sampleEpoch[k]!==epoch)return;sampleBuffers[k]=b;sampleLabels[k]=String(f.name||'Efecto propio').slice(0,90);$('sample-play-'+k).disabled=false;refreshCloudSaves();say('Muestra '+k.toUpperCase()+' cargada en memoria local.');});$('sample-play-'+k).onclick=()=>run(async()=>{await init();if(broadcastLock&&(!sampleCatalogIds[k]||!broadcastLock.ids.has(sampleCatalogIds[k])))throw Error('Muestra sin autorización para esta emisión.');if(!sampleBuffers[k]||!instruments.sample(sampleBuffers[k]))throw Error('Muestra no disponible o demasiados sonidos.');});}
 function mimeChoice(){return ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported?.(x))||'';}
 function releaseURL(kind){if(kind==='voice'){if(voiceURL)URL.revokeObjectURL(voiceURL);voiceURL=null;voiceRecorded=null;const v=$('voice-preview');v.pause();v.removeAttribute('src');v.load();$('voice-download').disabled=true;$('voice-to-pad').disabled=true;refreshCloudSaves();}else{if(recordURL)URL.revokeObjectURL(recordURL);recordURL=null;recorded=null;$('record-download').disabled=true;}}
 function recordControls(){const busy=!!recorder,supported=typeof MediaRecorder!=='undefined';$('record-start').disabled=!supported||busy||!!micStream||micPending;$('record-stop').disabled=!busy||recordKind!=='master';$('voice-record').disabled=!supported||busy||!micStream;$('voice-stop').disabled=!busy||recordKind!=='voice';$('mic').disabled=callActive||busy&&recordKind==='master'||micPending;$('mute').disabled=callActive||!micStream||recordKind==='voice';if(!supported){$('record-status').textContent='Este navegador no admite grabación local.';$('voice-record-status').textContent='Grabación de voz no compatible.';}}
 async function startRecord(kind){if(broadcastLock)throw Error('Grabación disponible fuera de emisión.');if(recorder)throw Error('Ya hay una grabación activa.');if(typeof MediaRecorder==='undefined')throw Error('El navegador no admite grabación local.');if(kind==='master'&&(micStream||micPending))throw Error('Desactiva micrófono para grabar solo la mezcla.');if(kind==='voice'&&!micStream)throw Error('Activa explícitamente el micrófono antes de grabar tu voz.');await init();if(!authorized||recorder||broadcastLock)return;
  releaseURL(kind);let stream;if(kind==='master'){if(micStream||micPending)throw Error('Micrófono activo.');recordDest=ctx.createMediaStreamDestination();analyser.connect(recordDest);stream=recordDest.stream;}else{talking=false;$('mute').textContent='Hablar';levels();stream=micStream;}
  const chunks=[];let bytes=0;const mime=mimeChoice();let r;try{r=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);}catch(e){if(recordDest){try{analyser.disconnect(recordDest);}catch{}recordDest.stream.getTracks().forEach(t=>t.stop());recordDest=null;}throw Error('Formato de grabación no compatible.');}recorder=r;recordKind=kind;recordStarted=performance.now();const status=kind==='master'?$('record-status'):$('voice-record-status');status.textContent='Grabando localmente…';
  r.ondataavailable=e=>{if(recorder!==r||!authorized)return;if(e.data.size){bytes+=e.data.size;if(bytes<=64*1024*1024)chunks.push(e.data);else{status.textContent='Límite de memoria; grabación descartada.';discardRecording();}}};
  r.onerror=()=>{if(recorder===r){status.textContent='Falló la grabación; no se conservó.';discardRecording();}};
  r.onstop=()=>{if(recorder!==r)return;clearTimeout(recordTimer);recorder=null;recordKind='';if(recordDest){try{analyser.disconnect(recordDest);}catch{}recordDest.stream.getTracks().forEach(t=>t.stop());recordDest=null;}if(kind==='voice')stopMic();if(authorized&&chunks.length){const data=new Blob(chunks,{type:r.mimeType||'audio/webm'});if(kind==='voice'){voiceRecorded=data;voiceURL=URL.createObjectURL(data);$('voice-preview').src=voiceURL;$('voice-download').disabled=false;$('voice-to-pad').disabled=false;refreshCloudSaves();}else{recorded=data;recordURL=URL.createObjectURL(data);$('record-download').disabled=false;}status.textContent='Grabación local disponible; descarga explícita, no subida.';}else status.textContent='Sin grabación guardada.';recordControls();};
  try{r.start(1000);}catch(e){discardRecording();throw Error('No se pudo iniciar la grabación.');}recordTimer=setTimeout(()=>{if(recorder===r)stopRecording();},kind==='voice'?60000:600000);recordControls();}
 function stopRecording(){if(recorder&&recorder.state!=='inactive'){try{recorder.stop();}catch{discardRecording();}}}
 function discardRecording(all=false){clearTimeout(recordTimer);const r=recorder,kind=recordKind;recorder=null;recordKind='';if(r&&r.state!=='inactive'){r.ondataavailable=null;r.onstop=null;r.onerror=null;try{r.stop();}catch{}}if(recordDest){try{analyser?.disconnect(recordDest);}catch{}recordDest.stream.getTracks().forEach(t=>t.stop());recordDest=null;}if(all){releaseURL('master');releaseURL('voice');}else if(kind)releaseURL(kind);if(authorized){if(kind)$(kind==='voice'?'voice-record-status':'record-status').textContent='Grabación cancelada; no se conservó.';recordControls();}}
 function download(kind){const data=kind==='voice'?voiceRecorded:recorded,url=kind==='voice'?voiceURL:recordURL;if(!authorized||!data||!url)return;const link=document.createElement('a');link.href=url;link.download='CB-'+kind+'-local-'+Date.now()+'.'+(data.type.includes('mp4')?'m4a':data.type.includes('ogg')?'ogg':'webm');root.append(link);link.click();link.remove();}
 $('record-start').onclick=()=>run(()=>startRecord('master'));$('record-stop').onclick=()=>stopRecording();$('record-download').onclick=()=>download('master');
 $('voice-record').onclick=()=>run(()=>startRecord('voice'));$('voice-stop').onclick=()=>stopRecording();$('voice-download').onclick=()=>download('voice');$('voice-to-pad').onclick=()=>run(async()=>{if(!voiceRecorded||broadcastLock)throw Error('Saludo local disponible fuera de emisión.');await init();const epoch=++sampleEpoch.a;sampleBuffers.a=null;sampleCatalogIds.a=null;sampleLabels.a='';refreshCloudSaves();$('sample-play-a').disabled=true;const b=await pro.decodeBlob(ctx,voiceRecorded,{maxBytes:2*1024*1024,maxSeconds:10});if(!authorized||epoch!==sampleEpoch.a)return;sampleBuffers.a=b;sampleLabels.a='Saludo propio';$('sample-play-a').disabled=false;refreshCloudSaves();say('Saludo de hasta 10s preparado como muestra A privada.');});recordControls();
 function permittedDevice(id){return typeof id==='string'&&id!==''&&id!=='default'&&id!=='communications';}
 function alreadyChosen(id,kind){return kind==='cue'||kind==='split' ? id===programId : id===cueId;}
 async function route(kind,id){
    if(!authorized||outputBusy||!permittedDevice(id)||alreadyChosen(id,kind))throw Error('Selecciona dos salidas físicas distintas, no la salida por defecto.');
    if(kind==='cue'&&!programId)throw Error('Elige una salida principal primero.');
    outputBusy=true;const epoch=deviceEpoch;renderOutputs();
    try{
      await init();
      if(!authorized||epoch!==deviceEpoch||document.hidden)throw Error('Selección de salida cancelada.');
      if(!pOutput||!cOutput)throw Error('Este navegador no permite separar las dos mezclas.');
      if(kind==='program'){
        clearCue();const previous=programId,hadProgram=Boolean(previous);pAudio.pause();
        try{
          await pAudio.setSinkId(id);if(!authorized)return;if(epoch!==deviceEpoch)throw Error('Los dispositivos cambiaron durante la selección.');
          if(!hadProgram){analyser.connect(pOutput);try{analyser.disconnect(ctx.destination);}catch{}}
          await pAudio.play();
          if(!authorized){pAudio.pause();return;}
          if(epoch!==deviceEpoch)throw Error('Los dispositivos cambiaron durante la selección.');
          programLost=false;programId=id;clearCue();outputStatus('Salida principal elegida. Selecciona audífonos distintos para preescuchar.');
        }catch(e){
          if(!authorized)return;
          // Never route cue to the default output on device failure.
          pAudio.pause();clearCue();
          try{analyser.disconnect(pOutput);}catch{}
          try{analyser.disconnect(ctx.destination);}catch{}
          programLost=true;programId='';throw Error('Salida principal no disponible; monitor local silenciado. La mezcla al aire no se modificó.');
        }
      }else{
        clearCue();
        await cAudio.setSinkId(id);
        if(!authorized)return;
        await cAudio.play();if(!authorized){cAudio.pause();return;}
        if(epoch!==deviceEpoch||document.hidden){cAudio.pause();throw Error('Los dispositivos cambiaron durante la selección.');}
        if(kind==='split'){
          if(!splitMerger||!splitGain){cAudio.pause();throw Error('Este navegador no permite separar A/B en estéreo.');}
          if(!programId){try{if(!programLost)analyser.disconnect(ctx.destination);splitMuteProgram=true;}catch{cAudio.pause();throw Error('No se pudo aislar el monitor principal.');}}
          splitActive=true;cueId=id;outputStatus('Audífonos separados: '+splitLabels()+'. Prueba físicamente cada oído.');
        }else{cueId=id;outputStatus('Dos salidas activas. Preescucha no se envía a la salida principal.');}
      }
    }finally{outputBusy=false;levels();renderOutputs();}
 }
 async function choose(kind){
   const md=navigator.mediaDevices;
   if(!window.isSecureContext||typeof pAudio.setSinkId!=='function'||!md?.enumerateDevices)throw Error('Este navegador usa solo la salida del sistema.');
   if(kind==='cue'&&!programId)throw Error('Primero elige la salida principal.');
   if(typeof md.selectAudioOutput==='function'){
      let selected;try{selected=await md.selectAudioOutput();}catch{throw Error('Selección de salida cancelada o bloqueada por el navegador.');}
      await route(kind,selected.deviceId);
      return;
   }
   // No microphone permission is ever requested to discover sinks.
   const devices=(await md.enumerateDevices()).filter(x=>x.kind==='audiooutput'&&permittedDevice(x.deviceId));
   if(!devices.length)throw Error('No hay salidas adicionales autorizadas. Usa la salida del sistema.');
   const panel=$('output-status')?.parentElement;
   if(!panel)throw Error('Elige la salida desde el sistema.');
   panel.querySelector('[data-cb-output-picker]')?.remove();
   const box=document.createElement('label'),menu=document.createElement('select');
   box.dataset.cbOutputPicker='1';box.textContent=kind==='split'?'Elige tus audífonos estéreo: ':kind==='cue'?'Elige salida de preescucha: ':'Elige salida principal: ';
   const opt=document.createElement('option');opt.value='';opt.textContent='Selecciona una salida';menu.append(opt);
   devices.forEach((x,i)=>{const o=document.createElement('option');o.value=x.deviceId;o.textContent=x.label||'Salida disponible '+(i+1);o.disabled=alreadyChosen(x.deviceId,kind);menu.append(o);});
   menu.onchange=()=>run(async()=>{if(menu.value){await route(kind,menu.value);box.remove();}});
   box.append(menu);panel.append(box);menu.focus();
 }
 for(const [id,k] of [['program-output','program'],['cue-output','cue'],['split-output','split']]){const b=$(id);if(b)b.onclick=()=>run(async()=>{try{await choose(k);}catch(e){outputStatus(e?.name==='NotAllowedError'?'Permiso de selección de salida no concedido.':e.message||'No se pudo asignar la salida.');}});}
 async function routeSystemSplit(){if(!authorized||outputBusy||programId)throw Error('Usa una salida de audífonos diferente si ya elegiste la principal.');outputBusy=true;const epoch=deviceEpoch;renderOutputs();try{await init();if(!authorized||epoch!==deviceEpoch||document.hidden||!splitMerger||!splitGain||!cOutput)throw Error('Modo estéreo no disponible.');clearCue();if(typeof cAudio.setSinkId==='function')await cAudio.setSinkId('');if(!authorized||epoch!==deviceEpoch||document.hidden)throw Error('Selección cancelada.');await cAudio.play();if(!authorized||epoch!==deviceEpoch||document.hidden){cAudio.pause();throw Error('Selección cancelada.');}try{if(!programLost)analyser.disconnect(ctx.destination);splitMuteProgram=true;}catch{cAudio.pause();throw Error('No se pudo aislar la mezcla principal.');}cueId='system-default';splitActive=true;outputStatus('Salida del sistema: elige tus audífonos estéreo en Windows. '+splitLabels()+'; monitor principal silenciado.');}finally{outputBusy=false;levels();renderOutputs();}}
 $('split-system').onclick=()=>run(async()=>{try{await routeSystemSplit();}catch(e){outputStatus(e?.message||'No se pudo activar el modo estéreo.');}});
 $('split-stop').onclick=()=>run(()=>{clearCue();outputStatus(programLost?'Modo separado terminado. Monitor principal silenciado hasta restauración explícita.':'Modo separado terminado. Monitor principal restaurado; selecciona CUE si necesitas preescuchar.');});
 const restore=$('program-restore');if(restore)restore.onclick=()=>run(async()=>{if(!authorized||!programLost||splitActive||outputBusy||document.hidden)return;await init();if(!authorized||document.hidden||splitActive)return;try{analyser.disconnect(ctx.destination);}catch{};analyser.connect(ctx.destination);programLost=false;levels();renderOutputs();outputStatus('Monitor principal restaurado en salida del sistema.');});
 function deviceChange(){
    if(!authorized)return;
    deviceEpoch++;const hadPhysical=Boolean(programId||splitActive||cueId);if(hadPhysical){programLost=true;clearCue();pAudio.pause();try{analyser?.disconnect(pOutput);}catch{};try{analyser?.disconnect(ctx.destination);}catch{};programId='';renderOutputs();}
    outputStatus('Cambió un dispositivo: monitores locales silenciados. Selecciona nuevamente la salida o restaura la del sistema. La mezcla y emisión siguen independientes.');
 }
 navigator.mediaDevices?.addEventListener?.('devicechange',deviceChange);
 renderOutputs();
 if(!window.isSecureContext||typeof pAudio.setSinkId!=='function')outputStatus('Salida del sistema: este navegador no permite separar la preescucha.');
function valid(t){try{return typeof t.name==='string'&&t.name.length>0&&t.name.length<=120&&typeof t.url==='string'&&t.url.length<=2000&&cleanURL(t.url)}catch{return false}}
function render(){const list=$('queue');list.replaceChildren();const search=$('queue-search').value.toLowerCase().trim();let shown=0;queue.forEach((t,i)=>{if(search&&!t.name.toLowerCase().includes(search))return;shown++;const li=document.createElement('li'),s=document.createElement('span');s.textContent=t.name;li.append(s);for(const [label,action] of [['A',()=>run(async()=>{cursor=-1;setTrack('A',t)})],['B',()=>run(async()=>{setTrack('B',t)})],['↑',()=>{if(i>0){cursor=-1;[queue[i-1],queue[i]]=[queue[i],queue[i-1]];render()}}],['Quitar',()=>{cursor=-1;queue.splice(i,1);render()}]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',label==='A'||label==='B'?'Cargar '+t.name+' en '+label:label==='↑'?'Subir '+t.name:'Quitar '+t.name);b.onclick=action;li.append(b)}list.append(li)});$('queue-count').textContent=shown+' / '+queue.length+' pistas';}
$('queue-search').oninput=render;
function add(t){if(!authorized||!valid(t)||queue.length>=200)throw Error('URL HTTPS válida y máximo 200 pistas');queue.push(t);render();}
$('trackform').onsubmit=e=>{e.preventDefault();run(()=>{add({name:$('trackname').value.trim(),url:$('trackurl').value.trim()});e.target.reset()})};$('demo').onclick=()=>run(()=>add({name:'Canción de inicio',url:new URL(demoUrl,location.href).href}));
async function next(){if(!authorized||cursor<0||!queue.length)return;cursor%=queue.length;decks.A.a.loop=false;setTrack('A',queue[cursor]);cursor++;await decks.A.a.play();}
$('queueplay').onclick=()=>run(async()=>{await init();if(broadcastLock)throw Error('Listas privadas de ensayo no habilitadas al aire.');if(!queue.length)throw Error('Lista vacía');cursor=0;$('cross').value=0;levels();await next()});$('queuestop').onclick=()=>{cursor=-1;decks.A.a.pause()};decks.A.a.addEventListener('ended',()=>run(next));
async function refresh(){const {data,error}=await db.from('cb_radio_playlists').select('id,name').eq('owner_id',userId).order('name');if(!authorized)return;if(error)throw error;$('saved').replaceChildren();for(const t of data){const o=document.createElement('option');o.value=t.id;o.textContent=t.name;$('saved').append(o)}}
$('refresh').onclick=()=>run(refresh);$('save').onclick=()=>run(async()=>{const name=$('listname').value.trim();if(!name||!queue.length)throw Error('Indica nombre y canciones');if(new TextEncoder().encode(JSON.stringify(queue)).length>200000)throw Error('La lista es demasiado grande. Reduce el número o el tamaño de los enlaces.');const {error}=await db.from('cb_radio_playlists').insert({owner_id:userId,name,tracks:queue});if(error)throw error;await refresh();say('Lista guardada en la nube.');});$('load').onclick=()=>run(async()=>{const {data,error}=await db.from('cb_radio_playlists').select('name,tracks').eq('id',$('saved').value).eq('owner_id',userId).single();if(error)throw error;if(!authorized)return;cursor=-1;queue=(Array.isArray(data.tracks)?data.tracks:[]).filter(valid);$('listname').value=data.name;render();say('Lista recuperada.');});$('delete').onclick=()=>run(async()=>{if(! $('saved').value||!confirm('¿Eliminar esta lista guardada?'))return;const {error}=await db.from('cb_radio_playlists').delete().eq('id',$('saved').value).eq('owner_id',userId);if(error)throw error;await refresh();});


function pausePage(event){deviceEpoch++;greetingEpoch++;detachCallAudio();stopGadgetSpeech();stopGreeting();discardRecording(!authorized||event?.type==='pagehide');stopMic();instruments?.stop();for(const d of Object.values(decks)){finishDrag(d,false);d.a.pause();d.scratch?.stop();}clearCue();}
window.addEventListener('pagehide',pausePage);
const visibility=()=>{if(document.hidden){pausePage();say('Ensayo pausado y micrófono cerrado al cambiar de aplicación.');}};document.addEventListener('visibilitychange',visibility);
void refresh().catch(()=>say('No se pudieron cargar tus listas. Usa Consultar listas para volver a intentar.'));
function renderCloudChoices(d){const sel=d.q('.cloud-select'),search=d.q('.cloud-search'),load=d.q('.cloud-load'),previous=sel.value;sel.replaceChildren();const q=String(search.value||'').trim().toLowerCase(),placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=cloudLoader?'Selecciona una pista autorizada':'Biblioteca aún no disponible';sel.append(placeholder);for(const t of cloudChoices){const label=t.title+(t.artist?' · '+t.artist:'')+(t.localOnly?' · SOLO ENSAYO':'');if(q&&!label.toLowerCase().includes(q))continue;const o=document.createElement('option');o.value=t.id;o.textContent=label;sel.append(o);}if([...sel.options].some(o=>o.value===previous))sel.value=previous;search.disabled=sel.disabled=!cloudLoader;load.disabled=!cloudLoader||!sel.value;}
function renderSampleChoices(){for(const k of ['a','b']){const sel=$('sample-cloud-'+k),btn=$('sample-cloud-load-'+k);if(!sel||!btn)continue;const prior=sel.value;sel.replaceChildren();const base=document.createElement('option');base.value='';base.textContent='Selecciona saludo o efecto aprobado';sel.append(base);for(const t of cloudChoices){if(t.localOnly||!/^\[(SALUDO|EFECTO)\]\s*/i.test(t.title))continue;const o=document.createElement('option');o.value=t.id;o.textContent=t.title+(t.artist?' · '+t.artist:'');sel.append(o);}if([...sel.options].some(o=>o.value===prior))sel.value=prior;sel.disabled=!cloudLoader;btn.disabled=!cloudLoader||!sel.value;}}
function setCloudCatalog(tracks,loader){if(!authorized)return;cloudChoices=Array.isArray(tracks)?tracks.filter(t=>typeof t?.id==='string'&&typeof t.title==='string').slice(0,60):[];cloudLoader=typeof loader==='function'?loader:null;for(const d of Object.values(decks))renderCloudChoices(d);renderSampleChoices();renderGreetingChoices();}
function stopGadgetPreview(){++gadgetPreviewEpoch;const done=gadgetPreviewDone;gadgetPreviewDone=null;gadgetPreviewAudio.onended=null;gadgetPreviewAudio.onerror=null;gadgetPreviewAudio.pause();gadgetPreviewAudio.removeAttribute('src');gadgetPreviewAudio.load();if(gadgetPreviewUrl)URL.revokeObjectURL(gadgetPreviewUrl);gadgetPreviewUrl=null;levels();done?.('cancelled');}
async function previewGadget(blob,{sourceKind,onPlaying=()=>{},volume=.55}={}){const cap=sourceKind==='listener'?1920044:sourceKind==='gadget'?640044:0;if(!cap||!authorized||document.hidden||!cueId||!(blob instanceof Blob)||blob.type!=='audio/wav'||blob.size<44||blob.size>cap)throw Error('Selecciona primero audífonos privados y un saludo válido.');const output=cueId,epoch=deviceEpoch;if(output==='system-default'&&!splitMuteProgram)throw Error('La preescucha del sistema no está aislada.');if(output!=='system-default'&&(!programId&&!splitMuteProgram||typeof gadgetPreviewAudio.setSinkId!=='function'))throw Error('No hay salida auricular aislada.');stopGadgetPreview();const gen=++gadgetPreviewEpoch;try{if(typeof gadgetPreviewAudio.setSinkId==='function')await gadgetPreviewAudio.setSinkId(output==='system-default'?'':output);if(!authorized||document.hidden||epoch!==deviceEpoch||gen!==gadgetPreviewEpoch||cueId!==output)throw Error('Selección auricular cancelada.');gadgetPreviewUrl=URL.createObjectURL(blob);levels();gadgetPreviewAudio.volume=Math.max(0,Math.min(.8,Number.isFinite(volume)?volume:.55));gadgetPreviewAudio.src=gadgetPreviewUrl;const result=new Promise(resolve=>{gadgetPreviewDone=resolve;gadgetPreviewAudio.onended=()=>{if(gen===gadgetPreviewEpoch){gadgetPreviewDone=null;stopGadgetPreview();resolve('ended');}};gadgetPreviewAudio.onerror=()=>{if(gen===gadgetPreviewEpoch)stopGadgetPreview();};});await gadgetPreviewAudio.play();if(!authorized||gen!==gadgetPreviewEpoch||epoch!==deviceEpoch||document.hidden){if(gen===gadgetPreviewEpoch)stopGadgetPreview();return 'cancelled';}onPlaying();return await result;}catch(e){if(gen===gadgetPreviewEpoch)stopGadgetPreview();throw e;}}
function isBroadcastSourceAllowed(id){return !!(authorized&&broadcastLock&&broadcastLock.ids.has(id));}
function stopGadgetSpeech(){++gadgetSpeechEpoch;const done=gadgetSpeechDone;gadgetSpeechDone=null;const old=gadgetSpeech;gadgetSpeech=null;if(old){old.onended=null;try{old.stop();old.disconnect();}catch{}}try{gadgetSpeechGain?.disconnect();}catch{}gadgetSpeechGain=null;done?.('cancelled');}
async function playGadgetSpeech({blob,sourceId,sourceKind,claim,onPlaying=()=>{},volume=.7}){const cap=sourceKind==='listener'?1920044:sourceKind==='gadget'?640044:0,maxSeconds=sourceKind==='listener'?60:20;if(!cap||!authorized||!broadcastLock||document.hidden||!claim||claim.sourceId!==sourceId||!claim.valid?.()||!(blob instanceof Blob)||blob.type!=='audio/wav'||blob.size<44||blob.size>cap)throw Error('Saludo sin autorización temporal.');stopGadgetSpeech();const gen=++gadgetSpeechEpoch;await init();const b=await pro.decodeBlob(ctx,blob,{maxBytes:cap,maxSeconds});if(!authorized||gen!==gadgetSpeechEpoch||document.hidden||!broadcastLock||!claim.valid())return 'cancelled';stopGreeting();const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=b;gain.gain.value=Math.max(0,Math.min(.8,Number.isFinite(volume)?volume:.7));source.connect(gain).connect(master);gadgetSpeech=source;gadgetSpeechGain=gain;const result=new Promise(resolve=>{gadgetSpeechDone=resolve;source.onended=()=>{if(gadgetSpeech===source){gadgetSpeechDone=null;stopGadgetSpeech();resolve('played');}};});try{claim.arm();source.start();onPlaying();}catch(e){stopGadgetSpeech();throw e;}return await result;}
function getCallMic(){if(!authorized||!micStream)return null;const ts=micStream.getAudioTracks().filter(t=>t.readyState==='live');if(ts.length!==1)return null;return new MediaStream([ts[0].clone()]);}
function detachCallAudio(){++callEpoch;callActive=false;for(const n of [callRemoteNode,callRemoteGain,callMicNode,callMicGain])try{n?.disconnect();}catch{}callRemoteNode=callRemoteGain=callMicNode=callMicGain=null;levels();if(authorized)recordControls();}
async function attachCallAudio({remoteStream,djStream,permit}){if(!authorized||!broadcastLock||!broadcastLock.microphone||document.hidden||callActive||!permit?.valid?.()||remoteStream?.getAudioTracks().length!==1||djStream?.getAudioTracks().length!==1||remoteStream.getVideoTracks().length||djStream.getVideoTracks().length)throw Error('Conversación no autorizada.');const mark=++callEpoch;await init();if(!authorized||mark!==callEpoch||document.hidden||!broadcastLock||!permit.valid())throw Error('Conversación cancelada.');try{callRemoteNode=ctx.createMediaStreamSource(remoteStream);callMicNode=ctx.createMediaStreamSource(djStream);callRemoteGain=ctx.createGain();callMicGain=ctx.createGain();callRemoteGain.gain.value=0;callMicGain.gain.value=0;permit.arm();callActive=true;callRemoteNode.connect(callRemoteGain).connect(master);callMicNode.connect(callMicGain).connect(master);levels();recordControls();}catch(e){detachCallAudio();throw e;}}
function renderGreetingChoices(){const sel=$('greeting-cloud'),btn=$('greeting-cloud-load');if(!sel||!btn)return;const prior=sel.value;sel.replaceChildren();const base=document.createElement('option');base.value='';base.textContent='Selecciona saludo aprobado';sel.append(base);for(const t of cloudChoices){if(t.localOnly||!/^\[SALUDO\]/i.test(t.title))continue;const o=document.createElement('option');o.value=t.id;o.textContent=t.title+(t.artist?' · '+t.artist:'');sel.append(o);}if([...sel.options].some(o=>o.value===prior))sel.value=prior;sel.disabled=!cloudLoader;btn.disabled=!cloudLoader||!sel.value;}
function stopGreeting(){const current=greetingNode;greetingNode=null;if(current){current.onended=null;try{current.stop();current.disconnect();}catch{}}try{greetingGain?.disconnect();}catch{}greetingGain=null;if($('greeting-play'))$('greeting-play').disabled=!greetingBuffer;if($('greeting-stop'))$('greeting-stop').disabled=true;}
async function playGreeting(){if(!authorized||document.hidden||gadgetSpeech||!greetingBuffer)throw Error('Carga primero un saludo aprobado.');if(broadcastLock&&(!greetingCatalogId||!broadcastLock.ids.has(greetingCatalogId)))throw Error('Saludo sin autorización para esta emisión.');const epoch=greetingEpoch;await init();if(!authorized||epoch!==greetingEpoch||document.hidden||gadgetSpeech)return;if(broadcastLock&&!broadcastLock.ids.has(greetingCatalogId))throw Error('Saludo sin autorización para esta emisión.');stopGreeting();greetingNode=ctx.createBufferSource();greetingGain=ctx.createGain();greetingNode.buffer=greetingBuffer;greetingGain.gain.value=num($('greeting-level'),0,100,60)/100;const source=greetingNode;source.connect(greetingGain).connect(master);source.onended=()=>{if(greetingNode===source)stopGreeting();};source.start();$('greeting-play').disabled=true;$('greeting-stop').disabled=false;say('Saludo completo: '+greetingLabel);}
if($('greeting-cloud'))$('greeting-cloud').onchange=()=>{$('greeting-cloud-load').disabled=!cloudLoader||!$('greeting-cloud').value;};
if($('greeting-cloud-load'))$('greeting-cloud-load').onclick=()=>run(async()=>{if(!cloudLoader||!$('greeting-cloud').value)throw Error('Banco no disponible.');await cloudLoader('greeting',$('greeting-cloud').value);});
if($('greeting-play'))$('greeting-play').onclick=()=>run(playGreeting);if($('greeting-stop'))$('greeting-stop').onclick=()=>stopGreeting();if($('greeting-level'))$('greeting-level').oninput=()=>{if(greetingGain)param(greetingGain.gain,num($('greeting-level'),0,100,60)/100);};
function refreshCloudSaves(){const enabled=!!cloudUpload&&!broadcastLock&&!!window.CBDjWav;for(const [id,ok] of [['voice-cloud-save',!!voiceRecorded],['sample-cloud-save-a',!!sampleBuffers.a&&!sampleCatalogIds.a],['sample-cloud-save-b',!!sampleBuffers.b&&!sampleCatalogIds.b],['fx-original-save',!!(window.OfflineAudioContext||window.webkitOfflineAudioContext)]]){const b=$(id);if(b)b.disabled=!enabled||!ok;}}
function setCloudUpload(fn){cloudUpload=typeof fn==='function'?fn:null;refreshCloudSaves();}
async function loadCloudSample(k,{name,blob,catalogId,signal}){if(signal?.aborted||!authorized||!['a','b','greeting'].includes(k)||typeof catalogId!=='string'||!/^\[(SALUDO|EFECTO)\]/i.test(name||'')||!(blob instanceof Blob))throw Error('Muestra no disponible.');if(broadcastLock&&!broadcastLock.ids.has(catalogId))throw Error('Muestra sin autorización para esta emisión.');if(k==='greeting'){if(!/^\[SALUDO\]/i.test(name))throw Error('Selecciona un saludo aprobado.');const epoch=++greetingEpoch;await init();const b=await pro.decodeBlob(ctx,blob,{maxBytes:32*1024*1024,maxSeconds:60});if(!authorized||epoch!==greetingEpoch||signal?.aborted)return;if(broadcastLock&&!broadcastLock.ids.has(catalogId))throw Error('Saludo sin autorización para esta emisión.');stopGreeting();greetingBuffer=b;greetingCatalogId=catalogId;greetingLabel=String(name).slice(0,120);$('greeting-play').disabled=false;say('Saludo completo listo: '+greetingLabel);return;}const epoch=++sampleEpoch[k];await init();const b=await pro.decodeBlob(ctx,blob,{maxBytes:32*1024*1024,maxSeconds:10});if(!authorized||epoch!==sampleEpoch[k]||signal?.aborted)return;if(broadcastLock&&!broadcastLock.ids.has(catalogId))throw Error('Muestra sin autorización para esta emisión.');sampleBuffers[k]=b;sampleCatalogIds[k]=catalogId;sampleLabels[k]=String(name).slice(0,120);$('sample-play-'+k).disabled=false;refreshCloudSaves();say('Pad '+k.toUpperCase()+' asignado a '+sampleLabels[k]+'.');}
function stageWav(kind,label,buffer,maxSeconds){if(!authorized||broadcastLock||!cloudUpload||!window.CBDjWav)throw Error('Guardado privado no disponible durante emisión.');const blob=window.CBDjWav.encodeWav(buffer,maxSeconds);const file=new File([blob],kind.toLowerCase()+'-'+Date.now()+'.wav',{type:'audio/wav'});cloudUpload({file,title:('['+kind+'] '+String(label||'Propio')).slice(0,120),provenance:kind==='SALUDO'?'Grabación local de saludo propio; verificar titularidad.':'Efecto preparado localmente; verificar titularidad.'});say('WAV preparado. Completa los datos y evidencia de licencia en Agregar canción a la nube.');}
for(const k of ['a','b']){const sel=$('sample-cloud-'+k),load=$('sample-cloud-load-'+k),save=$('sample-cloud-save-'+k);if(sel&&load){sel.onchange=()=>{load.disabled=!cloudLoader||!sel.value;};load.onclick=()=>run(async()=>{if(!cloudLoader||!sel.value)throw Error('Banco no disponible.');await cloudLoader('sample-'+k,sel.value);});}if(save)save.onclick=()=>run(()=>{if(!sampleBuffers[k]||sampleCatalogIds[k])throw Error('La muestra ya está en nube o no existe.');stageWav('EFECTO',sampleLabels[k]||'Propio',sampleBuffers[k],10);});}
if($('voice-cloud-save'))$('voice-cloud-save').onclick=()=>run(async()=>{if(!voiceRecorded)throw Error('Graba primero tu saludo propio.');const original=voiceRecorded;await init();const b=await pro.decodeBlob(ctx,original,{maxBytes:64*1024*1024,maxSeconds:61});if(!authorized||voiceRecorded!==original)return;stageWav('SALUDO','Voz propia',b,60);});
if($('fx-original-save'))$('fx-original-save').onclick=()=>run(async()=>{if(broadcastLock)throw Error('Guarda efectos fuera de emisión.');const kind=$('fx-original').value,names={kick:'Bombo',snare:'Caja',hat:'Hi-hat',tom:'Tom'};if(!Object.hasOwn(names,kind))throw Error('Efecto no válido.');const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error('Render local no disponible.');const offline=new Offline(1,48000,48000),bank=pro.instrumentBank(offline,offline.destination);bank.pad(kind);const b=await offline.startRendering();if(authorized)stageWav('EFECTO',names[kind]+' original',b,10);});refreshCloudSaves();
function broadcastManifest(grant){if(!authorized||!grant||!Array.isArray(grant.sourceIds)||micPending||recorder)throw Error('Cierra grabaciones y permisos pendientes.');const allowed=new Set(grant.sourceIds),loaded=[];for(const d of Object.values(decks)){if(!d.track)continue;const id=d.track[catalogMarker];if(!id||!allowed.has(id))throw Error('Retira del disco toda pista sin permiso de emisión (solo biblioteca autorizada).');if(!loaded.includes(id))loaded.push(id);}if(micStream&&!grant.microphone)throw Error('Micrófono sin permiso de emisión.');const microphone=!!micStream&&grant.microphone===true;for(const id of [...Object.values(sampleCatalogIds),greetingCatalogId])if(id&&allowed.has(id)&&!loaded.includes(id))loaded.push(id);if(!loaded.length&&!microphone)throw Error('Carga música aprobada o activa micrófono autorizado antes de conectar.');return {sourceIds:[...allowed].slice(0,200),microphone};}
function closeBroadcast(){++broadcastEpoch;const old=broadcastTap;broadcastTap=null;old?.close();broadcastLock=null;detachCallAudio();stopGadgetSpeech();stopGreeting();instruments?.stop();refreshCloudSaves();if(micStream)stopMic();}
async function prepareBroadcast({grant,manifest,onChunk,onError}){if(!authorized||broadcastTap)throw Error('Emisión no disponible');const m=broadcastManifest(grant);if(JSON.stringify(m)!==JSON.stringify(manifest))throw Error('Cambió selección');broadcastLock={ids:new Set(m.sourceIds),microphone:m.microphone};refreshCloudSaves();cursor=-1;instruments?.stop();stopGreeting();const gen=++broadcastEpoch;await init();if(!authorized||gen!==broadcastEpoch||ctx.sampleRate!==48000||!ctx.audioWorklet||typeof AudioWorkletNode!=='function')throw Error('Este navegador no admite emisión PCM 48 kHz.');if(!workletLoaded){workletLoaded=ctx.audioWorklet.addModule('/dj-live-worklet.js').catch(e=>{workletLoaded=null;throw e;});}await workletLoaded;if(!authorized||gen!==broadcastEpoch)throw Error('Acceso revocado');const node=new AudioWorkletNode(ctx,'cb-master-pcm',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'});const sink=ctx.createGain();sink.gain.value=0;let closed=false;node.port.onmessage=e=>{if(closed||!authorized||gen!==broadcastEpoch)return;if(e.data?.error)onError();else if(e.data?.pcm instanceof ArrayBuffer)onChunk(e.data.pcm);};node.onprocessorerror=()=>{if(!closed)onError();};analyser.connect(node).connect(sink).connect(ctx.destination);broadcastTap=Object.freeze({start(){if(!closed)node.port.postMessage('start');},ack(){if(!closed)node.port.postMessage('ack');},close(){if(closed)return;closed=true;node.port.postMessage('stop');node.port.onmessage=null;node.onprocessorerror=null;try{analyser.disconnect(node);node.disconnect();sink.disconnect();node.port.close();}catch{}if(broadcastTap===this)broadcastTap=null;}});return broadcastTap;}
return Object.freeze({getCallMic,attachCallAudio,detachCallAudio,previewGadget,stopGadgetPreview,isBroadcastSourceAllowed,playGadgetSpeech,stopGadgetSpeech,setCloudCatalog,setCloudUpload,loadCloudSample,broadcastManifest,prepareBroadcast,closeBroadcast,loadCloudBlob(key,{name,blob,catalogId}){
 if(!authorized||!Object.hasOwn(decks,key)||!(blob instanceof Blob)||blob.size<1||blob.size>32*1024*1024||
    !/^audio\/(?:mpeg|mp4|ogg|wav|flac|aac)$/.test(blob.type)||typeof name!=='string'||!name.trim())
  throw Error('No se pudo cargar la pista privada.');
 if(key==='A')cursor=-1;
 const url=URL.createObjectURL(blob);
 try{setTrack(key,{name:name.trim().slice(0,120),url,local:true,blobData:blob,[catalogMarker]:typeof catalogId==='string'?catalogId:null});}
 catch(error){URL.revokeObjectURL(url);throw error;}
},loadTrack(key,t){
 if(!authorized||!Object.hasOwn(decks,key)||!valid(t))throw Error('No se pudo cargar la pista solicitada.');
 if(key==='A')cursor=-1;
 setTrack(key,{name:t.name,url:t.url});
},destroy(){
 if(!authorized)return;
 authorized=false;window.CBStadiumSpectrum?.clearStudio(root);closeBroadcast();window.removeEventListener('pagehide',pausePage);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('cb-station-mode',stationStatus);
 navigator.mediaDevices?.removeEventListener?.('devicechange',deviceChange);
 cancelAnimationFrame(animation);pausePage();
 for (const d of Object.values(decks)){d.epoch++;d.buffer=null;d.peaks=null;d.a.removeAttribute('src');d.a.load();if(d.blob)URL.revokeObjectURL(d.blob);}
 for (const element of [pAudio,cAudio,gadgetPreviewAudio]){element.pause();element.srcObject=null;element.remove();}
 for (const stream of [pOutput?.stream,cOutput?.stream])stream?.getTracks().forEach(t=>t.stop());
 queue=[];instruments?.dispose();sampleBuffers={a:null,b:null};sampleCatalogIds={a:null,b:null};sampleLabels={a:'',b:''};cloudUpload=null;greetingEpoch++;stopGreeting();greetingBuffer=null;greetingCatalogId=null;greetingLabel='';sampleEpoch.a++;sampleEpoch.b++;if(ctx)void ctx.close().catch(()=>{});
}});
}
window.CBStudioDJ=Object.freeze({mount});
})();