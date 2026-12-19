const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const catalog=require('./stadium-catalog.js');
const source=fs.readFileSync('stadium-catalog.js','utf8');
const generic=fs.readFileSync('tarjetas/estadio.js','utf8').replace(/^import .*?;\n/,'');
assert.deepEqual(catalog.list().map(c=>c.id),['montanini','el-campin','pascual-guerrero','atanasio-girardot','palmaseca']);
assert.equal(catalog.pagePath('montanini'),'/tarjetas/montanini');
for(const card of catalog.list().slice(1)){
  assert.equal(card.status,'preparation');
  assert.equal(catalog.pagePath(card.id),null);
  for(const type of ['preview','glb','usdz'])assert.equal(catalog.mediaPath(card.id,type),null);
}
assert.equal(catalog.get('constructor'),null);
assert.equal(catalog.pagePath('https://example.test'),null);
for(const type of ['preview','glb','usdz'])assert(fs.existsSync('.'+catalog.mediaPath('montanini',type)));
const prefix='/estadios-media/el-campin/r1/';
const good={id:'el-campin',name:'El Campín',city:'Bogotá, D. C.',status:'published',version:'r1',viewer:'flat-v1',
  media:{preview:prefix+'preview.webp',glb:prefix+'model.glb',usdz:prefix+'model.usdz'}};
const simulated=record=>{
  const sandbox={window:{}};
  vm.runInNewContext(source.replace(/\{id:'el-campin'[^\n]+?\},/,JSON.stringify(record)+','),sandbox);
  return sandbox.window.CBStadiumCatalog;
};
assert.equal(simulated(good).pagePath('el-campin'),'/tarjetas/estadio?ficha=el-campin');
assert.equal(simulated({...good,viewer:'textured-v1'}).pagePath('el-campin'),'/tarjetas/estadio?ficha=el-campin');
assert.equal(simulated({...good,viewer:'custom-cdn'}).pagePath('el-campin'),null);
assert.equal(simulated({...good,media:{...good.media,glb:'https://example.test/asset.glb'}}).pagePath('el-campin'),null);
assert.equal(simulated({...good,media:{...good.media,glb:prefix+'../model.glb'}}).pagePath('el-campin'),null);
assert.equal(simulated({...good,media:{...good.media,glb:prefix.replace('/r1/','/r2/')+'model.glb'}}).pagePath('el-campin'),null);
assert.equal(simulated({...good,version:undefined}).pagePath('el-campin'),null);
assert.equal(simulated({...good,media:{...good.media,usdz:undefined}}).pagePath('el-campin'),null);
for(const id of ['el-campin','no-existe','montanini']){
  const nodes=Object.fromEntries(['venue-title','venue-summary','venue-legacy','venue-view'].map(x=>[x,{hidden:true}]));
  vm.runInNewContext(generic,{URL,location:{href:'https://example.test/tarjetas/estadio?ficha='+id},window:{CBStadiumCatalog:catalog},document:{getElementById:x=>nodes[x]}});
  assert(nodes['venue-view'].hidden);
  assert.equal(nodes['venue-legacy'].hidden,id!=='montanini');
}
console.log('PASS cinco estados, mock publicable, rutas/versiones locales y entrada genérica sin fake activos');
