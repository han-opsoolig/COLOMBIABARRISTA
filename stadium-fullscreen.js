/* Diálogo de viewport: no solicita pantalla completa nativa ni sale del navegador. */
export function stadiumFullscreen({stage,tools,status,trigger,close}){
  const section=stage?.closest('.mont');
  if(!section)return {open:()=>false,close(){}};
  const focused=section.classList.contains('coleccion-visor');
  const focusTarget=focused?document.getElementById('coleccion-abrir-visor')||trigger:trigger;
  const dialog=document.createElement('dialog');
  if(typeof dialog.showModal!=='function')return {open:()=>false,close(){}};
  dialog.className='cb-stadium-dialog';
  dialog.setAttribute('aria-label','Visor 3D del estadio');
  const bar=document.createElement('header');
  bar.className='cb-stadium-dialog__bar';
  const label=document.createElement('strong');
  label.textContent='Visor 3D del estadio';
  const exit=document.createElement('button');
  exit.type='button';exit.className='cb-stadium-dialog__exit';
  exit.setAttribute('aria-label','Cerrar visor 3D');
  exit.textContent='×';
  bar.append(label,exit);
  dialog.append(bar);
  section.append(dialog);
  const nodes=[stage,tools,status];
  const markers=nodes.map(()=>document.createComment('visor 3D'));
  let saved=null;
  function leave(){
    if(!saved)return;
    const {x,y,top,left}=saved;
    saved=null;
    nodes.forEach((node,i)=>markers[i].replaceWith(node));
    if(dialog.open)dialog.close();
    document.body.style.top=top;document.body.style.left=left;
    document.body.classList.remove('cb-stadium-scroll-lock');
    window.scrollTo({left:x,top:y,behavior:'instant'});
    focusTarget.focus({preventScroll:true});
  }
  exit.addEventListener('click',close);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.addEventListener('close',()=>{if(saved&&!dialog.open)close();});
  return {
    open(){
      if(saved)return true;
      if(!focused&&!matchMedia('(pointer: coarse), (max-width: 767px)').matches)return false;
      const body=document.body;
      saved={x:window.scrollX,y:window.scrollY,top:body.style.top,left:body.style.left};
      nodes.forEach((node,i)=>{node.replaceWith(markers[i]);dialog.append(node);});
      body.style.top=-saved.y+'px';body.style.left=-saved.x+'px';
      body.classList.add('cb-stadium-scroll-lock');
      try{
        dialog.showModal();exit.focus({preventScroll:true});
        return true;
      }catch{leave();return false;}
    },
    close:leave
  };
}
