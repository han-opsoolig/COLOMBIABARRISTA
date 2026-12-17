/* Contadores agregados de Colombia Barrista. Sin SDK, identidad ni estado persistente. */
(() => {
 'use strict';
 const CANONICAL='https://colombiabarrista.com.co';
 const pages=new Map([['/','home'],['/juego-de-barrismo','game'],['/barrismo-social','culture']]);
 const page=pages.get(location.pathname);
 if(location.origin!==CANONICAL||!page)return;
 const optedOut=()=>navigator.globalPrivacyControl===true||
   [navigator.doNotTrack,navigator.msDoNotTrack,window.doNotTrack].some(v=>v==='1'||v==='yes');
 if(optedOut())return;
 function count(event){
  if(optedOut()||document.prerendering)return;
  try{
   void fetch('/_cb/count',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',
    cache:'no-store',keepalive:true,redirect:'error',referrerPolicy:'no-referrer',
    body:JSON.stringify({event,page})}).catch(()=>{});
  }catch{}
 }
 let settled=false;
 function pageView(){
  if(document.prerendering){document.addEventListener('prerenderingchange',()=>count('page_view'),{once:true});}
  else count('page_view');
 }
 function settleHomeVisit(guest){
  if(page!=='home'||settled)return;
  settled=true;
  if(guest===true)pageView();
 }
 function onLink(event){
  if(event.isTrusted!==true||event.defaultPrevented||(event.type==='auxclick'?event.button!==1:event.button!==0))return;
  const a=event.target?.closest?.('a[data-cb-count]'),kind=a?.dataset?.cbCount;
  if(kind!=='game_click'||page==='game'||a.origin!==CANONICAL||a.pathname!=='/juego-de-barrismo')return;
  count('game_click');
 }
 document.addEventListener('click',onLink);
 document.addEventListener('auxclick',onLink);
 if(page!=='home')pageView();
 window.CBCounts=Object.freeze({settleHomeVisit,radioStart(){if(page==='home')count('radio_start');}});
})();
