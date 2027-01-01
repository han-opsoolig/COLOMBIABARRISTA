// Meter only; input is trusted post-mix station output supplied as PCM s16le 48k stereo.
// No audio capture, playback, fetch, persistence or public ingest route.
const N=2048,SR=48000,FRAME_BYTES=N*4,FRESH_MS=2500;
const WIN=Float64Array.from({length:N},(_,i)=>0.5-0.5*Math.cos(2*Math.PI*i/(N-1)));
const WIN2=WIN.reduce((a,v)=>a+v*v,0);
const db=rms=>rms>0?20*Math.log10(rms):-Infinity;
const ui=rms=>Math.max(0,Math.min(1,(db(rms)+60)/60));
function spectrum(re,im){
 for(let i=1,j=0;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];}}
 for(let size=2;size<=N;size<<=1){const a=-2*Math.PI/size,wr=Math.cos(a),wi=Math.sin(a);for(let i=0;i<N;i+=size){let xr=1,xi=0;for(let j=0;j<size/2;j++){const u=i+j,v=u+size/2,tr=xr*re[v]-xi*im[v],ti=xr*im[v]+xi*re[v];re[v]=re[u]-tr;im[v]=im[u]-ti;re[u]+=tr;im[u]+=ti;const nx=xr*wr-xi*wi;xi=xr*wi+xi*wr;xr=nx;}}}
 const pow=[0,0,0];
 for(let i=1;i<N/2;i++){const f=i*SR/N,k=f>=40&&f<250?0:f>=250&&f<4000?1:f>=4000&&f<=12000?2:-1;if(k>=0)pow[k]+=2*(re[i]**2+im[i]**2)/(N*WIN2);}
 return pow;
}
export class StationSpectrum {
 constructor({clock=Date.now}={}){this.clock=clock;this.frame=Buffer.alloc(FRAME_BYTES);this.used=0;this.last=null;this.attached=false;this.counter=0;}
 invalidate(){this.last=null;this.used=0;this.counter=0;this.frame.fill(0);}
 accept(buffer){if(!this.attached||!Buffer.isBuffer(buffer)||buffer.length>262144){this.invalidate();return false;}let at=0;while(at<buffer.length){const n=Math.min(FRAME_BYTES-this.used,buffer.length-at);buffer.copy(this.frame,this.used,at,at+n);this.used+=n;at+=n;if(this.used!==FRAME_BYTES)continue;this.used=0;this.process();}return true;}
 process(){let sum=0;const reL=new Float64Array(N),reR=new Float64Array(N);for(let i=0;i<N;i++){const l=this.frame.readInt16LE(i*4)/32768,r=this.frame.readInt16LE(i*4+2)/32768;sum+=l*l+r*r;reL[i]=l*WIN[i];reR[i]=r*WIN[i];}
 if(Math.sqrt(sum/(2*N))<0.002){this.last=null;return;} // genuine silence, invalidate immediately
 // Process ~12 FFT pairs/s at continuous 48 kHz. Peak display is a normalized dBFS value,
 // not an invented animation. Combining power avoids stereo cancellation.
 if((this.counter++%2)!==0&&this.snapshot())return;
 const a=spectrum(reL,new Float64Array(N)),b=spectrum(reR,new Float64Array(N));const bands=a.map((v,i)=>Number(ui(Math.sqrt((v+b[i])/2)).toFixed(4)));
 if(Math.max(...bands)<=0){this.last=null;return;}
 this.last={source:'station-output',observedAt:this.clock(),bass:bands[0],mid:bands[1],high:bands[2]};
 }
 snapshot(){const v=this.last,t=this.clock();if(!this.attached||!v||!Number.isFinite(t)||v.observedAt>t||t-v.observedAt>FRESH_MS)return null;return {...v};}
}
// Trusted caller only. Gate and topology must be verified by operator. No generic URLs/fetch.
export function attachStationPcm(readable,meter,{approvedLocalStationOutput=false,format=''}={}){
 if(approvedLocalStationOutput!==true||format!=='pcm_s16le_48000_stereo'||!(meter instanceof StationSpectrum)||meter.attached||typeof readable?.on!=='function')throw Error('authorized_station_output_required');
 meter.invalidate();meter.attached=true;let stopped=false;
 const stop=()=>{if(stopped)return;stopped=true;meter.attached=false;meter.invalidate();readable.removeListener('data',onData);readable.removeListener('end',stop);readable.removeListener('close',stop);readable.removeListener('error',stop);};
 const onData=b=>{if(!meter.accept(b)){stop();}};
 readable.on('data',onData);readable.once('end',stop);readable.once('close',stop);readable.once('error',stop);
 return stop;
}
export function projectedSpectrum(meter,now=Date.now()){
 // Only accept a real meter instance, no metadata/user-provided arbitrary values.
 if(!(meter instanceof StationSpectrum))return null;const v=meter.snapshot();if(!v||v.source!=='station-output'||!Number.isSafeInteger(v.observedAt)||now<v.observedAt||now-v.observedAt>FRESH_MS||!['bass','mid','high'].every(k=>typeof v[k]==='number'&&Number.isFinite(v[k])&&v[k]>=0&&v[k]<=1))return null;return v;
}
