(() => {
 'use strict';
 const root=document.getElementById('ruta-barrista');
 if(!root)return;
 const links=[...root.querySelectorAll('[data-ruta-city]')];
 const pins=[...root.querySelectorAll('[data-ruta-pin]')];
 const cards=[...root.querySelectorAll('[data-ruta-card]')];
 const ids=new Set(cards.map(x=>x.dataset.rutaCard));
 if(links.length===0||!links.every(x=>ids.has(x.dataset.rutaCity)))return;
 function select(id){
  if(!ids.has(id))return;
  for(const a of links){
   if(a.dataset.rutaCity===id)a.setAttribute('aria-current','true');
   else a.removeAttribute('aria-current');
  }
  for(const c of cards)c.hidden=c.dataset.rutaCard!==id;
  for(const p of pins)p.classList.toggle('is-active',p.dataset.rutaPin===id);
 }
 for(const a of links)a.addEventListener('click',e=>{
  if(e.button!==0||e.metaKey||e.altKey||e.ctrlKey||e.shiftKey)return;
  e.preventDefault();select(a.dataset.rutaCity);
 });
 const hashChoice=()=>location.hash.slice(1).replace(/^ruta-/,'');
 window.addEventListener('hashchange',()=>select(hashChoice()));
 select(ids.has(hashChoice())?hashChoice():links[0].dataset.rutaCity);
})();
