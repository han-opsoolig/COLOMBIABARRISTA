/* Colombia Barrista – original local DJ DSP. No network, no external samples. */
(() => {'use strict';
const clamp=(n,a,b)=>Math.min(b,Math.max(a,Number.isFinite(n)?n:a));
const dbToGain=db=>Math.pow(10,db/20);
function crossGains(v,curve='smooth',reverse=false){
 let x=clamp(v,0,1);if(reverse)x=1-x;
 if(curve==='cut')return [clamp((1-x)*5,0,1),clamp(x*5,0,1)];
 return [Math.cos(x*Math.PI/2),Math.sin(x*Math.PI/2)];
}
function ceilingCurve(size=2049){let a=new Float32Array(size);for(let i=0;i<size;i++){let x=2*i/(size-1)-1,m=Math.abs(x);a[i]=Math.sign(x)*(m<=.85?m:.85+.13*Math.tanh((m-.85)/.13));}return a;}
function makeGrain(ctx,source,position,direction,seconds=.085){
 if(!source||source.numberOfChannels<1||source.numberOfChannels>2||!Number.isFinite(position))throw Error('Pista de scratch no válida.');
 const rate=source.sampleRate,n=Math.max(1,Math.round(clamp(seconds,.02,.12)*rate)),out=ctx.createBuffer(source.numberOfChannels,n,rate);
 const at=Math.round(clamp(position,0,source.duration)*rate),sign=direction<0?-1:1;
 for(let c=0;c<source.numberOfChannels;c++){const src=source.getChannelData(c),dst=out.getChannelData(c);for(let i=0;i<n;i++){const j=at+i*sign;dst[i]=j>=0&&j<src.length?src[j]:0;}}
 return out;
}
async function decodeBlob(ctx,blob,{maxBytes=32*1024*1024,maxSeconds=300}={}){
 if(!(blob instanceof Blob)||blob.size<1||blob.size>maxBytes)throw Error('Archivo fuera del límite de memoria del plato.');
 const buffer=await ctx.decodeAudioData(await blob.arrayBuffer());
 if(buffer.numberOfChannels<1||buffer.numberOfChannels>2||buffer.duration<=0||buffer.duration>maxSeconds||buffer.length*buffer.numberOfChannels>29e6)
  throw Error('Audio fuera del límite: mono/estéreo y máximo '+maxSeconds+' segundos.');
 return buffer;
}
function peakEnvelope(buffer,bins=200){
 bins=clamp(Math.floor(bins),8,512);let p=new Float32Array(bins);
 for(let c=0;c<buffer.numberOfChannels;c++){const a=buffer.getChannelData(c);for(let i=0;i<bins;i++){let start=Math.floor(i*a.length/bins),end=Math.floor((i+1)*a.length/bins);for(let j=start;j<end;j++)p[i]=Math.max(p[i],Math.abs(a[j]));}}return p;
}
function scratchVoice(ctx,dest){
 let source=null,gain=null;
 const stop=()=>{if(source){try{source.stop();}catch{}try{source.disconnect();gain.disconnect();}catch{}source=null;gain=null;}};
 return {trigger(buffer,pos,direction,rate){stop();source=ctx.createBufferSource();gain=ctx.createGain();source.buffer=makeGrain(ctx,buffer,pos,direction);source.playbackRate.value=clamp(rate,.35,3);const now=ctx.currentTime,duration=source.buffer.duration/source.playbackRate.value;gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(.65,now+Math.min(.006,duration/4));gain.gain.setValueAtTime(.65,Math.max(now+.007,now+duration*.68));gain.gain.linearRampToValueAtTime(0,now+duration);const current=source,g=gain;current.connect(g).connect(dest);current.onended=()=>{try{current.disconnect();g.disconnect();}catch{}if(source===current){source=null;gain=null;}};current.start();return duration;},stop};
}
function instrumentBank(ctx,destination){
 const bus=ctx.createGain();bus.gain.value=.38;bus.connect(destination);const voices=new Map(),liveVoices=new Set(),shots=new Set();let serial=0;
 const closeVoice=key=>{let v=voices.get(key);if(!v)return;voices.delete(key);const now=ctx.currentTime;try{v.g.gain.cancelScheduledValues(now);v.g.gain.setTargetAtTime(0,now,.035);v.o.stop(now+.16);}catch{}};
 const tone=(key,midi)=>{if(voices.has(key)||liveVoices.size>=8)return false;const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime;o.type='triangle';o.frequency.value=440*Math.pow(2,(clamp(midi,48,84)-69)/12);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.17,t+.012);o.connect(g).connect(bus);const v={o,g};voices.set(key,v);liveVoices.add(v);o.onended=()=>{liveVoices.delete(v);if(voices.get(key)===v)voices.delete(key);try{o.disconnect();g.disconnect();}catch{}};o.start();return true;};
 function shot(src,g,duration,filter=null){if(shots.size>=12)return false;const id=++serial;shots.add({id,src,g,filter});const row=[...shots].find(x=>x.id===id);src.onended=()=>{shots.delete(row);try{src.disconnect();g.disconnect();filter?.disconnect();}catch{}};src.start();src.stop(ctx.currentTime+duration);return true;}
 function pad(kind){
  if(shots.size>=12)return false;const now=ctx.currentTime,g=ctx.createGain();g.gain.setValueAtTime(0,now);g.connect(bus);
  if(kind==='kick'||kind==='tom'){const o=ctx.createOscillator(),d=kind==='kick'?.16:.2;o.type='sine';o.frequency.setValueAtTime(kind==='kick'?125:205,now);o.frequency.exponentialRampToValueAtTime(kind==='kick'?45:90,now+d);g.gain.linearRampToValueAtTime(.72,now+.008);g.gain.exponentialRampToValueAtTime(.001,now+d);o.connect(g);return shot(o,g,d);}
  const d=kind==='hat'?.065:.14,n=Math.round(ctx.sampleRate*d),b=ctx.createBuffer(1,n,ctx.sampleRate),a=b.getChannelData(0);let seed=kind==='hat'?1701:5503;for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;a[i]=seed/2147483648-1;}const o=ctx.createBufferSource(),f=ctx.createBiquadFilter();o.buffer=b;f.type=kind==='hat'?'highpass':'bandpass';f.frequency.value=kind==='hat'?6500:1800;f.Q.value=.8;g.gain.linearRampToValueAtTime(.48,now+.003);g.gain.exponentialRampToValueAtTime(.001,now+d);o.connect(f).connect(g);return shot(o,g,d,f);
 }
 function sample(buffer){if(!buffer||buffer.duration>10||shots.size>=12)return false;let s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;g.gain.value=.55;s.connect(g).connect(bus);return shot(s,g,buffer.duration);}
 return {tone,release:closeVoice,pad,sample,setLevel:v=>bus.gain.setTargetAtTime(clamp(v,0,1),ctx.currentTime,.02),stop(){voices.clear();for(const v of [...liveVoices]){try{v.o.stop();}catch{}try{v.o.disconnect();v.g.disconnect();}catch{}}liveVoices.clear();for(const x of [...shots]){try{x.src.stop();}catch{}try{x.src.disconnect();x.g.disconnect();x.filter?.disconnect();}catch{}}shots.clear();},dispose(){this.stop();bus.disconnect();}};
}
globalThis.CBDjPro=Object.freeze({clamp,dbToGain,crossGains,ceilingCurve,makeGrain,decodeBlob,peakEnvelope,scratchVoice,instrumentBank});
})();
