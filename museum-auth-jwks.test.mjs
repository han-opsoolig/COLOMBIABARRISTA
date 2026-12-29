import assert from 'node:assert/strict';
import {test} from 'node:test';
import {verifyMuseumJwt} from './museum-auth-jwks.mjs';
import {handleBallCollection} from './ball-collection-worker.mjs';
const kp=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',kp.publicKey),alg:'ES256',use:'sig',kid:'qa'};
const now=1800000000;
const claims={iss:'https://cubrswxcnhvmltlnbmtg.supabase.co/auth/v1',aud:'authenticated',role:'authenticated',is_anonymous:false,sub:'9a1c1c30-98be-4d13-ad67-04918d99f790',session_id:'9a1c1c30-98be-4d13-ad67-04918d99f791',email:'fixture@example.invalid',app_metadata:{provider:'email'},aal:'aal1',iat:now-1,exp:now+3599};
const b=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
async function sign(c={},h={}){
 const p=b({alg:'ES256',kid:'qa',...h})+'.'+b({...claims,...c});
 return p+'.'+Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},kp.privateKey,new TextEncoder().encode(p))).toString('base64url');
}
const verifyJwt=x=>verifyMuseumJwt(x,{keys:[jwk],now});
test('valid signature and restricted claims accepted',async()=>assert.equal((await verifyJwt(await sign())).id,claims.sub));
test('invalid claims fail closed',async()=>{for(const c of [{exp:now},{iss:'https://other.invalid/auth/v1'},{aud:'anon'},{role:'service_role'},{is_anonymous:true},{is_anonymous:undefined},{iat:now+90},{nbf:now+1},{exp:now+3601},{email:''},{session_id:'none'},{app_metadata:{provider:'anonymous'}}])assert.equal(await verifyJwt(await sign(c)),null,JSON.stringify(c))});
test('unknown key, algorithm, modified signature fail closed',async()=>{assert.equal(await verifyJwt(await sign({}, {kid:'other'})),null);assert.equal(await verifyJwt(await sign({}, {alg:'none'})),null);const t=(await sign()).split('.');t[2]=(t[2][0]==='A'?'B':'A')+t[2].slice(1);assert.equal(await verifyJwt(t.join('.')),null)});
test('transport fallback only, no explicit denial override',async()=>{
 const env={CB_BALL_COLLECTION_ENABLED:'1',CB_GAME_SUPABASE_URL:'https://cubrswxcnhvmltlnbmtg.supabase.co',CB_GAME_SUPABASE_PUBLISHABLE_KEY:'fixture'};
 const req=new Request('https://colombiabarrista.com.co/api/ball-collection/session',{headers:{Authorization:'Bearer '+await sign()}});
 const readFacts=async()=>Object.fromEntries(Array.from({length:25},(_,i)=>[i,{}]));
 for(const fetchFn of [async()=>{throw Error('network')},async()=>new Response(null,{status:503})])assert.equal((await handleBallCollection(req,env,{fetchFn,readFacts,verifyJwt})).status,200);
 for(const status of [400,401,403])assert.equal((await handleBallCollection(req,env,{fetchFn:async()=>new Response(null,{status}),readFacts,verifyJwt:async()=>{throw Error('must not call')}})).status,401);
 assert.equal((await handleBallCollection(req,env,{fetchFn:async()=>new Response(null,{status:429}),readFacts,verifyJwt:async()=>{throw Error('must not call')}})).status,503);
 assert.equal((await handleBallCollection(req,env,{fetchFn:async()=>Response.json({id:claims.sub,is_anonymous:false,email_confirmed_at:null}),readFacts,verifyJwt})).status,403);
});
