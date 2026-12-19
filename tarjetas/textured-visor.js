import {loadTexturedGLB} from './textured-glb.mjs';

export async function mountTextured(stage,path,label,signal){
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(signal?.aborted)abort();
  else signal?.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(()=>controller.abort(),20000);
  let viewer, src;
  const dispose=()=>{
    controller.abort();
    if(viewer){viewer.removeAttribute('src');viewer.remove();}
    if(src)URL.revokeObjectURL(src);
    viewer=src=null;
  };
  try{
    const blob=await loadTexturedGLB(path,controller.signal);
    await import('./model-viewer-4.4.0.min.js');
    if(controller.signal.aborted)throw new Error('Tiempo de carga agotado');
    const model=document.createElement('model-viewer');
    viewer=model;
    model.className='venue-textured venue-textured--loading';
    model.setAttribute('alt',label);
    model.setAttribute('camera-controls','');
    model.setAttribute('touch-action',stage.closest('.cb-stadium-dialog[open]')?'none':'pan-y');
    model.setAttribute('environment-image','neutral');
    model.setAttribute('interaction-prompt','none');
    model.setAttribute('loading','eager');
    model.setAttribute('reveal','auto');
    const ready=new Promise((resolve,reject)=>{
      const options={once:true,signal:controller.signal};
      model.addEventListener('load',resolve,options);
      model.addEventListener('error',()=>reject(new Error('Renderizado no disponible')),options);
      controller.signal.addEventListener('abort',()=>reject(new Error('Tiempo de carga agotado')),{once:true});
    });
    src=URL.createObjectURL(blob);
    model.setAttribute('src',src);
    stage.append(model);
    await ready;
    const startOrbit=model.getCameraOrbit(), startFov=model.getFieldOfView();
    const adjust=action=>{
      const {theta,phi,radius}=model.getCameraOrbit();
      if(action==='reset'){
        model.cameraOrbit=startOrbit.theta+'rad '+startOrbit.phi+'rad '+startOrbit.radius+'m';
        model.fieldOfView=startFov+'deg';
      }else if(action==='left'||action==='right'){
        model.cameraOrbit=(theta+(action==='left'?-.35:.35))+'rad '+phi+'rad '+radius+'m';
      }else if(action==='in'||action==='out'){
        const f=Math.min(65,Math.max(12,model.getFieldOfView()*(action==='in'?.82:1.21)));
        model.fieldOfView=f+'deg';
      }
      model.jumpCameraToGoal();
    };
    return {draw(){model.classList.remove('venue-textured--loading');},adjust,dispose};
  }catch(error){dispose();throw error;}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort);}
}
