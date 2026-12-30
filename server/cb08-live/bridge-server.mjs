import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {LiveBridge} from './bridge-core.mjs';
import {route} from './live-contract.mjs';
import {supabaseAuthorize,createHarborSink,stationProof,decodeProbe} from './adapters.mjs';
const PREFIX='/cb-live-ingress/v1';
export function createBridgeServer(bridge){
 const server=http.createServer({requestTimeout:8000,headersTimeout:5000,maxHeaderSize:16384},async(req,res)=>{
  const send=(code,b)=>{if(res.writableEnded||res.destroyed)return;res.writeHead(code,{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(b));};
  try{
   if(!req.url?.startsWith(PREFIX+'/')||req.url.includes('?')||req.url.includes('#'))return send(404,{status:'not_found'});
   const path=req.url.slice(PREFIX.length),r=route(path,req.method);if(!r)return send(405,{status:'method_not_allowed'});
   let size=0,parts=[];const rawLength=req.headers['content-length'];
   if(rawLength!==undefined&&(!/^\d+$/.test(rawLength)||Number(rawLength)>r.max))return send(413,{status:'too_large'});
   for await(const c of req){size+=c.byteLength;if(size>r.max){send(413,{status:'too_large'});req.destroy();return;}parts.push(c);}
   if(rawLength!==undefined&&Number(rawLength)!==size)return send(400,{status:'length_mismatch'});
   const head=new Headers();for(const k of ['authorization','content-type','x-cb-environment','x-cb-sequence','x-cb-proxy-time','x-cb-proxy-nonce','x-cb-proxy-signature'])if(typeof req.headers[k]==='string')head.set(k,req.headers[k]);
   const result=await bridge.request(req.method,path,head,Buffer.concat(parts,size));send(result.code,result.body);
  }catch{send(503,{status:'live_unavailable',mode:'unknown',autoDjReady:false,ownLease:false});}
 });server.maxConnections=32;return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const e=process.env;if(e.CB_DJ_BRIDGE_ENABLED!=='1')throw Error('bridge disabled by default');
 if(e.CB_DJ_ENV==='preview'&&(e.CB_DJ_PREVIEW_SYNTHETIC_ONLY!=='1'||new URL(e.CB_HARBOR_URL).pathname!=='/cb08-preview-synthetic'))throw Error('preview synthetic source required');
 const bridge=new LiveBridge({secret:e.CB_DJ_BRIDGE_KEY,mode:e.CB_DJ_ENV,authorize:supabaseAuthorize({apiKey:e.SUPABASE_PUBLISHABLE_KEY,environment:e.CB_DJ_ENV,projectUrl:e.CB_DJ_SUPABASE_URL,previewPinned:e.CB_DJ_PREVIEW_SUPABASE_URL}),createSink:createHarborSink({url:e.CB_HARBOR_URL,username:e.CB_HARBOR_USER,password:e.CB_HARBOR_PASSWORD}),proof:stationProof({environment:e.CB_DJ_ENV,shortcode:e.CB_DJ_STATION_SHORTCODE,url:e.CB_AZURA_NOWPLAYING_URL,bridgeStreamer:e.CB_HARBOR_STREAMER_NAME,approvedAutoSongIds:[],probe:decodeProbe({environment:e.CB_DJ_ENV,shortcode:e.CB_DJ_STATION_SHORTCODE,url:e.CB_AZURA_PUBLIC_MOUNT_URL})})});
 const server=createBridgeServer(bridge);server.listen(8789,'127.0.0.1');
 const close=()=>{server.close();void bridge.close().finally(()=>process.exit(0));};process.once('SIGTERM',close);process.once('SIGINT',close);
}
