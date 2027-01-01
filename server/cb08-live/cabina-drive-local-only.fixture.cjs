const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.attrs={};this.handlers={};this.disabled=false;this.value='';}
 append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}addEventListener(k,v){this.handlers[k]=v;}
}
const id=c=>'drv_'+c.repeat(43);
let driveStatus='available',tracks=[
 {id:id('a'),title:'Pista ensayo aprobada',reviewStatus:'approved_local_playback',localOnly:true},
 {id:id('b'),title:'Pista pendiente',reviewStatus:'pending_review',localOnly:true},
 {id:id('c'),title:'Malformada apta emisión',reviewStatus:'approved_local_playback',localOnly:false},
 {id:'legacy_aprobada',title:'R2 aprobada',reviewStatus:'approved_local_playback',localOnly:false},
 {id:'legacy_pendiente',title:'R2 pendiente',reviewStatus:'pending_review',localOnly:true},
 {id:id('a'),title:'Duplicado',reviewStatus:'approved_local_playback',localOnly:true}
];
let calls=[],selected=[],loader,loaded=[],sampleCalls=0;
const win={},root=new Element('div');
vm.runInNewContext(fs.readFileSync(process.argv[2],'utf8'),{
 window:win,location:{origin:'https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev'},
 AbortController,crypto,Blob,document:{createElement:t=>new Element(t)},
 fetch:async(url,opt)=>{
  calls.push({url,method:opt.method,auth:opt.headers.Authorization,cache:opt.cache,mode:opt.mode});
  if(url==='/api/dj/cloud')return Response.json({status:'ok',driveStatus,tracks});
  return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'audio/mpeg','content-length':'3'}});
 }
});
const panel=win.CBDjCloud.mount(root,{client:{auth:{getSession:async()=>({data:{session:{user:{id:'mock-dj'},access_token:'fixture'}}})}},studio:{
 setCloudCatalog:(t,l)=>{selected=t;loader=l;},loadCloudBlob:(...v)=>loaded.push(v),loadCloudSample:()=>sampleCalls++},userId:'mock-dj'});
const wait=()=>new Promise(setImmediate);
(async()=>{
 panel.setAccess(true);await wait();
 assert.deepEqual(Array.from(selected,t=>t.id),[id('a'),id('b'),'legacy_aprobada','legacy_pendiente']);
 console.log('PASS visible approved-local/pending Drive; malformed and duplicate rejected; R2 unchanged');
 await loader('A',id('a'));await loader('B',id('b'));
 assert.deepEqual(loaded.map(([deck,track])=>[deck,track.catalogId]),[['A',null],['B',null]]);
 assert.ok(loaded.every(([_,t])=>t.name.includes('SOLO ENSAYO')));
 console.log('PASS A/B keep local-only marker null, no live grant');
 let prior=calls.length;
 await assert.rejects(loader('sample-a',id('a')));await assert.rejects(loader('greeting',id('b')));
 assert.equal(sampleCalls,0);assert.equal(calls.length,prior);
 console.log('PASS Drive remains excluded from pad/greeting before audio fetch');
 await loader('A','legacy_aprobada');assert.equal(loaded.at(-1)[1].catalogId,'legacy_aprobada');
 assert.ok(calls.every(c=>c.auth==='Bearer fixture'&&c.mode==='same-origin'&&c.cache==='no-store'));
 console.log('PASS R2 approved behavior and same-origin auth unchanged');
 panel.setAccess(false);driveStatus='unavailable';tracks=[tracks[3]];panel.setAccess(true);await wait();
 assert.equal(selected[0].id,'legacy_aprobada');
 assert.ok(root.children.some(n=>n.textContent.includes('Drive privado no disponible')));
 console.log('PASS Drive unavailable warning retains authorized R2');
})().catch(e=>{console.error(e);process.exitCode=1;});
