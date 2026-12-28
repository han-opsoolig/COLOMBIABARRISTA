'use strict';
(() => {
  const root=document.querySelector('.cb-home-carousel'), intro=document.getElementById('public-intro');
  if(!root||!intro)return;
  let slides=[...root.querySelectorAll('[data-slide]')];const select=root.querySelector('#cb-vitrina-select'), toggle=root.querySelector('.cb-vitrina-toggle');
  let dots=[...root.querySelectorAll('[data-cb-slide-dot]')];
  if(!slides.length||!select||!toggle)return;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let userPaused=motion.matches||navigator.connection?.saveData===true, timer=null, hover=false, focus=false;
  const current=()=>Math.max(0,slides.findIndex(s=>!s.hidden));
  const visible=()=>!intro.hidden&&intro.dataset.cbView==='home'&&!document.hidden;
  function stopTimer(){if(timer!==null){clearTimeout(timer);timer=null;}}
  function dispose(m){if(m.dataset.objectUrl){if(m.tagName==='VIDEO')m.pause();m.removeAttribute('src');URL.revokeObjectURL(m.dataset.objectUrl);delete m.dataset.objectUrl;}m.dataset.loading='';}
  async function sponsorMedia(m,slide){
    if(m.dataset.objectUrl||m.dataset.loading==='1'||!window.CBPortalSponsors)return;
    m.dataset.loading='1';
    const blob=await window.CBPortalSponsors.media(m.dataset.sponsorMedia,m.dataset.sponsorType).catch(()=>null);
    if(m.dataset.loading!=='1'||slide.hidden||!visible()||!m.isConnected){m.dataset.loading='';return;}
    m.dataset.loading='';
    if(!blob)return;
    const u=URL.createObjectURL(blob);m.dataset.objectUrl=u;m.src=u;
    if(m.tagName==='VIDEO'&&!userPaused)m.play().catch(()=>{});
  }
  function update(){
    stopTimer();
    slides=[...root.querySelectorAll('[data-slide]')];dots=[...root.querySelectorAll('[data-cb-slide-dot]')];
    const at=current();select.value=String(at);const count=root.querySelector('.cb-vitrina-count');if(count)count.textContent=(at+1)+'/'+slides.length;
    toggle.textContent=userPaused?'▶':'Ⅱ';
    toggle.setAttribute('aria-label',userPaused?'Reproducir vitrina':'Pausar vitrina');
    toggle.setAttribute('aria-pressed',String(userPaused));
    slides.forEach((slide,i)=>{
      const sponsor=slide.querySelector('[data-sponsor-media]');
      if(sponsor){
        if(i!==at||!visible()){dispose(sponsor);return;}
        if(sponsor.tagName==='VIDEO'&&userPaused){sponsor.pause();return;}
        if(sponsor.dataset.objectUrl){if(sponsor.tagName==='VIDEO')sponsor.play().catch(()=>{});}else void sponsorMedia(sponsor,slide);
        return;
      }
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
