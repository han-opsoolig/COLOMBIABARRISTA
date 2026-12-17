/* Admin-only widget; never sends account data to the station. */
(() => {
 'use strict';
 const URL='https://radio.colombiabarrista.com.co/api/nowplaying/colombiabarrista';
 const POLL_MS=25000,TIMEOUT_MS=6500;
 const $=id=>document.getElementById('admin-station-'+id);
 const panel=document.getElementById('panel-admin'),mode=$('mode'),count=$('listeners'),checked=$('checked'),time=$('time');
 if(!panel||!mode||!count||!checked||!time)return;
 const clock=new Intl.DateTimeFormat('es-CO',{timeStyle:'medium',timeZone:'America/Bogota'});
 const number=new Intl.NumberFormat('es-CO');
 let granted=false,pageActive=true,wasActive=false,request=null,timer=null;
 const active=()=>granted&&pageActive&&!panel.hidden&&!document.hidden;
 const label=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
 function render(state,value=null,date=null){
  label(mode,state);label(count,value===null?'No disponible':number.format(value));
  checked.hidden=!date;
  if(date){time.dateTime=date.toISOString();label(time,clock.format(date));}
  else{time.removeAttribute('datetime');label(time,'');}
 }
 function cancel(){
  if(timer!==null){clearTimeout(timer);timer=null;}
  if(request){const old=request;request=null;clearTimeout(old.deadline);old.controller.abort();}
 }
 async function poll(){
  if(!active()||request)return;
  const entry={controller:new AbortController(),deadline:null};request=entry;
  entry.deadline=setTimeout(()=>entry.controller.abort(),TIMEOUT_MS);
  try{
   const res=await fetch(URL,{method:'GET',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:entry.controller.signal});
   if(!res.ok)throw new Error('Station unavailable');
   const data=await res.json();
   if(request!==entry||!active())return;
   if(entry.controller.signal.aborted)throw new Error('Station timeout');
   let state='Estado de emisión no disponible';
   if(data?.is_online===false)state='Fuera del aire';
   if(data?.is_online===true){
    state=data.live?.is_live===true?'Al aire · DJ en directo':data.live?.is_live===false?'Al aire · sin locutor en directo':'Al aire · modo sin confirmar';
   }
   const current=data?.listeners?.current;
   render(state,Number.isSafeInteger(current)&&current>=0?current:null,new Date());
  }catch{
   if(request===entry&&active())render('No se pudo consultar la emisora');
  }finally{
   clearTimeout(entry.deadline);
   if(request===entry){
    request=null;
    if(active())timer=setTimeout(()=>{timer=null;void poll();},POLL_MS);
   }
  }
 }
 function sync(){
  if(!active()){
   cancel();
   if(wasActive)render('Sin consultar');
   wasActive=false;
   return;
  }
  if(!wasActive){wasActive=true;render('Consultando la emisora…');}
  if(timer===null&&!request)void poll();
 }
 const observer=new MutationObserver(sync);
 observer.observe(panel,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pagehide',()=>{pageActive=false;sync();});
 window.addEventListener('pageshow',()=>{pageActive=true;sync();});
 window.CBAdminStation=Object.freeze({setAccess:isAdmin=>{granted=isAdmin===true;sync();}});
})();
