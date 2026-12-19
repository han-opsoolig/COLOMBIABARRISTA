const portal=document.getElementById('qr-portal');
const card=document.getElementById('tarjeta-dron');
const panel=document.getElementById('codigo-ra');
const close=document.getElementById('qr-portal-cerrar');
let audio,pending=false;
function sound(){
 const Context=window.AudioContext||window.webkitAudioContext;
 if(!Context)return;
 try{
  audio ||= new Context();
  const play=()=>{
   const t=audio.currentTime;
   for(const [f,end,dt,level] of [[410,640,0,.042],[675,885,.052,.027]]){
    const o=audio.createOscillator(),g=audio.createGain();
    o.type='sine';o.frequency.setValueAtTime(f,t+dt);o.frequency.exponentialRampToValueAtTime(end,t+dt+.085);
    g.gain.setValueAtTime(.0001,t+dt);g.gain.exponentialRampToValueAtTime(level,t+dt+.014);
    g.gain.exponentialRampToValueAtTime(.0001,t+dt+.125);
    o.connect(g);g.connect(audio.destination);o.onended=()=>{o.disconnect();g.disconnect();};
    o.start(t+dt);o.stop(t+dt+.135);
   }
  };
  if(audio.state==='suspended')audio.resume().then(play).catch(()=>{});
  else if(audio.state==='running')play();
 }catch{}
}
function sync(){portal.hidden=card.getAttribute('aria-hidden')!=='false';}
new MutationObserver(sync).observe(card,{attributes:true,attributeFilter:['aria-hidden']});sync();
function open(tactile){
 if(panel.open||pending)return;
 const show=()=>{
  pending=false;
  if(typeof panel.showModal==='function')panel.showModal();else panel.setAttribute('open','');
  portal.setAttribute('aria-expanded','true');
 };
 if(!tactile){show();return;}
 sound();
 portal.classList.remove('efecto');requestAnimationFrame(()=>portal.classList.add('efecto'));
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){show();return;}
 pending=true;setTimeout(show,155);
}
portal.addEventListener('click',()=>open(true));
function closed(){
 portal.setAttribute('aria-expanded','false');portal.classList.remove('efecto');
 (portal.hidden?document.getElementById('coleccion-giro'):portal)?.focus({preventScroll:true});
}
close.addEventListener('click',()=>{if(typeof panel.close==='function')panel.close();else {panel.removeAttribute('open');closed();}});
panel.addEventListener('close',closed);
function handleHash(){if(location.hash==='#codigo-ra')open(false);}
window.addEventListener('hashchange',handleHash);handleHash();
