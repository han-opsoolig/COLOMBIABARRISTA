// Pure gesture state: translation in target plane, Z yaw, and uniform scale.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const initialPlacement=()=>({x:0,y:0,angle:0,scale:1.03});
export function adjustPlacement(state,op,a=0,b=0){
 if(op==='reset')return initialPlacement();
 if(!Number.isFinite(a)||!Number.isFinite(b))return {...state};
 const next={...state};
 if(op==='move'){next.x=clamp(next.x+a,-1.1,1.1);next.y=clamp(next.y+b,-1.1,1.1);}
 if(op==='rotate')next.angle=((next.angle+a+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI;
 if(op==='zoom'&&a>0)next.scale=clamp(next.scale*a,.4,1.9);
 return next;
}
export function installModelGestures({doc,stage,controls,engine,pose,placement,THREE,isReady,apply,recalibrate}){
 let state=initialPlacement(),mode='move',points=new Map(),previous=null;
 const $=id=>doc.getElementById(id),bindings=[];
 function on(el,name,fn,opts){if(el){el.addEventListener(name,fn,opts);bindings.push(()=>el.removeEventListener(name,fn,opts));}}
 function change(op,a,b){if(!isReady())return;state=adjustPlacement(state,op,a,b);apply(state);}
 function setMode(next){mode=next;points.clear();previous=null;
  $('card-ar-move-mode')?.setAttribute('aria-pressed',String(mode==='move'));
  $('card-ar-rotate-mode')?.setAttribute('aria-pressed',String(mode==='rotate'));
  const help=$('card-ar-gesture-hint');if(help)help.textContent=mode==='move'?'Arrastra para mover · dos dedos para acercar':'Arrastra para girar · dos dedos para acercar';
 }
 const ray=new THREE.Raycaster(),normal=new THREE.Vector3(),origin=new THREE.Vector3(),plane=new THREE.Plane(),position=new THREE.Vector3(),inv=new THREE.Matrix4(),ndc=new THREE.Vector2();
 function atPlane(p){
  const rect=engine.renderer.domElement.getBoundingClientRect();
  if(!rect.width||!rect.height)return null;
  ndc.set((p.x-rect.left)/rect.width*2-1,-(p.y-rect.top)/rect.height*2+1);
  pose.updateMatrixWorld(true);engine.camera.updateMatrixWorld(true);
  origin.setFromMatrixPosition(pose.matrixWorld);normal.set(0,0,1).transformDirection(pose.matrixWorld);
  plane.setFromNormalAndCoplanarPoint(normal,origin);ray.setFromCamera(ndc,engine.camera);
  if(!ray.ray.intersectPlane(plane,position))return null;
  inv.copy(pose.matrixWorld).invert();return position.clone().applyMatrix4(inv);
 }
 const take=()=>{const a=[...points.values()];return a.length===1?{p:a[0]}:a.length>=2?{mid:{x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2},dist:Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y)}:null;};
 const point=e=>({x:e.clientX,y:e.clientY});
 function moveBetween(a,b){const v=atPlane(a),w=atPlane(b);if(v&&w)change('move',clamp(w.x-v.x,-.3,.3),clamp(w.y-v.y,-.3,.3));}
 on(stage,'pointerdown',e=>{if(!isReady()||e.button>0||points.size>=2)return;points.set(e.pointerId,point(e));previous=take();try{stage.setPointerCapture(e.pointerId);}catch{}e.preventDefault();});
 on(stage,'pointermove',e=>{if(!points.has(e.pointerId)||!isReady())return;points.set(e.pointerId,point(e));const now=take();
  if(now?.dist&&previous?.dist){change('zoom',clamp(now.dist/previous.dist,.75,1.33));}
  else if(now?.p&&previous?.p){if(mode==='rotate')change('rotate',(now.p.x-previous.p.x)*.012);else moveBetween(previous.p,now.p);}
  previous=now;e.preventDefault();
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])on(stage,event,e=>{points.delete(e.pointerId);previous=take();});
 on(stage,'wheel',e=>{if(isReady()){e.preventDefault();change('zoom',Math.exp(clamp(-e.deltaY*.001,-.25,.25)));}},{passive:false});
 on(stage,'keydown',e=>{const ops={ArrowLeft:['move',-.06,0],ArrowRight:['move',.06,0],ArrowUp:['move',0,.06],ArrowDown:['move',0,-.06],'+':['zoom',1.14],'-':['zoom',.88],q:['rotate',-.26],e:['rotate',.26]};if(ops[e.key]&&isReady()){e.preventDefault();change(...ops[e.key]);}});
 on($('card-ar-move-mode'),'click',()=>setMode('move'));on($('card-ar-rotate-mode'),'click',()=>setMode('rotate'));
 for(const [id,op,a,b] of [['card-ar-left','rotate',-.26,0],['card-ar-right','rotate',.26,0],['card-ar-smaller','zoom',.85,0],['card-ar-larger','zoom',1.18,0],['card-ar-center','reset',0,0]])on($(id),'click',()=>change(op,a,b));
 on($('card-ar-recalibrate'),'click',()=>{points.clear();previous=null;recalibrate();});
 if(controls)controls.hidden=false;apply(state);setMode('move');
 return {dispose:()=>{for(const f of bindings)f();points.clear();if(controls)controls.hidden=true;},reset:()=>{state=initialPlacement();apply(state);}};
}
