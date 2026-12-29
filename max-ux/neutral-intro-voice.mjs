// Opt-in adapter for the four newly authored welcome lines only. Original
// recordings always win; an installed local voice is distinct from Max's recordings.
export const NEUTRAL_INTRO_STEPS=Object.freeze({
 '00-bienvenida':'¡Hola! Soy Max Caimán. Te doy la bienvenida a Colombia Barrista, un espacio para todos los que compartimos la pasión por el fútbol. Aquí encontrarás cultura, entretenimiento, información, nuestra emisora, proyectos sociales y mucho más. Crea tu cuenta para descubrir todos los beneficios. ¡Yo te acompaño!',
 '00-beneficios':'Desbloquea el Mundo Barrista. Con tu cuenta puedes escuchar nuestra emisora, participar, conocer las historias y colecciones, seguir a tu equipo y acceder a los servicios disponibles. Tu equipo y tu ciudad son preferencias voluntarias.',
 '00-registro':'Para empezar, presiona Registrarme y confirma tu correo. Si ya tienes una cuenta, elige Ya tengo cuenta. Puedes volver al contenido que te interesa y explorar la plataforma.',
 '00-desbloqueo':'¡Te damos la bienvenida! Has desbloqueado el Mundo Barrista. Ahora puedes disfrutar de los contenidos y servicios de nuestra comunidad.'
});
const approved=id=>typeof id==='string'&&Object.hasOwn(NEUTRAL_INTRO_STEPS,id);
const seconds=id=>approved(id)?Math.ceil(NEUTRAL_INTRO_STEPS[id].trim().split(/\s+/).length/2.1)+1:0;
export function availableNeutralVoice(w){
 try{
  const voices=w?.speechSynthesis?.getVoices?.();
  if(!w?.SpeechSynthesisUtterance||!Array.isArray(voices))return null;
  const local=voices.filter(v=>v?.localService===true&&typeof v.lang==='string');
  for(const lang of ['es-co','es-419','es']){
   const match=local.find(v=>v.lang.toLowerCase().replace(/_/g,'-')===lang);
   if(match)return match;
  }
 }catch{}
 return null;
}
export function createNeutralIntroVoice(w,recorded,{isAuthorized=()=>false}={}){
 const synth=w?.speechSynthesis;
 let own=null;
 const allowed=()=>{try{return isAuthorized()===true}catch{return false}};
 const available=()=>availableNeutralVoice(w);
 const setTimer=(fn,ms)=>w?.setTimeout?w.setTimeout(fn,ms):setTimeout(fn,ms);
 const clearTimer=id=>w?.clearTimeout?w.clearTimeout(id):clearTimeout(id);
 const hasRecorded=id=>recorded?.has?.(id)===true;
 const has=id=>hasRecorded(id)||(approved(id)&&!!available());
 const duration=id=>hasRecorded(id)?(recorded?.duration?.(id)||0):seconds(id);
 function stopLocal(){
  if(!own)return;const run=own;own=null;
  run.finish(false);try{synth?.cancel?.()}catch{}
 }
 function stop(){stopLocal();recorded?.stop?.()}
 function play(step,{signal}={}){
  if(!allowed()||signal?.aborted||!step)return Promise.resolve(false);
  if(hasRecorded(step.id)){stopLocal();try{return Promise.resolve(recorded.play(step,{signal})).catch(()=>false)}catch{return Promise.resolve(false)}}
  if(!approved(step.id)||step.speech!==NEUTRAL_INTRO_STEPS[step.id])return Promise.resolve(false);
  const voice=available();
  if(!voice||!synth||typeof synth.speak!=='function'||synth.speaking||synth.pending||own)return Promise.resolve(false);
  return new Promise(resolve=>{
   let utterance;
   try{utterance=new w.SpeechSynthesisUtterance(NEUTRAL_INTRO_STEPS[step.id])}catch{resolve(false);return}
   utterance.voice=voice;utterance.lang=voice.lang;utterance.rate=.94;
   let done=false,timer=null;
   const finish=ok=>{if(done)return;done=true;signal?.removeEventListener('abort',abort);if(timer!==null)clearTimer(timer);utterance.onstart=utterance.onend=utterance.onerror=null;if(own?.utterance===utterance)own=null;resolve(ok&&allowed())};
   const abort=()=>{if(own?.utterance===utterance){own=null;try{synth.cancel()}catch{}}finish(false)};
   own={utterance,finish};signal?.addEventListener('abort',abort,{once:true});timer=setTimer(abort,(seconds(step.id)+8)*1000);
   utterance.onstart=()=>{if(signal?.aborted||!allowed())abort()};
   utterance.onend=()=>finish(true);utterance.onerror=()=>finish(false);
   if(!allowed()||signal?.aborted){abort();return}
   try{synth.speak(utterance)}catch{finish(false)}
  });
 }
 function speak(text,opts){if(!allowed()||opts?.signal?.aborted)return Promise.resolve(false);try{return Promise.resolve(recorded?.speak?.(text,opts)||false).catch(()=>false)}catch{return Promise.resolve(false)}}
 return Object.freeze({has,duration,hasAny:()=>recorded?.hasAny?.()===true||!!available(),available:()=>recorded?.available?.()===true||!!available(),play,stop,speak});
}
