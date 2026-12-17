/* Optional pointer shortcut; six linked city stops remain the keyboard controls. */
(() => {
 'use strict';
 const map=document.getElementById('ruta-barrista');if(!map)return;
 const links=new Map([...map.querySelectorAll('[data-ruta-city]')].map(a=>[a.dataset.rutaCity,a]));
 for(const pin of map.querySelectorAll('[data-ruta-pin]')){
  const link=links.get(pin.dataset.rutaPin);if(!link)continue;
  pin.addEventListener('click',()=>link.click());pin.classList.add('cb-route-pin--tappable');
 }
})();
