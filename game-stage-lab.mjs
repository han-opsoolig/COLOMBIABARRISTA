// Preview-only lab page: no production assets, analytics, contact, recovery or registration integrations.
export const stageLabHtml='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Laboratorio aislado · Colombia Barrista</title><style>body{font:1.1rem system-ui,sans-serif;max-width:36rem;margin:2rem auto;padding:1rem;color:#17212b}label,input,button{display:block;margin:.6rem 0}input{padding:.7rem;max-width:100%}button{padding:.7rem 1rem}strong{color:#9c2020}</style><h1>LABORATORIO — CUENTAS FICTICIAS</h1><p><strong>NO USE CREDENCIALES REALES.</strong> Prueba aislada de inicio de sesión y vínculo de juego. No es el portal oficial ni el juego final.</p><form id="login"><label>Correo sintético (@example.invalid)<input id="email" type="email" autocomplete="off" required></label><label>Contraseña sintética<input id="password" type="password" autocomplete="off" required></label><button>Ingresar al laboratorio</button></form><section id="session" hidden><form id="pair"><label>Código de tu aplicación de prueba<input id="code" type="text" maxlength="11" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><button>Autorizar mi dispositivo de prueba</button></form><button id="logout">Cerrar sesión y revocar vínculos</button></section><p id="status" role="status" aria-live="polite"></p><script src="/supabase-js-2.120.1.js" defer></script><script src="/api/v1/device/lab.js" defer></script></html>';
export const stageLabJs=`'use strict';
(async()=>{
 const by=id=>document.getElementById(id),status=by('status'),say=s=>{status.textContent=s;};
 try{
  const r=await fetch('/api/v1/device/config',{redirect:'error',cache:'no-store'});
  if(!r.ok)throw Error('lab');const cfg=await r.json();
  if(cfg.environment!=='staging'||cfg.origin!==location.origin||!location.hostname.endsWith('.workers.dev')||!/^https:\\/\\/[a-z0-9]{20}\\.supabase\\.co$/.test(cfg.supabase_url)||cfg.supabase_url==='https://cubrswxcnhvmltlnbmtg.supabase.co'||!/^sb_publishable_[A-Za-z0-9_-]{8,256}$/.test(cfg.publishable_key)||!window.supabase)throw Error('lab');
  const client=window.supabase.createClient(cfg.supabase_url,cfg.publishable_key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'cb-preview-synthetic-lab-v1'}});
  const session=by('session'),login=by('login'),password=by('password');let active=false;
  login.addEventListener('submit',async e=>{
   e.preventDefault();const email=by('email').value.trim();
   if(!/^[^@\\s]+@example\\.invalid$/i.test(email)){say('Sólo cuentas ficticias del laboratorio.');password.value='';return;}
   try{const {data,error}=await client.auth.signInWithPassword({email,password:password.value});password.value='';if(error||!data.session)throw Error('auth');
    const p=await fetch('/api/v1/profile',{headers:{Authorization:'Bearer '+data.session.access_token},redirect:'error',cache:'no-store'});if(!p.ok){await client.auth.signOut({scope:'local'});throw Error('profile');}
    active=true;login.hidden=true;session.hidden=false;say('Cuenta ficticia verificada. Introduce el código de tu aplicación de prueba.');
   }catch{password.value='';say('Cuenta de laboratorio no disponible.');}
  });
  by('pair').addEventListener('submit',async e=>{
   e.preventDefault();if(!active)return;const user_code=by('code').value.trim().toUpperCase().replace(/-/g,'');if(!/^[A-HJ-NP-Z2-9]{10}$/.test(user_code)){say('Comprueba los 10 caracteres de tu juego.');return;}
   try{const {data}=await client.auth.getSession();if(!data.session)throw Error('auth');const q=await fetch('/api/v1/device/approve',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'content-type':'application/json'},body:JSON.stringify({user_code}),redirect:'error',cache:'no-store'});if(!q.ok)throw Error('pair');by('code').value='';say('Dispositivo de prueba autorizado. Continúa en la aplicación.');}catch{say('No fue posible vincular el dispositivo.');}
  });
  by('logout').addEventListener('click',async()=>{
   let revoked=false;try{const {data}=await client.auth.getSession();if(data.session){const r=await fetch('/api/v1/device/revoke',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token},redirect:'error',cache:'no-store'});revoked=r.status===204;}await client.auth.signOut({scope:'local'});}catch{}finally{active=false;session.hidden=true;login.hidden=false;by('code').value='';password.value='';say(revoked?'Sesión y vínculos de prueba cerrados.':'Sesión cerrada; los vínculos restantes vencen automáticamente.');}
  });
 }catch{say('Laboratorio desactivado. No introduzcas credenciales.');by('login').hidden=true;}
})();
`;
