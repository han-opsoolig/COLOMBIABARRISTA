'use strict';
(() => {
 const by=id=>document.getElementById(id),root=by('cb-sponsor-editor'),panel=by('panel-admin');if(!root||!panel)return;
 const e=Object.fromEntries(['entries','reload','new','form','fields','name','title','summary','url','file','media-status','start','end','order','rights','save','approve','publish','pause','draft','archive','status'].map(k=>[k,by('cb-sponsor-'+k)]));
 if(Object.values(e).some(x=>!x))return;
 const bucket='cb-patrocinadores',types={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','video/mp4':'mp4'},states={draft:'Borrador',approved:'Aprobado',published:'Publicado / programado',paused:'Pausado',archived:'Archivado'};
 const pathPattern=/^assets\/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|mp4)$/;
 const safeUrl=x=>{try{const u=new URL(x);return u.protocol==='https:'&&!u.username&&!u.password&&/^(?:[a-z\d-]+\.)+[a-z]{2,63}$/i.test(u.hostname)&&!/(?:^|\.)(local|internal|localhost)$/i.test(u.hostname)&&!u.port?u.href:null}catch(_){return null}};
 const good=r=>r&&typeof r.id==='string'&&/^[0-9a-f-]{36}$/i.test(r.id)&&typeof r.name==='string'&&r.name.length<=80&&typeof r.title==='string'&&r.title.length<=100&&typeof r.summary==='string'&&r.summary.length<=240&&safeUrl(r.href)&&pathPattern.test(r.media_path)&&['image','video'].includes(r.media_type)&&Number.isFinite(Date.parse(r.starts_at))&&Number.isFinite(Date.parse(r.ends_at));
 let db,owner='',rows=[],selected=null,pending=null,epoch=0,busy=false,publicEpoch=0,publicTimer=null;
 const active=()=>!!db&&!!owner&&!panel.hidden&&!root.hidden&&root.open;
 const say=t=>{e.status.textContent=t};
 const localDate=d=>{const p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes())};
 function buttons(){const ok=active()&&!busy,st=selected?.state;e.fields.disabled=!ok||!!st&&st!=='draft';e.save.disabled=e.fields.disabled;e.entries.disabled=e.reload.disabled=e.new.disabled=!ok;e.approve.disabled=!ok||st!=='draft';e.publish.disabled=!ok||!['approved','paused'].includes(st);e.pause.disabled=!ok||st!=='published';e.draft.disabled=!ok||!['approved','paused'].includes(st);e.archive.disabled=!ok||!st||st==='archived';}
 function fill(r){selected=r??null;pending=null;e.name.value=r?.name||'';e.title.value=r?.title||'';e.summary.value=r?.summary||'';e.url.value=r?.href||'';e.file.value='';e['media-status'].textContent=r?'Recurso existente: '+r.media_type:'Selecciona imagen o video autorizado.';e.start.value=localDate(r?new Date(r.starts_at):new Date());e.end.value=localDate(r?new Date(r.ends_at):new Date(Date.now()+7*86400000));e.order.value=String(r?.sort_order??0);e.rights.checked=false;buttons()}
 function clear(){rows=[];e.entries.replaceChildren();fill(null);say('');}
 async function load(id){if(!active())return;let token=epoch;busy=true;buttons();say('Consultando campañas…');try{const {data,error}=await db.rpc('cb_sponsors_admin_list');if(token!==epoch||!active())return;if(error||!Array.isArray(data)||data.some(r=>!good(r)||!Number.isInteger(r.revision)||!Object.hasOwn(states,r.state)))throw Error('unavailable');
 rows=data;const first=document.createElement('option');first.value='';first.textContent='Nueva campaña';e.entries.replaceChildren(first);
 for(const r of rows){const o=document.createElement('option');o.value=r.id;o.textContent=states[r.state]+' · '+r.name+' · '+r.title;e.entries.append(o)}
 e.entries.value=id??'';fill(rows.find(r=>r.id===id));say('Campañas consultadas.');}catch{if(token===epoch)say('Servicio de patrocinadores aún no configurado o sin acceso. Ninguna publicación se modificó.');}finally{if(token===epoch){busy=false;buttons()}}}
 async function perform(name,args,token){const {data,error}=await db.rpc(name,args);if(token!==epoch||!active())return;if(error||!Array.isArray(data)||data.length!==1)throw Error(error?.code||'unavailable');busy=false;await load(data[0].id);say('Operación confirmada por el servidor.');void refreshPublic();}
 e.form.addEventListener('submit',async ev=>{ev.preventDefault();if(!active()||busy||!e.form.reportValidity())return;const href=safeUrl(e.url.value.trim()),start=new Date(e.start.value),end=new Date(e.end.value);if(!href||!Number.isFinite(start.valueOf())||!Number.isFinite(end.valueOf())||end<=start){say('Revisa el enlace HTTPS y el intervalo de campaña.');return;}
 const file=e.file.files?.[0];if(file&&(!Object.hasOwn(types,file.type)||file.size<1||file.size>3*1024*1024)){say('Archivo no válido: utiliza PNG, JPG, WebP o MP4 de hasta 3 MB.');return;}
 if(!file&&!pending&&!selected){say('Selecciona una imagen o video.');return;}
 let token=epoch;busy=true;buttons();try{
 if(file&&(!pending||pending.file!==file)){const media_path='assets/'+crypto.randomUUID()+'.'+types[file.type];say('Cargando recurso privado…');const {error}=await db.storage.from(bucket).upload(media_path,file,{contentType:file.type,cacheControl:'60',upsert:false});if(error)throw Error('upload');pending={file,path:media_path,type:file.type==='video/mp4'?'video':'image'};}
 if(token!==epoch||!active())return;say('Guardando borrador…');await perform('cb_sponsors_save',{p_id:selected?.id??null,p_revision:selected?.revision??null,p_name:e.name.value.trim(),p_title:e.title.value.trim(),p_summary:e.summary.value.trim(),p_href:href,p_media_path:pending?.path??selected.media_path,p_media_type:pending?.type??selected.media_type,p_starts_at:start.toISOString(),p_ends_at:end.toISOString(),p_sort_order:Number(e.order.value)},token);
 }catch(err){if(token===epoch)say(err.message==='42501'?'Comprueba rol y segundo factor.':err.message==='upload'?'No se confirmó la carga privada. Verifica configuración y segundo factor.':'No se confirmó el guardado. Consulta antes de reintentar.');}
 finally{if(token===epoch){busy=false;buttons();}}});
 for(const action of ['approve','publish','pause','draft','archive'])e[action].addEventListener('click',async()=>{if(!active()||busy||!selected||!window.confirm('¿Confirmas '+action+' esta campaña?'))return;const token=epoch;busy=true;buttons();try{await perform('cb_sponsors_transition',{p_id:selected.id,p_revision:selected.revision,p_action:action},token)}catch(err){if(token===epoch)say(err.message==='42501'?'Comprueba el segundo factor.':'No se confirmó la transición; consulta de nuevo.')}finally{if(token===epoch){busy=false;buttons()}}});
 e.entries.addEventListener('change',()=>fill(rows.find(r=>r.id===e.entries.value)));e.new.addEventListener('click',()=>{e.entries.value='';fill(null);say('Nuevo borrador.');});e.reload.addEventListener('click',()=>void load(selected?.id));
 root.addEventListener('toggle',()=>{if(root.open)void load();else{epoch++;busy=false;clear()}});
 new MutationObserver(()=>{if(panel.hidden&&root.open){root.open=false;epoch++;busy=false;clear()}}).observe(panel,{attributes:true,attributeFilter:['hidden']});
 function setAccount(user,isAdmin){const next=isAdmin===true&&typeof user?.id==='string'?user.id:'';if(owner===next)return;owner=next;epoch++;busy=false;root.hidden=!next;root.open=false;clear();}
 let visible=()=>!document.hidden&&!document.getElementById('public-intro')?.hidden;
 async function refreshPublic(){
 if(!db||!visible())return;const token=++publicEpoch;
 try{const {data,error}=await db.rpc('cb_sponsors_live');if(token!==publicEpoch||!visible())return;if(error||!Array.isArray(data)||data.some(r=>!good(r)))throw Error('unavailable');window.CBSponsorCarousel?.setSponsors(data.slice(0,6));}
 catch{if(token===publicEpoch)window.CBSponsorCarousel?.setSponsors([]);}
 if(publicTimer)clearTimeout(publicTimer);publicTimer=setTimeout(()=>void refreshPublic(),60000);
 }
 async function media(path,type){if(!db||!pathPattern.test(path)||!['image','video'].includes(type))return null;const {data,error}=await db.storage.from(bucket).download(path);if(error||!data||data.size>3*1024*1024)return null;const mt=data.type;if(type==='video'?mt!=='video/mp4':!['image/png','image/jpeg','image/webp'].includes(mt))return null;return data}
 function mount(client){if(db||!client?.rpc)return;db=client;if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>void refreshPublic(),{once:true});else void refreshPublic();document.addEventListener('visibilitychange',()=>{if(visible())void refreshPublic()});}
 window.CBPortalSponsors=Object.freeze({mount,setAccount,media});
})();
