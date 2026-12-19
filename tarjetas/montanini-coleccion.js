const cuerpo=document.getElementById('coleccion-cuerpo');
const datos=document.getElementById('tarjeta-datos');
const dron=document.getElementById('tarjeta-dron');
const giro=document.getElementById('coleccion-giro');
const estado=document.getElementById('coleccion-estado');
const visor=document.getElementById('visor');
const abrir=document.getElementById('coleccion-abrir-visor');
const acciones=document.getElementById("coleccion-acciones");
let reverso=false;
function show(value){
  reverso=value;
  cuerpo.classList.toggle('volteada',value);
  datos.inert=value;
  acciones.inert=value;
  acciones.setAttribute("aria-hidden",String(value));
  datos.setAttribute('aria-hidden',String(value));
  dron.inert=!value;
  dron.setAttribute('aria-hidden',String(!value));
  giro.setAttribute('aria-label',value?'Voltear tarjeta: ver datos y rutas':'Voltear tarjeta: ver vista dron');
  estado.textContent=value?'Cara dron · 02 / 02':'Cara de datos · 01 / 02';
}
cuerpo.dataset.lista='true';
giro.hidden=false;
giro.addEventListener('click',()=>show(!reverso));
function loadHash(){
  if(location.hash==='#tarjeta-dron')show(true);
  if(location.hash==='#visor')show(false);
  if(location.hash==='#codigo-ra' && document.getElementById('codigo-ra')?.tagName==='DETAILS')document.getElementById('codigo-ra').open=true;
}
show(location.hash==='#tarjeta-dron');
window.addEventListener('hashchange',loadHash);
loadHash();
abrir.addEventListener('click',e=>{
 const start=document.getElementById('mont-start');
 if(start&&!start.closest('[hidden]')){
  e.preventDefault();
  visor.dataset.abierto='true';
  start.click();
  requestAnimationFrame(()=>{
    if(!document.querySelector('#visor dialog[open]'))visor.scrollIntoView({block:'start'});
  });
 } else {visor.dataset.abierto='true';}
});
