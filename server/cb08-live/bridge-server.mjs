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
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)throw Error('use reviewed runtime-staging entrypoint; no production launch');
