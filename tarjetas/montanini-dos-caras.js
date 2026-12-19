const datos=document.getElementById('tarjeta-datos');
const dron=document.getElementById('tarjeta-dron');
const flip=document.getElementById('tarjeta-flip');
const estado=document.getElementById('tarjeta-estado');
const scan=document.getElementById('codigo-ra');
let isDrone=false;
function show(value){
  isDrone=value;
  datos.hidden=value;dron.hidden=!value;
  flip.textContent=value?'Voltear tarjeta: datos y maqueta 3D':'Voltear tarjeta: vista dron';
  estado.textContent=value?'Cara de vista dron':'Cara de datos';
}
function followHash(){
  if(location.hash==='#codigo-ra')scan.open=true;
  if(location.hash==='#visor')show(false);
  if(location.hash==='#tarjeta-dron')show(true);
}
show(false);
flip.hidden=false;
flip.addEventListener('click',()=>show(!isDrone));
window.addEventListener('hashchange',followHash);
followHash();
