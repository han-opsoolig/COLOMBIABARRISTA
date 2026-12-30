(()=>{'use strict';
 const rootMap=new WeakMap(),reduce=matchMedia('(prefers-reduced-motion: reduce)'),small=matchMedia('(max-width: 700px)');
 const node=(tag,cls,text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e;};
 function bandsFromDb(db,sampleRate,fftSize){const buckets=[[20,250],[250,2500],[2500,10000]],out=[];const hz=sampleRate/fftSize;for(const [lo,hi] of buckets){let sum=0,count=0;for(let i=1;i<db.length;i++){const f=i*hz;if(f<lo||f>=Math.min(hi,sampleRate/2))continue;const x=db[i];if(Number.isFinite(x))sum+=10**(Math.min(0,x)/10);count++;}const p=count&&sum>0?10*Math.log10(sum/count):-120;out.push(Math.max(0,Math.min(1,(p+75)/55)));}return out;}
 function make(scope,kind){const previous=rootMap.get(scope);if(previous)return previous;
  const host=kind==='studio'?(scope.querySelector('.pro-dj-console-head')||scope):scope.querySelector('.cb-radio-lounge-head')||scope.querySelector('#radio-al-aire .trib-radio__body')||scope;
  const panel=node('section','cb-stadium-neon');panel.dataset.spectrum='static';panel.setAttribute('aria-label','Iluminación de estadio Colombia Barrista');
  const scene=node('div','cb-stadium-scene');scene.setAttribute('aria-hidden','true');const lamps=node('div','cb-stadium-lamps'),pitch=node('div','cb-stadium-pitch');for(let i=0;i<5;i++)lamps.append(node('i',''));pitch.append(node('i','cb-stadium-center'),node('i','cb-stadium-goal cb-stadium-goal-a'),node('i','cb-stadium-goal cb-stadium-goal-b'));scene.append(lamps,pitch);
  const info=node('div','cb-stadium-info');const kicker=node('span','cb-stadium-kicker','ESTADIO NOCTURNO · RADIO BARRISTA');const status=node('span','cb-stadium-status','Sin medición espectral');info.append(kicker,status);
  const bands=node('div','cb-stadium-bands');bands.setAttribute('aria-hidden','true');const bars=[];for(const [key,label] of [['bass','GRAVES'],['mid','MEDIOS'],['high','AGUDOS']]){const cell=node('div','cb-stadium-band cb-stadium-'+key),track=node('span','cb-stadium-track'),fill=node('i','cb-stadium-fill');track.append(fill);cell.append(node('span','cb-stadium-band-label',label),track);bands.append(cell);bars.push(fill);}
  panel.append(scene,info,bands);host.append(panel);const state={panel,status,bars,kind,buf:null,last:0,values:[0,0,0],timer:null,seenAt:0};rootMap.set(scope,state);return state;
 }
 function syncChat(state,active){
  const chat=document.getElementById('chat-en-vivo');if(!chat)return;
  const expected=state.kind==='studio'?'#cabina-dj,#staff-chat-slot':'#member-tribuna,#listener-chat-slot';
  if(!chat.closest(expected)){if(chat.dataset.stadiumOwner===state.kind){delete chat.dataset.stadiumOwner;delete chat.dataset.stadiumSpectrum;for(const key of ['bass','mid','high'])chat.style.removeProperty('--cb-chat-glow-'+key);}return;}
  chat.dataset.stadiumOwner=state.kind;chat.dataset.stadiumSpectrum=active?'measured':'static';
  for(const [i,key] of ['bass','mid','high'].entries())chat.style.setProperty('--cb-chat-glow-'+key,(active?Math.min(.22,state.values[i]*.22):0).toFixed(3));
 }
 function set(state,values,label,active){
  if(document.hidden||reduce.matches)active=false;
  state.panel.dataset.spectrum=active?'measured':'static';const visibleLabel=reduce.matches?'Movimiento reducido · iluminación fija':label;if(state.status.textContent!==visibleLabel)state.status.textContent=visibleLabel;
  for(let i=0;i<3;i++){const x=active?Math.max(0,Math.min(1,Number(values[i])||0)):0;state.values[i]=active?state.values[i]*.67+x*.33:0;const v=state.values[i];state.bars[i].style.transform='scaleX('+v.toFixed(3)+')';state.panel.style.setProperty(['--cb-glow-bass','--cb-glow-mid','--cb-glow-high'][i],(Math.min(.22,v*.22)).toFixed(3));}
  syncChat(state,active);
 }
 function mountStudio(scope){if(scope)make(scope,'studio');}
 function readStudio(scope,analyser,ctx){const state=rootMap.get(scope);if(!state||!scope.isConnected)return;const now=performance.now();if(now-state.last<(small.matches?160:100))return;state.last=now;
  if(!analyser||ctx?.state!=='running'||document.hidden||reduce.matches){set(state,[0,0,0],'Medición master no disponible',false);return;}
  try{if(!state.buf||state.buf.length!==analyser.frequencyBinCount)state.buf=new Float32Array(analyser.frequencyBinCount);analyser.getFloatFrequencyData(state.buf);set(state,bandsFromDb(state.buf,ctx.sampleRate,analyser.fftSize),'Espectro medido · mezcla master local',true);}catch{set(state,[0,0,0],'Medición master no disponible',false);}
 }
 function clearStudio(scope){const s=rootMap.get(scope);if(s){clearTimeout(s.timer);set(s,[0,0,0],'Medición master no disponible',false);s.panel.remove();rootMap.delete(scope);}}
 function stationScope(){return document.getElementById('member-tribuna');}
 function stationStatic(){const scope=stationScope();if(!scope)return;const s=make(scope,'station');clearTimeout(s.timer);s.timer=null;set(s,[0,0,0],'Sin medición espectral de la emisora',false);}
 // Optional future telemetry: call only from the first-party gateway response.
 function stationReading(payload){const scope=stationScope(),audio=document.getElementById('trib-audio');if(!scope||scope.hidden||!audio||audio.paused||document.hidden)return stationStatic();
  const age=Date.now()-payload?.observedAt;const values=[payload?.bass,payload?.mid,payload?.high];if(payload?.source!=='station-output'||!Number.isFinite(age)||age<0||age>2500||values.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>1))return stationStatic();
  const s=make(scope,'station');if(payload.observedAt<=s.seenAt)return;s.seenAt=payload.observedAt;clearTimeout(s.timer);set(s,values,'Espectro de emisora · no sincronía local garantizada',true);s.timer=setTimeout(stationStatic,Math.max(1,2501-age));
 }
 function mountListener(){stationStatic();const audio=document.getElementById('trib-audio');for(const event of ['pause','ended','error','emptied'])audio?.addEventListener(event,stationStatic);document.addEventListener('visibilitychange',()=>{if(document.hidden)stationStatic();});window.addEventListener('cb-radio-stop',stationStatic);window.addEventListener('pagehide',stationStatic);reduce.addEventListener?.('change',stationStatic);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountListener,{once:true});else mountListener();
 window.CBStadiumSpectrum=Object.freeze({mountStudio,readStudio,clearStudio,stationReading});
})();
