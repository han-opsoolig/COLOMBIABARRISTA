/* Tarjetas compartibles: el teléfono solo se usa al abrir WhatsApp. */
(() => {
  'use strict';
  const site='https://colombiabarrista.com.co';
  const catalog=Object.freeze({
    montanini:Object.freeze({path:'/tarjetas/montanini',name:'Américo Montanini',image:'/montanini-r01-560.webp',city:'Bucaramanga, Santander'})
  });
  const byId=id=>document.getElementById(id);
  const account=byId('account-listener'), panel=byId('cards-profile');
  if(!account||!panel)return;
  const team=byId('cards-team'), phone=byId('cards-phone'), feedback=byId('cards-feedback');
  const image=byId('cards-stadium-image');
  const link=byId('cards-preview'), copyFallback=byId('cards-copy-fallback'), copyUrl=byId('cards-copy-url');
  const purpose=()=>panel.querySelector('input[name="cards-purpose"]:checked')?.value;
  const selected=()=>Object.hasOwn(catalog,team.value)?catalog[team.value]:null;
  const allowed=()=>!account.hidden&&!panel.hidden;
  const status=text=>{feedback.textContent=text;};
  const validNumber=raw=>{
    const input=raw.trim();
    if(!/^\+?[0-9() .-]+$/.test(input))return null;
    const compact=input.replace(/[() .-]/g,'');
    if(/^(?:3\d{9}|60\d{8})$/.test(compact))return '57'+compact;
    if(!/^\+[1-9]\d{7,14}$/.test(compact))return null;
    if(compact.startsWith('+57')&&!/^\+57(?:3\d{9}|60\d{8})$/.test(compact))return null;
    return compact.slice(1);
  };
  let revision=0;
  function clearFeedback(){
    status('');phone.removeAttribute('aria-invalid');copyFallback.hidden=true;copyUrl.value='';
  }
  function updateImage(){
    const card=selected();
    if(!allowed()||!panel.open||!card?.image){image.hidden=true;image.removeAttribute('src');return;}
    image.alt='Vista previa del modelo 3D del estadio '+card.name;
    image.hidden=false;
    if(image.getAttribute('src')!==card.image)image.setAttribute('src',card.image);
  }
  function showSelection(){
    const card=selected();
    if(!card)return;
    byId('cards-stadium-name').textContent=card.name;
    byId('cards-stadium-city').textContent=card.city;
    link.setAttribute('href',card.path);
    updateImage();
    clearFeedback();
    revision++;
  }
  function reset(){
    revision++;
    panel.open=false;phone.value='';team.selectedIndex=0;
    panel.querySelector('input[name="cards-purpose"][value="viaje"]').checked=true;
    showSelection();
  }
  function sync(){
    reset();
    panel.hidden=account.hidden;
  }
  new MutationObserver(sync).observe(account,{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('pagehide',reset);
  panel.addEventListener('toggle',updateImage);
  image.addEventListener('error',()=>{image.hidden=true;});
  team.addEventListener('change',showSelection);
  phone.addEventListener('input',()=>{phone.removeAttribute('aria-invalid');status('');});
  panel.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&event.target===phone){event.preventDefault();byId('cards-whatsapp').click();}
  });
  byId('cards-whatsapp').addEventListener('click',()=>{
    if(!allowed())return;
    const card=selected(), intent=purpose();
    if(!card||!['viaje','pagina'].includes(intent))return;
    const digits=validNumber(phone.value);
    if(!digits){
      phone.setAttribute('aria-invalid','true');phone.focus();
      status('Revisa el número: usa 10 dígitos de Colombia o + con el código de país.');
      return;
    }
    clearFeedback();
    const url=new URL(card.path,site);
    const intro=intent==='viaje'
      ? 'Te comparto la tarjeta del estadio '+card.name+' para preparar nuestro viaje:'
      : 'Te invito a conocer Colombia Barrista con la tarjeta del estadio '+card.name+':';
    const wa=new URL('https://wa.me/'+digits);
    wa.searchParams.set('text',intro+' '+url.href);
    phone.value='';
    window.open(wa.href,'_blank','noopener,noreferrer');
    status('Si se abrió WhatsApp, revisa el mensaje y pulsa Enviar. Si no, copia el enlace y compártelo desde tu chat.');
  });
  byId('cards-copy').addEventListener('click',async()=>{
    if(!allowed())return;
    const card=selected();if(!card)return;
    const ticket=++revision, url=new URL(card.path,site).href;
    clearFeedback();
    try{
      await navigator.clipboard.writeText(url);
      if(ticket===revision&&allowed())status('Enlace copiado.');
    }catch{
      if(ticket!==revision||!allowed())return;
      copyUrl.value=url;copyFallback.hidden=false;copyUrl.focus();copyUrl.select();
      status('Seleccionamos el enlace para que lo copies manualmente.');
    }
  });
  sync();
})();
