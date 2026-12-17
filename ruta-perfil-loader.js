/* The application only reveals #account-listener after server role verification. */
(() => {
 'use strict';
 const details=document.getElementById('listener-route-map');
 const profile=document.getElementById('account-listener'),session=document.getElementById('sessionPanel');
 const slot=document.getElementById('listener-map-slot'),status=document.getElementById('listener-map-status');
 if(!details||!profile||!session||!slot||!status)return;
 let loaded=false,request=null,epoch=0,stylePromise=null;
 const eligible=()=>!profile.hidden&&!session.hidden&&details.open;
 function clear(){epoch++;request=null;loaded=false;slot.replaceChildren();status.textContent='';}
 function stylesheet(){
  if(stylePromise)return stylePromise;
  stylePromise=new Promise(resolve=>{
   const link=document.createElement('link');link.rel='stylesheet';link.href='./ruta-perfil.css';
   link.addEventListener('load',()=>resolve(true),{once:true});
   link.addEventListener('error',()=>{link.remove();stylePromise=null;resolve(false);},{once:true});
   document.head.append(link);
  });
  return stylePromise;
 }
 async function refresh(){
  if(!eligible()||loaded||request)return;
  const current=epoch,token={};request=token;status.textContent='Cargando el mapa…';
  try{
   const [map,styled]=await Promise.all([import('./ruta-perfil.js'),stylesheet()]);
   if(current!==epoch||!eligible())return;
   if(!styled)throw new Error('stylesheet unavailable');
   map.mountMap(slot);loaded=true;status.textContent='';
  }catch{if(current===epoch&&eligible())status.textContent='No se pudo cargar el mapa. Cierra y vuelve a abrir el panel.';}
  finally{if(request===token)request=null;}
 }
 const observer=new MutationObserver(()=>{if(profile.hidden||session.hidden){details.open=false;clear();}else void refresh();});
 observer.observe(profile,{attributes:true,attributeFilter:['hidden']});observer.observe(session,{attributes:true,attributeFilter:['hidden']});
 details.addEventListener('toggle',()=>{if(details.open)void refresh();else clear();});
})();
