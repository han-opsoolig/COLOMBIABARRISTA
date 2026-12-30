const H={'cache-control':'private, no-store','x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin','referrer-policy':'no-referrer'};
const json=(v,status=200)=>Response.json(v,{status,headers:H});
const BASE='/api/dj/greetings',DEVICE='/api/device/greetings',LISTENER='/api/radio/greetings';
async function bounded(req,max){if(!req.body)throw Object.assign(Error('missing_body'),{code:400});const rd=req.body.getReader(),parts=[];let size=0;try{while(true){const {value,done}=await rd.read();if(done)break;size+=value.byteLength;if(size>max){await rd.cancel();throw Object.assign(Error('body_limit'),{code:413});}parts.push(Buffer.from(value));}return Buffer.concat(parts,size);}finally{rd.releaseLock();}}
export function greetingRoute({core,origin,enabled=false}){return async req=>{const u=new URL(req.url),p=u.pathname,m=req.method;if(p!==DEVICE&&p!==BASE&&!p.startsWith(BASE+'/')&&p!==LISTENER&&!p.startsWith(LISTENER+'/'))return null;
if(!enabled||!core)return json({status:'unavailable'},503);if(u.origin!==origin||u.protocol!=='https:'||(req.headers.get('origin')&&req.headers.get('origin')!==origin))return json({status:'forbidden'},403);
if(p.startsWith(LISTENER)&&(['POST','DELETE'].includes(m)&&req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')&&req.headers.get('sec-fetch-site')!=='same-origin'))return json({status:'forbidden'},403);
const token=req.headers.get('authorization');if(!token?.startsWith('Bearer '))return json({status:'authentication_required'},401);
try{
 if(p===LISTENER&&m==='GET'){if(u.search)return json({status:'invalid_request'},400);return json(await core.listenerStatus(token));}
 if(p.startsWith(LISTENER+'/')&&m==='DELETE'){if(u.search)return json({status:'invalid_request'},400);return json(await core.revokeListener(token,p.slice(LISTENER.length+1)));}
 if((p===DEVICE||p===LISTENER)&&m==='POST'){if(req.headers.get('content-type')!=='audio/wav')return json({status:'invalid_media'},415);if(p===LISTENER)await core.listener(token);else await core.device(token);const result=await (p===LISTENER?core.ingestListener.bind(core):core.ingest.bind(core))(token,await bounded(req,p===LISTENER?1920044:640044),{consentVersion:req.headers.get('x-cb-consent-version'),recorded:req.headers.get('x-cb-recorded')==='1',send:req.headers.get('x-cb-send')==='1',publicBroadcast:req.headers.get('x-cb-broadcast-consent')==='1'});return json(result,201);}
 if(p===BASE&&m==='GET')return json(await core.list(token,u.searchParams.get('after')||'',Number(u.searchParams.get('limit')||50)));
 if(u.search)return json({status:'invalid_request'},400);
 const audio=p.match(/^\/api\/dj\/greetings\/([a-f0-9-]+)\/audio$/i);if(audio&&m==='GET'){if(req.headers.has('range'))return json({status:'range_unsupported'},400);const b=await core.audio(token,audio[1]);return new Response(b,{headers:{...H,'content-type':'audio/wav','content-length':String(b.length)}});}
 const body=async()=>{if(req.headers.get('content-type')!=='application/json')throw Object.assign(Error('invalid_type'),{code:415});try{return JSON.parse((await bounded(req,4096)).toString('utf8'));}catch(e){if(e.code)throw e;throw Object.assign(Error('invalid_json'),{code:400});}};
 const dec=p.match(/^\/api\/dj\/greetings\/([a-f0-9-]+)\/decision$/i);if(dec&&m==='POST')return json(await core.decide(token,dec[1],await body()));
 if(p===BASE+'/slots'&&m==='DELETE')return json(await core.clear(token));
 const slot=p.match(/^\/api\/dj\/greetings\/slots\/([1-5])(?:\/(claim|complete))?$/);if(slot){const n=Number(slot[1]);if(m==='DELETE'&&!slot[2])return json(await core.clear(token,n));if(m==='POST'){const b=await body();if(slot[2]==='claim')return json(await core.claim(token,n,b));if(slot[2]==='complete')return json(await core.complete(token,n,b));return json(await core.assign(token,n,b.id,b.revision??null));}}
 return json({status:'not_found'},404);
}catch(e){return json({status:Number.isInteger(e.code)?e.status||e.message:'unavailable'},Number.isInteger(e.code)?e.code:503);}};}
