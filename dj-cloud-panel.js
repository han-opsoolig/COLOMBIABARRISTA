(() => {
'use strict';
const ENDPOINT='/api/dj/cloud',MAX=32*1024*1024;
const ID=/^[A-Za-z0-9_-]{8,50}$/;
const DRIVE_ID=/^drv_[A-Za-z0-9_-]{43}$/;
const TYPES=/^audio\/(?:mpeg|mp4|ogg|wav|flac|aac)$/;
function mount(root,{client,studio,userId,uploadEnabled=false}){
 const prod=typeof location!=='undefined'&&location.origin==='https://colombiabarrista.com.co';
 const lab=typeof location!=='undefined'&&location.origin==='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev';
 const diagnostic=(response,body)=>lab?' [QA HTTP '+String(response?.status||0)+(typeof body?.status==='string'&&['ok','unavailable','upload_unavailable','authentication_required','forbidden','not_found','state_conflict','quota_exceeded','invalid_request','invalid_metadata','qa_key_unconfigured','qa_role_transport','qa_role_http','qa_role_shape','qa_identity_transport','qa_identity_http','qa_identity_shape','qa_rpc_transport','qa_rpc_http','qa_rpc_shape'].includes(body.status)?' · '+body.status:'')+']':'';
 if(!root||typeof userId!=='string'||!userId||typeof client?.auth?.getSession!=='function'||typeof studio?.loadCloudBlob!=='function')throw Error('No hay cabina disponible.');
 let active=false,epoch=0,pending=new Set(),byDeck=new Map();
 function clear(){studio.setCloudCatalog?.([],null);studio.setCloudUpload?.(null);root.replaceChildren();for(const op of pending)op.abort();pending.clear();byDeck.clear();}
 const e=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 async function request(path,signal,gen,method='GET',body,contentType){
  const {data,error}=await client.auth.getSession();
  if(error||!active||gen!==epoch||signal.aborted||data?.session?.user?.id!==userId||!data.session.access_token)throw Error('Sesión de cabina no disponible.');
  return fetch(path,{signal,method,body,mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+data.session.access_token,...(contentType?{'Content-Type':contentType}:{})}});
 }
 function uploadForm(gen,onStored){
   const allowed={mp3:'audio/mpeg',wav:'audio/wav'},uploads=ENDPOINT+'/uploads';
   const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
   const wrap=e('section',''),form=e('form',''),notice=e('p',''),list=e('ul','');
   wrap.append(e('h4','Agregar canción'),e('p','Archivo propio o autorizado. Queda en tu biblioteca privada pendiente de revisión; no se emite ni se programa automáticamente.'));
   notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
   const field=(name,tag,type,maxLength)=>{const label=e('label',name),el=e(tag,'');if(tag==='input')el.type=type;el.required=true;if(maxLength)el.maxLength=maxLength;label.append(el);form.append(label);return el;};
   const file=field('Seleccionar archivo MP3 o WAV','input','file');file.accept='.mp3,.wav,audio/mpeg,audio/wav';let generatedFile=null;const prepared=e('p','');prepared.setAttribute('role','status');form.append(prepared);file.addEventListener('change',()=>{generatedFile=null;file.required=true;prepared.textContent='';});
   const title=field('Título','input','text',120),artist=field('Artista','input','text',100),provenance=field('Procedencia y titularidad','textarea','text',600),license=field('Evidencia de licencia','textarea','text',1000);
   const submit=e('button','Guardar archivo privado');submit.type='submit';let available=false;submit.disabled=true;form.append(submit);
   wrap.append(form,notice,list);root.append(wrap);
   studio.setCloudUpload?.(value=>{if(submit.disabled)throw Error('Espera a que la carga privada esté disponible.');if(!active||gen!==epoch||!value?.file||value.file.type!=='audio/wav'||value.file.size<44||value.file.size>MAX)throw Error('WAV no disponible.');generatedFile=value.file;file.value='';file.required=false;title.value=String(value.title||'').slice(0,120);artist.value='';provenance.value=String(value.provenance||'').slice(0,600);license.value='';prepared.textContent='Archivo WAV preparado: '+String(value.file.name||'').slice(0,120)+'. Completa artista y licencia. No se ha subido aún.';const details=root.closest?.('details');if(details){details.open=true;details.scrollIntoView?.({block:'nearest'});}title.focus?.();});
   const allowedNow=()=>active&&gen===epoch;
   const refresh=async()=>{
     const ctl=new AbortController();pending.add(ctl);
     try{const res=await request(uploads,ctl.signal,gen);const body=await res.json().catch(()=>null);
       if(!allowedNow())return;
       if(!res.ok||!body||body.status!=='ok'||!Array.isArray(body.uploads)){available=false;submit.disabled=true;notice.textContent='Subida privada no disponible.'+diagnostic(res,body);return;}
       available=true;submit.disabled=false;list.replaceChildren(...body.uploads.slice(0,60).map(x=>e('li',String(x.title||'').slice(0,120)+' — '+String(x.status||'').slice(0,50))));
     }catch{if(allowedNow()){available=false;submit.disabled=true;notice.textContent='No se pudo consultar tu biblioteca.';}}
     finally{pending.delete(ctl);}
   };
   form.addEventListener('submit',async event=>{
     event.preventDefault();if(submit.disabled||!allowedNow())return;
     const f=generatedFile||file.files?.[0],format=f?.name.split('.').at(-1).toLowerCase();
     if(!f||!Number.isSafeInteger(f.size)||f.size<1||f.size>MAX||!Object.hasOwn(allowed,format)||!(title.value||'').trim()||!(artist.value||'').trim()||!(provenance.value||'').trim()||!(license.value||'').trim()){
       notice.textContent='Revisa archivo, título, artista y autorización (máximo 32 MiB).';return;}
     const formMeta={title:title.value.trim(),artist:artist.value.trim(),provenance:provenance.value.trim(),licenseEvidence:license.value.trim()};const ctl=new AbortController();pending.add(ctl);submit.disabled=true;notice.textContent='Validando archivo…';
     try{
       const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('');
       if(!allowedNow()||ctl.signal.aborted)return;
       const payload={...formMeta,sha256:hash,format,size:f.size};
       const reserve=await request(uploads,ctl.signal,gen,'POST',JSON.stringify(payload),'application/json'),body=await reserve.json();
       if(!allowedNow()||ctl.signal.aborted)return;
       if(reserve.status===429&&body?.status==='quota_exceeded'){
         notice.textContent='La biblioteca alcanzó su límite de almacenamiento. El archivo no se cargó; conserva las canciones existentes y solicita ampliar el cupo al administrador.';
         return;
       }
       if(!reserve.ok||!uid.test(body?.upload?.id||''))throw Error('reserve');
       if(body.upload.status==='reserved'){
         notice.textContent='Guardando archivo en privado…';
         const put=await request(uploads+'/'+body.upload.id,ctl.signal,gen,'PUT',f,allowed[format]);if(!put.ok)throw Error('put');
         if(!allowedNow()||ctl.signal.aborted)return;
         notice.textContent='Guardado. Pendiente de revisión.';
       }else notice.textContent='Archivo ya registrado: '+String(body.upload.status).slice(0,50)+'. No se duplicó.';
       if(generatedFile===f){generatedFile=null;file.required=true;prepared.textContent='';}
       await refresh();if(allowedNow()&&!ctl.signal.aborted)await onStored();
     }catch{if(allowedNow()&&!ctl.signal.aborted){notice.textContent='No se confirmó la carga. Consulta el estado antes de reintentar.';await refresh();if(allowedNow()&&!ctl.signal.aborted)await onStored();}}
     finally{pending.delete(ctl);if(allowedNow())submit.disabled=!available;}
   });
   void refresh();
 }
 async function render(){
  if(!active)return;
  const gen=++epoch;clear();
  const head=e('h3','Biblioteca privada de la emisora');
  const label=e('p',(prod||lab)?'Biblioteca privada: lo pendiente se escucha solo en ensayo local; emisión exige autorización independiente.':'Carga pistas autorizadas; emisión únicamente con permiso vigente del servidor.');
  const state=e('p','Consultando biblioteca…');state.setAttribute('role','status');state.setAttribute('aria-live','polite');root.append(head,label,state);
  let currentCatalog=null;
  const catalogRoot=e('section',''),reload=e('button','Actualizar biblioteca');reload.type='button';reload.className='cb-action';
  async function refreshCatalog(){
   if(!active||gen!==epoch)return;
   currentCatalog?.abort();const catalog=new AbortController();currentCatalog=catalog;pending.add(catalog);reload.disabled=true;
   const stillCurrent=()=>active&&gen===epoch&&currentCatalog===catalog&&!catalog.signal.aborted;
   catalogRoot.replaceChildren();state.textContent='Consultando biblioteca…';
   try{
   const response=await request(ENDPOINT,catalog.signal,gen);
   const body=await response.json().catch(()=>null);
   if(!stillCurrent())return;
   if(!response.ok||!body||body.status!=='ok'||!Array.isArray(body.tracks)){studio.setCloudCatalog?.([],null);state.textContent='Biblioteca privada no disponible. Intenta más tarde.'+diagnostic(response,body);return;}
   const seenIds=new Set();
   const tracks=body.tracks.slice(0,60).filter(t=>{
    if(!ID.test(t?.id||'')||typeof t.title!=='string'||!t.title.trim()||seenIds.has(t.id))return false;
    // Drive is always a local rehearsal source, even if the editorial record
    // has local/broadcast approval. Live authorization has its own server gate.
    if(DRIVE_ID.test(t.id)){
     if(t.localOnly!==true||!['pending_review','approved_local_playback'].includes(t.reviewStatus))return false;
    }else if((prod||lab)&&!((t.reviewStatus==='pending_review'&&t.localOnly===true)||(t.reviewStatus==='approved_local_playback'&&t.localOnly===false)))return false;
    seenIds.add(t.id);return true;
   });
   if(body.driveStatus==='unavailable'){const driveNotice=e('p','Drive privado no disponible. Las otras pistas mostradas conservan sus permisos.');driveNotice.setAttribute('role','status');catalogRoot.append(driveNotice);}
   if(!tracks.length){studio.setCloudCatalog?.([],null);state.textContent=(prod||lab)?'Todavía no hay archivos privados para cargar.':'No hay pistas aprobadas para cargar.';return;}
   state.textContent='Elige un disco para cargar una pista; no se reproduce automáticamente.';
   const list=document.createElement('ul'),filter=document.createElement('input'),count=e('output','');filter.type='search';filter.maxLength=120;filter.placeholder='Buscar título o artista';filter.setAttribute('aria-label','Buscar pistas privadas aprobadas');const rows=[];catalogRoot.append(filter,count);
   async function loadDeck(deck,id,button){
    const track=tracks.find(t=>t.id===id);if(!track||!['A','B','sample-a','sample-b','greeting'].includes(deck)||!active||gen!==epoch)throw Error('Pista no disponible.');
    if(track.localOnly&&!['A','B'].includes(deck))throw Error('Archivo pendiente: solo ensayo en disco A/B.');
    byDeck.get(deck)?.abort();const loading=new AbortController();byDeck.set(deck,loading);pending.add(loading);if(button)button.disabled=true;
    state.textContent='Cargando pista privada en '+(deck==='greeting'?'saludo completo':deck.startsWith('sample-')?'pad '+deck.at(-1).toUpperCase():'Disco '+deck)+'…';
    try{const res=await request(ENDPOINT+'/'+track.id+'/audio',loading.signal,gen);const length=Number(res.headers.get('content-length')),kind=res.headers.get('content-type');if(!res.ok||!TYPES.test(kind||'')||!Number.isSafeInteger(length)||length<1||length>MAX)throw Error('Pista no disponible.');const blob=await res.blob();if(!active||gen!==epoch||loading.signal.aborted)return;if(blob.size!==length)throw Error('Pista incompleta.');if(deck==='greeting'||deck.startsWith('sample-')){if(typeof studio.loadCloudSample!=='function')throw Error('Banco no disponible.');await studio.loadCloudSample(deck==='greeting'?'greeting':deck.at(-1),{name:track.title,blob,catalogId:track.id,signal:loading.signal});}else studio.loadCloudBlob(deck,{name:track.localOnly?(track.title+' · SOLO ENSAYO').slice(0,120):track.title,blob,catalogId:track.localOnly?null:track.id});if(!active||gen!==epoch||loading.signal.aborted)return;state.textContent='Audio privado cargado.';}
    catch{if(active&&gen===epoch&&!loading.signal.aborted){state.textContent='No se pudo cargar esta pista privada.';throw Error('No se pudo cargar esta pista privada.');}}
    finally{pending.delete(loading);if(byDeck.get(deck)===loading)byDeck.delete(deck);if(button&&active&&gen===epoch)button.disabled=false;}
   }
   studio.setCloudCatalog?.(tracks,(deck,id)=>loadDeck(deck,id));
   for(const track of tracks){
    const row=document.createElement('li');row.append(e('strong',track.title.slice(0,120)+(track.localOnly?(track.reviewStatus==='pending_review'?' · PENDIENTE / SOLO ENSAYO':' · SOLO ENSAYO'):'')));
    if(typeof track.artist==='string'&&track.artist.trim())row.append(e('span',' · '+track.artist.slice(0,100)));
    for(const deck of ['A','B']){const btn=e('button','Cargar en '+deck);btn.type='button';btn.className='cb-action';btn.setAttribute('aria-label','Cargar '+track.title.slice(0,120)+' en disco '+deck);btn.addEventListener('click',()=>loadDeck(deck,track.id,btn).catch(()=>{}));row.append(btn);}
    list.append(row);rows.push({node:row,text:(track.title+' '+(typeof track.artist==='string'?track.artist:'')).toLowerCase()});
   }
   catalogRoot.append(list);const apply=()=>{if(!active||gen!==epoch)return;const q=String(filter.value||'').toLowerCase().trim();let shown=0;for(const item of rows){item.node.hidden=!!q&&!item.text.includes(q);if(!item.node.hidden)shown++;}count.textContent=shown+' / '+rows.length+((prod||lab)?' pistas privadas':' pistas aprobadas');};filter.addEventListener('input',apply);apply();
   }catch{
    if(stillCurrent()){studio.setCloudCatalog?.([],null);state.textContent='Biblioteca privada aún no disponible desde la cabina.';}
   }finally{pending.delete(catalog);if(stillCurrent()){currentCatalog=null;reload.disabled=false;}}
  }
  if(uploadEnabled===true)uploadForm(gen,refreshCatalog);
  root.append(reload,catalogRoot);reload.addEventListener('click',()=>void refreshCatalog());
  await refreshCatalog();
 }
 root.hidden=true;
 return Object.freeze({setAccess(allowed){if(allowed===true){if(active)return;active=true;root.hidden=false;void render();}
    else {active=false;epoch++;clear();root.hidden=true;}}, destroy(){active=false;epoch++;clear();root.hidden=true;}});
}
window.CBDjCloud=Object.freeze({mount});
})();
