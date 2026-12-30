// Server-only adapter. Token forwarded for auth.uid(); independent worker secret keeps
// reserve/lease/complete/review RPCs from direct browser calls. Do not log either.
import {djEnvironment} from './dj-cloud-environment.mjs';
const allowedStatus=new Set([400,401,403,404,409,429,503]);
const err=(code,status)=>Object.assign(new Error(status),{code,status});
export function uploadRpc(env,fetchFn=fetch){
 const context=djEnvironment(env);if(!context)return null;
 const RPC=context.root+'/rest/v1/rpc/cb_dj_upload_action',tag=(name)=>env.CB_DJ_ENV==='staging'?name:'unavailable';
 const key=env.CB_DJ_UPLOAD_RPC_KEY;
 if(typeof key!=='string'||!/^[A-Za-z0-9_-]{43,128}$/.test(key)||!/^sb_publishable_[A-Za-z0-9_-]{12,256}$/.test(env.SUPABASE_PUBLISHABLE_KEY||''))return null;
 async function call(session,action,data={}){
  let r;
  try{r=await fetchFn(RPC,{method:'POST',redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(4000),
   headers:{authorization:session.token,apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json','x-cb-dj-gateway':key},body:JSON.stringify({p_action:action,p_data:data})});}catch{throw err(503,tag('qa_rpc_transport'));}
  if(r.status===401)throw err(401,'authentication_required');if(r.status===403)throw err(403,'forbidden');if(!r.ok)throw err(503,tag('qa_rpc_http'));
  let v;try{v=await r.json();}catch{throw err(503,tag('qa_rpc_shape'));}if(!v||typeof v!=='object'||Array.isArray(v))throw err(503,tag('qa_rpc_shape'));
  if(v.ok!==true){const code=allowedStatus.has(v.code)?v.code:503;throw err(code,{400:'invalid_metadata',401:'authentication_required',403:'forbidden',404:'not_found',409:'state_conflict',429:'quota_exceeded',503:'unavailable'}[code]);}
  return v.value;
 }
 const idLease=(id,lease)=>({id,lease});
 return Object.freeze({
  reserve:(s,m)=>call(s,'reserve',m),claim:(s,id)=>call(s,'claim',{id}),complete:(s,id,lease)=>call(s,'complete',idLease(id,lease)),
  beginCleanup:(s,id,lease)=>call(s,'begin_cleanup',idLease(id,lease)),finishCleanup:(s,id,lease)=>call(s,'finish_cleanup',idLease(id,lease)),
  authorizeCatalog:(s)=>call(s,'authorize_catalog'),previewOwn:(s)=>call(s,'preview_own'),
  listSelf:(s)=>call(s,'list_self'),reviewCandidate:(s,id)=>call(s,'review_candidate',{id}),review:(s,id,p)=>call(s,'review',{id,...p}),approved:(s)=>call(s,'approved')
 });
}
