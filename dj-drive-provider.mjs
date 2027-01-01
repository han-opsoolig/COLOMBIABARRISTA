// Additive server-only module for PR62. No external calls on module load.
// Existing D7 auth, backend token broker and editorial registry are mandatory.
import {authUpload} from './dj-cloud-upload-worker.mjs';
import {djEnvironment,djReleaseAllowed} from './dj-cloud-environment.mjs';

const API='https://www.googleapis.com/drive/v3/files';
const BASE='/api/dj/cloud';
const MAX=32*1024*1024, JSON_MAX=256*1024, MAX_FILES=200;
const ID=/^[A-Za-z0-9_-]{8,200}$/, TRACK=/^drv_[A-Za-z0-9_-]{43}$/;
const SHA=/^[a-f0-9]{64}$/;
const HEADERS={'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};
const MIME={mp3:'audio/mpeg',aac:'audio/aac',m4a:'audio/mp4',wav:'audio/wav',ogg:'audio/ogg',flac:'audio/flac'};
const FIELDS='id,name,mimeType,size,sha256Checksum,parents,trashed,capabilities(canDownload),version,modifiedTime';
const fail=(code,status)=>{throw Object.assign(new Error(status),{code,status});};
const require=(ok,c,s)=>{if(!ok)fail(c,s);};
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{...HEADERS,...headers}});
const sizeOk=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX;
const pos=n=>Number.isSafeInteger(n)&&n>0;
const str=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u001f\u007f]/.test(v);
const trackId=sha=>'drv_'+btoa(String.fromCharCode(...sha.match(/../g).map(x=>parseInt(x,16)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const sameHash=async (bytes,sha)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')===sha;
const authDJ=s=>require(s?.isDJ===true&&typeof s.uid==='string'&&s.uid.length>0,403,'forbidden');
const hardStop=s=>!s||s.revokedAt!=null||s.status==='revoked'||s.status==='rejected';
const readable=(r,s)=>!hardStop(r)&&r.allowLocalPlayback===true&&(r.status==='pending_review'?r.ownerUid===s.uid:(r.ownerUid===s.uid||r.sharedWithDJ===true||s.isAdmin===true));
function editorialRow(r){
 return r&&ID.test(r.fileId||'')&&SHA.test(r.sourceSha256||'')&&sizeOk(r.sourceSize)&&(Object.hasOwn(MIME,r.format)||r.format==='auto'&&['pending_review','revoked','rejected'].includes(r.status))&&str(r.title,120)&&r.title.trim()&&str(r.artist,100)&&['pending_review','approved_local_playback','approved_broadcast','revoked','rejected'].includes(r.status);
}
function eligible(r,s,now=Date.now()){
 return readable(r,s)&&Object.hasOwn(MIME,r.format)&&r.status==='approved_broadcast'&&r.allowAutoDJ===true&&r.rights?.composition===true&&r.rights?.recording===true&&r.rights?.internetRadioColombia===true&&str(r.rights.evidenceRef,300)&&r.rights.evidenceRef.trim()&&r.rights.sourceSha256===r.sourceSha256&&Number.isSafeInteger(r.rights.validUntil)&&r.rights.validUntil>now;
}
function sourceMeta(x,driveFolderId){
 if(!x||!ID.test(x.id||'')||!SHA.test(x.sha256Checksum||'')||x.trashed!==false||!Array.isArray(x.parents)||!x.parents.includes(driveFolderId)||x.capabilities?.canDownload!==true||!/^audio\/[a-z0-9.+-]+$/i.test(x.mimeType||'')||!/^\d+$/.test(x.size||'')||!sizeOk(Number(x.size))||!/^\d+$/.test(x.version||''))return null;
 return {fileId:x.id,sourceSha256:x.sha256Checksum,sourceSize:Number(x.size),version:x.version};
}
async function bounded(response,limit,exact){
 require(response.ok,503,'drive_unavailable');
 const hdr=response.headers.get('content-length');
 if(hdr!==null)require(/^\d+$/.test(hdr)&&Number(hdr)<=limit&&(exact===undefined||Number(hdr)===exact),503,'media_size_mismatch');
 require(response.body,503,'drive_unavailable');
 // Preallocate at most the declared exact size or metadata cap. Do not use arrayBuffer on unbounded input.
 const buf=new Uint8Array(exact??limit),reader=response.body.getReader();let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.byteLength>buf.byteLength){await reader.cancel();fail(503,'media_size_mismatch');}buf.set(value,n);n+=value.byteLength;}}finally{reader.releaseLock();}
 require(exact===undefined||n===exact,503,'media_size_mismatch');return buf.subarray(0,n);
}
const decode=async r=>{try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bounded(r,JSON_MAX)));}catch{fail(503,'drive_metadata_invalid');}};
// Confirm media bytes have the approved format; filenames and Drive MIME alone are not evidence.
// A reviewed format must also come from the trusted registry; the signatures are a defensive second check.
function sniff(b,f){
 const t=(p,n)=>String.fromCharCode(...b.subarray(p,p+n));if(b.length<16)return false;
 const dv=new DataView(b.buffer,b.byteOffset,b.byteLength),u32=p=>dv.getUint32(p),le32=p=>dv.getUint32(p,true);
 if(f==='m4a'){
  // ISO BMFF: validate box extents and actual audio handler, not generic ftyp alone.
  // Reject video tracks and containers lacking media or a valid sound track.
  let budget=4096;
  function boxes(start,end){
   const out=[];let p=start;while(p<end){
    if(--budget<0||p+8>end)return null;let n=u32(p),h=8;const type=t(p+4,4);
    if(n===1){if(p+16>end)return null;const hi=u32(p+8),lo=u32(p+12);if(hi!==0)return null;n=lo;h=16;}
    else if(n===0)n=end-p;
    if(n<h||p+n>end)return null;out.push({type,body:p+h,end:p+n});p+=n;
   }return out;
  }
  const top=boxes(0,b.length);if(!top)return false;
  const ft=top.find(x=>x.type==='ftyp'),moov=top.find(x=>x.type==='moov');
  if(!ft||ft.end-ft.body<8||(ft.end-ft.body)%4||!moov||!top.some(x=>x.type==='mdat'&&x.end>x.body))return false;
  const brands=['M4A ','M4B ','mp42','mp41','isom','iso2','dash'];
  let branded=brands.includes(t(ft.body,4));
  for(let p=ft.body+8;p<ft.end;p+=4)branded=branded||brands.includes(t(p,4));
  if(!branded)return false;
  const tracks=boxes(moov.body,moov.end);if(!tracks)return false;
  let sound=false;
  for(const tr of tracks.filter(x=>x.type==='trak')){
   const tc=boxes(tr.body,tr.end);if(!tc)return false;const md=tc.find(x=>x.type==='mdia');if(!md)return false;
   const mc=boxes(md.body,md.end);if(!mc)return false;const hd=mc.find(x=>x.type==='hdlr');
   if(!hd||hd.end-hd.body<12)return false;
   const kind=t(hd.body+8,4);if(kind==='vide')return false;if(kind==='soun')sound=true;
  }return sound;
 }
 if(f==='wav'){
  if(t(0,4)!=='RIFF'||t(8,4)!=='WAVE')return false;
  const end=le32(4)+8;if(end>b.length||end<12)return false;let fmt=false,data=false;
  for(let p=12,budget=4096;p<end;){if(--budget<0||p+8>end)return false;const n=le32(p+4),next=p+8+n+(n&1);if(next>end)return false;
   if(t(p,4)==='fmt '&&n>=16)fmt=true;if(t(p,4)==='data'&&n>0)data=true;p=next;
  }return fmt&&data;
 }
 if(f==='ogg'){
  if(t(0,4)!=='OggS'||b[4]!==0||(b[5]&2)!==2||b.length<27+b[26])return false;
  const n=b[26];let len=0;for(let p=27;p<27+n;p++)len+=b[p];
  const p=27+n;return p+len<=b.length&&((len>=8&&t(p,8)==='OpusHead')||(len>=7&&b[p]===1&&t(p+1,6)==='vorbis'));
 }
 if(f==='flac')return t(0,4)==='fLaC'&&(b[4]&127)===0&&((b[5]<<16)|(b[6]<<8)|b[7])===34&&b.length>42;
 let i=0;if(t(0,3)==='ID3'){if([b[6],b[7],b[8],b[9]].some(x=>x>127))return false;i=10+(b[6]<<21)+(b[7]<<14)+(b[8]<<7)+b[9]+((b[3]===4&&(b[5]&16))?10:0);}
 if(i+7>b.length)return false;
 if(f==='aac'){
  const frame=p=>{if(p+7>b.length||b[p]!==255||(b[p+1]&246)!==240||((b[p+2]>>2)&15)>12)return 0;
   const n=((b[p+3]&3)<<11)|(b[p+4]<<3)|(b[p+5]>>5);return n>=((b[p+1]&1)?7:9)&&p+n<=b.length?n:0;};
  const a=frame(i);return !!a&&!!frame(i+a);
 }
 if(f==='mp3'){
  const frame=p=>{if(p+4>b.length||b[p]!==255||(b[p+1]&224)!==224||((b[p+1]>>1)&3)!==1)return 0;
   const version=(b[p+1]>>3)&3,bi=b[p+2]>>4,si=(b[p+2]>>2)&3;
   if(version===1||bi===0||bi===15||si===3)return 0;
   const rates=version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
   const hz=[44100,48000,32000][si]/(version===3?1:version===2?2:4);
   const n=Math.floor((version===3?144:72)*rates[bi]*1000/hz)+((b[p+2]>>1)&1);return n>=4&&p+n<=b.length?n:0;};
  const a=frame(i);return !!a&&!!frame(i+a);
 }
 return false;
}
function detectedFormat(bytes,approved){
 // 'auto' is private pending-review only, never an editorial approval.
 const choices=approved==='auto'?Object.keys(MIME):[approved];
 const matches=choices.filter(f=>sniff(bytes,f));return matches.length===1?matches[0]:null;
}
export function createDriveProvider({driveFolderId,getAccessToken,getEditorialRows,fetchFn=fetch}={}){
 require(typeof driveFolderId==='string'&&ID.test(driveFolderId)&&typeof getAccessToken==='function'&&typeof getEditorialRows==='function'&&typeof fetchFn==='function',503,'drive_provider_unconfigured');
 async function request(path='',params,session){
  // Token only acquired from the approved least-privilege backend broker, NEVER a DJ bearer.
  const token=await getAccessToken({folderId:driveFolderId,uid:session.uid,scope:'https://www.googleapis.com/auth/drive.readonly'});
  require(typeof token==='string'&&token.length>10&&token.length<=8192&&!/[\s\u0000-\u001f]/.test(token),503,'drive_provider_unconfigured');
  return fetchFn(API+path+'?'+new URLSearchParams(params),{method:'GET',headers:{authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000)});
 }
 async function records(session){
  authDJ(session);const raw=await getEditorialRows(session);
  require(Array.isArray(raw)&&raw.length<=MAX_FILES&&raw.every(editorialRow),503,'drive_registry_invalid');
  const keyed=new Map(),revoked=new Set();
  for(const r of raw){
   require(!keyed.has(r.fileId),503,'drive_registry_duplicate');
   keyed.set(r.fileId,r);if(hardStop(r))revoked.add(r.sourceSha256);
  }
  return {keyed,revoked};
 }
 async function catalog(session){
  const {keyed,revoked}=await records(session);let page='',seen=new Set(),exact=new Map(),total=0;
  do{
   require(seen.size<5&&!seen.has(page),503,'drive_catalog_limit');seen.add(page);
   const params={q:"'"+driveFolderId+"' in parents and trashed = false",fields:'nextPageToken,incompleteSearch,files('+FIELDS+')',pageSize:'100',spaces:'drive'};
   if(page)params.pageToken=page;
   const data=await decode(await request('',params,session));
   require(data.incompleteSearch!==true&&Array.isArray(data.files)&&data.files.length<=100,503,'drive_metadata_invalid');
   total+=data.files.length;require(total<=MAX_FILES,503,'drive_catalog_limit');
   for(const file of data.files){
    const m=sourceMeta(file,driveFolderId),r=m&&keyed.get(m.fileId);
    if(!m||!r||revoked.has(m.sourceSha256)||!readable(r,session)||m.sourceSha256!==r.sourceSha256||m.sourceSize!==r.sourceSize)continue;
    const entry={...r,...m,id:trackId(m.sourceSha256)};
    const old=exact.get(entry.id);
    // Prefer a truly approved source if duplicate files exist; pending duplicates cannot become approved.
    if(!old||(eligible(entry,session)&&!eligible(old,session))||(!!eligible(entry,session)===!!eligible(old,session)&&entry.fileId<old.fileId))exact.set(entry.id,entry);
   }
   page=data.nextPageToken??'';require(typeof page==='string'&&page.length<=2048,503,'drive_metadata_invalid');
  }while(page);
  return [...exact.values()];
 }
 async function resolve(session,id){
  require(TRACK.test(id||''),404,'not_found');const rows=await catalog(session);
  const row=rows.find(x=>x.id===id);require(row,404,'not_found');return row;
 }
 async function checkedBytes(session,row){
  authDJ(session);const fresh=await resolve(session,row.id);
  require(fresh.fileId===row.fileId&&fresh.sourceSha256===row.sourceSha256&&fresh.sourceSize===row.sourceSize&&fresh.version===row.version&&fresh.format===row.format,409,'source_changed');
  const meta=()=>request('/'+encodeURIComponent(fresh.fileId),{fields:FIELDS},session).then(decode).then(x=>sourceMeta(x,driveFolderId));
  const before=await meta();require(before&&before.sourceSha256===fresh.sourceSha256&&before.version===fresh.version&&before.sourceSize===fresh.sourceSize,409,'source_changed');
  const response=await request('/'+encodeURIComponent(fresh.fileId),{alt:'media'},session);
  const bytes=await bounded(response,MAX,fresh.sourceSize);
  require(await sameHash(bytes,fresh.sourceSha256),503,'media_integrity_failed');
  const actualFormat=detectedFormat(bytes,fresh.format);require(actualFormat,503,'media_integrity_failed');
  const after=await meta();require(after&&after.sourceSha256===fresh.sourceSha256&&after.version===fresh.version&&after.sourceSize===fresh.sourceSize,409,'source_changed');
  // Verify DJ authorization again at the owner-scoped registry before serving.
  const {keyed,revoked}=await records(session);const r=keyed.get(fresh.fileId);
  require(r&&readable(r,session)&&!revoked.has(fresh.sourceSha256)&&r.sourceSha256===fresh.sourceSha256&&r.sourceSize===fresh.sourceSize&&r.format===fresh.format,403,'forbidden');
  return {bytes,entry:{...fresh,...r},detectedFormat:actualFormat};
 }
 return Object.freeze({catalog,resolve,checkedBytes});
}
export function publicDriveTrack(r){return {id:r.id,title:r.title,artist:r.artist,reviewStatus:r.status==='pending_review'?'pending_review':'approved_local_playback',localOnly:true};}
// Invoke from the existing cloud handler only after its normal release/host/role gates.
// List integration merges publicDriveTrack entries; audio integration routes only drv_ IDs.
export async function handleDriveAudio(request,env,provider,{fetchFn=fetch,authorizeCatalog}={}){
 const url=new URL(request.url),match=url.pathname.match(/^\/api\/dj\/cloud\/(drv_[A-Za-z0-9_-]{43})\/audio$/);
 if(!match)return null;
 try{
  const context=djEnvironment(env);
  require(context&&url.protocol==='https:'&&url.hostname===context.host&&djReleaseAllowed(env)&&env.CB_DJ_CLOUD_ENABLED==='1'&&env.CB_DJ_DRIVE_ENABLED==='1',404,'not_found');
  require(request.method==='GET',405,'method_not_allowed');
  require(!url.search&&(!request.headers.get('origin')||request.headers.get('origin')===url.origin),403,'forbidden');
  require(!request.headers.has('range'),400,'unsupported_range');
  const session=await authUpload(request,env,fetchFn);authDJ(session);
  require(typeof authorizeCatalog==='function'&&await authorizeCatalog(session)===true,403,'forbidden');
  const row=await provider.resolve(session,match[1]);
  const {bytes,detectedFormat}=await provider.checkedBytes(session,row);
  const current=await authUpload(request,env,fetchFn);authDJ(current);
  require(current.uid===session.uid&&await authorizeCatalog(current)===true,403,'forbidden');
  return new Response(bytes,{headers:{...HEADERS,'content-type':MIME[detectedFormat],'content-length':String(bytes.byteLength),'accept-ranges':'none'}});
 }catch(e){const code=[400,401,403,404,405,409].includes(e?.code)?e.code:503;
  return json({status:code===401?'authentication_required':code===403?'forbidden':code===404?'not_found':code===405?'method_not_allowed':code===400?'unsupported_range':code===409?'source_changed':'media_unavailable'},code,code===405?{allow:'GET'}:{});
 }
}
// Server-side only. Existing Azura adapter consumes exact media sha256, not Drive SHA.
// No station creation, switch, scheduling, upload, download or emission in this function.
// The cache is an explicit lease read by the trusted station process; no permanent media copy.
export async function driveAutoDJRows({session,provider,readLease,verifyLease,stationId,playlistId,now=Date.now(),maxCacheBytes=64*1024*1024,maxCacheEntries=8}={}){
 authDJ(session);
 require(session.sessionValid===true&&pos(stationId)&&stationId>1&&pos(playlistId)&&playlistId>2&&typeof readLease==='function'&&typeof verifyLease==='function',403,'autodj_isolation_required');
 require(Number.isSafeInteger(maxCacheBytes)&&maxCacheBytes>0&&maxCacheBytes<=128*1024*1024&&Number.isSafeInteger(maxCacheEntries)&&maxCacheEntries>0&&maxCacheEntries<=16,503,'autodj_cache_limit');
 const catalog=await provider.catalog(session),out=[];let used=0;
 for(const row of catalog){
  if(!eligible(row,session,now))continue;
  const m=await readLease(row.id);
  if(!m||m.stationId!==stationId||m.playlistId!==playlistId||m.sourceSha256!==row.sourceSha256||m.sourceSize!==row.sourceSize||m.sourceVersion!==row.version||!SHA.test(m.mediaSha256||'')||!pos(m.mediaId)||!str(m.uniqueId,200)||!m.uniqueId||!str(m.songId,200)||!m.songId||!sizeOk(m.size)||!pos(m.mtime)||!Number.isSafeInteger(m.createdAt)||!Number.isSafeInteger(m.expiresAt)||m.createdAt>now||m.expiresAt<=now||m.expiresAt-m.createdAt>30*60*1000)continue;
  require(used+m.size<=maxCacheBytes&&out.length<maxCacheEntries,503,'autodj_cache_limit');
  // Must verify actual station identity, media ID and exact bytes SHA from filesystem; no claim-only adapter.
  if(await verifyLease(Object.freeze({...m}),Object.freeze({...row}),Object.freeze({...session}))!==true)continue;
  used+=m.size;
  out.push({id:row.id,title:row.title,artist:row.artist,allowAutoDJ:true,stationId,mediaId:m.mediaId,uniqueId:m.uniqueId,songId:m.songId,size:m.size,mtime:m.mtime,sha256:m.mediaSha256,sourceSha256:row.sourceSha256});
 }
 return out;
}
