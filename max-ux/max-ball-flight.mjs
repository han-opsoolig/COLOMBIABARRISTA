import * as THREE from '/max-caiman/vendor/build/three.module.min.js';
import {GLTFLoader} from '/max-caiman/vendor/examples/jsm/loaders/GLTFLoader.js';
import {HISTORICAL_BALLS} from '/max-caiman/world-cup-balls.mjs';
export const BALL_ORDER=Object.freeze(HISTORICAL_BALLS.map(b=>String(b.year)));
export const ballAsset=i=>'/ball-'+BALL_ORDER[((i%BALL_ORDER.length)+BALL_ORDER.length)%BALL_ORDER.length]+'.svg';
export function flightPoint(a,b,p){const u=Math.max(0,Math.min(1,p)),q=u*u*(3-2*u);return {x:a.x+(b.x-a.x)*q,y:a.y+(b.y-a.y)*q-Math.min(52,Math.hypot(b.x-a.x,b.y-a.y)*.16)*Math.sin(Math.PI*u)}}
// Retain the full rendered historical-ball artwork. Its stationary center belongs
// beside Max's shoes and outside the explanation's readable/control rectangles.
export function ballOrigin({foot,slot,target,avoid=[],width,height,radius=48}={}){
 const W=Math.max(1,Number(width)||1),H=Math.max(1,Number(height)||1),R=Math.max(1,Math.min(Number(radius)||48,W/2,H/2)),gap=3;
 const bound=(v,max)=>max<=2*(R+gap)?max/2:Math.max(R+gap,Math.min(max-R-gap,v));
 const safe=p=>({x:bound(p.x,W),y:bound(p.y,H)});
 const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
 const box=r=>r&&Number.isFinite(r.left)&&Number.isFinite(r.top)&&r.width>0&&r.height>0?{left:r.left,top:r.top,right:r.left+r.width,bottom:r.top+r.height,width:r.width,height:r.height}:null;
 const rect=box(slot),targetRect=box(target);
 const blocked=Array.from(avoid||[]).map(box).filter(Boolean);
 if(targetRect)blocked.push(targetRect);
 const ref=valid(foot)?foot:rect?{x:rect.left+rect.width*.55,y:rect.bottom-Math.min(5,rect.height*.08)}:{x:(target?.left??W/2)+40,y:(target?.bottom??H/2)+45};
 const aim=targetRect?targetRect.left+targetRect.width/2:W/2,dir=aim>=ref.x?1:-1;
 const torso=rect?{left:rect.left+rect.width*.12,right:rect.right-rect.width*.12,top:rect.top,bottom:rect.bottom-rect.height*.28}:null;
 const controlBuffer=12,nearY=ref.y-R*.27-8,options=[];
 // In narrow modal layouts the avatar has a dedicated vertical band between
 // caption and buttons. Stay in that band rather than moving below the feet
 // into registration or navigation buttons just to avoid the model.
 const bandMargin=rect?Math.min(controlBuffer,Math.max(gap,(rect.height-2*R)/2)):gap;
 const bandFits=rect&&rect.height>=2*(R+bandMargin),bandY=bandFits?Math.max(rect.top+R+bandMargin,Math.min(rect.bottom-R-bandMargin,nearY)):nearY;
 const ys=[bandY,nearY];
 if(rect){ys.push(rect.top+R+bandMargin,rect.bottom-R-bandMargin,rect.bottom+R+controlBuffer)}
 for(const b of blocked){ys.push(b.top-R-controlBuffer,b.bottom+R+controlBuffer)}
 for(const side of [dir,-dir]){
  const xs=[ref.x+side*(R+Math.min(24,rect?.width*.2||12))];
  if(torso)xs.push(side<0?torso.left-R-gap:torso.right+R+gap);
  for(const x of xs)for(const y of ys)options.push({x,y,side});
 }
 if(rect)options.push({x:ref.x+dir*R*.32,y:rect.bottom+R+gap,side:dir});
 const overlap=(p,b,pad=gap)=>Math.max(0,Math.min(p.x+R,b.right+pad)-Math.max(p.x-R,b.left-pad))*Math.max(0,Math.min(p.y+R,b.bottom+pad)-Math.max(p.y-R,b.top-pad));
 const score=p=>{
  const controls=blocked.reduce((sum,b)=>sum+overlap(p,b,controlBuffer),0),body=torso?overlap(p,torso):0;
  const outsideBand=bandFits?Math.max(0,rect.top+R+bandMargin-p.y,p.y-(rect.bottom-R-bandMargin)):0;
  return controls*1000000+body*1000+outsideBand*250+Math.hypot(p.x-ref.x,p.y-ref.y)+(p.side===dir?0:8);
 };
 const candidates=options.map(p=>{const point={...safe(p),side:p.side};return {...point,cost:score(point)}}).sort((a,b)=>a.cost-b.cost);
 return {x:candidates[0].x,y:candidates[0].y};
}
export function createBallFlight(d=document,w=window){
 let renderer=null,scene,camera,holder=null,shown=null,frame=null,controller=null,impact=null,fetching=new Set(),keep=new Set(),modelCache=new Map(),origin=null,anchorObserver=null,anchorCleanup=null;
 const loader=new GLTFLoader();
 function ensure(){if(renderer)return true;try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(w.devicePixelRatio||1,1.5));renderer.setSize(104,104,false);renderer.setClearColor(0,0);scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(42,1,.1,10);camera.position.z=3.1;scene.add(new THREE.HemisphereLight(0xffffee,0xbda48a,2.2));const l=new THREE.DirectionalLight(0xffffff,1.8);l.position.set(3,4,5);scene.add(l);return true}catch{return false}}
 function unload(o){o?.traverse?.(x=>{if(x.geometry)x.geometry.dispose();const list=Array.isArray(x.material)?x.material:[x.material];for(const m of list)if(m){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}})}
 const id=i=>BALL_ORDER[((i%BALL_ORDER.length)+BALL_ORDER.length)%BALL_ORDER.length];
 function prepare(i,modelReady){return;/* tour uses real pre-rendered model angles, GLB is reserved for the authenticated museum */if(!modelReady||!ensure())return;keep=new Set([id(i),id(i+1)]);for(const [k,o] of modelCache)if(!keep.has(k)){if(shown===o){scene.remove(o);shown=null}unload(o);modelCache.delete(k)};for(const k of keep){if(modelCache.has(k)||fetching.has(k))continue;fetching.add(k);loader.load(new URL('/max-caiman/balls/ball-'+k+'.glb',import.meta.url).href,g=>{fetching.delete(k);let o=g.scene;if(!keep.has(k)){unload(o);return}let box=new THREE.Box3().setFromObject(o),size=box.getSize(new THREE.Vector3()).length();const scale=1.55/Math.max(.01,Math.max(...box.getSize(new THREE.Vector3()).toArray()));o.scale.multiplyScalar(scale);const c=box.getCenter(new THREE.Vector3());o.position.sub(c.multiplyScalar(scale));modelCache.set(k,o);if(holder?.dataset.year===k){draw(k,0);}},undefined,()=>fetching.delete(k))}}
 function draw(k,ms){const o=modelCache.get(k);if(!o||!holder||!renderer)return false;if(shown!==o){if(shown)scene.remove(shown);shown=o;scene.add(o);holder.replaceChildren(renderer.domElement)}o.rotation.y=ms*.009;o.rotation.z=ms*.003;renderer.setSize(holder.clientWidth||104,holder.clientWidth||104,false);renderer.render(scene,camera);return true}
 function cancelAnchor(){anchorObserver?.disconnect();anchorObserver=null;anchorCleanup?.();anchorCleanup=null}
 function drop(){cancelAnchor();holder?.remove();holder=null;origin=null;if(shown){scene?.remove(shown);shown=null}}
 function stop(){controller?.abort();controller=null;if(frame!==null)w.cancelAnimationFrame(frame);frame=null;drop();impact?.remove();impact=null}
 function ballSize(){const r=holder?.getBoundingClientRect?.();return Math.max(holder?.clientWidth||0,holder?.clientHeight||0,r?.width||0,r?.height||0)||96}
 function position(p){if(!holder)return;const n=ballSize();holder.style.transform='translate3d('+(p.x-n/2)+'px,'+(p.y-n/2)+'px,0)'}
 const protectedSelector='.cb-max-tour-modal-title,.cb-max-tour-modal-description,.cb-max-tour-controls:not([hidden]),.cb-max-welcome-actions:not([hidden]),.cb-max-modal-close:not([hidden]),.cb-max-tour-card:not([hidden]) .cb-max-tour-caption,.cb-max-tour-card:not([hidden]) .cb-max-tour-count';
 const protectedElements=()=>Array.from(d.querySelectorAll?.(protectedSelector)||[]);
 function safeOrigin(source,target,slot){return ballOrigin({foot:source?.(),slot:slot?.getBoundingClientRect(),target:target?.getBoundingClientRect(),avoid:protectedElements().map(e=>e.getBoundingClientRect()),width:w.innerWidth,height:w.innerHeight,radius:ballSize()/2})}
 function watchLayout(source,target,slot,signal){
  cancelAnchor();
  if(typeof w.ResizeObserver!=='function')return;
  // The register/login row may be inserted after the modal's first paint.
  // Re-anchor only on resize/layout changes while the ball waits for the kick.
  const update=()=>{if(!holder||signal?.aborted)return;origin=safeOrigin(source,target,slot);position(origin)};
  anchorObserver=new w.ResizeObserver(update);
  for(const el of [slot,slot?.closest?.('.cb-max-tour-modal'),...protectedElements()])if(el)try{anchorObserver.observe(el)}catch{}
  w.addEventListener?.('resize',update);w.visualViewport?.addEventListener?.('resize',update);
  const abort=()=>cancelAnchor();
  signal?.addEventListener('abort',abort,{once:true});
  anchorCleanup=()=>{w.removeEventListener?.('resize',update);w.visualViewport?.removeEventListener?.('resize',update);signal?.removeEventListener('abort',abort)};
 }
 function present({index,target,source,slot,modelReady,signal,reduced=false}){
  if(signal?.aborted)return;const k=id(index);
  if(!holder||holder.dataset.year!==k){drop();holder=d.createElement('div');holder.className='cb-max-kick-ball';holder.dataset.year=k;holder.setAttribute('aria-hidden','true');const img=d.createElement('img');img.src=new URL('/max-caiman/tour-balls/'+k+'.webp',import.meta.url).href;img.alt='';holder.append(img);d.body.append(holder)}
  prepare(index,modelReady);draw(k,0);origin=safeOrigin(source,target,slot);position(origin);watchLayout(source,target,slot,signal);
 }
 function run({index,target,source,slot,modelReady,signal,reduced=false}){
  if(!target||signal?.aborted||reduced){drop();return Promise.resolve(false)}
  if(!holder)present({index,target,source,slot,modelReady,signal});
  cancelAnchor();
  const ac=new AbortController();controller=ac;const abort=()=>ac.abort();signal?.addEventListener('abort',abort,{once:true});
  const k=id(index);let start=origin||safeOrigin(source,target,slot);const t0=w.performance.now(),rect=target.getBoundingClientRect(),dest={x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  return new Promise(resolve=>{let ended=false;
   const finish=ok=>{if(ended)return;ended=true;signal?.removeEventListener('abort',abort);ac.signal.removeEventListener('abort',cancel);if(frame!==null)w.cancelAnimationFrame(frame);frame=null;drop();if(controller===ac)controller=null;resolve(ok)};
   const cancel=()=>finish(false);ac.signal.addEventListener('abort',cancel,{once:true});
   const tick=t=>{if(ac.signal.aborted||!target.isConnected)return finish(false);const ms=t-t0;
    // Blender Kick-ball verified contact at 0.625 s. Move only after shoe contact.
    if(ms<625)start=safeOrigin(source,target,slot);const p=flightPoint(start,dest,Math.max(0,(ms-625)/550));position(p);draw(k,Math.max(0,ms-625));
    if(ms>=1175){impact=d.createElement('div');impact.className='cb-max-ball-impact';impact.setAttribute('aria-hidden','true');impact.style.left=dest.x+'px';impact.style.top=dest.y+'px';d.body.append(impact);const spark=impact;w.setTimeout(()=>spark.remove(),450);return finish(true)}frame=w.requestAnimationFrame(tick)
   };frame=w.requestAnimationFrame(tick)
  })
 }
 function dispose(){stop();keep.clear();for(const o of modelCache.values())unload(o);modelCache.clear();renderer?.dispose();renderer=null}
 return {present,run,stop,dispose,prepare,clearBall:drop};
}
