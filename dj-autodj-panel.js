(()=>{'use strict';
const ENDPOINT='/api/dj/autodj/playlist',ID=/^[A-Za-z0-9_-]{8,80}$/;
function mount(root,{client,userId,onRevision=()=>{},onRevoked=()=>{},fetcher=fetch}){
 const q=id=>root.querySelector('#'+id),open=q('dj-autodj-open'),editor=q('dj-autodj-editor'),available=q('dj-autodj-available'),search=q('dj-autodj-search'),add=q('dj-autodj-add'),order=q('dj-autodj-order'),done=q('dj-autodj-done'),reload=q('dj-autodj-reload'),state=q('dj-program-status');
 if([open,editor,available,search,add,order,done,reload,state].some(x=>!x)||!client?.auth?.getSession)throw Error('Programación no disponible.');
 let active=true,busy=false,generation=0,revision=null,tracks=[],chosen=[],saved=[],pending=null;
 const validIds=a=>Array.isArray(a)&&a.length<=200&&a.every(x=>typeof x==='string'&&ID.test(x))&&new Set(a).size===a.length;
 const validRevision=v=>typeof v==='string'&&v.length>0&&v.length<=100;
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function message(t){state.textContent=t;}
 function e(tag,t){const el=document.createElement(tag);el.textContent=t;return el;}
 function render(){
  if(!active)return;const prior=available.value,filter=String(search.value||'').trim().toLowerCase();available.replaceChildren();const opt=e('option','Selecciona una pista autorizada');opt.value='';available.append(opt);
  for(const t of tracks){if(chosen.includes(t.id))continue;const label=t.title+(t.artist?' · '+t.artist:'');if(filter&&!label.toLowerCase().includes(filter))continue;const o=e('option',label);o.value=t.id;available.append(o);}
  if([...available.options].some(o=>o.value===prior))available.value=prior;
  order.replaceChildren();for(const [i,id] of chosen.entries()){const t=tracks.find(x=>x.id===id),row=e('li',String(i+1)+'. '+(t?t.title+(t.artist?' · '+t.artist:''):'Pista retirada · debes eliminarla'));for(const [label,disabled,fn] of [['Subir',i===0,()=>{[chosen[i-1],chosen[i]]=[chosen[i],chosen[i-1]];}],['Bajar',i===chosen.length-1,()=>{[chosen[i+1],chosen[i]]=[chosen[i],chosen[i+1]];}],['Quitar',false,()=>chosen.splice(i,1)]]){const b=e('button',label);b.type='button';b.disabled=busy||disabled;b.setAttribute('aria-label',label+' pista '+String(i+1));b.addEventListener('click',()=>{if(!active||busy)return;fn();dirty();render();});row.append(b);}order.append(row);}
  open.disabled=busy;search.disabled=available.disabled=busy||!revision;add.disabled=busy||!revision||chosen.length>=200||!available.value;done.disabled=busy||!revision||!validIds(chosen)||chosen.some(id=>!tracks.some(t=>t.id===id));reload.disabled=busy;
 }
 function dirty(){onRevision(null);message('Cambios sin guardar. Terminado guarda y confirma el orden de AutoDJ.');}
 async function request(method='GET',body){
  const gen=generation,ctl=new AbortController();pending=ctl;const timer=setTimeout(()=>ctl.abort(),5000);
  try{const {data,error}=await client.auth.getSession();const session=data?.session;if(error||!active||gen!==generation||session?.user?.id!==userId||session.user.is_anonymous||!session.access_token)throw Error('Sesión de DJ no disponible');const r=await fetcher(ENDPOINT,{method,signal:ctl.signal,body:body===undefined?undefined:JSON.stringify(body),headers:{Authorization:'Bearer '+session.access_token,...(body===undefined?{}:{'Content-Type':'application/json'})},credentials:'omit',redirect:'error',cache:'no-store',mode:'same-origin'});if(!active||gen!==generation)throw Error('Operación cancelada');if(r.status===401||r.status===403){onRevoked();throw Error('Acceso DJ revocado');}if(r.status===409)throw Error('Lista modificada por otra sesión. Recarga para obtener la revisión vigente.');if(!r.ok)throw Error('Programación AutoDJ no disponible o no autorizada.');return await r.json();}
  finally{clearTimeout(timer);if(pending===ctl)pending=null;}
 }
 async function refresh(showEditor=false){
  if(!active||busy)return;if(showEditor)editor.hidden=false;busy=true;revision=null;onRevision(null);render();const gen=++generation;message('Consultando lista aprobada…');
  try{const b=await request();if(!active||gen!==generation)return;if(b?.status!=='ok'||!validRevision(b.revision)||!validIds(b.sourceIds)||!Array.isArray(b.tracks)||b.tracks.length>200)throw Error('Respuesta de programación no válida.');
   const next=b.tracks.filter(t=>ID.test(t?.id||'')&&typeof t.title==='string'&&t.title.trim()).map(t=>({id:t.id,title:t.title.slice(0,120),artist:typeof t.artist==='string'?t.artist.slice(0,100):''}));if(next.length!==b.tracks.length||new Set(next.map(t=>t.id)).size!==next.length)throw Error('Catálogo no válido.');
   revision=b.revision;tracks=next;saved=[...b.sourceIds];chosen=[...saved];onRevision(b.draftReady===true&&saved.length&&saved.every(id=>tracks.some(t=>t.id===id))?revision:null);message(saved.length?(b.appliedRevision&&b.appliedRevision!==revision?'Borrador guardado. La otra lista sigue al aire hasta conmutación confirmada.':'Lista guardada recuperada. La emisión depende de confirmación del servidor.'):'SIN PROGRAMA · Selecciona canciones aprobadas.');
  }catch(err){if(active&&gen===generation){revision=null;onRevision(null);message(err?.message||'No se pudo consultar el programa.');}}
  finally{if(active&&gen===generation){busy=false;render();}}
 }
 async function save(){
  if(!active||busy||done.disabled||!revision)return;const expected=[...chosen],base=revision,gen=++generation;busy=true;onRevision(null);render();message('Guardando lista…');
  try{const b=await request('PUT',{revision:base,sourceIds:expected});if(!active||gen!==generation)return;if(b?.status!=='ok'||b.saved!==true||!validRevision(b.revision)||!validIds(b.sourceIds)||!eq(expected,b.sourceIds))throw Error('El servidor no confirmó el mismo orden de la lista.');
   revision=b.revision;saved=[...expected];chosen=[...expected];onRevision(b.draftReady===true&&saved.length?revision:null);editor.hidden=true;message(b.appliedRevision&&b.appliedRevision!==revision?'Borrador guardado. No se cambió la lista que está al aire.':'Lista guardada y orden confirmado. Aún no significa que esté al aire.');open.focus?.();
  }catch(err){if(active&&gen===generation){revision=null;onRevision(null);message((err?.message||'No se confirmó la lista.')+' Recarga para verificar antes de reintentar.');}}
  finally{if(active&&gen===generation){busy=false;render();}}
 }
 const openFn=()=>{if(!active||busy)return;if(!editor.hidden)return;editor.hidden=false;if(!revision)void refresh(true);else render();available.focus?.();},reloadFn=()=>void refresh(true),searchFn=()=>render(),addFn=()=>{if(active&&!busy&&chosen.length<200&&tracks.some(t=>t.id===available.value)&&!chosen.includes(available.value)){chosen.push(available.value);dirty();render();}},saveFn=()=>void save();
 open.addEventListener('click',openFn);reload.addEventListener('click',reloadFn);search.addEventListener('input',searchFn);available.addEventListener('change',searchFn);add.addEventListener('click',addFn);done.addEventListener('click',saveFn);editor.hidden=true;render();void refresh();
 return Object.freeze({destroy(){if(!active)return;active=false;++generation;pending?.abort();pending=null;onRevision(null);revision=null;tracks=[];chosen=[];saved=[];editor.hidden=true;order.replaceChildren();available.replaceChildren();search.value='';open.disabled=true;done.disabled=true;open.removeEventListener('click',openFn);reload.removeEventListener('click',reloadFn);search.removeEventListener('input',searchFn);available.removeEventListener('change',searchFn);add.removeEventListener('click',addFn);done.removeEventListener('click',saveFn);message('Programación cerrada.');}});
}
window.CBDjAutoDJ=Object.freeze({mount});
})();
