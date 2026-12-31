/* Published team schedules only. Account authorization is checked by the RPC. */
(() => {
 'use strict';
 const root=document.getElementById('team-route');
 if(!root)return;
 const $=id=>document.getElementById('team-route-'+id);
 const ui={team:$('team'),date:$('date'),prev:$('prev'),today:$('today'),next:$('next'),status:$('status'),retry:$('retry'),result:$('result'),title:$('title'),place:$('place'),note:$('note'),source:$('source')};
 if(Object.values(ui).some(n=>!n))return;
 // Optional external navigation for published, allowlisted public venues only.
 // Build no link until a deliberate user click; no Google SDK, key or geolocation.
 const maps=document.createElement('button');
 maps.id='team-route-maps';maps.type='button';maps.hidden=true;
 maps.textContent='Cómo llegar con Google Maps (servicio externo)';
 ui.result.append(maps);
 let publicMapDestination=null;
 const labels=Object.freeze({
   AtleticoBucaramanga:'Atlético Bucaramanga',AtleticoNacional:'Atlético Nacional',AmericaDeCali:'América de Cali',
   Millonarios:'Millonarios',SantaFe:'Independiente Santa Fe',Junior:'Junior',DeportivoCali:'Deportivo Cali',
   Medellin:'Independiente Medellín',OnceCaldas:'Once Caldas',DeportesTolima:'Deportes Tolima',Pereira:'Deportivo Pereira'
 });
 const dateParts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'});
 const displayDate=new Intl.DateTimeFormat('es-CO',{timeZone:'UTC',dateStyle:'full'});
 let client=null,uid=null,team=null,pending=null;
 const today=()=>{
   const p=Object.fromEntries(dateParts.formatToParts(new Date()).filter(o=>o.type!=='literal').map(({type,value})=>[type,value]));
   return p.year+'-'+p.month+'-'+p.day;
 };
 function parse(value){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
   const date=new Date(value+'T00:00:00Z');
   return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===value?date:null;
 }
 const say=text=>{ui.status.textContent=text;};
 const textOf=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
 function stop(){if(pending){const old=pending;pending=null;old.controller.abort();}}
 function wipe(){
   ui.retry.hidden=true;ui.result.hidden=true;ui.title.textContent='';ui.note.textContent='';ui.note.hidden=true;
   ui.place.textContent='';ui.place.hidden=true;ui.source.removeAttribute('href');ui.source.hidden=true;
   publicMapDestination=null;maps.hidden=true;
 }
 function dateChange(n){
   const d=parse(ui.date.value)||parse(today());d.setUTCDate(d.getUTCDate()+n);
   const value=d.toISOString().slice(0,10);if(!parse(value))return;schedule(value);
 }
 function schedule(value){ui.date.value=value;void lookup();}
 function officialLink(value){
   if(typeof value!=='string')return null;
   try{
     const u=new URL(value),h=u.hostname,m=(base)=>h===base||h.endsWith('.'+base);
     if(u.protocol!=='https:'||u.username||u.password||u.port||!(m('dimayor.com.co')||m('fcf.com.co')||h.endsWith('.gov.co')))return null;
     return u.href;
   }catch{return null;}
 }
 const foldPlace=value=>typeof value==='string'&&value.length<=180?value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' '):'';
 function allowlistedPublicDestination(row){
   // Fixed project-approved public location: no route/private address is forwarded.
   if(foldPlace(row.city)!=='bucaramanga')return null;
   if(!['estadio americo jose montanini','estadio americo montanini'].includes(foldPlace(row.venue)))return null;
   return 'Estadio Américo José Montanini, Bucaramanga, Colombia';
 }
 function openPublicMap(event){
   if(event?.isTrusted!==true||!uid||root.hidden||!root.open||ui.result.hidden||maps.hidden||!publicMapDestination)return;
   const url=new URL('https://www.google.com/maps/dir/');
   url.searchParams.set('api','1');url.searchParams.set('destination',publicMapDestination);
   window.open(url.href,'_blank','noopener,noreferrer');
 }
 function paint(row){
   const canonicalTeam=textOf(row.team_name,120);if(canonicalTeam)ui.team.textContent=canonicalTeam;
   ui.title.textContent=textOf(row.title,160)||'Ruta publicada';
   const place=[textOf(row.city,120),textOf(row.venue,180)].filter(Boolean).join(' · ');
   ui.place.textContent=place;ui.place.hidden=!place;
   const note=textOf(row.details,3000);
   ui.note.textContent=note;ui.note.hidden=!note;
   const url=officialLink(row.source_url);
   if(url){
     ui.source.href=url;ui.source.hidden=false;
     publicMapDestination=allowlistedPublicDestination(row);
     maps.hidden=!publicMapDestination;
   }
   ui.result.hidden=false;
 }
 async function lookup(){
   stop();wipe();
   if(!client||!uid||root.hidden||!root.open)return;
   if(!team){say('Tu cuenta no tiene equipo registrado.');return;}
   const value=ui.date.value,date=parse(value);
   if(!date){say('Elige una fecha válida.');return;}
   const item={controller:new AbortController(),value};pending=item;say('Consultando la ruta…');
   const deadline=setTimeout(()=>item.controller.abort(),8500);
   try{
     let query=client.rpc('cb_routes_my_team',{p_date:value});
     if(typeof query?.abortSignal==='function')query=query.abortSignal(item.controller.signal);
     const {data,error}=await query;
     if(pending!==item||!uid||root.hidden||!root.open||ui.date.value!==value)return;
     if(error||item.controller.signal.aborted||!Array.isArray(data))throw new Error('route unavailable');
     const row=data[0];
     if(!row){say('No hay una ruta publicada para tu equipo el '+displayDate.format(date)+'.');return;}
     if(row.match_date!==value||typeof row.title!=='string')throw new Error('unexpected route');
     paint(row);say('Ruta publicada para el '+displayDate.format(date)+'.');
   }catch{
     if(pending===item&&uid&&!root.hidden&&root.open){say('No se pudo consultar la ruta. Inténtalo de nuevo.');ui.retry.hidden=false;}
   }finally{clearTimeout(deadline);if(pending===item)pending=null;}
 }
 function setAccount(user,allowed){
   const next=allowed===true&&typeof user?.id==='string'&&user.id?user.id:null;
   const nextTeam=next?textOf(user?.user_metadata?.equipo_favorito,120):null;
   if(uid===next&&team===nextTeam)return;
   stop();wipe();say('');
   const changed=uid!==next;
   uid=next;team=nextTeam;
   root.hidden=!uid;
   if(changed)root.open=false;
   ui.team.textContent=team?(Object.hasOwn(labels,team)?labels[team]:team):uid?'Sin equipo registrado':'';
   if(changed||!ui.date.value)ui.date.value=uid?today():'';
   if(uid&&root.open)void lookup();
 }
 function mount(db){
   if(client||!db?.rpc)return;client=db;
   root.addEventListener('toggle',()=>{if(root.open)void lookup();else{stop();wipe();say('');}});
   ui.date.addEventListener('change',lookup);ui.prev.addEventListener('click',()=>dateChange(-1));ui.next.addEventListener('click',()=>dateChange(1));
   ui.today.addEventListener('click',()=>schedule(today()));ui.retry.addEventListener('click',lookup);
   maps.addEventListener('click',openPublicMap);
   if(uid&&root.open)void lookup();
 }
 window.CBTeamRoute=Object.freeze({mount,setAccount});
})();
