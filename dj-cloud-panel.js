(() => {
'use strict';
const ENDPOINT='/api/dj/cloud',MAX=32*1024*1024;
const ID=/^[A-Za-z0-9_-]{8,50}$/;
const TYPES=/^audio\/(?:mpeg|mp4|ogg|wav|flac|aac)$/;
function mount(root,{client,studio,userId}){
 if(!root||typeof userId!=='string'||!userId||typeof client?.auth?.getSession!=='function'||typeof studio?.loadCloudBlob!=='function')throw Error('No hay cabina disponible.');
 let active=false,epoch=0,pending=new Set(),byDeck=new Map();
 function clear(){root.replaceChildren();for(const op of pending)op.abort();pending.clear();byDeck.clear();}
 const e=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
 async function request(path,signal,gen){
  const {data,error}=await client.auth.getSession();
  if(error||!active||gen!==epoch||signal.aborted||data?.session?.user?.id!==userId||!data.session.access_token)throw Error('Sesión de cabina no disponible.');
  return fetch(path,{signal,method:'GET',mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',
     headers:{Authorization:'Bearer '+data.session.access_token}});
 }
 async function render(){
  if(!active)return;
  const gen=++epoch;clear();
  const head=e('h3','Biblioteca privada de la emisora');
  const label=e('p','Consulta y carga solo archivos aprobados para ensayar. No salen al aire desde esta cabina.');
  const state=e('p','Consultando biblioteca…');state.setAttribute('role','status');root.append(head,label,state);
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
