// Closed environment pair: preview must never authenticate against production.
const STAGE_HOST='pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
const PROD_HOST='colombiabarrista.com.co';
const PROD_URL='https://cubrswxcnhvmltlnbmtg.supabase.co', STAGE_URL='https://gltchebgbopeppejhevi.supabase.co';
export function djEnvironment(env){
 const mode=env.CB_DJ_ENV||'production';
 if(mode==='production')return {host:PROD_HOST,root:PROD_URL};
 if(mode==='staging')return {host:STAGE_HOST,root:STAGE_URL};
 return null;
}
