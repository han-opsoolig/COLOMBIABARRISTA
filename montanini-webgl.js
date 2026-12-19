// Visor mínimo del GLB estático Montanini R01: sin dependencias, animación ni rastreo.
const vertexSource = `
attribute vec3 position;
attribute vec3 normal;
uniform mat4 camera;
varying vec3 n;
void main() { n = normal; gl_Position = camera * vec4(position, 1.0); }`;
const fragmentSource = `
precision mediump float;
varying vec3 n;
uniform vec3 color;
void main() {
  vec3 sunlight = normalize(vec3(-.45, .85, .55));
  float light = .57 + .4 * max(0.0, dot(normalize(n), sunlight));
  gl_FragColor = vec4(pow(color * light, vec3(.4545)), 1.0);
}`;
const stamp = new URL('./montanini-r01.glb', import.meta.url);
const maxBytes = 700000;

function modelBytes(buffer, generic=false) {
  const view = new DataView(buffer);
  const uint = index => view.getUint32(index, true);
  if (buffer.byteLength < 28 || buffer.byteLength > maxBytes || uint(0) !== 0x46546c67 ||
      uint(4) !== 2 || uint(8) !== buffer.byteLength || uint(16) !== 0x4e4f534a) throw Error('Formato');
  const jsonEnd = 20 + uint(12);
  if (jsonEnd + 8 > buffer.byteLength || uint(jsonEnd + 4) !== 0x004e4942 ||
      jsonEnd + 8 + uint(jsonEnd) !== buffer.byteLength) throw Error('Datos');
  const manifest = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonEnd - 20)));
  if (manifest.buffers?.length !== 1 || manifest.buffers[0].uri || manifest.images?.length ||
      manifest.extensionsUsed?.length || (generic
        ? ![manifest.nodes,manifest.meshes].every(a=>Array.isArray(a)&&a.length>=1&&a.length<=64)
        : manifest.nodes?.length !== 10 || manifest.meshes?.length !== 10)) throw Error('Alcance');
  const binary = jsonEnd + 8;
  const accessor = (index, float) => {
    const entry = manifest.accessors[index];
    const ref = manifest.bufferViews[entry.bufferView];
    const count = entry.count * (float ? 3 : 1);
    const Type = float ? Float32Array : Uint16Array;
    const offset = entry.byteOffset || 0;
    const viewStart = ref.byteOffset || 0;
    const end = offset + count * Type.BYTES_PER_ELEMENT;
    if ((float ? entry.type !== 'VEC3' || entry.componentType !== 5126 : entry.type !== 'SCALAR' || entry.componentType !== 5123) ||
        ref.buffer !== 0 || ref.byteStride || entry.sparse || !Number.isSafeInteger(count) || count < 1 ||
        offset < 0 || viewStart < 0 || end > ref.byteLength || binary + viewStart + end > buffer.byteLength) throw Error('Geometría');
    return new Type(buffer, binary + viewStart + offset, count);
  };
  const ids = manifest.scenes[manifest.scene].nodes;
  if ((!generic&&ids.length!==10)||ids.length<1||ids.length>64||new Set(ids).size!==ids.length) throw Error('Escena');
  const parts = ids.flatMap(i => {
    const node = manifest.nodes[i];
    if (node.matrix || node.translation || node.rotation || node.scale || node.children) throw Error('Transformación');
    return manifest.meshes[node.mesh].primitives.map(p => {
      if (p.mode !== undefined && p.mode !== 4) throw Error('Primitiva');
      const color = manifest.materials[p.material].pbrMetallicRoughness.baseColorFactor.slice(0, 3);
      const position = accessor(p.attributes.POSITION, true);
      const normal = accessor(p.attributes.NORMAL, true);
      const index = accessor(p.indices, false);
      if (color.length !== 3 || position.length !== normal.length ||
          !color.every(n => Number.isFinite(n) && n >= 0 && n <= 1) ||
          !position.every(Number.isFinite) || !normal.every(Number.isFinite) ||
          !index.every(i => i * 3 < position.length)) throw Error('Vértice');
      return { color, position, normal, index };
    });
  });
  if ((!generic&&parts.length!==30)||parts.length<1||parts.length>128) throw Error('Superficies');
  return parts;
}
const vector = (a,b) => a.map((v,i) => v-b[i]);
const dot = (a,b) => a.reduce((s,v,i) => s+v*b[i],0);
const unit = a => { const n=Math.hypot(...a); return a.map(v=>v/n); };
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function projection(aspect, orbit, elevation, distance, fitPortrait=false) {
  const target = [0,3,4];
  const eye = [distance*Math.cos(elevation)*Math.sin(orbit),distance*Math.sin(elevation)+3,
    distance*Math.cos(elevation)*Math.cos(orbit)+4];
  const z = unit(vector(eye,target)), x = unit(cross([0,1,0],z)), y = cross(z,x);
  const v = [x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1];
  const f = (fitPortrait?Math.min(1,aspect/.98):1)/Math.tan(.41), near=1, far=770;
  return new Float32Array(v.flatMap((_,i)=>i%4===0 ?
    [v[i]*f/aspect,v[i+1]*f,((far+near)*v[i+2]+2*far*near*v[i+3])/(near-far),-v[i+2]]: []));
}


// Render the same validated GLB if the browser has no WebGL context.
// One color/depth buffer, bounded resolution, with no external resources.
function softwareRenderer(context, parts) {
  const sunlight = unit([-.45, .85, .55]);
  const surfaces = parts.map(({ index, position, normal, color }) => {
    const screen = new Float32Array(position.length);
    const rgb = new Uint8Array(index.length);
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3, b = index[i+1] * 3, c = index[i+2] * 3;
      const n = [0, 1, 2].map(j => normal[a+j] + normal[b+j] + normal[c+j]);
      const length = Math.hypot(...n);
      const light = .57 + .4 * Math.max(0, length ? dot(n, sunlight) / length : 0);
      for (let j = 0; j < 3; j++) rgb[i+j] = Math.round(255 * (color[j] * light)**.4545);
    }
    return { index, position, screen, rgb };
  });
  const edge = (ax, ay, bx, by, x, y) => (bx-ax)*(y-ay)-(by-ay)*(x-ax);
  let image, depth;
  return (width, height, m) => {
    if (!image || image.width !== width || image.height !== height) {
      image = context.createImageData(width, height);
      depth = new Float32Array(width * height);
    }
    const pixels = image.data;
    depth.fill(Infinity);
    for (let k=0; k<pixels.length; k+=4) {
      pixels[k]=22; pixels[k+1]=41; pixels[k+2]=36; pixels[k+3]=255;
    }
    for (const { index, position, screen, rgb } of surfaces) {
      for (let i=0; i<position.length; i+=3) {
        const x=position[i], y=position[i+1], z=position[i+2];
        const w=m[3]*x+m[7]*y+m[11]*z+m[15];
        if (w < 1) { screen[i+2]=NaN; continue; }
        screen[i]=(1+(m[0]*x+m[4]*y+m[8]*z+m[12])/w)*width/2;
        screen[i+1]=(1-(m[1]*x+m[5]*y+m[9]*z+m[13])/w)*height/2;
        screen[i+2]=(m[2]*x+m[6]*y+m[10]*z+m[14])/w;
      }
      for (let i=0; i<index.length; i+=3) {
        const a=index[i]*3, b=index[i+1]*3, c=index[i+2]*3;
        const ax=screen[a], ay=screen[a+1], az=screen[a+2];
        const bx=screen[b], by=screen[b+1], bz=screen[b+2];
        const cx=screen[c], cy=screen[c+1], cz=screen[c+2];
        if (!Number.isFinite(az+bz+cz)) continue;
        const area=edge(ax,ay,bx,by,cx,cy);
        if (Math.abs(area)<.0001) continue;
        const x0=Math.max(0,Math.floor(Math.min(ax,bx,cx)));
        const x1=Math.min(width-1,Math.ceil(Math.max(ax,bx,cx)));
        const y0=Math.max(0,Math.floor(Math.min(ay,by,cy)));
        const y1=Math.min(height-1,Math.ceil(Math.max(ay,by,cy)));
        for (let y=y0;y<=y1;y++) {
          for (let x=x0;x<=x1;x++) {
            const u=edge(bx,by,cx,cy,x+.5,y+.5)/area;
            const v=edge(cx,cy,ax,ay,x+.5,y+.5)/area;
            const k=1-u-v;
            if (u<0 || v<0 || k<0) continue;
            const z=u*az+v*bz+k*cz, p=y*width+x;
            if (z< -1 || z>1 || z>=depth[p]) continue;
            depth[p]=z;
            pixels[p*4]=rgb[i]; pixels[p*4+1]=rgb[i+1]; pixels[p*4+2]=rgb[i+2];
          }
        }
      }
    }
    context.putImageData(image,0,0);
  };
}

async function readBounded(response) {
  const reader=response.body?.getReader();
  if(!reader)throw Error('Transmisión del modelo no disponible');
  const bytes=new Uint8Array(maxBytes);
  let size=0;
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(size+value.byteLength>maxBytes){await reader.cancel();throw Error('Modelo demasiado grande');}
      bytes.set(value,size);size+=value.byteLength;
    }
  }finally{reader.releaseLock();}
  return bytes.buffer.slice(0,size);
}

export async function mount(canvas, onLost, modelPath, signal) {
  const generic=modelPath!==undefined;
  if(generic&&(typeof modelPath!=='string'||!/^\/estadios-media\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9][a-z0-9_-]*\.glb$/.test(modelPath)))throw Error('Ruta');

  const gl = canvas.getContext('webgl', { antialias:true, alpha:false, depth:true });
  const ctx = gl ? null : canvas.getContext('2d', {alpha:false});
  if (!gl && !ctx) throw Error('Renderizado no disponible');
  const cleanup=[];
  const release=()=>{ for(const callback of cleanup.splice(0).reverse()) callback(); };
  try {
    const response = await fetch(generic?modelPath:stamp, { credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal });
    if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) throw Error('Modelo');
    const parts = modelBytes(await (generic?readBounded(response):response.arrayBuffer()),generic);
    signal?.throwIfAborted?.();
    let render;
    if (gl) {
      const shader=(kind, source)=>{
        const shader=gl.createShader(kind);
        if (!shader) throw Error('Shader');
        cleanup.push(()=>gl.deleteShader(shader));
        gl.shaderSource(shader,source); gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error('Shader');
        return shader;
      };
      const program=gl.createProgram();
      if (!program) throw Error('Programa');
      cleanup.push(()=>gl.deleteProgram(program));
      gl.attachShader(program,shader(gl.VERTEX_SHADER,vertexSource));
      gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragmentSource));
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Programa');
      gl.useProgram(program);
      const camera=gl.getUniformLocation(program,'camera'), color=gl.getUniformLocation(program,'color');
      const position=gl.getAttribLocation(program,'position'), normal=gl.getAttribLocation(program,'normal');
      const buffer=(type, data)=>{
        const b=gl.createBuffer();
        if (!b) throw Error('Buffer');
        cleanup.push(()=>gl.deleteBuffer(b));
        gl.bindBuffer(type,b); gl.bufferData(type,data,gl.STATIC_DRAW);
        return b;
      };
      const gpu=parts.map(p=>[buffer(gl.ARRAY_BUFFER,p.position),buffer(gl.ARRAY_BUFFER,p.normal),
        buffer(gl.ELEMENT_ARRAY_BUFFER,p.index),p.index.length,p.color]);
      render=(width,height,matrix)=>{
        gl.viewport(0,0,width,height); gl.clearColor(.085,.16,.14,1);
        gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program); gl.uniformMatrix4fv(camera,false,matrix);
        gl.enableVertexAttribArray(position); gl.enableVertexAttribArray(normal);
        for(const [p,n,i,count,c] of gpu){
          gl.bindBuffer(gl.ARRAY_BUFFER,p); gl.vertexAttribPointer(position,3,gl.FLOAT,false,0,0);
          gl.bindBuffer(gl.ARRAY_BUFFER,n); gl.vertexAttribPointer(normal,3,gl.FLOAT,false,0,0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,i); gl.uniform3fv(color,c);
          gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
        }
      };
    } else {
      render=softwareRenderer(ctx,parts);
    }
    const defaults=[.53,.63,218];
    let orbit=defaults[0], elevation=defaults[1], distance=defaults[2], frame=0;
    const pointers=new Map();
    const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
    const capture=(el,name,fn)=>{
      el.addEventListener(name,fn);
      cleanup.push(()=>el.removeEventListener(name,fn));
    };
    const draw=()=>{
      if(frame) return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        if(gl?.isContextLost() || canvas.hidden || !canvas.clientWidth) return;
        const scale=gl ? Math.min(1.5,devicePixelRatio) :
          Math.min(1,640/Math.max(canvas.clientWidth, canvas.clientHeight));
        const width=Math.round(canvas.clientWidth*scale), height=Math.round(canvas.clientHeight*scale);
        if(!height) return;
        if(canvas.width!==width) canvas.width=width;
        if(canvas.height!==height) canvas.height=height;
        render(width,height,projection(width/height,orbit,elevation,distance,!!canvas.closest?.('.coleccion-visor .cb-stadium-dialog[open]')));
      });
    };
    const adjust=action=>{
      if(action==='left') orbit-=.22;
      if(action==='right') orbit+=.22;
      if(action==='in') distance=clamp(distance*.84,87,355);
      if(action==='out') distance=clamp(distance/.84,87,355);
      if(action==='reset') [orbit,elevation,distance]=defaults;
      draw();
    };
    const fullscreen=()=>!!canvas.closest?.('.cb-stadium-dialog[open]');
    capture(canvas,'pointerdown',event=>{
      if(pointers.size>=(fullscreen()?2:1)||(event.pointerType==='mouse'&&event.button!==0))return;
      pointers.set(event.pointerId,[event.clientX,event.clientY]);
      canvas.setPointerCapture(event.pointerId);
    });
    capture(canvas,'pointermove',event=>{
      const prev=pointers.get(event.pointerId);
      if(!prev)return;
      const next=[event.clientX,event.clientY];
      if(pointers.size===2){
        const other=[...pointers].find(([key])=>key!==event.pointerId)?.[1];
        if(other){
          const old=Math.hypot(prev[0]-other[0],prev[1]-other[1]);
          const now=Math.hypot(next[0]-other[0],next[1]-other[1]);
          if(old>8&&now>8)distance=clamp(distance*old/now,87,355);
        }
      }else{
        orbit-=(next[0]-prev[0])*.008;
        if(event.pointerType!=='touch'||fullscreen())elevation=clamp(elevation+(next[1]-prev[1])*.007,.12,1.36);
      }
      pointers.set(event.pointerId,next);
      draw();
    });
    const end=event=>{pointers.delete(event.pointerId);};
    ['pointerup','pointercancel','lostpointercapture'].forEach(type=>capture(canvas,type,end));
    // Restore the original static image. A lost context is eligible for a fresh mount after restoration.
    if (gl) capture(canvas,'webglcontextlost',event=>{event.preventDefault(); onLost();});
    const observer=new ResizeObserver(draw);
    observer.observe(canvas);
    cleanup.push(()=>{observer.disconnect(); if(frame) cancelAnimationFrame(frame);});
    return {draw,adjust,dispose:release};
  } catch (error) {
    release();
    throw error;
  }
}
