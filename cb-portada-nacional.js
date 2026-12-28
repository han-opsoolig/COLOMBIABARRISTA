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
  let theme = 'light';
  try { if (localStorage.getItem(themeKey) === 'dark') theme = 'dark'; } catch (_) {}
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
  const slides = [...root.querySelectorAll('[data-slide]')];
  const dots = [...root.querySelectorAll('[data-cb-slide-dot]')];
  let active = 0;
  const show = index => {
    active = (index + slides.length) % slides.length;
    slides.forEach((slide,i) => slide.hidden = i !== active);
    dots.forEach((dot,i) => i === active ? dot.setAttribute('aria-current','true') : dot.removeAttribute('aria-current'));
  };
  root.querySelectorAll('[data-cb-slide-step]').forEach(btn => btn.addEventListener('click', () => show(active + Number(btn.dataset.cbSlideStep))));
  dots.forEach((dot,i) => dot.addEventListener('click', () => show(i)));
  show(0);
})();
