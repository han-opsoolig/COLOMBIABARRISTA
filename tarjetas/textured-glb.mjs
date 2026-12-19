/* Acota el GLB antes de entregarlo al visor: nada externo ni decodificadores. */
export const maxBytes=8*1024*1024;
const maxDim=2048, maxArea=4*1024*1024*4;
const pathFormat=/^\/estadios-media\/[a-z0-9-]+\/[a-z0-9-]+\/model\.glb$/;

function checked(value){if(!value)throw new Error('GLB texturizado no compatible');}
function textureSize(bytes,type){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(type==='image/png'){
    checked(bytes.length>=33&&v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a&&v.getUint32(12)===0x49484452);
    return [v.getUint32(16),v.getUint32(20)];
  }
  checked(type==='image/jpeg'&&bytes.length>=4&&v.getUint16(0)===0xffd8);
  for(let i=2;i+4<bytes.length;){
    checked(bytes[i++]===0xff);
    while(bytes[i]===0xff)i++;
    const marker=bytes[i++], length=v.getUint16(i);
    checked(length>=2&&i+length<=bytes.length);
    if([0xc0,0xc1,0xc2].includes(marker)){checked(length>=8);return [v.getUint16(i+5),v.getUint16(i+3)];}
    if([0xda,0xd9].includes(marker))break;
    i+=length;
  }
  throw new Error('Dimensiones de la textura no disponibles');
}

export function validateTexturedGLB(buffer){
  checked(buffer.byteLength>=28&&buffer.byteLength<=maxBytes);
  const v=new DataView(buffer), at=i=>v.getUint32(i,true);
  checked(at(0)===0x46546c67&&at(4)===2&&at(8)===buffer.byteLength&&at(16)===0x4e4f534a);
  const offset=20+at(12);
  checked(offset>=24&&offset<=buffer.byteLength-8&&at(offset+4)===0x004e4942&&offset+8+at(offset)===buffer.byteLength);
  const bin=offset+8;
  const gltf=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(new Uint8Array(buffer,20,offset-20)));
  const bounded=(list,min,max)=>Array.isArray(list)&&list.length>=min&&list.length<=max;
  checked(gltf?.asset?.version==='2.0'&&bounded(gltf.buffers,1,1)&&bounded(gltf.bufferViews,1,512)&&
    bounded(gltf.accessors,1,512)&&bounded(gltf.meshes,1,96)&&bounded(gltf.nodes,1,160)&&bounded(gltf.scenes,1,4)&&
    bounded(gltf.materials,1,64)&&bounded(gltf.images,1,12)&&bounded(gltf.textures,1,12)&&
    !gltf.animations?.length&&!gltf.skins?.length);
  // No uri, external resource, codec extension or plug-in metadata anywhere in the glTF.
  const remaining=[gltf];
  while(remaining.length){
    const row=remaining.pop();
    if(!row||typeof row!=='object')continue;
    for(const [key,val] of Object.entries(row)){
      checked(key!=='uri'&&key!=='extensions'&&
        ((key!=='extensionsUsed'&&key!=='extensionsRequired')||(Array.isArray(val)&&val.length===0)));
      if(key!=='extras')remaining.push(val);
    }
  }
  const size=gltf.buffers[0].byteLength;
  checked(Number.isSafeInteger(size)&&size>0&&size<=at(offset)&&at(offset)-size<=3);
  const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  for(const view of gltf.bufferViews){
    const start=view.byteOffset??0;
    checked(view.buffer===0&&integer(start,0,size)&&integer(view.byteLength,1,size-start));
  }
  for(const item of gltf.accessors){
    checked(!item.sparse&&integer(item.bufferView,0,gltf.bufferViews.length-1)&&integer(item.count,1,500000));
  }
  const count=gltf.meshes.reduce((n,mesh)=>n+(mesh.primitives?.length??0),0);
  checked(count>0&&count<=160);
  const used=gltf.materials.some(m=>m.pbrMetallicRoughness?.baseColorTexture);
  checked(used&&gltf.meshes.some(m=>m.primitives.some(p=>p.attributes?.TEXCOORD_0!==undefined)));
  let area=0;
  for(const texture of gltf.images){
    checked(integer(texture.bufferView,0,gltf.bufferViews.length-1));
    const view=gltf.bufferViews[texture.bufferView];
    const [w,h]=textureSize(new Uint8Array(buffer,bin+(view.byteOffset??0),view.byteLength),texture.mimeType);
    checked(integer(w,1,maxDim)&&integer(h,1,maxDim));
    area+=w*h;
    checked(area<=maxArea);
  }
}

export async function loadTexturedGLB(path,signal){
  checked(typeof path==='string'&&pathFormat.test(path));
  const reply=await fetch(path,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
  checked(reply.ok&&Number(reply.headers.get('content-length'))<=maxBytes&&reply.body?.getReader);
  const reader=reply.body.getReader(), parts=[];
  let used=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      used+=value.byteLength;
      if(used>maxBytes){await reader.cancel();checked(false);}
      parts.push(value);
    }
  }finally{reader.releaseLock();}
  const buffer=new ArrayBuffer(used), bytes=new Uint8Array(buffer);
  let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  validateTexturedGLB(buffer);
  return new Blob([buffer],{type:'model/gltf-binary'});
}
