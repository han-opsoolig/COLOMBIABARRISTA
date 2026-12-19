/* Inventario editorial: no contiene datos de usuarios ni realiza solicitudes de red. */
'use strict';
(() => {
  const records = [
    {id:'montanini', team:'Atlético Bucaramanga', name:'Américo Montanini', city:'Bucaramanga, Santander', status:'published',
      page:'/tarjetas/montanini', media:{preview:'/montanini-r01-560.webp', glb:'/tarjetas/montanini-mesa.glb', usdz:'/tarjetas/montanini-mesa.usdz'}},
    {id:'el-campin', name:'El Campín', city:'Bogotá, D. C.', status:'preparation'},
    {id:'pascual-guerrero', name:'Pascual Guerrero', city:'Cali, Valle del Cauca', status:'preparation'},
    {id:'atanasio-girardot', name:'Atanasio Girardot', city:'Medellín, Antioquia', status:'preparation'},
    {id:'palmaseca', name:'Palmaseca', city:'Palmira, Valle del Cauca', status:'preparation'}
  ].map(card=>Object.freeze({...card,media:Object.freeze({...card.media})}));
  const byId=new Map(records.map(card=>[card.id,card]));
  const storagePath=/^\/estadios-media\/([a-z0-9-]+)\/([a-z0-9-]+)\/[a-z0-9][a-z0-9_-]*\.(?:webp|png|jpg|glb|usdz)$/;
  const legacy=Object.freeze({preview:'/montanini-r01-560.webp',glb:'/tarjetas/montanini-mesa.glb',usdz:'/tarjetas/montanini-mesa.usdz'});
  const basenames=Object.freeze({preview:'preview.webp',glb:'model.glb',usdz:'model.usdz'});
  const extension=Object.freeze({preview:/\.(webp|png|jpg)$/,glb:/\.glb$/,usdz:/\.usdz$/});
  const get=id=>byId.get(id)??null;
  function mediaPath(id,kind){
    const card=get(id);
    if(card?.status!=='published'||!Object.hasOwn(extension,kind))return null;
    const path=card.media[kind];
    if(typeof path!=='string'||!extension[kind].test(path))return null;
    if(id==='montanini')return path===legacy[kind]?path:null;
    const match=storagePath.exec(path);
    return match&&match[1]===id&&match[2]===card.version&&path.endsWith('/'+basenames[kind])?path:null;
  }
  function pagePath(id){
    const card=get(id);
    if(card?.status!=='published'||!mediaPath(id,'preview')||!mediaPath(id,'glb')||!mediaPath(id,'usdz'))return null;
    if(id==='montanini')return card.page==='/tarjetas/montanini'?card.page:null;
    return ['flat-v1','textured-v1'].includes(card.viewer)?'/tarjetas/estadio?ficha='+encodeURIComponent(id):null;
  }
  const api=Object.freeze({list:()=>records.slice(),get,mediaPath,pagePath});
  if(typeof module==='object'&&module?.exports)module.exports=api;
  else window.CBStadiumCatalog=api;
})();
