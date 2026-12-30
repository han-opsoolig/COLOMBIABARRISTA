import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {LiveBridge} from './bridge-core.mjs';
import {route} from './live-contract.mjs';
import {callRoute} from './call-worker.mjs';
import {createCallAdapter,validateCallChunk} from './call-bridge-adapter.mjs';
import {supabaseAuthorize,createHarborSink,stationProof,decodeProbe} from './adapters.mjs';
const PREFIX='/cb-live-ingress/v1';
export function createBridgeServer(bridge){
 const server=http.createServer({requestTimeout:8000,headersTimeout:5000,maxHeaderSize:16384},async(req,res)=>{
  const send=(code,b)=>{if(res.writableEnded||res.destroyed)return;res.writeHead(code,{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(b));};
  try{
   if(!req.url?.startsWith(PREFIX+'/')||req.url.includes('#'))return send(404,{status:'not_found'});
   const path=req.url.slice(PREFIX.length),url=new URL(path,'http://localhost');
   const isCall=url.pathname==='/api/radio/call'||url.pathname.startsWith('/api/radio/call/');
   if(!isCall&&url.search)return send(404,{status:'not_found'});
   const r=isCall?callRoute(url.pathname,req.method,url.search):route(path,req.method);if(!r)return send(405,{status:'method_not_allowed'});
   if(isCall&&!bridge.callAdapter)return send(503,{enabled:false,call:null,status:'call_unavailable'});
   let size=0,parts=[];const rawLength=req.headers['content-length'];
   if(rawLength!==undefined&&(!/^\d+$/.test(rawLength)||Number(rawLength)>r.max))return send(413,{status:'too_large'});
   for await(const c of req){size+=c.byteLength;if(size>r.max){send(413,{status:'too_large'});req.destroy();return;}parts.push(c);}
   if(rawLength!==undefined&&Number(rawLength)!==size)return send(400,{status:'length_mismatch'});
   const head=new Headers();for(const k of ['authorization','content-type','x-cb-environment','x-cb-sequence','x-cb-proxy-time','x-cb-proxy-nonce','x-cb-proxy-signature','x-cb-greeting-claim','x-cb-greeting-source','x-cb-call-id'])if(typeof req.headers[k]==='string')head.set(k,req.headers[k]);
   const result=isCall?await bridge.callAdapter.handle(req.method,url.pathname+url.search,head,Buffer.concat(parts,size)):await bridge.request(req.method,path,head,Buffer.concat(parts,size));send(result.code,result.body);
  }catch{send(503,{status:'live_unavailable',mode:'unknown',autoDjReady:false,ownLease:false});}
 });server.maxConnections=32;return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const e=process.env;if(e.CB_DJ_BRIDGE_ENABLED!=='1')throw Error('bridge disabled by default');
 if(e.CB_DJ_ENV==='preview'&&(e.CB_DJ_PREVIEW_SYNTHETIC_ONLY!=='1'||new URL(e.CB_HARBOR_URL).pathname!=='/cb08-preview-synthetic'))throw Error('preview synthetic source required');
 const bridge=new LiveBridge({secret:e.CB_DJ_BRIDGE_KEY,mode:e.CB_DJ_ENV,authorize:supabaseAuthorize({apiKey:e.SUPABASE_PUBLISHABLE_KEY,environment:e.CB_DJ_ENV,projectUrl:e.CB_DJ_SUPABASE_URL,previewPinned:e.CB_DJ_PREVIEW_SUPABASE_URL}),createSink:createHarborSink({url:e.CB_HARBOR_URL,username:e.CB_HARBOR_USER,password:e.CB_HARBOR_PASSWORD}),proof:stationProof({environment:e.CB_DJ_ENV,shortcode:e.CB_DJ_STATION_SHORTCODE,url:e.CB_AZURA_NOWPLAYING_URL,bridgeStreamer:e.CB_HARBOR_STREAMER_NAME,approvedAutoSongIds:[],probe:decodeProbe({environment:e.CB_DJ_ENV,shortcode:e.CB_DJ_STATION_SHORTCODE,url:e.CB_AZURA_PUBLIC_MOUNT_URL})})});
 bridge.callAdapter=createCallAdapter(bridge,e);bridge.validateCallChunk=(id,auth,lease)=>validateCallChunk(bridge.callAdapter,id,auth,lease);
 const server=createBridgeServer(bridge);server.listen(8789,'127.0.0.1');
 const close=()=>{server.close();void bridge.close().finally(()=>process.exit(0));};process.once('SIGTERM',close);process.once('SIGINT',close);
}
