// Staging-only composition. NO production execution switch. No public socket or new VM.
import {LiveBridge} from './bridge-core.mjs';
import {createBridgeServer} from './bridge-server.mjs';
import {createCallAdapter,validateCallChunk} from './call-bridge-adapter.mjs';
import {AutoDjController} from './autodj-controller.mjs';
import {AzuraAutoAdapter,DurablePlan} from './azura-autodj-adapter.mjs';
import {AUTH_BEARER,supabaseAuthorize,createHarborSink,stationProof,decodeProbe} from './adapters.mjs';
import {PREVIEW_PROJECT,projectEnvironment,stationEnvironment,issuerMatches} from './environment.mjs';
import {readFileSync,lstatSync,existsSync,chmodSync} from 'node:fs';
import {dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
const assert=(ok,status)=>{if(!ok)throw Error(status);};
const local=(v,path)=>{const u=new URL(v);assert(u.protocol==='http:'&&u.hostname==='127.0.0.1'&&u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname===path,'staging_loopback_mismatch');return u.href;};
async function jsonBound(r,max=65536){assert(r.ok&&r.body,'http_unavailable');const reader=r.body.getReader();let len=0,parts=[];try{while(true){const x=await reader.read();if(x.done)break;len+=x.value.length;if(len>max){await reader.cancel();throw Error('response_limit');}parts.push(Buffer.from(x.value));}return JSON.parse(Buffer.concat(parts).toString('utf8'));}finally{reader.releaseLock();}}
export function stageConfig(c){
 assert(c?.enabled===true&&c.environment==='preview'&&c.syntheticOnly===true&&c.exclusiveWindow===true,'staging_gate_closed');
 projectEnvironment('preview',c.projectURL,PREVIEW_PROJECT);stationEnvironment('preview',c.shortcode);
 assert(Number.isInteger(c.stationID)&&c.stationID>1&&Number.isInteger(c.playlistID)&&c.playlistID>2&&typeof c.playlistName==='string'&&c.playlistName.startsWith('CB08 QA '),'staging_dedicated_playlist_required');
 local(c.azuraBase,'/');local(c.harborURL,'/cb08-preview-synthetic');local(c.nowPlayingURL,'/api/nowplaying/'+c.shortcode);local(c.mountURL,'/listen/'+c.shortcode+'/radio.mp3');
 assert(new URL(c.azuraBase).origin===new URL(c.nowPlayingURL).origin&&new URL(c.azuraBase).origin===new URL(c.mountURL).origin,'staging_station_origin_mismatch');
 assert(typeof c.planDB==='string'&&c.planDB.startsWith('/')&&!c.planDB.includes('production')&&c.planDB.includes('preview'),'staging_db_required');
 assert(typeof c.azuraKey==='string'&&c.azuraKey.length>0,'staging_api_key_required');return c;
}
export function buildStagingRuntime(config,{fetchFn=fetch,stationFetch=fetch,validateGreetingClaim=null,callEnv=null,clock=Date.now}={}){
 const c=stageConfig(config);const parent=lstatSync(dirname(c.planDB));assert(parent.isDirectory()&&!parent.isSymbolicLink()&&(parent.mode&0o077)===0,'private_database_directory_required');if(existsSync(c.planDB)){const st=lstatSync(c.planDB);assert(st.isFile()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'private_database_file_required');}const store=new DurablePlan(c.planDB);chmodSync(c.planDB,0o600);
 const authorize=supabaseAuthorize({apiKey:c.supabaseKey,environment:'preview',projectUrl:c.projectURL,previewPinned:PREVIEW_PROJECT,fetchFn});
 const catalog=async auth=>{const bearer=auth?.[AUTH_BEARER];assert(auth?.isDJ===true&&auth.sessionValid===true&&issuerMatches(bearer||'',PREVIEW_PROJECT),'catalog_role_required');
  const rows=await jsonBound(await fetchFn(PREVIEW_PROJECT+'/rest/v1/rpc/cb_dj_autodj_catalog',{method:'POST',headers:{authorization:bearer,apikey:c.supabaseKey,'content-type':'application/json'},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2000)}));assert(Array.isArray(rows)&&rows.length<=200&&rows.every(r=>r.stationId===c.stationID),'catalog_station_mismatch');return rows;};
 const decoder=decodeProbe({environment:'preview',shortcode:c.shortcode,url:c.mountURL});
 const liveProof=stationProof({environment:'preview',shortcode:c.shortcode,url:c.nowPlayingURL,bridgeStreamer:c.streamerName,probe:decoder,fetchFn:stationFetch,clock});
 let adapter,autoCache=null;
 const approvedNow=async(auth,ids)=>{const rows=await catalog(auth);assert(Array.isArray(rows),'catalog_invalid');const result=ids.map(id=>rows.find(x=>x.id===id&&x.allowAutoDJ===true));assert(result.length>0&&result.every(Boolean)&&new Set(result.map(x=>x.mediaId)).size===result.length,'auto_rights_required');return result;};
 async function verifyOutput({auth,rows,expectedSongIds,signal=AbortSignal.timeout(5200),requireProof=true}){
  // Validate current target/order/media and complete queue. No DELETE, no scheduler edits.
  const p=await adapter.target(),order=await adapter.order();assert(p.is_enabled&&rows.length===order.length&&rows.every((x,i)=>x.mediaId===order[i].media),'auto_order_unconfirmed');
  for(const row of rows){assert(adapter.approvedMatch(await adapter.media(row.mediaId),row),'auto_mapping_changed');}
  await adapter.assertQueue({rows});
  const np=await jsonBound(await stationFetch(c.nowPlayingURL,{signal,redirect:'error',cache:'no-store'})),n=np.now_playing;
  const now=clock(),start=Number(n?.played_at)*1000,dur=Number(n?.duration)*1000;
  assert(np?.station?.shortcode===c.shortcode&&np.is_online===true&&np.live?.is_live===false&&n?.playlist===c.playlistName&&expectedSongIds.includes(n?.song?.id)&&Number.isFinite(start)&&dur>0&&start<=now+2000&&start+dur>=now-8000,'auto_signal_unconfirmed');
  const key=n.song.id+':'+start+':'+rows.map(x=>x.sha256).join(',');
  if(requireProof||!autoCache||autoCache.key!==key||now-autoCache.at>8000){assert(await decoder(signal)===true,'auto_decode_unconfirmed');autoCache={key,at:clock()};}
  return true;
 }
 adapter=new AzuraAutoAdapter({baseURL:c.azuraBase,apiKey:c.azuraKey,stationID:c.stationID,playlistID:c.playlistID,playlistName:c.playlistName,store,catalog,fetcher:stationFetch,exclusiveWindow:true,prove:async ({approvedSongIds,approvedSources,auth})=>{
   try{const plan=store.read(),rows=await approvedNow(auth,plan.sourceIds);assert(rows.map(x=>x.songId).every((id,i)=>id===approvedSongIds[i])&&rows.length===approvedSongIds.length&&JSON.stringify(rows.map(r=>({id:r.id,mediaId:r.mediaId,sha256:r.sha256,songId:r.songId})))===JSON.stringify(approvedSources),'rights_changed');const limit=Date.now()+5000;for(let i=0;i<5&&Date.now()<limit;i++){try{return await verifyOutput({auth,rows,expectedSongIds:approvedSongIds,signal:AbortSignal.timeout(Math.max(100,limit-Date.now()))});}catch{if(i<4)await new Promise(r=>setTimeout(r,150));}}return false;}catch{return false;}
 }});
 const autoDj=new AutoDjController({adapter});
 const proof=async (lease,signal,auth)=>{
   if(lease)return liveProof(lease,signal);
   try{const p=store.read();if(store.pending()||p.enabled&&!p.appliedRevision)return null;if(!p.enabled){const np=await jsonBound(await stationFetch(c.nowPlayingURL,{signal,redirect:'error',cache:'no-store'}));if(np?.station?.shortcode!==c.shortcode||typeof np?.live?.is_live!=='boolean'||typeof np.is_online!=='boolean'||np.is_online===true&&!np.live.is_live)return null;return {fresh:true,live:np.live.is_live,leaseId:null,autoDjReady:false};}const rows=await approvedNow(auth,p.appliedSourceIds);await verifyOutput({auth,rows,expectedSongIds:rows.map(x=>x.songId),signal,requireProof:false});return {fresh:true,live:false,autoDjReady:true};}catch{return null;}
 };
 const bridge=new LiveBridge({secret:c.bridgeKey,mode:'preview',authorize,createSink:createHarborSink({url:c.harborURL,username:c.harborUser,password:c.harborPassword}),proof,autoDj,validateGreetingClaim,clock});
 if(callEnv){bridge.callAdapter=createCallAdapter(bridge,callEnv);bridge.validateCallChunk=(id,auth,lease,bearer)=>validateCallChunk(bridge.callAdapter,id,auth,lease,bearer);}
 const server=createBridgeServer(bridge);
 return {server,bridge,adapter,store,close:async()=>{server.closeAllConnections();await new Promise(r=>server.listening?server.close(r):r());await bridge.close();store.close();}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 process.umask(0o077);const e=process.env;if(e.CB_DJ_STAGING_RUNTIME!=='1'||e.CB_DJ_ENV!=='preview')throw Error('staging gate disabled');
 const file=e.CB_DJ_STAGING_CONFIG;assert(file?.startsWith('/'),'explicit_config_required');const c=JSON.parse(readFileSync(file,'utf8'));
 // Secret values from service-managed environment only; do not persist in config file.
 const runtime=buildStagingRuntime({...c,bridgeKey:e.CB_DJ_BRIDGE_KEY,supabaseKey:e.SUPABASE_PUBLISHABLE_KEY,azuraKey:e.CB_AZURA_PREVIEW_KEY,harborUser:e.CB_HARBOR_USER,harborPassword:e.CB_HARBOR_PASSWORD},{callEnv:e.CB_RADIO_CALL_ENABLED==='1'?e:null});
 const p=Number(e.CB_DJ_STAGING_LOOPBACK_PORT);assert(Number.isSafeInteger(p)&&p>=1024&&p<=65535,'explicit_port_required');runtime.server.listen(p,'127.0.0.1');
 const stop=()=>void runtime.close().finally(()=>process.exit(0));process.once('SIGTERM',stop);process.once('SIGINT',stop);
}
