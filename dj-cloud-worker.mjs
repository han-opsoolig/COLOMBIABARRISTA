import {uploadRpc} from './dj-cloud-upload-rpc.mjs';
import {authUpload} from './dj-cloud-upload-worker.mjs';
import {createDriveRuntime} from './dj-drive-runtime.mjs';
import {handleDriveAudio,publicDriveTrack} from './dj-drive-provider.mjs';
// Cloudflare Worker module. Keep outside static assets; default disabled.
import {djEnvironment,djIsProduction,djUploadPrefix,djReleaseAllowed} from './dj-cloud-environment.mjs';
const BASE='/api/dj/cloud';

const MAX=32*1024*1024;
const MIMES=Object.freeze({mp3:'audio/mpeg',m4a:'audio/mp4',ogg:'audio/ogg',opus:'audio/ogg',wav:'audio/wav',flac:'audio/flac',aac:'audio/aac'});
const PRIVATE_HEADERS={'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};
const status = (value,code=200,extra={}) => Response.json(value,{status:code,headers:{...PRIVATE_HEADERS,...extra}});
const unavailable = () => status({status:'unavailable',tracks:[]});
const idPattern=/^[a-zA-Z0-9_-]{8,50}$/;
const tokenPattern=/^Bearer eyJ[A-Za-z0-9_-]{10,512}\.[A-Za-z0-9_-]{10,4096}\.[A-Za-z0-9_-]{10,1024}$/;
function manifest(env) {
  const prefix=env.CB_DJ_R2_PREFIX;
  if(typeof prefix!=='string'||prefix.length<3||prefix.length>200||!/^[a-zA-Z0-9_/-]+\/$/.test(prefix)||prefix.startsWith('/')||prefix.includes('//')) return null;
  if(typeof env.CB_DJ_TRACK_CATALOG!=='string'||env.CB_DJ_TRACK_CATALOG.length>32768) return null;
  let rows;
  try{rows=JSON.parse(env.CB_DJ_TRACK_CATALOG);}catch{return null;}
  if(!Array.isArray(rows)||!rows.length||rows.length>60)return null;
  const entries=new Map();
  for(const x of rows){
    if(!x||typeof x.id!=='string'||!idPattern.test(x.id)||entries.has(x.id)||
       typeof x.title!=='string'||!x.title.trim()||x.title.length>120||
       typeof x.key!=='string'||x.key.length>512||!x.key.startsWith(prefix)||
       x.key.split('/').some(part=>!part||part==='.'||part==='..')||
       /[\u0000-\u001f\u007f\\]/.test(x.key)||x.allow_local_playback!==true)return null;
    const extension=x.key.split('.').at(-1).toLowerCase();
    if(!Object.hasOwn(MIMES,extension)) return null;
    const artist=typeof x.artist==='string'?x.artist.slice(0,100):'';
    entries.set(x.id,{id:x.id,title:x.title.trim(),artist,key:x.key,mime:MIMES[extension]});
  }
  return entries;
}
export async function handleDjCloud(request,env,{fetchFn=fetch}={}) {
  const url=new URL(request.url);
  if(url.pathname!==BASE&&!url.pathname.startsWith(BASE+'/'))return null;
  const context=djEnvironment(env);
  if(!context||url.hostname!==context.host||url.protocol!=='https:')return status({status:'not_found'},404);
  if(request.method!=='GET')return status({status:'method_not_allowed'},405,{allow:'GET'});
  const origin=request.headers.get('origin');
  if(origin&&origin!==url.origin)return status({status:'forbidden'},403);
  if(url.search)return status({status:'invalid_request'},400);
  const token=request.headers.get('authorization')||'';
  if(!tokenPattern.test(token))return status({status:'authentication_required'},401);
  const driveRequested=env.CB_DJ_DRIVE_ENABLED==='1';
  let driveRuntime=null;
  if(driveRequested){try{driveRuntime=createDriveRuntime(env,fetchFn);}catch{/* do not expose provider internals */}}
  if(/^\/api\/dj\/cloud\/drv_[A-Za-z0-9_-]{43}\/audio$/.test(url.pathname)){
    if(!driveRequested)return status({status:'not_found'},404);
    if(!driveRuntime)return status({status:'media_unavailable'},503);
    return await handleDriveAudio(request,env,driveRuntime.provider,{fetchFn,authorizeCatalog:driveRuntime.authorizeCatalog});
  }
  const bucket=env.CB_DJ_PRIVATE_MEDIA;
  if(!djReleaseAllowed(env)||env.CB_DJ_CLOUD_ENABLED!=='1'||typeof bucket?.head!=='function'||typeof bucket?.get!=='function')return unavailable();
  const apiKey=env.SUPABASE_PUBLISHABLE_KEY;
  if(typeof apiKey!=='string'||!/^sb_publishable_[a-zA-Z0-9_-]{12,256}$/.test(apiKey))return unavailable();
  try{
    const role=await fetchFn(context.root+'/rest/v1/rpc/cb_staff_me',{method:'POST',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(4000),
      headers:{Authorization:token,apikey:apiKey,'Content-Type':'application/json'},body:'{}'});
    if(role.status===401)return status({status:'authentication_required'},401);
    if(role.status===403)return status({status:'forbidden'},403);
    if(!role.ok)return unavailable();
    const got=await role.json();
    if(!Array.isArray(got)||got.length!==1||!(typeof got[0]?.is_admin==='boolean'&&got[0]?.is_dj===true))return status({status:'forbidden'},403);
  }catch{return unavailable();}
  const prod=djIsProduction(env),prefix=djUploadPrefix(env),qaOwn=env.CB_DJ_ENV==='staging'&&env.CB_DJ_OWN_PREVIEW_ENABLED==='1';let prodDb=null,prodSession=null;
  if(prod){try{prodDb=uploadRpc(env,fetchFn);if(!prodDb)return unavailable();prodSession=await authUpload(request,env,fetchFn);if(await prodDb.authorizeCatalog(prodSession)!==true)return status({status:'forbidden'},403);}catch(e){return e?.code===401?status({status:'authentication_required'},401):e?.code===403?status({status:'forbidden'},403):unavailable();}}
  const entries=manifest(env);
  // The legacy, approved-only catalogue stays intact. New records come from the
  // authenticated, owner-scoped RPC and can be loaded only after local approval.
  const dynamic=new Map();let dynamicReady=false;
  if(env.CB_DJ_UPLOAD_ENABLED==='1'&&env.CB_DJ_STORAGE_ISOLATION_CONFIRMED==='1'){
    try{
      const db=prod?prodDb:uploadRpc(env,fetchFn);
      if(db){const session=prod?prodSession:await authUpload(request,env,fetchFn);
        const ownPreview=(prod&&env.CB_DJ_OWN_PREVIEW_ENABLED==='1')||qaOwn;const rows=ownPreview?(prod?await db.previewOwn(session):await db.listSelf(session)):await db.approved(session);
        if(Array.isArray(rows)){dynamicReady=true;for(const x of rows.slice(0,60)){
          if(!x||!idPattern.test(x.id||'')||!(x.status==='approved_local_playback'||ownPreview&&x.status==='pending_review')||!['mp3','wav'].includes(x.format)||typeof x.title!=='string'||typeof x.artist!=='string'||!Number.isSafeInteger(x.size)||x.size<1||x.size>MAX||!(/^[0-9a-f]{64}$/.test(x.sha256||'')))continue;
          dynamic.set(x.id,{id:x.id,title:x.title.slice(0,120),artist:x.artist.slice(0,100),key:prefix+session.uid+'/'+x.id+'.blob',mime:MIMES[x.format],sha256:x.sha256,size:x.size,reviewStatus:x.status,localOnly:x.status==='pending_review'});
        }}
      }
    }catch(e){if(prod)return e?.code===401?status({status:'authentication_required'},401):e?.code===403?status({status:'forbidden'},403):unavailable();/* staging approved catalogue remains available */}
  }
  if(prod&&env.CB_DJ_UPLOAD_ENABLED==='1'&&env.CB_DJ_STORAGE_ISOLATION_CONFIRMED==='1'&&!dynamicReady)return unavailable();
  let driveRows=[],driveStatus=driveRequested?'unavailable':'disabled';
  if(url.pathname===BASE&&driveRuntime){
    try{
      const session=prod?prodSession:await authUpload(request,env,fetchFn);
      if(await driveRuntime.authorizeCatalog(session)!==true)return status({status:'forbidden'},403);
      driveRows=await driveRuntime.provider.catalog(session);driveStatus='available';
    }catch(e){if(e?.code===401)return status({status:'authentication_required'},401);if(e?.code===403)return status({status:'forbidden'},403);}
  }
  if(!entries&&!dynamicReady&&driveStatus!=='available')return unavailable();
  const all=entries||new Map();
  for(const [k,x] of dynamic)if(!all.has(k))all.set(k,x);
  if(url.pathname===BASE){
    // Drive is master: hide a previous private derivative only if its SHA was explicitly linked to a currently accessible Drive original.
    const linked=new Set(driveRows.map(x=>x.legacyDerivativeSha256).filter(x=>/^[a-f0-9]{64}$/.test(x||'')));
    const tracks=[...all.values()].filter(x=>!x.sha256||!linked.has(x.sha256)).map(({id,title,artist,reviewStatus,localOnly})=>(prod||qaOwn)?({id,title,artist,reviewStatus:reviewStatus||'approved_local_playback',localOnly:!!localOnly}):({id,title,artist}));
    if(driveRequested)return status({status:'ok',driveStatus,tracks:[...driveRows.map(publicDriveTrack),...tracks].slice(0,60)});
    return status({status:'ok',tracks});
  }
  const match=url.pathname.slice(BASE.length).match(/^\/([a-zA-Z0-9_-]{8,50})\/audio$/);
  const x=match&&all.get(match[1]);
  if(!x)return status({status:'not_found'},404);
  // Produce a complete bounded object to a bearer-authenticated Blob fetch only.
  if(request.headers.has('range'))return status({status:'unsupported_range'},400);
  try{
    const metadata=await bucket.head(x.key);
    if(!metadata||!Number.isSafeInteger(metadata.size)||metadata.size<1||metadata.size>MAX||!metadata.etag||(x.sha256&&(metadata.size!==x.size||metadata.customMetadata?.sha256!==x.sha256)))
      return status({status:'media_unavailable'},404);
    const object=await bucket.get(x.key,{onlyIf:{etagMatches:metadata.etag}});
    if(!object?.body||object.size!==metadata.size||object.etag!==metadata.etag)return status({status:'media_unavailable'},404);
    return new Response(object.body,{headers:{...PRIVATE_HEADERS,'content-type':x.mime,'content-length':String(metadata.size)}});
  }catch{return status({status:'media_unavailable'},503);}
}

