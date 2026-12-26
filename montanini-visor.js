import {stadiumFullscreen} from './stadium-fullscreen.js';

const start = document.getElementById('mont-start');
const canvas = document.getElementById('mont-canvas');
const picture = document.getElementById('mont-foto');
const actions = document.getElementById('mont-actions');
const tools = document.getElementById('mont-tools');
const status = document.getElementById('mont-status');
const hint = document.getElementById('mont-hint');

if (start && canvas && picture && actions && tools && status && hint) {
  const useR02=canvas.dataset?.montModel==='r02';
  let viewer, request, busy = false, revision = 0;
  const setActive = active => {
    canvas.hidden = !active;
    picture.hidden = active;
    tools.hidden = !active;
    hint.hidden = active;
    start.textContent = active ? 'Volver a la imagen' : 'Abrir vista 3D';
  };
  const close = (message) => {
    revision++;
    request?.abort();request=undefined;
    busy=false;
    start.removeAttribute('aria-disabled');
    const focusControls = tools.contains(document.activeElement);
    viewer?.dispose();
    viewer = undefined;
    setActive(false);
    fullscreen.close();
    status.textContent = message;
    if (focusControls) start.focus();
  };
  const fullscreen=stadiumFullscreen({stage:canvas.parentElement,tools,status,trigger:start,
    close:()=>close('Imagen del modelo disponible.')});
  actions.hidden = false;
  start.addEventListener('click', async () => {
    if (busy) return;
    if (viewer) {
      close('Imagen del modelo disponible.');
      return;
    }
    busy = true;
    const actual=++revision, pending=new AbortController();
    request=pending;
    const mobile=fullscreen.open();
    start.setAttribute('aria-disabled', 'true');
    status.textContent = 'Cargando la maqueta del estadio…';
    try {
      const { mount } = useR02?await import('./montanini-r02-viewer.mjs?v=1'):await import('./montanini-webgl.js?v=r01-2');
      if(actual!==revision)return;
      const loaded=await mount(canvas, () => {if(actual===revision)close('Se interrumpió la vista 3D. Puedes volver a intentarlo o seguir con la imagen.');},undefined,pending.signal);
      if(actual!==revision){loaded.dispose();return;}
      viewer=loaded;
      setActive(true);
      const rendered=viewer.draw();
      if(useR02&&rendered!==true)throw Error('Sin primer fotograma R02');
      if(useR02){status.textContent=viewer.mode==='canvas2d'?'Modelo 3D R02 listo · modo de compatibilidad. Usa los controles para girar o acercar.':'Modelo 3D R02 listo. Arrastra para girar y usa controles o dos dedos para acercar.';return;}
      status.textContent = mobile?'Modelo 3D listo. Arrastra para girar y usa dos dedos para acercar o alejar.':'Modelo 3D listo. Arrastra para girar o usa los botones. Puedes volver a la imagen en cualquier momento.';
    } catch {
      if(actual===revision)close('No se pudo abrir la vista 3D en este navegador. La imagen del modelo sigue disponible.');
    } finally {
      if(actual===revision){request=undefined;busy=false;start.removeAttribute('aria-disabled');}
    }
  });
  tools.addEventListener('click', event => {
    const action = event.target.closest('button[data-mont-action]')?.dataset.montAction;
    if (action && viewer) viewer.adjust(action);
  });
}
