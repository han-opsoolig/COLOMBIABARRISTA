const start = document.getElementById('mont-start');
const canvas = document.getElementById('mont-canvas');
const picture = document.getElementById('mont-foto');
const actions = document.getElementById('mont-actions');
const tools = document.getElementById('mont-tools');
const status = document.getElementById('mont-status');
const hint = document.getElementById('mont-hint');

if (start && canvas && picture && actions && tools && status && hint) {
  let viewer, busy = false;
  const setActive = active => {
    canvas.hidden = !active;
    picture.hidden = active;
    tools.hidden = !active;
    hint.hidden = active;
    start.textContent = active ? 'Volver a la imagen' : 'Abrir vista 3D';
  };
  const close = (message) => {
    const focusControls = tools.contains(document.activeElement);
    viewer?.dispose();
    viewer = undefined;
    setActive(false);
    status.textContent = message;
    if (focusControls) start.focus();
  };
  actions.hidden = false;
  start.addEventListener('click', async () => {
    if (busy) return;
    if (viewer) {
      close('Imagen del modelo disponible.');
      return;
    }
    busy = true;
    start.setAttribute('aria-disabled', 'true');
    status.textContent = 'Cargando la maqueta del estadio…';
    try {
      const { mount } = await import('./montanini-webgl.js?v=r01-2');
      viewer = await mount(canvas, () => close('Se interrumpió la vista 3D. Puedes volver a intentarlo o seguir con la imagen.'));
      setActive(true);
      viewer.draw();
      status.textContent = 'Modelo 3D listo. Arrastra para girar o usa los botones. Puedes volver a la imagen en cualquier momento.';
    } catch {
      close('No se pudo abrir la vista 3D en este navegador. La imagen del modelo sigue disponible.');
    } finally {
      busy = false;
      start.removeAttribute('aria-disabled');
    }
  });
  tools.addEventListener('click', event => {
    const action = event.target.closest('button[data-mont-action]')?.dataset.montAction;
    if (action && viewer) viewer.adjust(action);
  });
}
