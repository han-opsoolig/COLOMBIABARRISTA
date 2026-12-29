'use strict';
(() => {
  const header = document.querySelector('#public-header');
  const root = document.querySelector('#public-intro .cb-home-carousel');
  const themeToggle = header?.querySelector('.cb-theme-toggle');
  const menuToggle = header?.querySelector('.cb-nav-toggle');
  const nav = header?.querySelector('#cb-public-nav');
  if (!header || !root || !themeToggle || !menuToggle || !nav) return;
  const themeKey = 'cb-public-theme-v1';
  const applyTheme = theme => {
    const dark = theme === 'dark';
    document.body.dataset.cbTheme = dark ? 'dark' : 'light';
    themeToggle.setAttribute('aria-pressed', String(dark));
    themeToggle.setAttribute('aria-label', dark ? 'Activar modo claro' : 'Activar modo oscuro');
  };
  let theme = 'dark';
  try { if (localStorage.getItem(themeKey) === 'light') theme = 'light'; } catch (_) {}
  applyTheme(theme);
  themeToggle.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    try { localStorage.setItem(themeKey, theme); } catch (_) {}
  });
  const setMenu = open => {
    nav.dataset.expanded = String(open);
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Cerrar navegación' : 'Abrir navegación');
  };
  menuToggle.addEventListener('click', () => setMenu(menuToggle.getAttribute('aria-expanded') !== 'true'));
  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  header.addEventListener('keydown', e => { if(e.key === 'Escape' && menuToggle.getAttribute('aria-expanded') === 'true') {setMenu(false); menuToggle.focus();} });
  let slides = [...root.querySelectorAll('[data-slide]')];
  let dots = [...root.querySelectorAll('[data-cb-slide-dot]')];
  let active = 0;
  const show = index => {
    active = (index + slides.length) % slides.length;
    slides.forEach((slide,i) => slide.hidden = i !== active);
    dots.forEach((dot,i) => i === active ? dot.setAttribute('aria-current','true') : dot.removeAttribute('aria-current'));
    if(typeof CustomEvent === 'function')root.dispatchEvent?.(new CustomEvent('cb-vitrina-change',{detail:{active}}));
  };
  root.querySelectorAll('[data-cb-slide-step]').forEach(btn => btn.addEventListener('click', () => show(active + Number(btn.dataset.cbSlideStep))));
  dots.forEach((dot,i) => dot.addEventListener('click', () => show(i)));
  show(0);
  // Approved sponsor insertions never replace the original public editorial slides.
  let sponsorItems=[],editorialItems=[],sponsorKey='',editorialKey='';
  function rebuildDynamic(){
    const items=sponsorItems;
    const rail=root.querySelector?.('.cb-home-slides'),dotRail=root.querySelector?.('.cb-home-dots'),picker=root.querySelector?.('#cb-vitrina-select');
    if(!rail||!dotRail||!picker||!Array.isArray(items))return;
    const old=slides[active];
    rail.querySelectorAll('[data-sponsored],[data-editorial-slide]').forEach(node=>{
      const media=node.querySelector('[data-sponsor-media]');
      if(media?.dataset.objectUrl)URL.revokeObjectURL(media.dataset.objectUrl);
      node.remove();
    });
    const editorial=[...rail.querySelectorAll('[data-slide]')];
    const safeUrl=x=>{try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^(?:[a-z\d-]+\.)+[a-z]{2,63}$/i.test(u.hostname)&&!/(?:^|\.)(local|internal|localhost)$/i.test(u.hostname)?u.href:null}catch(_){return null}};
    const ordered=items.slice(0,6).filter(x=>x&&typeof x.title==='string'&&x.title.length<=100&&typeof x.summary==='string'&&x.summary.length<=240&&typeof x.name==='string'&&x.name.length<=80&&safeUrl(x.href)&&/^assets\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|mp4)$/.test(x.media_path)&&['image','video'].includes(x.media_type)).sort((a,b)=>a.sort_order-b.sort_order);
    ordered.forEach((item,i)=>{
      const a=document.createElement('article');a.className='cb-home-slide';a.dataset.sponsored='true';a.dataset.slide='0';a.dataset.cbTopic='sponsor';a.hidden=true;
      const label=document.createElement('span');label.className='cb-sponsored-label';label.textContent='Patrocinado · '+item.name;a.append(label);
      const medium=document.createElement(item.media_type==='video'?'video':'img');
      medium.className=item.media_type==='video'?'cb-banner-video':'cb-sponsor-image';medium.dataset.sponsorMedia=item.media_path;medium.dataset.sponsorType=item.media_type;
      if(item.media_type==='video'){medium.muted=true;medium.playsInline=true;medium.loop=true;medium.preload='none';medium.setAttribute('aria-hidden','true');}else medium.alt=item.name;
      a.append(medium);
      const copy=document.createElement('div');copy.className='cb-home-copy';const title=document.createElement('h2');title.textContent=item.title;const desc=document.createElement('p');desc.textContent=item.summary;
      const link=document.createElement('a');link.className='cb-home-cta';link.href=safeUrl(item.href);link.target='_blank';link.rel='sponsored noopener noreferrer';link.textContent='Conocer patrocinador ↗';copy.append(title,desc,link);a.append(copy);
      const after=editorial[Math.min(editorial.length-1,2+i*3)];after?.after(a);
    });
    for(const entry of editorialItems.slice(0,6)){
      if(typeof entry.title!=='string'||entry.title.length>100||typeof entry.summary!=='string'||entry.summary.length>1200)continue;
      const a=document.createElement('article');a.className='cb-home-slide';a.dataset.editorialSlide='true';a.dataset.slide='0';a.dataset.cbTopic='editorial';a.hidden=true;
      if(typeof entry.image==='string'&&/^\.\/[\w.-]+\.webp$/.test(entry.image)){const img=document.createElement('img');img.src=entry.image;img.alt='Recurso editorial de Colombia Barrista';img.loading='lazy';a.append(img);}
      const copy=document.createElement('div');copy.className='cb-home-copy';const title=document.createElement('h2');title.textContent=entry.title;const desc=document.createElement('p');desc.textContent=entry.summary;copy.append(title,desc);
      if(typeof entry.url==='string'&&(/^(\/(?!\/)|#)/.test(entry.url)||/^https:\/\/(www\.)?(youtube\.com|instagram\.com|tiktok\.com|facebook\.com)\//.test(entry.url))){const link=document.createElement('a');link.href=entry.url;link.className='cb-home-cta';link.textContent='Conoce más';if(entry.url.startsWith('https://')){link.target='_blank';link.rel='noopener noreferrer';}copy.append(link);}a.append(copy);rail.append(a);
    }
    slides=[...rail.querySelectorAll('[data-slide]')];dotRail.replaceChildren();picker.replaceChildren();
    slides.forEach((slide,i)=>{
      slide.dataset.slide=String(i);
      const title=slide.querySelector('h1,h2')?.textContent?.trim()||('Banner '+(i+1));
      slide.setAttribute('aria-label',(i+1)+' de '+slides.length+': '+title);
      const opt=document.createElement('option');opt.value=String(i);opt.textContent=(slide.dataset.sponsored?'Patrocinado · ':'')+title;picker.append(opt);
      const dot=document.createElement('button');dot.type='button';dot.dataset.cbSlideDot=String(i);dot.setAttribute('aria-label',opt.textContent);dot.addEventListener('click',()=>show(i));dotRail.append(dot);
    });dots=[...dotRail.querySelectorAll('[data-cb-slide-dot]')];show(Math.max(0,slides.indexOf(old)));
  }
  if(typeof window==='object'){
    window.CBSponsorCarousel=Object.freeze({setSponsors(items){if(!Array.isArray(items))return;const k=JSON.stringify(items);if(k===sponsorKey)return;sponsorKey=k;sponsorItems=items;rebuildDynamic();}});
    window.CBPublicCarousel=Object.freeze({setEditorial(items){if(!Array.isArray(items))return;const k=JSON.stringify(items);if(k===editorialKey)return;editorialKey=k;editorialItems=items;rebuildDynamic();}});
  }
  // A swipe is navigation; a tap on the banner is the existing destination link.
  let gesture = null, suppressUntil = 0;
  root.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.pointerType === 'mouse' || e.target.closest('button, select, .cb-ball-history')) return;
    gesture = { id:e.pointerId, x:e.clientX, y:e.clientY };
  });
  root.addEventListener('pointercancel', () => { gesture = null; });
  root.addEventListener('pointerup', e => {
    if (!gesture || gesture.id !== e.pointerId) return;
    const dx=e.clientX-gesture.x, dy=e.clientY-gesture.y;
    gesture=null;
    if (Math.abs(dx)>=40 && Math.abs(dx)>Math.abs(dy)*1.35) {
      show(active+(dx<0?1:-1));
      suppressUntil=Date.now()+450;
    }
  });
  root.addEventListener('click', e => {
    if(Date.now()<suppressUntil && !e.target.closest('button, select, .cb-ball-history')) {
      e.preventDefault();e.stopPropagation();suppressUntil=0;
    }
  }, true);
  root.addEventListener('keydown', e => {
    if(e.key==='ArrowLeft'||e.key==='ArrowRight') {
      e.preventDefault();show(active+(e.key==='ArrowRight'?1:-1));
    }
  });
  // Public navigation uses real existing hash destinations, never role or auth state.
  const intro=document.querySelector('#public-intro');
  const detail=intro?.querySelector?.('[data-cb-detail]');
  if(detail){
    const sections=()=>[...detail.querySelectorAll(':scope > section, :scope > aside')];
    const navLinks=[...intro.querySelectorAll('.cb-bottom-nav a')];
    const resolveSection=hash=>{
      if(!hash||hash==='#contenido-principal')return null;
      const id=hash.slice(1);
      const node=document.getElementById(id);
      return sections().find(section=>section===node||section.contains(node))||null;
    };
    const route=(scroll=false)=>{
      const hash=window.location.hash;
      const section=resolveSection(hash);
      const auth=hash==='#auth-section';
      intro.dataset.cbView=section?'detail':auth?'auth':'home';
      sections().forEach(item=>item.toggleAttribute('data-cb-current',item===section));
      navLinks.forEach(link=>{
        const href=link.getAttribute('href');
        const current=section ? resolveSection(href)===section : auth ? href==='#auth-section' : href==='#contenido-principal';
        if(current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
      });
      if(scroll&&!intro.hidden && !auth){
        if(hash==='#cb-home-categories')document.getElementById('cb-home-categories')?.scrollIntoView({block:'start',behavior:'instant'});else window.scrollTo({top:0,left:0,behavior:'instant'});
        if(section){
          const heading=section.querySelector('h2,h3');
          if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});}
        }
      }
      if(scroll&&!intro.hidden&&auth)document.getElementById('auth-section')?.scrollIntoView({block:'start'});
    };
    window.addEventListener('hashchange',()=>route(true));
    // Existing session code uses replaceState on logout; update only public layout.
    new MutationObserver(()=>{if(!intro.hidden)route(false);}).observe(intro,{attributes:true,attributeFilter:['hidden']});
    route(false);
  }
  const searchToggle=header.querySelector('.cb-search-toggle');
  if(searchToggle){
    const panel=header.querySelector('#cb-search-panel'), input=header.querySelector('#cb-content-search'), results=header.querySelector('#cb-search-results');
    if(panel&&input&&results){
      const choices=[...document.querySelectorAll('.cb-home-shortcuts a, #cb-public-nav a, .cb-feature-grid a, .cb-bottom-nav a')];
      const normalized=s=>s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
      function render(){
        const query=normalized(input.value.trim());results.replaceChildren();
        const seen=new Set();let count=0;
        for(const source of choices){const label=source.textContent.trim();const href=source.getAttribute('href');if(!href||!/^\/(?!\/)|^#/.test(href)||seen.has(href)||!normalized(label).includes(query)||count>=12)continue;seen.add(href);count++;
          const li=document.createElement('li'), link=document.createElement('a');link.textContent=label;link.href=href;
          if(source.dataset.authMode)link.dataset.authMode=source.dataset.authMode;
          link.addEventListener('click',()=>{panel.hidden=true;searchToggle.setAttribute('aria-expanded','false');});li.append(link);results.append(li);
        }
        if(!count){const li=document.createElement('li');li.textContent='No se encontraron secciones.';results.append(li);}
      }
      searchToggle.addEventListener('click',()=>{panel.hidden=!panel.hidden;searchToggle.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){render();input.focus();}});
      input.addEventListener('input',render);
      panel.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.hidden=true;searchToggle.setAttribute('aria-expanded','false');searchToggle.focus();}});
    }
  }
})();
