// Read-only readiness for the existing isolated CB08 staging. Never starts
// a bridge, writes a DB, changes a playlist, downloads media or calls auth RPC.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {PREVIEW_PROJECT} from './environment.mjs';
import {stageConfig} from './runtime-staging.mjs';
const reject=(ok,code)=>{if(!ok)throw new Error(code);};
async function getJson(url,fetcher,headers={}){
 const r=await fetcher(url,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
 reject(r.ok,'local_http_unavailable');
 const rd=r.body?.getReader();reject(rd,'local_response_missing');
 let size=0,parts=[];
 try{while(true){const p=await rd.read();if(p.done)break;size+=p.value.length;reject(size<=2097152,'local_response_bounds');parts.push(Buffer.from(p.value));}return JSON.parse(Buffer.concat(parts).toString('utf8'));}finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
}
export async function preflight({config=null,fetcher=fetch,stationFetch=fetch}={}){
 const result={node:false,sqlite:false,stagingHttps:false,station:false,playlist:false,readyForIntegratedTest:false};
 const [major,minor]=process.versions.node.split('.').map(Number);
 result.node=major>22||major===22&&minor>=13;
 try{const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(':memory:');try{result.sqlite=db.prepare('SELECT 1 AS ok').get().ok===1;}finally{db.close();}}catch{}
 try{const r=await fetcher(PREVIEW_PROJECT+'/rest/v1/',{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});result.stagingHttps=r.status===200||r.status===401;await r.body?.cancel();}catch{}
 if(!config)return {...result,blocker:'dedicated_station_config_not_verified'};
 let c;try{c=stageConfig(config);}catch{return {...result,blocker:'dedicated_station_config_invalid'};}
 try{
  const np=await getJson(c.nowPlayingURL,stationFetch);
  reject(np?.station?.shortcode===c.shortcode&&np.station.id===c.stationID,'station_identity_mismatch');
  result.station=true;
  const prefix=new URL(c.azuraBase).origin+'/api/station/'+c.stationID;
  const headers={'X-API-Key':c.azuraKey,Accept:'application/json'};
  const p=await getJson(prefix+'/playlist/'+c.playlistID,stationFetch,headers);
  reject(p.id===c.playlistID&&p.name===c.playlistName&&p.source==='songs'&&p.order==='sequential'&&p.type==='default'&&p.is_enabled===false,'dedicated_playlist_not_disabled');
  const all=await getJson(prefix+'/playlists?rowCount=1000',stationFetch,headers);
  const rows=Array.isArray(all)?all:all.rows;
  reject(Array.isArray(rows)&&rows.length<=1000&&(Array.isArray(all)||Number.isSafeInteger(all.total)&&rows.length===all.total)&&rows.filter(x=>x.id===c.playlistID).length===1&&rows.every(x=>x.is_enabled===false),'inventory_not_exclusively_disabled');
  result.playlist=true;
 }catch{return {...result,blocker:'station_or_playlist_not_verified'};}
 // Identity, mapping, R2, resource caps, relay and audio evidence are separate.
 // No preflight, even all green, authorizes starting a test or emitting.
 return {...result,readyForIntegratedTest:false,blocker:'requires_authorized_rpc_mapping_and_isolation_evidence'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 let config=null;
 try{const p=process.env.CB_DJ_STAGING_CONFIG;if(p?.startsWith('/'))config={...JSON.parse(readFileSync(p,'utf8')),azuraKey:process.env.CB_AZURA_PREVIEW_KEY};}catch{}
 console.log(JSON.stringify(await preflight({config})));
}
