import {uploadRpc} from './dj-cloud-upload-rpc.mjs';
import {djEnvironment,djIsProduction,djUploadPrefix,djReleaseAllowed} from './dj-cloud-environment.mjs';
const BASE='/api/dj/cloud/uploads', MAX=32*1024*1024, MAX_JSON=8192;
const HEAD={'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};
const response=(code,status,extra={})=>Response.json({status,...extra},{status:code,headers:HEAD});
const fail=(code,status)=>Object.assign(new Error(status),{code,status});
const validUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validHash=/^[0-9a-f]{64}$/;
const mimeMap={mp3:'audio/mpeg',wav:'audio/wav'};
async function readBounded(req,n){
 if(!req.body)throw fail(400,'empty_body');
 const length=req.headers.get('content-length');
 if(length!==null&&(!/^[0-9]+$/.test(length)||Number(length)>n))throw fail(413,'too_large');
 const reader=req.body.getReader();let bytes=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>n){await reader.cancel();throw fail(413,'too_large');}chunks.push(value);}}finally{reader.releaseLock();}
 if(!bytes)throw fail(400,'empty_body');
 if(length!==null&&Number(length)!==bytes)throw fail(400,'length_mismatch');
 const data=new Uint8Array(bytes);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}return data;
}
async function jsonBody(req){
 if(req.headers.get('content-type')!=='application/json')throw fail(415,'unsupported_type');
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(req,MAX_JSON)));}
 catch(e){if(e.code)throw e;throw fail(400,'invalid_json');}
}
const field=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
export async function authUpload(request,env,fetchFn=fetch,{allowAdminReview=false}={}){
 const t=request.headers.get('authorization')||'';
 if(!/^Bearer eyJ[A-Za-z0-9_-]{10,512}\.[A-Za-z0-9_-]{10,4096}\.[A-Za-z0-9_-]{10,1024}$/.test(t))throw fail(401,'authentication_required');
 const context=djEnvironment(env);if(!context||new URL(request.url).hostname!==context.host)throw fail(404,'not_found');
 const root=context.root,qa=env.CB_DJ_ENV==='staging',tag=(name)=>qa?name:'unavailable';
 const headers={authorization:t,apikey:env.SUPABASE_PUBLISHABLE_KEY};
 if(!/^sb_publishable_[a-zA-Z0-9_-]{12,256}$/.test(headers.apikey||''))throw fail(503,tag('qa_key_unconfigured'));
 let r;try{r=await fetchFn(root+'/rest/v1/rpc/cb_staff_me',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{}',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(4000)});}catch{throw fail(503,tag('qa_role_transport'));}
 if(r.status===401)throw fail(401,'authentication_required');if(r.status===403)throw fail(403,'forbidden');if(!r.ok)throw fail(503,tag('qa_role_http'));
 let ar;try{ar=await r.json();}catch{throw fail(503,tag('qa_role_shape'));}const role=Array.isArray(ar)&&ar.length===1?ar[0]:null;
 if(!role||typeof role.is_admin!=='boolean'||typeof role.is_dj!=='boolean'||(!role.is_dj&&!(allowAdminReview&&djIsProduction(env)&&role.is_admin)))throw fail(403,'forbidden');
 let u;try{u=await fetchFn(root+'/auth/v1/user',{method:'GET',headers,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(4000)});}catch{throw fail(503,tag('qa_identity_transport'));}
 if(u.status===401)throw fail(401,'authentication_required');if(!u.ok)throw fail(503,tag('qa_identity_http'));
 let verified;try{verified=await u.json();}catch{throw fail(503,tag('qa_identity_shape'));}if(typeof verified?.id!=='string'||!validUuid.test(verified.id)||!verified.email_confirmed_at||verified.is_anonymous===true)throw fail(403,'forbidden');
 return {uid:verified.id.toLowerCase(),isDJ:role.is_dj,isAdmin:role.is_admin,token:t};
}
function isMedia(bytes,ext){const str=(a,b)=>String.fromCharCode(...bytes.slice(a,b));
 if(ext==='wav'){
  if(bytes.length<46||str(0,4)!=='RIFF'||str(8,12)!=='WAVE')return false;
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(v.getUint32(4,true)+8!==bytes.length)return false;
  let fmt=false,data=false,align=0;
  for(let i=12;i+8<=bytes.length;){const kind=str(i,i+4),n=v.getUint32(i+4,true),end=i+8+n;if(end>bytes.length)return false;
    if(kind==='fmt '){if(fmt||n<16||v.getUint16(i+8,true)!==1)return false;const channels=v.getUint16(i+10,true),rate=v.getUint32(i+12,true),bits=v.getUint16(i+22,true);align=v.getUint16(i+20,true);if(![1,2].includes(channels)||rate<8000||rate>96000||![8,16,24,32].includes(bits)||align!==channels*bits/8||v.getUint32(i+16,true)!==rate*align)return false;fmt=true;}
    if(kind==='data'){if(data||!fmt||!n||n%align)return false;data=true;}
    i=end+(n%2);if(i>bytes.length)return false;
  }return fmt&&data;
 }
 if(ext==='mp3'){
   let i=0;if(str(0,3)==='ID3'){if(bytes.length<10||bytes.slice(6,10).some(x=>x&128))return false;i=10+bytes.slice(6,10).reduce((n,x)=>(n<<7)+x,0)+(bytes[5]&16?10:0);}
   const frameLength=at=>{if(at+4>bytes.length||bytes[at]!==255||(bytes[at+1]&224)!==224)return 0;
       const version=(bytes[at+1]>>3)&3,layer=(bytes[at+1]>>1)&3,bitrate=(bytes[at+2]>>4)&15,speed=(bytes[at+2]>>2)&3,pad=(bytes[at+2]>>1)&1;
       if(version===1||layer!==1||bitrate===0||bitrate===15||speed===3)return 0;
       const kbps=(version===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bitrate];
       const sr=[44100,48000,32000][speed]/(version===3?1:version===2?2:4);return Math.floor((version===3?144:72)*kbps*1000/sr)+pad;
   };
   const first=frameLength(i);if(!first||i+first+4>bytes.length)return false;const second=frameLength(i+first);
   return second>0&&i+first+second<=bytes.length;
 }return false;
}
async function digest(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');}
const internalView=x=>({id:x.id,title:x.title,artist:x.artist,status:x.status,sha256:x.sha256,size:x.size,format:x.format});
async function handleUpload(request,env,{fetchFn=fetch,db=uploadRpc(env,fetchFn)}={}){
 const u=new URL(request.url);if(u.pathname!==BASE&&!u.pathname.startsWith(BASE+'/'))return null;
 try{
  const context=djEnvironment(env);if(!context||u.protocol!=='https:'||u.hostname!==context.host)throw fail(404,'not_found');
  if(u.search||request.headers.has('range'))throw fail(400,'invalid_request');
  const origin=request.headers.get('origin');if((origin&&origin!==u.origin)||(request.method!=='GET'&&origin!==u.origin))throw fail(403,'forbidden');
  const rest=u.pathname.slice(BASE.length),method=request.method,prod=djIsProduction(env),prefix=djUploadPrefix(env);
  const allowAdminReview=prod&&method==='POST'&&/^\/[0-9a-f-]{36}\/review$/i.test(rest);
  const session=await authUpload(request,env,fetchFn,{allowAdminReview});
  if(!djReleaseAllowed(env)||env.CB_DJ_UPLOAD_ENABLED!=='1'||env.CB_DJ_STORAGE_ISOLATION_CONFIRMED!=='1'||typeof env.CB_DJ_PRIVATE_MEDIA?.put!=='function'||typeof env.CB_DJ_PRIVATE_MEDIA?.delete!=='function'||!db)throw fail(503,'upload_unavailable');
  if(rest===''&&method==='GET'){
   if(!session.isDJ)throw fail(403,'forbidden');return response(200,'ok',{uploads:(await db.listSelf(session)).map(internalView)});
  }
  if(rest===''&&method==='POST'){
   if(!session.isDJ)throw fail(403,'forbidden');const p=await jsonBody(request);
   if(!p||!field(p.title,120)||!field(p.artist,100)||!field(p.provenance,600)||!field(p.licenseEvidence,1000)||!validHash.test(p.sha256||'')||!Object.hasOwn(mimeMap,p.format)||!Number.isSafeInteger(p.size)||p.size<1||p.size>MAX)throw fail(400,'invalid_metadata');
   if(Object.keys(p).some(k=>!['title','artist','provenance','licenseEvidence','sha256','format','size'].includes(k)))throw fail(400,'invalid_metadata');
   const {row,duplicate}=await db.reserve(session,{title:p.title.trim(),artist:p.artist.trim(),provenance:p.provenance.trim(),licenseEvidence:p.licenseEvidence.trim(),sha256:p.sha256,format:p.format,size:p.size});
   return response(duplicate?200:201,duplicate?'already_exists':'reserved',{upload:internalView(row)});
  }
  const match=/^\/([0-9a-f-]{36})(\/review)?$/i.exec(rest);if(!match||!validUuid.test(match[1]))throw fail(404,'not_found');
  if(method==='POST'&&match[2]){
   if(!session.isAdmin||(!prod&&!session.isDJ)||env.CB_DJ_REVIEW_ENABLED!=='1')throw fail(403,'forbidden');const p=await jsonBody(request);
   if(!p||!['approved_local_playback','rejected'].includes(p.decision)||!field(p.reviewEvidence,1000)||Object.keys(p).some(k=>!['decision','reviewEvidence'].includes(k)))throw fail(400,'invalid_review');
   if(p.decision==='approved_local_playback'){
    const candidate=await db.reviewCandidate(session,match[1]);
    if(!candidate||candidate.id!==match[1]||typeof candidate.key!=='string'||!candidate.key.startsWith(prefix)||!validUuid.test(candidate.key.slice(prefix.length).split('/')[0])||candidate.key!==prefix+candidate.key.slice(prefix.length).split('/')[0]+'/'+candidate.id+'.blob')throw fail(409,'not_reviewable');
    const object=await env.CB_DJ_PRIVATE_MEDIA.head(candidate.key);
    if(!object||object.size!==candidate.size||object.customMetadata?.sha256!==candidate.sha256)throw fail(409,'not_reviewable');
   }
   return response(200,'ok',{upload:internalView(await db.review(session,match[1],p))});
  }
  if(method==='PUT'&&!match[2]){
   if(!session.isDJ)throw fail(403,'forbidden');const row=await db.claim(session,match[1]);let putAttempted=false;
   try{
    if(request.headers.get('content-type')!==mimeMap[row.format])throw fail(415,'unsupported_type');
    const bytes=await readBounded(request,Math.min(MAX,row.size));if(bytes.length!==row.size||!isMedia(bytes,row.format))throw fail(415,'invalid_audio');
    if(await digest(bytes)!==row.sha256)throw fail(422,'hash_mismatch');
    const expected=prefix+session.uid+'/'+row.id+'.blob';if(row.key!==expected)throw fail(503,'invalid_storage_configuration');
    putAttempted=true;const result=await env.CB_DJ_PRIVATE_MEDIA.put(row.key,bytes,{httpMetadata:{contentType:'application/octet-stream'},customMetadata:{sha256:row.sha256}});
    if(!result)throw fail(503,'storage_unavailable');const completed=await db.complete(session,row.id,row.lease);
    return response(201,'pending_review',{upload:internalView(completed)});
   }catch(e){
    const safe=await db.beginCleanup(session,row.id,row.lease).catch(()=>false);
    if(safe){try{if(putAttempted)await env.CB_DJ_PRIVATE_MEDIA.delete(row.key);await db.finishCleanup(session,row.id,row.lease);}catch{/* fail closed; reconcile cleanup lease */}}
    throw e;
   }
  }
  throw fail(405,'method_not_allowed');
 }catch(e){return response([400,401,403,404,405,409,413,415,422,429,503].includes(e.code)?e.code:503,typeof e.status==='string'&&/^[a-z_]+$/.test(e.status)?e.status:'unavailable');}
}
export {handleUpload,BASE,MAX,digest,fail,isMedia};
