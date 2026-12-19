const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const node=()=>({on:{},atts:{},value:'',textContent:'',setAttribute(k,v){this.atts[k]=v;},removeAttribute(k){delete this.atts[k];},getAttribute(k){return this.atts[k]??null;},addEventListener(k,v){this.on[k]=v;},replaceChildren(...list){this.children=list;},focus(){this.focused=true;},select(){this.selected=true;}});
const ids=Object.fromEntries(['account-listener','cards-profile','cards-team','cards-stadium-name','cards-stadium-city','cards-stadium-image','cards-phone','cards-feedback','cards-preview','cards-copy-fallback','cards-copy-url','cards-whatsapp','cards-copy','cards-share-controls','cards-availability'].map(s=>[s,node()]));
const id=s=>ids[s], panel=id('cards-profile'), account=id('account-listener'), phone=id('cards-phone'), image=id('cards-stadium-image');
let observe, copied, clip, opens=[];
const viaje={value:'viaje',checked:true}, pagina={value:'pagina',checked:false};
panel.querySelector=q=>q.includes(':checked')?(viaje.checked?viaje:pagina):viaje;
account.hidden=true;id('cards-team').value='montanini';
const win=node();
win.open=(...a)=>opens.push(a);
win.CBStadiumCatalog=require('./stadium-catalog.js');
const html=fs.readFileSync('index.html','utf8');
assert.match(html,/<section id="account-listener"[^>]+hidden[\s\S]*?<details id="cards-profile"[^>]+hidden[\s\S]*?<\/details>\s*<\/section>/);
assert.ok(html.indexOf('./cards-profile.js')<html.indexOf('./script.js'));
vm.runInNewContext(fs.readFileSync('cards-profile.js','utf8'),{
  document:{getElementById:id,createElement:node},window:win,URL,navigator:{clipboard:{writeText(x){copied=x;return clip??Promise.resolve();}}},
  MutationObserver:class{constructor(cb){observe=cb;} observe(n,c){assert.equal(n,account);assert.equal(c.attributeFilter[0],'hidden');}}
});
const send=()=>id('cards-whatsapp').on.click(), copy=()=>id('cards-copy').on.click();
(async()=>{
  assert(panel.hidden);assert.equal(image.getAttribute('src'),null);
  phone.value='3001234567';send();assert.equal(opens.length,0);
  account.hidden=false;observe();assert.equal(phone.value,'');assert(!panel.hidden);
  panel.open=true;panel.on.toggle();assert.equal(image.getAttribute('src'),'/montanini-r01-560.webp');
  phone.value='300123';send();assert.equal(phone.getAttribute('aria-invalid'),'true');assert.equal(opens.length,0);
  phone.value='300 123 4567';send();assert.equal(phone.value,'');
  assert.equal(opens[0][1],'_blank');assert.match(opens[0][2],/noopener,noreferrer/);
  let url=new URL(opens[0][0]);assert.equal(url.origin,'https://wa.me');assert.equal(url.pathname,'/573001234567');
  assert.match(url.searchParams.get('text'),/preparar nuestro viaje.*https:\/\/colombiabarrista\.com\.co\/tarjetas\/montanini/);
  viaje.checked=false;pagina.checked=true;phone.value='+1 (202) 555-0123';send();
  url=new URL(opens[1][0]);assert.equal(url.pathname,'/12025550123');assert.match(url.searchParams.get('text'),/conocer Colombia Barrista/);
  phone.value='+57 1234567890';send();assert.equal(opens.length,2);
  await copy();assert.equal(copied,'https://colombiabarrista.com.co/tarjetas/montanini');
  clip=Promise.reject(Error('sin clipboard'));await copy();
  assert(!id('cards-copy-fallback').hidden);assert.equal(id('cards-copy-url').value,copied);
  for(const slug of ['el-campin','pascual-guerrero','atanasio-girardot','palmaseca','no-id']){
    phone.value='3001234567';id('cards-team').value=slug;id('cards-team').on.change();
    assert.equal(phone.value,'');assert(id('cards-share-controls').hidden&&id('cards-share-controls').inert);
    assert(id('cards-preview').hidden);assert.equal(id('cards-preview').getAttribute('href'),null);
    assert.equal(image.getAttribute('src'),null);assert.match(id('cards-availability').textContent,/En preparación/);
    await copy();send();assert.equal(opens.length,2);
  }
  id('cards-team').value='montanini';id('cards-team').on.change();
  assert(!id('cards-share-controls').hidden);assert.equal(id('cards-preview').getAttribute('href'),'/tarjetas/montanini');
  let resolve;clip=new Promise(r=>{resolve=r;});const pending=copy();phone.value='3001234567';
  account.hidden=true;observe();resolve();await pending;send();
  assert(panel.hidden);assert(!panel.open);assert.equal(phone.value,'');assert.equal(id('cards-feedback').textContent,'');
  assert(id('cards-copy-fallback').hidden);assert.equal(image.getAttribute('src'),null);assert.equal(opens.length,2);
  console.log('PASS visitante/oyente/logout, dos propósitos, E.164, no envío, copia y limpieza');
})().catch(e=>{console.error(e);process.exitCode=1;});
