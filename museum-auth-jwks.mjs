// Public signing key from the production Supabase JWKS endpoint; no secrets.
// Restricted to read-only museum content when Auth transport is unavailable.
// No access to personal data, writes, staff panel, economy or game. A previously issued
// valid access token can remain valid until exp during transport failure (max 3600s).
// Production Auth settings verified: mailer_autoconfirm=false, anonymous_users=false.
// Unknown/rotated keys are denied until the public key is refreshed.
const ISS='https://cubrswxcnhvmltlnbmtg.supabase.co/auth/v1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JWKS=Object.freeze([{"kty":"EC","crv":"P-256","x":"M03Zdcy5zXYIbwXDnk1SEU1p-L13Nq4wA5uYUUBeJRA","y":"xVmq5GLx_2b50lDFwBw9qLsjprHZ6fGav93JxPpU8JQ","kid":"ec59f877-f06b-4067-8ae1-5caf639ff9c2","alg":"ES256","use":"sig"}]);
function decode(s){
 if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error('base64url');
 return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
}
const json=s=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decode(s)));
export async function verifyMuseumJwt(jwt,{keys=JWKS,now=Math.floor(Date.now()/1000)}={}){
 try{
  if(typeof jwt!=='string'||jwt.length>8192)return null;
  const parts=jwt.split('.');if(parts.length!==3)return null;
  const [h,p,s]=parts, header=json(h),claims=json(p);
  if(header.alg!=='ES256'||typeof header.kid!=='string'||header.crit!==undefined)return null;
  const jwk=keys.find(k=>k.kid===header.kid&&k.kty==='EC'&&k.crv==='P-256'&&k.alg==='ES256'&&k.use==='sig');
  if(!jwk||claims.iss!==ISS||claims.aud!=='authenticated'||claims.role!=='authenticated'||claims.is_anonymous!==false)return null;
  if(!UUID.test(claims.sub||'')||!UUID.test(claims.session_id||'')||typeof claims.email!=='string'||!claims.email.includes('@'))return null;
  // This portal confirms email before issuing password-session tokens.
  if(claims.app_metadata?.provider!=='email'||!['aal1','aal2'].includes(claims.aal))return null;
  if(!Number.isInteger(claims.iat)||!Number.isInteger(claims.exp)||claims.iat>now+30||claims.exp<=now||claims.exp<=claims.iat||claims.exp-claims.iat>3600)return null;
  if(claims.nbf!==undefined&&(!Number.isInteger(claims.nbf)||claims.nbf>now))return null;
  const sig=decode(s);if(sig.length!==64)return null;
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,sig,new TextEncoder().encode(h+'.'+p)))return null;
  return {id:claims.sub,is_anonymous:false};
 }catch{return null;}
}
