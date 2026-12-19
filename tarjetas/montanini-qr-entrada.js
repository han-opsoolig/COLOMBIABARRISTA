const $=id=>document.getElementById(id);
let loadLibrary;
function library(){
 if(globalThis.jsQR)return Promise.resolve(globalThis.jsQR);
 if(!loadLibrary) loadLibrary=new Promise((resolve,reject)=>{
  const el=document.createElement('script');el.src='/tarjetas/jsqr-1.4.0.js';
  el.onload=()=>typeof globalThis.jsQR==='function'?resolve(globalThis.jsQR):reject(new Error());
  el.onerror=reject;document.head.append(el);
 }).catch(x=>{loadLibrary=null;throw x;});
 return loadLibrary;
}
const picker=$('qr-file'), status=$('qr-status'), next=$('qr-continue');
$('qr-load').hidden=false;
let revision=0;
picker.addEventListener('change',async()=>{
 const run=++revision;
 next.hidden=true;
 const f=picker.files[0];if(!f)return;
 if(f.size>16000000){status.textContent='Usa una imagen o captura de menos de 16 MB.';return;}
 status.textContent='Leyendo el QR en este dispositivo…';
 const object=URL.createObjectURL(f);
 try{
  const img=new Image();img.src=object;await img.decode();
  if(run!==revision)return;
  const max=Math.max(img.naturalWidth,img.naturalHeight),scale=Math.min(1,1600/Math.max(max,1));
  const cv=document.createElement('canvas'); cv.width=Math.max(1,Math.round(img.naturalWidth*scale));cv.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const cx=cv.getContext('2d',{willReadFrequently:true});cx.fillStyle='#fff';cx.fillRect(0,0,cv.width,cv.height);cx.drawImage(img,0,0,cv.width,cv.height);
  const scan=await library();if(run!==revision)return;
  const result=scan(cx.getImageData(0,0,cv.width,cv.height).data,cv.width,cv.height,{inversionAttempts:'attemptBoth'});
  const approved=new Set(['https://colombiabarrista.com.co/tarjetas/montanini-ar','https://colombiabarrista.com.co/tarjetas/montanini#ra','https://colombia-barrista-montanini.eloquentcactus11.chatgpt.site']);
  if(result&&approved.has(result.data.trim())){
   status.textContent='QR del Montanini reconocido. Abre la experiencia para activar la cámara.';
   next.hidden=false;next.focus({preventScroll:true});
  }else status.textContent=result?'Ese QR no es el de realidad aumentada del Montanini.':'No pude leer el QR. Intenta con una imagen nítida donde se vea todo el código.';
 }catch{if(run===revision)status.textContent='No se pudo leer esta imagen. Usa una captura JPG o PNG.';}
 finally{URL.revokeObjectURL(object);}
});
