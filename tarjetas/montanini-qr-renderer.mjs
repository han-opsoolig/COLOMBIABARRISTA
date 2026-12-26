// R02 public stadium: same immutable GLB as Scene Viewer. No remote textures or code.
// Separate from the historical R01 renderer. Lightweight lit albedo, not full PBR.
export const R02_PATH='/tarjetas/montanini-ar-r02.glb';
export const R02_SHA='e3054a6ff4b7cbb804dc843439a75c3c33c97f56a851fecc46fa4621e2473781';
const SIZE=6029556, MAX_PIXELS=1048576;
const vertexSrc='attribute vec3 position;attribute vec3 normal;attribute vec2 uv;uniform mat4 camera;varying vec3 n;varying vec2 t;void main(){n=normal;t=uv;gl_Position=camera*vec4(position,1.0);}';
const fragSrc='precision mediump float;varying vec3 n;varying vec2 t;uniform vec3 color;uniform sampler2D albedo;uniform float textured;void main(){vec3 lit=normalize(vec3(-.45,.85,.55));float l=.57+.4*max(0.0,dot(normalize(n),lit));vec3 tex=pow(texture2D(albedo,t).rgb,vec3(2.2));gl_FragColor=vec4(pow(max(color*mix(vec3(1.),tex,textured)*l,vec3(0.)),vec3(.454545)),1.); }';
const fail=()=>{throw Error('R02 inválido');};
const validInt=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export function decodeR02(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength!==SIZE)fail();
 const dv=new DataView(buffer),u=i=>dv.getUint32(i,true);
 if(u(0)!==0x46546c67||u(4)!==2||u(8)!==SIZE||u(16)!==0x4e4f534a)fail();
 const end=20+u(12),bin=end+8;
 if(end<20||bin>SIZE||u(end+4)!==0x004e4942||bin+u(end)!==SIZE)fail();
 const j=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,end-20)));
 if(j.asset?.version!=='2.0'||j.buffers?.length!==1||j.buffers[0].uri||j.extensionsRequired?.length||j.extensionsUsed?.length||
 j.nodes?.length!==9||j.meshes?.length!==9||j.materials?.length!==19||j.images?.length!==4||j.textures?.length!==4||
 j.accessors?.length!==186||j.bufferViews?.length!==190||j.scenes?.length!==1||j.scene!==0)fail();
 const bytes=(i)=>{
  if(!validInt(i,0,j.bufferViews.length-1))fail();
  const b=j.bufferViews[i],o=b.byteOffset??0;
  if(b.buffer!==0||b.byteStride||!validInt(o,0,SIZE)||!validInt(b.byteLength,1,SIZE)||bin+o+b.byteLength>SIZE)fail();
  return new Uint8Array(buffer,bin+o,b.byteLength);
 };
 const acc=(i,type,component)=>{
  if(!validInt(i,0,j.accessors.length-1))fail();
  const a=j.accessors[i],b=bytes(a.bufferView),o=a.byteOffset??0,k=type==='SCALAR'?1:type==='VEC2'?2:3,Type=component===5123?Uint16Array:Float32Array;
  if(a.type!==type||a.componentType!==component||a.sparse||a.normalized||!validInt(a.count,1,65535)||!validInt(o,0,SIZE)||o+a.count*k*Type.BYTES_PER_ELEMENT>b.byteLength||(b.byteOffset+o)%Type.BYTES_PER_ELEMENT!==0)fail();
  return new Type(buffer,b.byteOffset+o,a.count*k);
 };
 const images=j.images.map(img=>{if(img.uri||img.mimeType!=='image/jpeg')fail();const b=bytes(img.bufferView);if(b[0]!==255||b[1]!==216)fail();return b;});
 const materials=j.materials.map(m=>{
  if(m.alphaMode&&m.alphaMode!=='OPAQUE')fail();
  const p=m.pbrMetallicRoughness??{},c=p.baseColorFactor??[1,1,1,1],t=p.baseColorTexture;
  if(c.length!==4||c[3]!==1||!c.every(v=>Number.isFinite(v)&&v>=0&&v<=1))fail();
  if(t&&(!validInt(t.index,0,3)||t.texCoord>0||t.extensions))fail();
  const img=t?j.textures[t.index].source:-1;if(img!==-1&&!validInt(img,0,3))fail();
  return {color:c.slice(0,3),image:img};
 });
 const root=j.scenes[0].nodes;
 if(root.length!==9||new Set(root).size!==9||!root.every(x=>validInt(x,0,8)))fail();
 let triangles=0;const parts=[];
 for(const i of root){
  const n=j.nodes[i];if(n.matrix||n.translation||n.rotation||n.scale||n.children||!validInt(n.mesh,0,8))fail();
  for(const p of j.meshes[n.mesh].primitives){
   if(p.mode!==undefined&&p.mode!==4||!validInt(p.material,0,18)||p.extensions)fail();
   const pos=acc(p.attributes.POSITION,'VEC3',5126),nor=acc(p.attributes.NORMAL,'VEC3',5126),uv=acc(p.attributes.TEXCOORD_0,'VEC2',5126),idx=acc(p.indices,'SCALAR',5123);
   if(pos.length!==nor.length||uv.length*3!==pos.length*2||idx.length%3||!pos.every(Number.isFinite)||!nor.every(Number.isFinite)||!uv.every(Number.isFinite)||!idx.every(x=>x*3<pos.length))fail();
   triangles+=idx.length/3;parts.push({pos,nor,uv,idx,mat:materials[p.material]});
  }
 }
 if(parts.length!==51||triangles!==70826)fail();
 return {parts,images,triangles};
}
async function readModel(signal){
 const r=await fetch(R02_PATH,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
 if(!r.ok||Number(r.headers.get('content-length'))>SIZE||typeof r.body?.getReader!=='function')fail();
 const out=new Uint8Array(SIZE),rd=r.body.getReader();let size=0;
 try{for(;;){const {done,value}=await rd.read();if(done)break;if(size+value.byteLength>SIZE){await rd.cancel();fail();}out.set(value,size);size+=value.byteLength;}}
 finally{rd.releaseLock();}
 if(size!==SIZE||!globalThis.crypto?.subtle)fail();
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',out))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==R02_SHA)fail();signal?.throwIfAborted?.();
 return decodeR02(out.buffer);
}
async function openTexture(bytes,signal){
 const blob=new Blob([bytes],{type:'image/jpeg'});let image,release=()=>{};
 if(typeof createImageBitmap==='function'){image=await createImageBitmap(blob);release=()=>image.close();}
 else {const url=URL.createObjectURL(blob);image=new Image();release=()=>URL.revokeObjectURL(url);try{image.src=url;await image.decode();}catch(e){release();throw e;}}
 if(image.width!==1024||image.height!==1024||image.width*image.height>MAX_PIXELS){release();fail();}
 try{signal?.throwIfAborted?.();}catch(e){release();throw e;}
 return {image,release};
}
const unit=a=>{const l=Math.hypot(...a);return l?a.map(x=>x/l):[0,1,0];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
function projection(aspect,orbit,elev,distance){
 const target=[0,.052,0],eye=[distance*Math.cos(elev)*Math.sin(orbit),distance*Math.sin(elev)+target[1],distance*Math.cos(elev)*Math.cos(orbit)];
 const z=unit(eye.map((v,i)=>v-target[i])),x=unit(cross([0,1,0],z)),y=cross(z,x);
 const v=[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
 const f=Math.min(1,aspect/.92)/Math.tan(.41),near=.04,far=12;
 return new Float32Array(v.flatMap((_,i)=>i%4===0?[v[i]*f/aspect,v[i+1]*f,((far+near)*v[i+2]+2*near*far*v[i+3])/(near-far),-v[i+2]]:[]));
}
function webglRenderer(gl,parts,images,clean,transparent=false){
 const shader=(type,src)=>{const s=gl.createShader(type);if(!s)fail();clean.push(()=>gl.deleteShader(s));gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))fail();return s;};
 const program=gl.createProgram();if(!program)fail();clean.push(()=>gl.deleteProgram(program));gl.attachShader(program,shader(gl.VERTEX_SHADER,vertexSrc));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragSrc));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))fail();gl.useProgram(program);
 const a=key=>gl.getAttribLocation(program,key),u=key=>gl.getUniformLocation(program,key),pos=a('position'),nor=a('normal'),uv=a('uv'),cam=u('camera'),color=u('color'),textured=u('textured');
 const tex=image=>{const t=gl.createTexture();if(!t)fail();clean.push(()=>gl.deleteTexture(t));gl.bindTexture(gl.TEXTURE_2D,t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);if(image){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);}else{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);}gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);return t;};
 const textures=images.map(tex),white=tex(null);gl.uniform1i(u('albedo'),0);
 const buffer=(type,data)=>{const b=gl.createBuffer();if(!b)fail();clean.push(()=>gl.deleteBuffer(b));gl.bindBuffer(type,b);gl.bufferData(type,data,gl.STATIC_DRAW);return b;};
 const gpu=parts.map(p=>({p:buffer(gl.ARRAY_BUFFER,p.pos),n:buffer(gl.ARRAY_BUFFER,p.nor),v:buffer(gl.ARRAY_BUFFER,p.uv),i:buffer(gl.ELEMENT_ARRAY_BUFFER,p.idx),len:p.idx.length,mat:p.mat}));
 if(gl.getError()!==gl.NO_ERROR)fail();
 return (w,h,m)=>{gl.viewport(0,0,w,h);gl.clearColor(transparent?0:.085,transparent?0:.16,transparent?0:.14,transparent?0:1);gl.enable(gl.DEPTH_TEST);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.activeTexture(gl.TEXTURE0);gl.uniformMatrix4fv(cam,false,m);for(const k of [pos,nor,uv])gl.enableVertexAttribArray(k);
  for(const p of gpu){gl.bindBuffer(gl.ARRAY_BUFFER,p.p);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,p.n);gl.vertexAttribPointer(nor,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ARRAY_BUFFER,p.v);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,p.i);gl.bindTexture(gl.TEXTURE_2D,p.mat.image<0?white:textures[p.mat.image]);gl.uniform1f(textured,p.mat.image<0?0:1);gl.uniform3fv(color,p.mat.color);gl.drawElements(gl.TRIANGLES,p.len,gl.UNSIGNED_SHORT,0);}
  if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)fail();
 };
}
function cpuRenderer(ctx,parts,images){
 const lightDir=unit([-.45,.85,.55]),textures=images.map(img=>{
  const c=document.createElement('canvas');c.width=c.height=512;
  const t=c.getContext('2d',{willReadFrequently:true});if(!t)fail();t.drawImage(img,0,0,512,512);
  return t.getImageData(0,0,512,512).data;
 });
 const surfaces=parts.map(p=>{
  const screen=new Float32Array(p.pos.length/3*4),lights=new Float32Array(p.idx.length/3);
  for(let i=0;i<p.idx.length;i+=3){
   const a=p.idx[i]*3,b=p.idx[i+1]*3,c=p.idx[i+2]*3,n=[0,1,2].map(j=>p.nor[a+j]+p.nor[b+j]+p.nor[c+j]);
   lights[i/3]=(.57+.4*Math.max(0,dot(unit(n),lightDir)))**.454545;
  }
  return {...p,screen,lights,color:p.mat.color.map(x=>x**.454545),texture:p.mat.image<0?null:textures[p.mat.image]};
 });
 const edge=(ax,ay,bx,by,x,y)=>(bx-ax)*(y-ay)-(by-ay)*(x-ax);
 let frame,depth;
 return (w,h,m)=>{
  if(!frame||frame.width!==w||frame.height!==h){frame=ctx.createImageData(w,h);depth=new Float32Array(w*h);}
  const pixels=frame.data;depth.fill(Infinity);
  for(let k=0;k<pixels.length;k+=4){pixels[k]=22;pixels[k+1]=41;pixels[k+2]=36;pixels[k+3]=255;}
  for(const p of surfaces){
   const {idx,pos,uv,screen,lights,color,texture}=p;
   for(let v=0,s=0;v<pos.length;v+=3,s+=4){const x=pos[v],y=pos[v+1],z=pos[v+2],W=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(W<.04){screen[s+2]=NaN;continue;}const iw=1/W;screen[s]=(1+(m[0]*x+m[4]*y+m[8]*z+m[12])*iw)*w/2;screen[s+1]=(1-(m[1]*x+m[5]*y+m[9]*z+m[13])*iw)*h/2;screen[s+2]=(m[2]*x+m[6]*y+m[10]*z+m[14])*iw;screen[s+3]=iw;}
   for(let i=0;i<idx.length;i+=3){
    const ia=idx[i],ib=idx[i+1],ic=idx[i+2],a=ia*4,b=ib*4,c=ic*4;
    const ax=screen[a],ay=screen[a+1],az=screen[a+2],bx=screen[b],by=screen[b+1],bz=screen[b+2],cx=screen[c],cy=screen[c+1],cz=screen[c+2];if(!Number.isFinite(az+bz+cz))continue;
    const area=edge(ax,ay,bx,by,cx,cy);if(Math.abs(area)<.0001)continue;
    const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx))),x1=Math.min(w-1,Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(0,Math.floor(Math.min(ay,by,cy))),y1=Math.min(h-1,Math.ceil(Math.max(ay,by,cy))),l=lights[i/3];
    const aw=screen[a+3],bw=screen[b+3],cw=screen[c+3],au=uv[ia*2]*aw,av=uv[ia*2+1]*aw,bu=uv[ib*2]*bw,bv=uv[ib*2+1]*bw,cu=uv[ic*2]*cw,cv=uv[ic*2+1]*cw;
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
     const u=edge(bx,by,cx,cy,x+.5,y+.5)/area,v=edge(cx,cy,ax,ay,x+.5,y+.5)/area,k=1-u-v;if(u<0||v<0||k<0)continue;
     const z=u*az+v*bz+k*cz,pix=y*w+x;if(z< -1||z>1||z>=depth[pix])continue;depth[pix]=z;let tr=255,tg=255,tb=255;
     if(texture){const W=u*aw+v*bw+k*cw,U=(u*au+v*bu+k*cu)/W,V=(u*av+v*bv+k*cv)/W,X=Math.floor((U-Math.floor(U))*512),Y=Math.floor((V-Math.floor(V))*512),ti=(Y*512+X)*4;tr=texture[ti];tg=texture[ti+1];tb=texture[ti+2];}
     pixels[pix*4]=tr*color[0]*l;pixels[pix*4+1]=tg*color[1]*l;pixels[pix*4+2]=tb*color[2]*l;
    }
   }
  }
  ctx.putImageData(frame,0,0);
 };
}
export async function mount(canvas,onLost,_modelPath,signal){
 const cleanup=[],release=()=>{for(const fn of cleanup.splice(0).reverse())try{fn();}catch{}};
 let gl=null,ctx=null;
 try{gl=canvas.getContext('webgl',{antialias:true,alpha:false,depth:true});}catch{}
 if(!gl)try{ctx=canvas.getContext('2d',{alpha:false});}catch{}
 if(!gl&&!ctx)throw Error('Visor no disponible');
 try{
  const {parts,images}=await readModel(signal),decoded=[];
  for(const bytes of images){const t=await openTexture(bytes,signal);decoded.push(t);cleanup.push(t.release);}
  signal?.throwIfAborted?.();
  const render=gl?webglRenderer(gl,parts,decoded.map(x=>x.image),cleanup):cpuRenderer(ctx,parts,decoded.map(x=>x.image));
  for(const t of decoded)t.release();
  const defaults=[.64,.68,1.65];let [orbit,elev,distance]=defaults,frame=0,disposed=false;
  const pointers=new Map(),clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const capture=(el,name,fn)=>{el.addEventListener(name,fn);cleanup.push(()=>el.removeEventListener(name,fn));};
  const draw=()=>{
   if(disposed||canvas.hidden||!canvas.clientWidth||!canvas.clientHeight)return false;
   if(gl?.isContextLost())throw Error('Contexto perdido');
   const scale=gl?Math.min(1.5,devicePixelRatio||1,1400/Math.max(canvas.clientWidth,canvas.clientHeight)):Math.min(1,640/Math.max(canvas.clientWidth,canvas.clientHeight));
   const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
   if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;
   render(w,h,projection(w/h,orbit,elev,distance));return true;
  };
  const dispose=()=>{if(disposed)return;disposed=true;release();};
  const interrupted=()=>{dispose();onLost?.();};
  const schedule=()=>{if(frame||disposed)return;frame=requestAnimationFrame(()=>{frame=0;try{draw();}catch{interrupted();}});};
  const adjust=key=>{if(key==='left')orbit-=.22;if(key==='right')orbit+=.22;if(key==='in')distance=clamp(distance*.84,.76,3.8);if(key==='out')distance=clamp(distance/.84,.76,3.8);if(key==='reset')[orbit,elev,distance]=defaults;schedule();};
  const full=()=>!!canvas.closest?.('.cb-stadium-dialog[open], body.full #viewer');
  capture(canvas,'pointerdown',e=>{if(pointers.size>=2||(e.pointerType==='mouse'&&e.button!==0))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);try{canvas.setPointerCapture(e.pointerId);}catch{}});
  capture(canvas,'pointermove',e=>{const old=pointers.get(e.pointerId);if(!old)return;const next=[e.clientX,e.clientY];
   if(pointers.size===2){const other=[...pointers].find(([key])=>key!==e.pointerId)?.[1];if(other){const a=Math.hypot(old[0]-other[0],old[1]-other[1]),b=Math.hypot(next[0]-other[0],next[1]-other[1]);if(a>8&&b>8)distance=clamp(distance*a/b,.76,3.8);}}
   else{orbit-=(next[0]-old[0])*.008;if(e.pointerType!=='touch'||full())elev=clamp(elev+(next[1]-old[1])*.007,.12,1.38);}
   pointers.set(e.pointerId,next);schedule();
  });
  for(const e of ['pointerup','pointercancel','lostpointercapture'])capture(canvas,e,event=>pointers.delete(event.pointerId));
  if(gl)capture(canvas,'webglcontextlost',event=>{event.preventDefault();interrupted();});
  const ro=new ResizeObserver(schedule);ro.observe(canvas);cleanup.push(()=>{ro.disconnect();if(frame)cancelAnimationFrame(frame);});
  return {draw,adjust,dispose,mode:gl?'webgl1':'canvas2d'};
 }catch(e){release();throw e;}
}

// Separate AR fallback adapter: uses same verified mesh decoder and textured GPU renderer, no orbit UI.
export async function mountAnchor(canvas,onLost,signal){
 const cleanup=[],release=()=>{for(const fn of cleanup.splice(0).reverse())try{fn()}catch{}};
 const gl=canvas.getContext('webgl',{antialias:true,alpha:true,depth:true,premultipliedAlpha:false});
 if(!gl)throw Error('WebGL no disponible para anclaje');
 try{
  const {parts,images}=await readModel(signal),decoded=[];
  for(const bytes of images){const t=await openTexture(bytes,signal);decoded.push(t);cleanup.push(t.release);}
  const render=webglRenderer(gl,parts,decoded.map(v=>v.image),cleanup,true);
  for(const t of decoded)t.release();
  let disposed=false;const lost=e=>{e.preventDefault();dispose();onLost?.()};
  const dispose=()=>{if(disposed)return;disposed=true;release()};
  canvas.addEventListener('webglcontextlost',lost);cleanup.push(()=>canvas.removeEventListener('webglcontextlost',lost));
  const draw=(m,w,h)=>{if(disposed||gl.isContextLost())throw Error('Contexto perdido');if(canvas.width!==w)canvas.width=w;if(canvas.height!==h)canvas.height=h;render(w,h,m);return true;};
  const clear=()=>{if(!disposed){gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)}};
  return {draw,clear,dispose,triangles:70826};
 }catch(e){release();throw e;}
}
