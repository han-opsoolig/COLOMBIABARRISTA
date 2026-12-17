(()=>{'use strict';
function mount(root,{client:db,userId,demoUrl='./radio/intro.mp3'}){
 if(!root||!db||!userId)throw Error('No se pudo preparar el estudio.');
 const $=id=>root.querySelector('#'+id), say=t=>{if(authorized)$('message').textContent=t};
 const num=(el,lo,hi,f=0)=>{const n=Number(el?.value);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):f};
 const fmt=s=>Number.isFinite(s)?Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0'):'--:--';
 const activeContext=window.AudioContext||window.webkitAudioContext;
 let ctx,master,analyser,limiter,micStream,micNode,micGain,talking=false,authorized=true,queue=[],cursor=-1,animation=0,micPending=false;
 let pOutput,cOutput,cGain,programId='',cueId='',outputBusy=false,deviceEpoch=0;
 const pAudio=document.createElement('audio'), cAudio=document.createElement('audio');
 for(const a of [pAudio,cAudio]){a.hidden=true;a.setAttribute('playsinline','');root.append(a);}
 const decks={};
 const outputStatus=t=>{if(!authorized)return;const node=$('output-status');if(node)node.textContent=t;else say(t);};
 function stopBeat(d){d.monitor=false;d.q('.monitor').setAttribute('aria-pressed','false');d.q('.monitor').textContent='Preescuchar';}
 function clearCue(){
   for(const d of Object.values(decks))stopBeat(d);
   cueId='';cAudio.pause();levels();renderOutputs();
 }
 function renderOutputs(){
   const routing=window.isSecureContext && typeof pAudio.setSinkId==='function' && Boolean(navigator.mediaDevices?.enumerateDevices);
   for(const [id,disabled] of [['program-output',!routing],['cue-output',!routing||!programId],['cue-level',!cueId]]){
     const el=$(id);if(el)el.disabled=disabled||outputBusy;
   }
   for(const d of Object.values(decks))d.q('.monitor').disabled=!cueId||outputBusy||!d.track;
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
   q('.play').disabled=!d.track;
   q('.loop').setAttribute('aria-pressed',String(a.loop));
   q('.loop').textContent=a.loop?'Bucle activo':'Bucle inactivo';
   q('.cue-time').textContent='Marca CUE: '+fmt(d.cue);
   renderOutputs();
 }
 for(const key of ['A','B']){
   const el=$('deck'+key);
   el.innerHTML='<div class="cb-dj-deck-head"><h2>DISCO '+key+'</h2><meter class="deck-meter" min="0" max="1" value="0" aria-label="Nivel del disco '+key+'"></meter></div>'
    +'<div class="disc" aria-hidden="true"><span>⚽</span></div><p class="track">Sin canción</p>'
    +'<label>Archivo local (no se sube)<input class="file" type="file" accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg,.opus,.aac,.aif,.aiff,.webm"></label><audio hidden preload="metadata" crossorigin="anonymous"></audio>'
    +'<label>Posición <output class="track-clock">--:-- / --:--</output><input class="seek" type="range" min="0" max="1" step="0.1" value="0" disabled></label>'
    +'<div class="bar"><button type="button" class="play" disabled>Reproducir</button><button type="button" class="cue-set" disabled>Marcar CUE</button><button type="button" class="cue" disabled>Volver a CUE</button><button type="button" class="loop">Bucle inactivo</button><button type="button" class="monitor" aria-pressed="false" disabled>Preescuchar</button></div><output class="cue-time">Marca CUE: 0:00</output>'
    +'<div class="cb-dj-deck-options"><label>Ganancia de entrada<input class="gain" type="range" min="0" max="100" value="80"></label><label>Nivel del disco<input class="volume" type="range" min="0" max="100" value="100"></label>'
    +'<label>Graves<input class="low" type="range" min="-12" max="12" value="0"></label><label>Medios<input class="mid" type="range" min="-12" max="12" value="0"></label><label>Agudos<input class="high" type="range" min="-12" max="12" value="0"></label>'
    +'<label>Filtro pasaaltos<input class="highpass" type="range" min="0" max="100" value="0"></label><label>Eco<input class="echo" type="range" min="0" max="100" value="0"></label>'
    +'<label>Velocidad<input class="rate" type="range" min="0.8" max="1.2" step="0.01" value="1"></label></div>';
   const q=s=>el.querySelector(s),a=q('audio'),d=decks[key]={el,q,a,blob:null,track:null,cue:0,monitor:false,seeking:false};
   for(const event of ['play','pause','loadedmetadata','durationchange','timeupdate','ended'])a.addEventListener(event,()=>{if(authorized)deckUI(d);});
   a.addEventListener('error',()=>{if(d.track)say('No se pudo reproducir el disco '+key+'. El navegador exige un formato compatible y permiso CORS para audio de otra web.');});
   q('.file').onchange=()=>run(()=>{
      const f=q('.file').files[0];if(!f)return;
      q('.file').value='';
      if(f.size>250*1024*1024||f.size===0||!(f.type.startsWith('audio/')||/\.(mp3|wav|flac|m4a|ogg|opus|aac|aiff?|webm)$/i.test(f.name)))throw Error('Selecciona un archivo de audio de hasta 250 MB.');
      setTrack(key,{name:f.name.slice(0,120),url:URL.createObjectURL(f),local:true});
      if(key==='A')cursor=-1;
   });
   q('.play').onclick=()=>run(async()=>{if(!d.track)return;await init();if(a.paused)await a.play();else a.pause();});
   q('.seek').oninput=()=>{if(!authorized||!Number.isFinite(a.duration))return;d.seeking=true;a.currentTime=num(q('.seek'),0,a.duration);q('.track-clock').textContent=fmt(a.currentTime)+' / '+fmt(a.duration);};
   q('.seek').onchange=()=>{d.seeking=false;deckUI(d);};
   q('.cue-set').onclick=()=>{if(authorized&&Number.isFinite(a.duration)){d.cue=a.currentTime;deckUI(d);}};
   q('.cue').onclick=()=>{if(authorized&&Number.isFinite(a.duration)){a.pause();a.currentTime=Math.min(a.duration,d.cue);deckUI(d);}};
   q('.loop').onclick=()=>{if(authorized&&d.track){a.loop=!a.loop;if(a.loop&&key==='A')cursor=-1;deckUI(d);}};
   q('.monitor').onclick=()=>run(async()=>{
      if(!cueId||!d.track||outputBusy)throw Error('Configura dos salidas físicas distintas para preescuchar.');
      if(d.monitor){stopBeat(d);levels();return;}
      try{await cAudio.play();}catch{throw Error('No se pudo iniciar la salida de preescucha.');}
      if(!authorized||!cueId||outputBusy)return;
      d.monitor=true;q('.monitor').setAttribute('aria-pressed','true');q('.monitor').textContent='Quitar preescucha';levels();
   });
   q('.rate').oninput=()=>{if(authorized)a.playbackRate=num(q('.rate'),.8,1.2,1);};
   for(const s of ['gain','volume','low','mid','high','highpass','echo'])q('.'+s).oninput=levels;
   deckUI(d);
 }
 async function run(fn){try{if(!authorized)throw Error('Acceso DJ requerido');return await fn();}catch(e){say(e?.message||'No se completó esta acción.');}}
 function param(p,v,t=.025){p.setTargetAtTime(v,ctx.currentTime,t);}
 async function init(){
   if(!authorized)throw Error('Acceso DJ requerido');
   if(!activeContext)throw Error('El navegador no admite el mezclador Web Audio.');
   if(!ctx){
     ctx=new activeContext();
     master=ctx.createGain();analyser=ctx.createAnalyser();analyser.fftSize=256;
     limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-9;limiter.knee.value=18;limiter.ratio.value=9;
     master.connect(limiter).connect(analyser).connect(ctx.destination);
     if(typeof ctx.createMediaStreamDestination==='function'){
       pOutput=ctx.createMediaStreamDestination();cOutput=ctx.createMediaStreamDestination();cGain=ctx.createGain();
       cGain.gain.value=0;
       const cLimiter=ctx.createDynamicsCompressor();
       cLimiter.threshold.value=-12;cLimiter.ratio.value=10;
       cGain.connect(cLimiter).connect(cOutput);pAudio.srcObject=pOutput.stream;cAudio.srcObject=cOutput.stream;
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
       d.source.connect(d.trim).connect(d.low).connect(d.mid).connect(d.high).connect(d.filter);
       d.filter.connect(d.dry).connect(d.level);d.filter.connect(d.delay).connect(d.wet).connect(d.level);
       d.delay.connect(d.feedback).connect(d.delay);
       if(cGain)d.filter.connect(d.tap).connect(cGain);
       d.level.connect(d.meter).connect(d.fader).connect(master);
       d.samples=new Float32Array(d.meter.fftSize);
     }
     const samples=new Float32Array(analyser.fftSize);
     const rms=(node,ar)=>{node.getFloatTimeDomainData(ar);let peak=0;for(const v of ar)peak=Math.max(peak,Math.abs(v));return clamp(peak,0,1);};
     const tick=()=>{if(!authorized)return;
        $('meter').value=rms(analyser,samples);
        for(const d of Object.values(decks))d.q('.deck-meter').value=rms(d.meter,d.samples);
        animation=requestAnimationFrame(tick);
     };tick();
   }
   await ctx.resume();if(!authorized)throw Error('Sesión DJ cerrada');levels();
 }
 function clamp(v,lo,hi){return Math.min(hi,Math.max(lo,v));}
 function levels(){
   if(!ctx||ctx.state==='closed')return;
   const x=num($('cross'),0,100,50)/100;
   for(const [key,d] of Object.entries(decks)){
     if(!d.trim)continue;
     const amount=num(d.q('.echo'),0,100)/100;
     param(d.trim.gain,num(d.q('.gain'),0,100,80)/100);
     param(d.level.gain,num(d.q('.volume'),0,100,100)/100);
     param(d.fader.gain,(key==='A'?Math.cos(x*Math.PI/2):Math.sin(x*Math.PI/2))*(talking&&$('duck').checked?.25:1));
     param(d.tap.gain,d.monitor&&cueId?0.66:0);
     param(d.filter.frequency,20*Math.pow(60,num(d.q('.highpass'),0,100)/100));
     param(d.dry.gain,1-amount*.25);param(d.wet.gain,amount*.36);param(d.feedback.gain,amount*.34);
     for(const h of ['low','mid','high'])param(d[h].gain,num(d.q('.'+h),-12,12));
   }
   param(master.gain,num($('master'),0,100,80)/100);
   if(cGain)param(cGain.gain,cueId?num($('cue-level'),0,100,65)/100:0);
   if(micGain)param(micGain.gain,talking?num($('micgain'),0,100,50)/100:0);
 }
 for(const id of ['cross','master','micgain','duck','cue-level']){const el=$(id);if(el)el.oninput=levels;}
 $('enable').onclick=()=>run(init);
 function cleanURL(v){try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password;}catch{return false;}}
 function setTrack(key,t){
   if(!authorized)return;
   const d=decks[key];d.track=null;d.a.pause();d.a.removeAttribute('src');d.a.load();
   if(d.blob)URL.revokeObjectURL(d.blob);
   d.blob=t.local?t.url:null;d.cue=0;d.seeking=false;d.a.loop=false;d.track=t;stopBeat(d);levels();
   d.a.src=t.url;d.q('.track').textContent=t.name;deckUI(d);
 }
 $('mic').onclick=()=>run(async()=>{
   if(micStream){stopMic();return;}if(micPending)return;
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw Error('El micrófono requiere HTTPS y un navegador compatible.');
   micPending=true;$('mic').disabled=true;
   try{
      await init();
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      if(!authorized){stream.getTracks().forEach(t=>t.stop());return;}
      micStream=stream;
      micNode=ctx.createMediaStreamSource(stream);micGain=ctx.createGain();micGain.gain.value=0;
      micNode.connect(micGain).connect(master);
      for(const t of stream.getAudioTracks())t.addEventListener('ended',()=>{if(micStream===stream)stopMic();},{once:true});
      $('mic').textContent='Desactivar micrófono';$('mute').disabled=false;
      say('Micrófono autorizado y silenciado. Solo mezcla local; no se transmite.');
   }catch{stopMic();throw Error('Micrófono no disponible o permiso no concedido.');}
   finally{micPending=false;if(authorized)$('mic').disabled=false;}
 });
 function stopMic(){
   talking=false;const old=micStream;micStream=null;old?.getTracks().forEach(t=>t.stop());
   micNode?.disconnect();micGain?.disconnect();micNode=micGain=null;
   $('mic').textContent='Activar micrófono';$('mute').disabled=true;$('mute').textContent='Hablar';levels();
 }
 $('mute').onclick=()=>{if(!authorized||!micStream)return;talking=!talking;$('mute').textContent=talking?'Silenciar':'Hablar';levels();};

 function permittedDevice(id){return typeof id==='string'&&id!==''&&id!=='default'&&id!=='communications';}
 function alreadyChosen(id,kind){return kind==='cue' ? id===programId : id===cueId;}
 async function route(kind,id){
    if(!authorized||outputBusy||!permittedDevice(id)||alreadyChosen(id,kind))throw Error('Selecciona dos salidas físicas distintas, no la salida por defecto.');
    if(kind==='cue'&&!programId)throw Error('Elige una salida principal primero.');
    outputBusy=true;const epoch=deviceEpoch;renderOutputs();
    try{
      await init();
      if(!pOutput||!cOutput)throw Error('Este navegador no permite separar las dos mezclas.');
      if(kind==='program'){
        const previous=programId,hadProgram=Boolean(previous);pAudio.pause();
        try{
          await pAudio.setSinkId(id);if(!authorized)return;if(epoch!==deviceEpoch)throw Error('Los dispositivos cambiaron durante la selección.');
          if(!hadProgram){analyser.connect(pOutput);analyser.disconnect(ctx.destination);}
          await pAudio.play();
          if(!authorized){pAudio.pause();return;}
          if(epoch!==deviceEpoch)throw Error('Los dispositivos cambiaron durante la selección.');
          programId=id;clearCue();outputStatus('Salida principal elegida. Selecciona audífonos distintos para preescuchar.');
        }catch(e){
          if(!authorized)return;
          // Never route cue to the default output on device failure.
          pAudio.pause();pausePage();
          if(hadProgram){
            try{analyser.disconnect(pOutput);}catch{}
            analyser.connect(ctx.destination);
          }else{
            try{analyser.disconnect(pOutput);}catch{}
            try{analyser.disconnect(ctx.destination);}catch{}
            analyser.connect(ctx.destination);
          }
          programId='';throw e;
        }
      }else{
        clearCue();
        await cAudio.setSinkId(id);
        if(!authorized)return;
        await cAudio.play();if(!authorized){cAudio.pause();return;}
        if(epoch!==deviceEpoch){cAudio.pause();throw Error('Los dispositivos cambiaron durante la selección.');}
        cueId=id;outputStatus('Dos salidas activas. Preescucha no se envía a la salida principal.');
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
   box.dataset.cbOutputPicker='1';box.textContent=kind==='cue'?'Elige salida de preescucha: ':'Elige salida principal: ';
   const opt=document.createElement('option');opt.value='';opt.textContent='Selecciona una salida';menu.append(opt);
   devices.forEach((x,i)=>{const o=document.createElement('option');o.value=x.deviceId;o.textContent=x.label||'Salida disponible '+(i+1);o.disabled=alreadyChosen(x.deviceId,kind);menu.append(o);});
   menu.onchange=()=>run(async()=>{if(menu.value){await route(kind,menu.value);box.remove();}});
   box.append(menu);panel.append(box);menu.focus();
 }
 for(const [id,k] of [['program-output','program'],['cue-output','cue']]){const b=$(id);if(b)b.onclick=()=>run(async()=>{try{await choose(k);}catch(e){outputStatus(e?.name==='NotAllowedError'?'Permiso de selección de salida no concedido.':e.message||'No se pudo asignar la salida.');}});}
 function deviceChange(){
    if(!authorized)return;
    deviceEpoch++;clearCue();
    outputStatus('Cambió un dispositivo de audio. Vuelve a seleccionar las salidas antes de preescuchar.');
    if(programId){pAudio.pause();pausePage();try{analyser.disconnect(pOutput);}catch{} analyser.connect(ctx.destination);programId='';renderOutputs();}
 }
 navigator.mediaDevices?.addEventListener?.('devicechange',deviceChange);
 renderOutputs();
 if(!window.isSecureContext||typeof pAudio.setSinkId!=='function')outputStatus('Salida del sistema: este navegador no permite separar la preescucha.');
function valid(t){try{return typeof t.name==='string'&&t.name.length>0&&t.name.length<=120&&typeof t.url==='string'&&t.url.length<=2000&&cleanURL(t.url)}catch{return false}}
function render(){const list=$('queue');list.replaceChildren();queue.forEach((t,i)=>{const li=document.createElement('li'),s=document.createElement('span');s.textContent=t.name;li.append(s);for(const [label,action] of [['A',()=>run(async()=>{cursor=-1;setTrack('A',t)})],['B',()=>run(async()=>{setTrack('B',t)})],['↑',()=>{if(i>0){cursor=-1;[queue[i-1],queue[i]]=[queue[i],queue[i-1]];render()}}],['Quitar',()=>{cursor=-1;queue.splice(i,1);render()}]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',label==='A'||label==='B'?'Cargar '+t.name+' en '+label:label==='↑'?'Subir '+t.name:'Quitar '+t.name);b.onclick=action;li.append(b)}list.append(li)})}
function add(t){if(!authorized||!valid(t)||queue.length>=200)throw Error('URL HTTPS válida y máximo 200 pistas');queue.push(t);render();}
$('trackform').onsubmit=e=>{e.preventDefault();run(()=>{add({name:$('trackname').value.trim(),url:$('trackurl').value.trim()});e.target.reset()})};$('demo').onclick=()=>run(()=>add({name:'Canción de inicio',url:new URL(demoUrl,location.href).href}));
async function next(){if(!authorized||cursor<0||!queue.length)return;cursor%=queue.length;decks.A.a.loop=false;setTrack('A',queue[cursor]);cursor++;await decks.A.a.play();}
$('queueplay').onclick=()=>run(async()=>{await init();if(!queue.length)throw Error('Lista vacía');cursor=0;$('cross').value=0;levels();await next()});$('queuestop').onclick=()=>{cursor=-1;decks.A.a.pause()};decks.A.a.addEventListener('ended',()=>run(next));
async function refresh(){const {data,error}=await db.from('cb_radio_playlists').select('id,name').eq('owner_id',userId).order('name');if(!authorized)return;if(error)throw error;$('saved').replaceChildren();for(const t of data){const o=document.createElement('option');o.value=t.id;o.textContent=t.name;$('saved').append(o)}}
$('refresh').onclick=()=>run(refresh);$('save').onclick=()=>run(async()=>{const name=$('listname').value.trim();if(!name||!queue.length)throw Error('Indica nombre y canciones');if(new TextEncoder().encode(JSON.stringify(queue)).length>200000)throw Error('La lista es demasiado grande. Reduce el número o el tamaño de los enlaces.');const {error}=await db.from('cb_radio_playlists').insert({owner_id:userId,name,tracks:queue});if(error)throw error;await refresh();say('Lista guardada en la nube.');});$('load').onclick=()=>run(async()=>{const {data,error}=await db.from('cb_radio_playlists').select('name,tracks').eq('id',$('saved').value).eq('owner_id',userId).single();if(error)throw error;if(!authorized)return;cursor=-1;queue=(Array.isArray(data.tracks)?data.tracks:[]).filter(valid);$('listname').value=data.name;render();say('Lista recuperada.');});$('delete').onclick=()=>run(async()=>{if(! $('saved').value||!confirm('¿Eliminar esta lista guardada?'))return;const {error}=await db.from('cb_radio_playlists').delete().eq('id',$('saved').value).eq('owner_id',userId);if(error)throw error;await refresh();});


function pausePage(){stopMic();clearCue();for(const d of Object.values(decks))d.a.pause();}
window.addEventListener('pagehide',pausePage);
void refresh().catch(()=>say('No se pudieron cargar tus listas. Usa Consultar listas para volver a intentar.'));
return Object.freeze({loadCloudBlob(key,{name,blob}){
 if(!authorized||!Object.hasOwn(decks,key)||!(blob instanceof Blob)||blob.size<1||blob.size>32*1024*1024||
    !/^audio\/(?:mpeg|mp4|ogg|wav|flac|aac)$/.test(blob.type)||typeof name!=='string'||!name.trim())
  throw Error('No se pudo cargar la pista privada.');
 if(key==='A')cursor=-1;
 const url=URL.createObjectURL(blob);
 try{setTrack(key,{name:name.trim().slice(0,120),url,local:true});}
 catch(error){URL.revokeObjectURL(url);throw error;}
},loadTrack(key,t){
 if(!authorized||!Object.hasOwn(decks,key)||!valid(t))throw Error('No se pudo cargar la pista solicitada.');
 if(key==='A')cursor=-1;
 setTrack(key,{name:t.name,url:t.url});
},destroy(){
 if(!authorized)return;
 authorized=false;window.removeEventListener('pagehide',pausePage);
 navigator.mediaDevices?.removeEventListener?.('devicechange',deviceChange);
 cancelAnimationFrame(animation);pausePage();
 for (const d of Object.values(decks)){d.a.removeAttribute('src');d.a.load();if(d.blob)URL.revokeObjectURL(d.blob);}
 for (const element of [pAudio,cAudio]){element.pause();element.srcObject=null;element.remove();}
 for (const stream of [pOutput?.stream,cOutput?.stream])stream?.getTracks().forEach(t=>t.stop());
 queue=[];if(ctx)void ctx.close().catch(()=>{});
}});
}
window.CBStudioDJ=Object.freeze({mount});
})();