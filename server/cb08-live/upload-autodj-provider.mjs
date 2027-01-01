// CB08: use the existing private upload catalogue, not a second library.
 // Staging only. No storage creation, and no retrieval before a verified broadcast grant.
import {createHash} from 'node:crypto';
import {AUTH_BEARER} from './adapters.mjs';
import {PREVIEW_PROJECT,issuerMatches} from './environment.mjs';
import {isMedia} from '../../dj-cloud-upload-worker.mjs';
const ORIGIN='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{64}$/,MAX=32*1024*1024;
const assert=(ok,why)=>{if(!ok)throw Error(why);};
const digest=x=>createHash('sha256').update(x).digest('hex');
const text=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\x00-\x1f\x7f]/.test(x);
async function read(r,max,exact=null){
 assert(r.ok&&r.body,'source_unavailable');
 const declared=r.headers.get('content-length');if(declared!==null)assert(/^\d+$/.test(declared)&&Number(declared)<=max&&(exact===null||Number(declared)===exact),'response_size_mismatch');
 const reader=r.body.getReader(),parts=[];let len=0;
 try{for(;;){const c=await reader.read();if(c.done)break;len+=c.value.length;if(len>max){await reader.cancel();throw Error('response_limit');}parts.push(Buffer.from(c.value));}}finally{reader.releaseLock();}
 assert(exact===null||exact===len,'response_size_mismatch');return Buffer.concat(parts);
}
export function createUploadAutoDJProvider({config,fetchFn=fetch,clock=Date.now}={}){
 const c=config;assert(c?.enabled===true&&c.environment==='preview'&&c.syntheticOnly===true&&c.exclusiveWindow===true&&c.projectURL===PREVIEW_PROJECT&&c.previewOrigin===ORIGIN,'staging_gate_closed');
 assert(/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(c.supabaseKey||'')&&Array.isArray(c.syntheticSHA256)&&c.syntheticSHA256.length<=8&&c.syntheticSHA256.every(x=>SHA.test(x)),'staging_config_invalid');
 const allowed=new Set(c.syntheticSHA256);
 function token(s){const t=s?.[AUTH_BEARER];assert(s?.isDJ===true&&s.sessionValid===true&&UUID.test(s.uid||'')&&issuerMatches(t||'',PREVIEW_PROJECT)&&Array.isArray(s.grant?.sourceIds),'dj_grant_required');return t;}
 async function catalog(session){
  const auth=token(session);
  const r=await fetchFn(PREVIEW_PROJECT+'/rest/v1/rpc/cb_dj_upload_autodj_catalog',{method:'POST',headers:{authorization:auth,apikey:c.supabaseKey,'content-type':'application/json'},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(4000)});
  const raw=JSON.parse((await read(r,65536)).toString('utf8'));assert(Array.isArray(raw)&&raw.length<=32,'catalog_invalid');
  const result=[],seen=new Set();
  for(const x of raw){
   assert(x&&UUID.test(x.id||'')&&!seen.has(x.id),'catalog_identity_invalid');seen.add(x.id);
   const w=x.rights;if(x.ownerUid!==session.uid||!session.grant.sourceIds.includes(x.id)||!allowed.has(x.sourceSha256)||!SHA.test(x.sourceSha256)||!Number.isSafeInteger(x.sourceSize)||x.sourceSize<1||x.sourceSize>MAX||!['mp3','wav'].includes(x.format)||!/^\d+$/.test(x.version||'')||x.uploadReviewStatus!=='approved_local_playback'||x.reviewedByDifferentOwner!==true||!text(x.title,120)||!text(x.artist,100)||w?.composition!==true||w?.recording!==true||w?.internetRadioColombia!==true||w.sourceSha256!==x.sourceSha256||w.evidenceRef!=='broadcast-registry:'+x.id||!Number.isSafeInteger(w.validUntil)||w.validUntil<=clock())continue;
   result.push(Object.freeze({id:x.id,title:x.title,artist:x.artist,sourceKind:'upload',uploadId:x.id,uploadReviewStatus:x.uploadReviewStatus,uploadOwnerUid:x.ownerUid,uploadSha256:x.sourceSha256,uploadSize:x.sourceSize,sourceSha256:x.sourceSha256,sourceSize:x.sourceSize,version:x.version,format:x.format,ownerUid:x.ownerUid,status:'approved_broadcast',allowLocalPlayback:true,allowAutoDJ:true,revokedAt:null,rights:Object.freeze({...w})}));
  }return result;
 }
 async function checkedBytes(session,row){
  const auth=token(session),fresh=(await catalog(session)).find(x=>x.id===row?.id);
  assert(fresh&&JSON.stringify(fresh)===JSON.stringify(row),'source_changed');
  const r=await fetchFn(ORIGIN+'/api/dj/cloud/'+fresh.id+'/audio',{method:'GET',headers:{authorization:auth},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000)});
  assert(r.headers.get('content-type')===(fresh.format==='mp3'?'audio/mpeg':'audio/wav'),'source_mime_invalid');
  const bytes=await read(r,MAX,fresh.sourceSize);assert(digest(bytes)===fresh.sourceSha256&&isMedia(bytes,fresh.format),'source_integrity_failed');
  const final=(await catalog(session)).find(x=>x.id===row.id);assert(final&&JSON.stringify(final)===JSON.stringify(fresh),'rights_or_source_changed');
  return {bytes,entry:final,detectedFormat:final.format};
 }
 return Object.freeze({catalog,checkedBytes});
}
