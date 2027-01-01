// Server only. Disabled unless a dedicated, owner-authorized, folder-limited Drive identity
// has already been configured in the secret store. Never forwards a DJ JWT to Google.
import {createDriveProvider} from './dj-drive-provider.mjs';
import {djEnvironment,djReleaseAllowed} from './dj-cloud-environment.mjs';
import {uploadRpc} from './dj-cloud-upload-rpc.mjs';
const TOKEN_URL='https://oauth2.googleapis.com/token';
const READ_SCOPE='https://www.googleapis.com/auth/drive.readonly';
const DIGEST_LIMIT=256*1024;
const err=(code,status)=>Object.assign(new Error(status),{code,status});
const encodeBytes=b=>btoa(Array.from(b,x=>String.fromCharCode(x)).join('')).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const encodeJSON=o=>encodeBytes(new TextEncoder().encode(JSON.stringify(o)));
async function boundedJSON(res){
 if(!res.ok)throw err(res.status===401?401:res.status===403?403:503,'drive_backend_unavailable');
 if(!res.body)throw err(503,'drive_backend_unavailable');
 const reader=res.body.getReader();let length=0,chunks=[];
 try{while(true){const x=await reader.read();if(x.done)break;length+=x.value.byteLength;if(length>DIGEST_LIMIT){await reader.cancel();throw err(503,'drive_backend_unavailable');}chunks.push(x.value);}}finally{reader.releaseLock();}
 const buf=new Uint8Array(length);let p=0;for(const ch of chunks){buf.set(ch,p);p+=ch.byteLength;}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf));}catch{throw err(503,'drive_backend_unavailable');}
}
function serviceAccountBroker({folderId,email,privateKey,fetchFn}){
 // These must be injected from existing secured backend configuration. No keys are generated here.
 if(typeof email!=='string'||!/^[-a-z0-9_.]+@[-a-z0-9_.]+\.iam\.gserviceaccount\.com$/i.test(email)||typeof privateKey!=='string'||privateKey.length<600||privateKey.length>8192)return null;
 const match=privateKey.replace(/\\n/g,'\n').match(/^\s*-----BEGIN PRIVATE KEY-----\s*([A-Za-z0-9+/=\s]+)-----END PRIVATE KEY-----\s*$/);
 if(!match)return null;
 let imported=null,active=null,inflight=null;
 async function refresh(){
  try{
   if(!imported){const raw=Uint8Array.from(atob(match[1].replace(/\s/g,'')),c=>c.charCodeAt(0));imported=await crypto.subtle.importKey('pkcs8',raw,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);raw.fill(0);}
   const now=Math.floor(Date.now()/1000),unsigned=encodeJSON({alg:'RS256',typ:'JWT'})+'.'+encodeJSON({iss:email,scope:READ_SCOPE,aud:TOKEN_URL,iat:now,exp:now+900});
   const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',imported,new TextEncoder().encode(unsigned));
   const payload=new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+encodeBytes(new Uint8Array(sig))});
   const res=await fetchFn(TOKEN_URL,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:payload,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
   const data=await boundedJSON(res);const access=data.access_token,seconds=Number(data.expires_in);
   if(typeof access!=='string'||access.length<10||access.length>8192||/\s/.test(access)||!Number.isFinite(seconds)||seconds<60||seconds>3700||String(data.token_type).toLowerCase()!=='bearer')throw err(503,'drive_identity_unavailable');
   active={token:access,expires:Date.now()+Math.min(seconds,900)*1000};return active.token;
  }catch{throw err(503,'drive_identity_unavailable');}
 }
 return async ({folderId:requested,scope})=>{
  if(requested!==folderId||scope!==READ_SCOPE)throw err(403,'forbidden');
  if(active&&active.expires>Date.now()+30000)return active.token;
  if(!inflight)inflight=refresh().finally(()=>{inflight=null});return inflight;
 };
}
export function createDriveRuntime(env,fetchFn=fetch){
 if(env.CB_DJ_DRIVE_ENABLED!=='1'||!djReleaseAllowed(env))return null;
 const context=djEnvironment(env),folder=env.CB_DJ_DRIVE_FOLDER_ID;
 if(!context||typeof folder!=='string'||!/^[A-Za-z0-9_-]{8,200}$/.test(folder))return null;
 if(typeof env.CB_DJ_UPLOAD_RPC_KEY!=='string'||!/^[A-Za-z0-9_-]{43,128}$/.test(env.CB_DJ_UPLOAD_RPC_KEY)||!/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(env.SUPABASE_PUBLISHABLE_KEY||''))return null;
 const getAccessToken=serviceAccountBroker({folderId:folder,email:env.CB_DJ_DRIVE_SERVICE_ACCOUNT_EMAIL,privateKey:env.CB_DJ_DRIVE_SERVICE_ACCOUNT_PKCS8,fetchFn});
 const db=uploadRpc(env,fetchFn);if(!getAccessToken||!db)return null;
 const authorizeCatalog=async session=>session?.isDJ===true&&await db.authorizeCatalog(session)===true;
 const getEditorialRows=async session=>{
  if(!await authorizeCatalog(session))throw err(403,'forbidden');
  const res=await fetchFn(context.root+'/rest/v1/rpc/cb_dj_drive_editorial_rows',{method:'POST',headers:{authorization:session.token,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json','x-cb-dj-gateway':env.CB_DJ_UPLOAD_RPC_KEY},body:'{}',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
  return boundedJSON(res);
 };
 const provider=createDriveProvider({driveFolderId:folder,getAccessToken,getEditorialRows,fetchFn});
 return Object.freeze({provider,authorizeCatalog});
}
