import {djEnvironment} from './dj-cloud-environment.mjs';
import {uploadRpc} from './dj-cloud-upload-rpc.mjs';
const marker='<details id="dj-cloud-library" data-enabled="0" data-upload-enabled="0"';
export async function handleDjPreviewHome(request,env){
 const u=new URL(request.url),context=djEnvironment(env),bucket=env.CB_DJ_PRIVATE_MEDIA;
 if(env.CB_DJ_ENV!=='staging'||!context||u.protocol!=='https:'||u.hostname!==context.host||!['/','/index.html'].includes(u.pathname)||!['GET','HEAD'].includes(request.method)||env.CB_DJ_CLOUD_ENABLED!=='1'||env.CB_DJ_STORAGE_ISOLATION_CONFIRMED!=='1'||typeof bucket?.head!=='function'||typeof bucket?.get!=='function'||!env.ASSETS)return null;
 const upload=env.CB_DJ_UPLOAD_ENABLED==='1'&&typeof bucket.put==='function'&&typeof bucket.delete==='function'&&!!uploadRpc(env);
 try{const h=new Headers(request.headers);for(const k of ['if-none-match','if-modified-since','range'])h.delete(k);const r=await env.ASSETS.fetch(new Request(u.toString(),{method:'GET',headers:h}));if(r.status!==200||!r.headers.get('content-type')?.includes('text/html'))return null;const src=await r.text();if(src.split(marker).length!==2)return null;const html=src.replace(marker,'<details id="dj-cloud-library" data-enabled="1" data-upload-enabled="'+(upload?'1':'0')+'"');const out=new Headers(r.headers);for(const k of ['content-length','content-encoding','etag','last-modified'])out.delete(k);out.set('cache-control','private, no-store');return new Response(request.method==='HEAD'?null:html,{status:200,headers:out});}catch{return null;}
}
