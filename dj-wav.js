(()=>{'use strict';
function encodeWav(buffer,maxSeconds=10){
 const rate=buffer?.sampleRate,channels=buffer?.numberOfChannels,length=buffer?.length;
 if(!Number.isSafeInteger(rate)||rate<8000||rate>96000||![1,2].includes(channels)||!Number.isSafeInteger(length)||length<1||![10,60].includes(maxSeconds))throw Error('Audio WAV no válido.');
 if(length>rate*maxSeconds)throw Error('Audio excede '+maxSeconds+' s; vuelve a grabarlo dentro del límite.');const frames=length,bytes=frames*channels*2;if(bytes+44>32*1024*1024)throw Error('WAV supera 32 MiB.');
 const out=new ArrayBuffer(44+bytes),v=new DataView(out),tag=(at,s)=>{for(let i=0;i<s.length;i++)v.setUint8(at+i,s.charCodeAt(i));};tag(0,'RIFF');v.setUint32(4,36+bytes,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,bytes,true);
 const planes=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 for(let i=0;i<frames;i++)for(let ch=0;ch<channels;ch++){let x=planes[ch][i];x=Number.isFinite(x)?Math.max(-1,Math.min(1,x)):0;v.setInt16(44+(i*channels+ch)*2,Math.round(x*(x<0?32768:32767)),true);}
 return new Blob([out],{type:'audio/wav'});
}
globalThis.CBDjWav=Object.freeze({encodeWav});
})();
