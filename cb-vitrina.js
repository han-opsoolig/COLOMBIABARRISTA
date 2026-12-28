'use strict';
(() => {
  const root=document.querySelector('.cb-home-carousel'), intro=document.getElementById('public-intro');
  if(!root||!intro)return;
  const slides=[...root.querySelectorAll('[data-slide]')], select=root.querySelector('#cb-vitrina-select'), toggle=root.querySelector('.cb-vitrina-toggle');
  const dots=[...root.querySelectorAll('[data-cb-slide-dot]')];
  if(!slides.length||!select||!toggle)return;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let userPaused=motion.matches||navigator.connection?.saveData===true, timer=null, hover=false, focus=false;
  const current=()=>Math.max(0,slides.findIndex(s=>!s.hidden));
  const visible=()=>!intro.hidden&&intro.dataset.cbView==='home'&&!document.hidden;
  function stopTimer(){if(timer!==null){clearTimeout(timer);timer=null;}}
  function update(){
    stopTimer();
    const at=current();select.value=String(at);
    toggle.textContent=userPaused?'▶':'Ⅱ';
    toggle.setAttribute('aria-label',userPaused?'Reproducir vitrina':'Pausar vitrina');
    toggle.setAttribute('aria-pressed',String(userPaused));
    slides.forEach((slide,i)=>{
      const v=slide.querySelector('video[data-video-src]');
      if(!v)return;
      if(i!==at||userPaused||!visible()){v.pause();return;}
      if(!v.hasAttribute('src'))v.src=v.dataset.videoSrc;
      v.play().catch(()=>{ /* poster remains when media playback is blocked */ });
    });
    if(!userPaused&&visible()&&!hover&&!focus)timer=setTimeout(()=>dots[(at+1)%dots.length]?.click(),7000);
  }
  select.addEventListener('change',()=>dots[Number(select.value)]?.click());
  toggle.addEventListener('click',()=>{userPaused=!userPaused;update();});
  root.addEventListener('cb-vitrina-change',update);
  root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hover=true;stopTimer();}});
  root.addEventListener('pointerleave',()=>{hover=false;update();});
  root.addEventListener('focusin',()=>{focus=true;stopTimer();});
  root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget)){focus=false;update();}});
  document.addEventListener('visibilitychange',update);
  window.addEventListener('hashchange',update);
  motion.addEventListener?.('change',e=>{if(e.matches){userPaused=true;update();}});
  new MutationObserver(update).observe(intro,{attributes:true,attributeFilter:['hidden','data-cb-view']});
  update();
})();
