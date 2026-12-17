/* Protected route editor. No automatic writes and no sample data. */
(() => {
 'use strict';
 const root=document.getElementById('route-admin'),panel=document.getElementById('panel-admin');
 if(!root||!panel)return;
 const $=suffix=>document.getElementById('route-admin-'+suffix);
 const ids=['form','date','team','existing','fields','title','city','venue','details','source','publish','save','status','retry'];
 const v=Object.fromEntries(ids.map(id=>[id,$(id)]));if(ids.some(id=>!v[id]))return;
 const teams=new Map([...v.team.options].filter(o=>o.value).map(o=>[o.value,o.textContent]));
 const dates=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'});
 const official=/^https:\/\/((www\.)?(dimayor\.com\.co|fcf\.com\.co)|[a-z0-9-]+(\.[a-z0-9-]+)*\.gov\.co)(\/[a-zA-Z0-9._~%/+,:-]*)?$/;
 let client=null,owner=null,epoch=0,request=null,saving=false,loaded=null;
 const active=()=>!!client&&!!owner&&!root.hidden&&!panel.hidden&&root.open;
 const say=s=>{v.status.textContent=s;};
 const today=()=>{const p=Object.fromEntries(dates.formatToParts(new Date()).map(({type,value})=>[type,value]));return p.year+'-'+p.month+'-'+p.day;};
 function validDate(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
  const t=new Date(s+'T00:00:00Z');return !Number.isNaN(t.valueOf())&&t.toISOString().slice(0,10)===s;
 }
 function abort(){if(request){const old=request;request=null;old.controller.abort();}}
 function wipe(){
  loaded=null;v.fields.disabled=true;v.save.disabled=true;v.retry.hidden=true;v.existing.textContent='';
  for(const name of ['title','city','venue','details','source'])v[name].value='';
  v.publish.checked=false;
 }
 function populate(date){
  wipe();const team=v.team.value;if(!active()||!teams.has(team))return;
  const row=cache.find(r=>r.team_key===team&&r.match_date===date);
  if(row){
   for(const name of ['title','city','venue','details'])v[name].value=typeof row[name]==='string'?row[name]:'';
   v.source.value=typeof row.source_url==='string'?row.source_url:'';
  }
  loaded={date,team,published:row?.published===true};
  v.existing.textContent=row?(loaded.published?'Estado actual: publicada.':'Estado actual: borrador.'):'No hay una ruta guardada para este equipo y fecha.';
  v.fields.disabled=false;v.save.disabled=false;
 }
 let cache=[],cacheDate=null;
 async function load(){
  abort();wipe();cache=[];cacheDate=null;
  if(!active()||saving)return;
  const date=v.date.value;
  if(!validDate(date)){say('Elige una fecha válida.');return;}
  if(!teams.has(v.team.value)){say('Elige un equipo.');return;}
  const token={controller:new AbortController()},deadline=setTimeout(()=>token.controller.abort(),8500);
  request=token;say('Consultando rutas guardadas…');
  try{
   let q=client.rpc('cb_routes_admin_list',{p_date:date});
   if(typeof q?.abortSignal==='function')q=q.abortSignal(token.controller.signal);
   const {data,error}=await q;
   if(!active()||request!==token||v.date.value!==date)return;
   if(error||token.controller.signal.aborted||!Array.isArray(data))throw new Error('unavailable');
   cache=data;cacheDate=date;populate(date);say('');
  }catch{
   if(active()&&request===token){say('No se pudieron verificar los datos guardados.');v.retry.hidden=false;}
  }finally{clearTimeout(deadline);if(request===token)request=null;}
 }
 function chooseTeam(){
  if(!active()||saving)return;
  if(cacheDate===v.date.value){populate(cacheDate);say(loaded?'':'Elige un equipo.');}
  else void load();
 }
 async function save(event){
  event.preventDefault();
  if(!active()||saving||!loaded||!v.form.reportValidity()||loaded.date!==v.date.value||loaded.team!==v.team.value)return;
  const {date,team,published:wasPublished}=loaded;
  const title=v.title.value.trim(),city=v.city.value.trim(),venue=v.venue.value.trim(),details=v.details.value.trim(),source=v.source.value.trim();
  const publish=v.publish.checked===true;
  if(!title||!city||!venue||[...title].length>120||[...city].length>100||[...venue].length>140||[...details].length>1000){say('Revisa el título, la ciudad, el recinto y los detalles.');return;}
  if(source&&(source.length>512||!official.test(source))){say('Usa un enlace HTTPS oficial sin parámetros: Dimayor, FCF o .gov.co.');return;}
  if((publish||wasPublished)&&!window.confirm(publish?'¿Publicar esta ruta para los miembros de '+teams.get(team)+' en la fecha '+date+'?':'¿Quitar la ruta del acceso de los miembros y guardarla como borrador?'))return;
  const e=epoch;saving=true;v.fields.disabled=true;v.save.disabled=true;v.team.disabled=true;v.date.disabled=true;say('Guardando…');
  try{
   const {data,error}=await client.rpc('cb_routes_admin_save',{p_team_key:team,p_date:date,p_title:title,p_city:city,p_venue:venue,p_details:details,p_source_url:source||null,p_published:publish});
   if(e!==epoch||!active())return;
   if(error||typeof data!=='boolean')throw new Error('unavailable');
   loaded.published=publish;v.existing.textContent=publish?'Estado actual: publicada.':'Estado actual: borrador.';v.publish.checked=false;
   cache=cache.filter(r=>r.team_key!==team).concat([{match_date:date,team_key:team,title,city,venue,details,source_url:source||null,published:publish}]);
   say(!data?'No había cambios para guardar.':publish?'Ruta publicada para los miembros de este equipo.':'Ruta guardada como borrador.');
  }catch{if(e===epoch&&active())say('No se pudo guardar la ruta. Comprueba los datos e inténtalo de nuevo.');}
  finally{if(e===epoch){saving=false;v.team.disabled=false;v.date.disabled=false;v.fields.disabled=!loaded;v.save.disabled=!loaded;if(active()&&!loaded)void load();}}
 }
 function close(){abort();wipe();cache=[];cacheDate=null;say('');}
 function setAccount(user,granted){
  const next=granted===true&&typeof user?.id==='string'&&user.id?user.id:null;
  if(owner===next)return;
  owner=next;epoch++;saving=false;root.hidden=!owner;root.open=false;
  v.date.value=owner?today():'';v.team.value='';v.date.disabled=false;v.team.disabled=false;close();
 }
 function mount(db){
  if(client||!db?.rpc)return;client=db;
  root.addEventListener('toggle',()=>{if(root.open)void load();else close();});
  v.date.addEventListener('change',load);v.team.addEventListener('change',chooseTeam);v.retry.addEventListener('click',load);v.form.addEventListener('submit',save);
  new MutationObserver(()=>{if(panel.hidden){root.open=false;close();}}).observe(panel,{attributes:true,attributeFilter:['hidden']});
 }
 window.CBRouteAdmin=Object.freeze({mount,setAccount});
})();
