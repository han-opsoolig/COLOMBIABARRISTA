(() => {
'use strict';
const ENDPOINT='/api/dj/cloud',MAX=32*1024*1024;
const ID=/^[A-Za-z0-9_-]{8,50}$/;
const TYPES=/^audio\/(?:mpeg|mp4|ogg|wav|flac|aac)$/;
function mount(root,{client,studio,userId,uploadEnabled=false}){
 if(!root||typeof userId!=='string'||!userId||typeof client?.auth?.getSession!=='function'||typeof studio?.loadCloudBlob!=='function')throw Error('No hay cabina disponible.');
 let active=false,epoch=0,pending=new Set(),byDeck=new Map();
 function clear(){root.replaceChildren();for(const op of pending)op.abort();pending.clear();byDeck.clear();}
 const e=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 async function request(path,signal,gen,method='GET',body,contentType){
  const {data,error}=await client.auth.getSession();
  if(error||!active||gen!==epoch||signal.aborted||data?.session?.user?.id!==userId||!data.session.access_token)throw Error('Sesión de cabina no disponible.');
  return fetch(path,{signal,method,body,mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+data.session.access_token,...(contentType?{'Content-Type':contentType}:{})}});
 }
 function uploadForm(gen){
   const allowed={mp3:'audio/mpeg',wav:'audio/wav'},uploads=ENDPOINT+'/uploads';
   const uid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
   const wrap=e('section',''),form=e('form',''),notice=e('p',''),list=e('ul','');
   wrap.append(e('h4','Subir a mi biblioteca privada'),e('p','Archivo propio o autorizado. Queda pendiente de revisión; no se emite ni se programa automáticamente.'));
   notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');
   const field=(name,tag,type,maxLength)=>{const label=e('label',name),el=e(tag,'');if(tag==='input')el.type=type;el.required=true;if(maxLength)el.maxLength=maxLength;label.append(el);form.append(label);return el;};
   const file=field('Archivo MP3 o WAV','input','file');file.accept='.mp3,.wav,audio/mpeg,audio/wav';
   const title=field('Título','input','text',120),artist=field('Artista','input','text',100),provenance=field('Procedencia y titularidad','textarea','text',600),license=field('Evidencia de licencia','textarea','text',1000);
   const submit=e('button','Guardar archivo privado');submit.type='submit';let available=false;submit.disabled=true;form.append(submit);
   wrap.append(form,notice,list);root.append(wrap);
   const allowedNow=()=>active&&gen===epoch;
   const refresh=async()=>{
     const ctl=new AbortController();pending.add(ctl);
     try{const res=await request(uploads,ctl.signal,gen);const body=res.ok?await res.json():null;
       if(!allowedNow())return;
       if(!body||body.status!=='ok'||!Array.isArray(body.uploads)){available=false;submit.disabled=true;notice.textContent='Subida privada no disponible.';return;}
       available=true;submit.disabled=false;list.replaceChildren(...body.uploads.slice(0,60).map(x=>e('li',String(x.title||'').slice(0,120)+' — '+String(x.status||'').slice(0,50))));
     }catch{if(allowedNow()){available=false;submit.disabled=true;notice.textContent='No se pudo consultar tu biblioteca.';}}
     finally{pending.delete(ctl);}
   };
   form.addEventListener('submit',async event=>{
     event.preventDefault();if(submit.disabled||!allowedNow())return;
     const f=file.files?.[0],format=f?.name.split('.').at(-1).toLowerCase();
     if(!f||!Number.isSafeInteger(f.size)||f.size<1||f.size>MAX||!Object.hasOwn(allowed,format)||!(title.value||'').trim()||!(artist.value||'').trim()||!(provenance.value||'').trim()||!(license.value||'').trim()){
       notice.textContent='Revisa archivo, título, artista y autorización (máximo 32 MiB).';return;}
     const ctl=new AbortController();pending.add(ctl);submit.disabled=true;notice.textContent='Validando archivo…';
     try{
       const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()))].map(b=>b.toString(16).padStart(2,'0')).join('');
       if(!allowedNow()||ctl.signal.aborted)return;
       const payload={title:title.value.trim(),artist:artist.value.trim(),provenance:provenance.value.trim(),licenseEvidence:license.value.trim(),sha256:hash,format,size:f.size};
       const reserve=await request(uploads,ctl.signal,gen,'POST',JSON.stringify(payload),'application/json'),body=await reserve.json();
       if(!allowedNow()||ctl.signal.aborted)return;
       if(!reserve.ok||!uid.test(body?.upload?.id||''))throw Error('reserve');
       if(body.upload.status==='reserved'){
         notice.textContent='Guardando archivo en privado…';
         const put=await request(uploads+'/'+body.upload.id,ctl.signal,gen,'PUT',f,allowed[format]);if(!put.ok)throw Error('put');
         if(!allowedNow()||ctl.signal.aborted)return;
         notice.textContent='Guardado. Pendiente de revisión.';
       }else notice.textContent='Archivo ya registrado: '+String(body.upload.status).slice(0,50)+'. No se duplicó.';
       await refresh();
     }catch{if(allowedNow()&&!ctl.signal.aborted){notice.textContent='No se confirmó la carga. Consulta el estado antes de reintentar.';await refresh();}}
     finally{pending.delete(ctl);if(allowedNow())submit.disabled=!available;}
   });
   void refresh();
 }
 async function render(){
  if(!active)return;
  const gen=++epoch;clear();
  const head=e('h3','Biblioteca privada de la emisora');
  const label=e('p','Consulta y carga solo archivos aprobados para ensayar. No salen al aire desde esta cabina.');
  const state=e('p','Consultando biblioteca…');state.setAttribute('role','status');root.append(head,label,state);
  if(uploadEnabled===true)uploadForm(gen);
  const catalog=new AbortController();pending.add(catalog);
  try{
   const response=await request(ENDPOINT,catalog.signal,gen);
   const body=response.ok?await response.json():null;
   if(!active||gen!==epoch)return;
   if(!body||body.status!=='ok'||!Array.isArray(body.tracks)){state.textContent='Biblioteca privada aún no disponible desde la cabina. Usa el gestor de AzuraCast si tienes acceso.';return;}
   const tracks=body.tracks.slice(0,60).filter(t=>ID.test(t?.id||'')&&typeof t.title==='string'&&t.title.trim());
   if(!tracks.length){state.textContent='No hay pistas aprobadas para cargar.';return;}
   state.textContent='Elige un disco para cargar una pista; no se reproduce automáticamente.';
   const list=document.createElement('ul'),filter=document.createElement('input'),count=e('output','');filter.type='search';filter.maxLength=120;filter.placeholder='Buscar título o artista';filter.setAttribute('aria-label','Buscar pistas privadas aprobadas');const rows=[];root.append(filter,count);
   for(const track of tracks){
    const row=document.createElement('li');row.append(e('strong',track.title.slice(0,120)));
    if(typeof track.artist==='string'&&track.artist.trim())row.append(e('span',' · '+track.artist.slice(0,100)));
    for(const deck of ['A','B']){
      const b=e('button','Cargar en '+deck);b.type='button';b.className='cb-action';b.setAttribute('aria-label','Cargar '+track.title.slice(0,120)+' en disco '+deck);
      b.addEventListener('click',async()=>{
        byDeck.get(deck)?.abort();
        const loading=new AbortController();byDeck.set(deck,loading);pending.add(loading);b.disabled=true;
        state.textContent='Cargando pista privada en Disco '+deck+'…';
        try{
          const res=await request(ENDPOINT+'/'+track.id+'/audio',loading.signal,gen);
          const length=Number(res.headers.get('content-length')), kind=res.headers.get('content-type');
          if(!res.ok||!TYPES.test(kind||'')||!Number.isSafeInteger(length)||length<1||length>MAX)
             throw Error('Pista no disponible.');
          const blob=await res.blob();
          if(!active||gen!==epoch||loading.signal.aborted)return;
          if(blob.size!==length)throw Error('Pista incompleta.');
          studio.loadCloudBlob(deck,{name:track.title,blob});
          state.textContent='Pista cargada en Disco '+deck+'.';
        }catch{if(active&&gen===epoch&&!loading.signal.aborted)state.textContent='No se pudo cargar esta pista privada.';}
        finally{pending.delete(loading);if(byDeck.get(deck)===loading)byDeck.delete(deck);if(active&&gen===epoch)b.disabled=false;}
      });
      row.append(b);
    }
    list.append(row);rows.push({node:row,text:(track.title+' '+(typeof track.artist==='string'?track.artist:'')).toLowerCase()});
   }
   root.append(list);const apply=()=>{if(!active||gen!==epoch)return;const q=String(filter.value||'').toLowerCase().trim();let shown=0;for(const item of rows){item.node.hidden=!!q&&!item.text.includes(q);if(!item.node.hidden)shown++;}count.textContent=shown+' / '+rows.length+' pistas aprobadas';};filter.addEventListener('input',apply);apply();
  }catch{
   if(active&&gen===epoch&&!catalog.signal.aborted)state.textContent='Biblioteca privada aún no disponible desde la cabina.';
  }finally{pending.delete(catalog);}
 }
 root.hidden=true;
 return Object.freeze({setAccess(allowed){if(allowed===true){if(active)return;active=true;root.hidden=false;void render();}
    else {active=false;epoch++;clear();root.hidden=true;}}, destroy(){active=false;epoch++;clear();root.hidden=true;}});
}
window.CBDjCloud=Object.freeze({mount});
})();
