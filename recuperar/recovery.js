'use strict';
const el=id=>document.getElementById(id), status=t=>el('status').textContent=t;
const callback='https://colombiabarrista.com.co/recuperar/';
const initial=new URLSearchParams(location.hash.slice(1));
const query=new URLSearchParams(location.search);
let recovery=false;
const local=location.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname);
if(location.protocol!=='https:'&&!local){status('Abre la versión HTTPS para recuperar tu contraseña.');}
else if(!window.supabase){status('No se pudo cargar el servicio. Recarga la página.');}
else {
 const client=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLIC_KEY,{auth:{flowType:'implicit',persistSession:false,autoRefreshToken:false,detectSessionInUrl:true}});
 client.auth.onAuthStateChange((event,session)=>{
  if(event==='PASSWORD_RECOVERY' && session){recovery=true;el('request').hidden=true;el('change').hidden=false;status('Escribe tu nueva contraseña.');history.replaceState(null,'',location.pathname);}
  else if(event==='INITIAL_SESSION'&&!recovery){el('request').hidden=false;status(initial.has('error')||query.has('error')||initial.has('access_token')?'Enlace inválido o vencido. Solicita uno nuevo.':'Ingresa el correo de tu cuenta.');}
  else if(event==='SIGNED_OUT'){recovery=false;el('change').hidden=true;el('request').hidden=false;}
 });
 el('request').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');if(b.disabled)return;b.disabled=true;try{const {error}=await client.auth.resetPasswordForEmail(el('email').value.trim(),{redirectTo:callback});if(error)throw error;status('Si la cuenta existe y puede recibir correos, llegará un enlace. Revisa también spam.');}catch{status('No se pudo solicitar el enlace. Comprueba la conexión o inténtalo más tarde.');}finally{b.disabled=false;}};
 el('change').onsubmit=async e=>{e.preventDefault();if(!recovery)return;const p=el('pass').value;if(p.length<12||p!==el('confirm').value){status('Las contraseñas deben coincidir y tener al menos 12 caracteres.');return;}const b=e.target.querySelector('button');if(b.disabled)return;b.disabled=true;try{const {error}=await client.auth.updateUser({password:p});if(error)throw error;el('change').reset();el('change').hidden=true;recovery=false;const logout=await client.auth.signOut({scope:'global'}).catch(()=>({error:true}));
      el('request').hidden=true;
      status(logout?.error?'Contraseña actualizada, pero no se pudieron cerrar las otras sesiones.':'Contraseña actualizada. Regresa al estudio DJ o al videojuego e inicia sesión.');}catch{status('No se pudo actualizar. Revisa los requisitos de contraseña o solicita un enlace nuevo.');}finally{b.disabled=false;}};
}
