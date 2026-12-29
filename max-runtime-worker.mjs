import {handleBallCollection} from './ball-collection-worker.mjs';
import {ASSETS,PACK_BYTES} from './max-runtime-manifest.mjs';
const prefix='/max-caiman/',origin='https://colombiabarrista.com.co',key='private/max-runtime/runtime-release.bin';
const baseHeaders={'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Accept-Ranges':'bytes'};
const reply=(status,headers={},body=null)=>new Response(body,{status,headers:{...baseHeaders,...headers}});
const hex=buffer=>Array.from(new Uint8Array(buffer),x=>x.toString(16).padStart(2,'0')).join('');
export async function handleMaxRuntime(request,env,{authorize=async(req,e)=>{const r=await handleBallCollection(new Request(origin+'/api/ball-collection/session',{headers:req.headers}),e);return r?.status??503;}}={}){
 const u=new URL(request.url);if(!u.pathname.startsWith(prefix))return null;
 if(u.origin!==origin||env.CB_MAX_RUNTIME_ENABLED!=='1'||!env.CB_STADIUM_MEDIA||!['GET','HEAD'].includes(request.method))return reply(404);
 const file=u.pathname.slice(prefix.length),a=Object.hasOwn(ASSETS,file)?ASSETS[file]:null;if(!a)return reply(404);
 const museum=env.CB_BALL_COLLECTION_ENABLED==='1',tour=env.CB_MAX_TOUR_ENABLED==='1';
 const inCollection=file.startsWith('collection/'),models=file.startsWith('balls/'),shared=file.startsWith('vendor/');
 if((inCollection||models)&&!museum||shared&&!museum&&!tour||!inCollection&&!models&&!shared&&!tour)return reply(404);
 const restricted=models||file.startsWith('collection/spin/');if(restricted){if(!request.headers.get('Authorization'))return reply(401);const auth=await authorize(request,env);if(auth!==200)return reply(auth===401||auth===403?auth:503);}
 const hdr={'Content-Type':a.contentType,'Content-Length':String(a.bytes)};
 let start=0,end=a.bytes-1,status=200;const range=request.headers.get('Range');
 if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m||(!m[1]&&!m[2]))return reply(416,{'Content-Range':'bytes */'+a.bytes});
 if(!m[1]){const n=Number(m[2]);if(!Number.isSafeInteger(n)||n<=0)return reply(416,{'Content-Range':'bytes */'+a.bytes});start=Math.max(0,a.bytes-n);}
 else{start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),end):end;}
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=a.bytes)return reply(416,{'Content-Range':'bytes */'+a.bytes});
 status=206;hdr['Content-Range']='bytes '+start+'-'+end+'/'+a.bytes;hdr['Content-Length']=String(end-start+1);}
 if(!Number.isSafeInteger(a.offset)||a.offset<0||a.offset+a.bytes>PACK_BYTES)return reply(503);
 try{
  const obj=await env.CB_STADIUM_MEDIA.get(key,{range:{offset:a.offset,length:a.bytes}});
  if(!obj||obj.size!==PACK_BYTES)return reply(503);
  const bytes=await obj.arrayBuffer();
  if(bytes.byteLength!==a.bytes||hex(await crypto.subtle.digest('SHA-256',bytes))!==a.sha256)return reply(503);
  return reply(status,hdr,request.method==='HEAD'?null:bytes.slice(start,end+1));
 }catch{return reply(503);}
}
