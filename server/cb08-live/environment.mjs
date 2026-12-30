export const PROD_PROJECT='https://cubrswxcnhvmltlnbmtg.supabase.co';
export const PREVIEW_PROJECT='https://gltchebgbopeppejhevi.supabase.co';
export const PROD_BRIDGE='https://radio.colombiabarrista.com.co/cb-live-ingress/v1';
export const PROD_SITES=new Set(['https://colombiabarrista.com.co','https://www.colombiabarrista.com.co']);
export const validEnvironment=x=>x==='production'||x==='preview';
function cleanUrl(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.port)return null;return u;}catch{return null;}}
export function routeEnvironment(env,origin){
 const mode=env.CB_DJ_ENV;if(!validEnvironment(mode))return null;
 if(mode==='production')return PROD_SITES.has(origin)&&env.CB_DJ_BRIDGE_URL===PROD_BRIDGE?{mode,bridge:PROD_BRIDGE,project:PROD_PROJECT}:null;
 const site=cleanUrl(env.CB_DJ_PREVIEW_ORIGIN),bridge=cleanUrl(env.CB_DJ_BRIDGE_URL);
 if(!site||site.origin!==env.CB_DJ_PREVIEW_ORIGIN||PROD_SITES.has(site.origin)||origin!==site.origin||!bridge||bridge.pathname!=='/cb-live-ingress/v1'||bridge.origin===site.origin||bridge.origin===new URL(PROD_BRIDGE).origin||PROD_SITES.has(bridge.origin))return null;
 return {mode,bridge:bridge.href,project:PREVIEW_PROJECT};
}
export function projectEnvironment(mode,configured,previewPinned){
 if(!validEnvironment(mode))throw Error('environment');
 if(mode==='production'){if(configured!==PROD_PROJECT)throw Error('project_mismatch');return configured;}
 const p=cleanUrl(configured);
 if(!p||p.origin!==configured||configured!==previewPinned||configured!==PREVIEW_PROJECT||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(configured))throw Error('preview_project_mismatch');
 return configured;
}
export function stationEnvironment(mode,shortcode){
 if(mode==='production'&&shortcode==='colombiabarrista')return shortcode;
 if(mode==='preview'&&typeof shortcode==='string'&&/^[a-z0-9_-]{6,60}$/.test(shortcode)&&shortcode!=='colombiabarrista')return shortcode;
 throw Error('station_mismatch');
}

// JWT payload is only an environment routing prefilter, NOT authentication or role validation.
// PostgREST still validates signature, expiry and session in authoritative RPC.
export function issuerMatches(bearer,project){
 try{
  const enc=bearer.split('.')[1],b64=enc.replace(/-/g,'+').replace(/_/g,'/');
  const raw=atob(b64+'='.repeat((4-b64.length%4)%4));
  const decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(raw,x=>x.charCodeAt(0))));
  return decoded?.iss===project+'/auth/v1';
 }catch{return false;}
}
