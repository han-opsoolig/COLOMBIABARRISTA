import {verifyMuseumJwt} from './museum-auth-jwks.mjs';
// Server-only, no historical data in the public Git repository, no credentials.
// This path is not part of the stadium allowlist. Production R2 key must be provisioned privately.
const ORIGIN='https://colombiabarrista.com.co';
const PROD='https://cubrswxcnhvmltlnbmtg.supabase.co';
const STG='https://gltchebgbopeppejhevi.supabase.co';
const KEY='private/ball-collection/v1/facts.json';
const prefix='/api/ball-collection/', idPattern=/^(?:cuju|stirling|1930|1934|1938|1950|1954|1958|1962|1966|1970|1974|1978|1982|1986|1990|1994|1998|2002|2006|2010|2014|2018|2022|2026)$/;
const H={'Content-Type':'application/json','Cache-Control':'private, no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Vary':'Authorization','X-Robots-Tag':'noindex'};
const res=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
async function readR2(env){
 const item=await env.CB_STADIUM_MEDIA?.get(KEY);
 if(!item||item.size!==15877)return null;
 const bytes=await item.arrayBuffer();
 if(bytes.byteLength!==15877)return null;
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(actual!=='96d566bccdfdad740b53a3608db3fbae7c8bf78d1b084ad7e4dee7e2974c84b6')return null;
 return JSON.parse(new TextDecoder().decode(bytes));
}
function itemSafe(v,id){
 if(!v||typeof v.name!=='string'||typeof v.date!=='string'||typeof v.info!=='string')return false;
 if(v.model!==null&&v.model!=='/max-caiman/balls/ball-'+id+'.glb')return false;
 return ['source','championSource'].every(k=>v[k]===null||typeof v[k]==='string'&&v[k].startsWith('https://'));
}
export async function handleBallCollection(request,env,{fetchFn=fetch,readFacts=readR2,stagingTest=false,verifyJwt=verifyMuseumJwt}={}){
 const u=new URL(request.url);if(!u.pathname.startsWith(prefix))return null;
 // No staging on production route. Injectable option for controlled local tests only.
 const expected=stagingTest?STG:PROD;
 if(u.origin!==ORIGIN||request.method!=='GET')return res(404,{error:'not_found'});
 if(request.headers.get('Origin')&&request.headers.get('Origin')!==ORIGIN)return res(403,{error:'origin'});
 if(env.CB_BALL_COLLECTION_ENABLED!=='1'||env.CB_GAME_SUPABASE_URL!==expected||typeof env.CB_GAME_SUPABASE_PUBLISHABLE_KEY!=='string'||!env.CB_GAME_SUPABASE_PUBLISHABLE_KEY)return res(503,{error:'disabled'});
 const jwt=(request.headers.get('Authorization')||'').match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1];
 if(!jwt||jwt.length>8192)return res(401,{error:'account_required'});
 let user,unavailable=false,localVerified=false;
 try{
  const r=await fetchFn(expected+'/auth/v1/user',{method:'GET',headers:{Authorization:'Bearer '+jwt,apikey:env.CB_GAME_SUPABASE_PUBLISHABLE_KEY},redirect:'error',signal:AbortSignal.timeout(6000)});
  if([400,401,403].includes(r.status))return res(401,{error:'account_required'});
  if(r.ok)user=await r.json();
  else if(r.status>=500)unavailable=true;
  else return res(503,{error:'auth_unavailable'});
 }catch{unavailable=true;}
 if(unavailable){
  if(stagingTest)return res(503,{error:'auth_unavailable'});
  // Only a valid, unexpired production signature may authorize read-only museum assets.
  // Never override an explicit upstream denial, or use this for other roles/actions.
  user=await verifyJwt(jwt);localVerified=!!user;
  if(!localVerified)return res(503,{error:'auth_unavailable'});
 }
 if(!user||typeof user.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id)||user.is_anonymous===true||(!localVerified&&!user.email_confirmed_at))return res(403,{error:'registered_account_required'});
 const id=u.pathname.slice(prefix.length);
 if(id!=='session'&&!idPattern.test(id))return res(404,{error:'not_found'});
 let facts;
 try{facts=await readFacts(env);}catch{return res(503,{error:'collection_unavailable'});}
 if(!facts||typeof facts!=='object')return res(503,{error:'collection_unavailable'});
 if(id==='session')return Object.keys(facts).length===25?res(200,{verified:true}):res(503,{error:'collection_unavailable'});
 if(!Object.hasOwn(facts,id)||!itemSafe(facts[id],id))return res(503,{error:'collection_unavailable'});
 const {name,date,host,champion,result,info,source,championSource,panels,year,model}=facts[id];
 return res(200,{id,item:{name,date,host,champion,result,info,source,championSource,panels,year,model}});
}
