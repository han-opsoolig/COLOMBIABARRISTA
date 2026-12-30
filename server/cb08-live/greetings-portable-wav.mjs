const E=(code,status)=>Object.assign(Error(status),{code,status});
const must=(v,c,s)=>{if(!v)throw E(c,s);};
const tag=(b,p,n)=>String.fromCharCode(...b.subarray(p,p+n));
export function checkWavPortable(b,kind='gadget'){
 must(kind==='listener'||kind==='gadget',400,'source_kind');
 const max=kind==='listener'?1920044:640044,maxMs=kind==='listener'?60000:20000;
 must(b instanceof Uint8Array&&b.byteLength>=46&&b.byteLength<=max,413,'wav_size');
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 must(tag(b,0,4)==='RIFF'&&v.getUint32(4,true)===b.byteLength-8&&tag(b,8,8)==='WAVEfmt '&&v.getUint32(16,true)===16&&v.getUint16(20,true)===1&&v.getUint16(22,true)===1&&v.getUint32(24,true)===16000&&v.getUint32(28,true)===32000&&v.getUint16(32,true)===2&&v.getUint16(34,true)===16&&tag(b,36,4)==='data'&&v.getUint32(40,true)===b.byteLength-44&&(b.byteLength-44)%2===0,415,'wav_format');
 const ms=(b.byteLength-44)/32;must(ms>=250&&ms<=maxMs,400,'wav_duration');return Math.ceil(ms);
}
export async function sha256Portable(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
