'use strict';
(() => {
 const b=document.body;if(!b?.classList.contains('cb-public-destination'))return;
 let t='dark';try{if(localStorage.getItem('cb-public-theme-v1')==='light')t='light';}catch(_){}
 const bar=document.querySelector('.cb-return-strip');if(!bar)return;
 const button=document.createElement('button');button.type='button';button.className='cb-destination-theme';
 function apply(){b.dataset.cbTheme=t;button.textContent=t==='dark'?'☀ Claro':'☾ Oscuro';button.setAttribute('aria-pressed',String(t==='dark'));}
 button.addEventListener('click',()=>{t=t==='dark'?'light':'dark';apply();try{localStorage.setItem('cb-public-theme-v1',t);}catch(_){}});
 bar.append(button);apply();
})();
