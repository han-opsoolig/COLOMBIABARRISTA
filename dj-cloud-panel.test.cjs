'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.attrs={};this.handlers={};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,v){this.handlers[k]=v;}
}
const source=fs.readFileSync('dj-cloud-panel.js','utf8');
const wait=()=>new Promise(setImmediate);
const root=new Element('div'),loaded=[],calls=[];
let userId='mock-dj',mode='ok',completeSlow,alreadyFetching;
const session=()=>({data:{session:{user:{id:userId},access_token:'mock-access-credential'}}});
const fetchFixture=async (url,opt)=>{
 calls.push({url,method:opt.method,credentialMode:opt.credentials,authorization:opt.headers.Authorization});
 assert.equal(opt.cache,'no-store');
 if(url==='/api/dj/cloud'){
   return Response.json(mode==='off'?{status:'unavailable'}:{status:'ok',tracks:[{id:'fixture01',title:'Muestra de prueba'}]});
 }
 if(mode==='slow'){alreadyFetching=true;return new Promise(resolve=>completeSlow=resolve);}
 return new Response('abc',{headers:{'content-type':'audio/mpeg','content-length':mode==='short'?'4':'3'}});
};
const window={};
vm.runInNewContext(source,{window,AbortController,fetch:fetchFixture,document:{createElement:tag=>new Element(tag)}});
const panel=window.CBDjCloud.mount(root,{client:{auth:{getSession:async()=>session()}},
 studio:{loadCloudBlob:(deck,track)=>loaded.push({deck,title:track.name,size:track.blob.size})},userId:'mock-dj'});
const findTag=(node,tag)=>node.tag===tag?node:node.children.map(x=>findTag(x,tag)).find(Boolean);
const buttons=()=>findTag(root,'ul')?.children[0]?.children.filter(e=>e.tag==='button')??[];
(async()=>{
 assert.equal(root.hidden,true); assert.equal(calls.length,0);
 panel.setAccess(true); await wait();
 assert.equal(root.hidden,false);
 assert.deepEqual(buttons().map(b=>b.textContent),['Cargar en A','Cargar en B']);
 assert.match(buttons()[1].attrs['aria-label'],/Muestra de prueba.*disco B/);
 await buttons()[0].handlers.click(); await buttons()[1].handlers.click();
 assert.deepEqual(loaded.map(e=>[e.deck,e.title,e.size]),[['A','Muestra de prueba',3],['B','Muestra de prueba',3]]);
 assert.ok(calls.every(c=>c.method==='GET'&&c.credentialMode==='omit'&&c.authorization==='Bearer mock-access-credential'));
 mode='short'; await buttons()[0].handlers.click();
 assert.equal(loaded.length,2);
 userId='different'; const before=calls.length;await buttons()[1].handlers.click();assert.equal(calls.length,before);assert.equal(loaded.length,2);
 userId='mock-dj'; mode='slow'; const loading=buttons()[0].handlers.click();await wait();assert.equal(alreadyFetching,true);
 panel.destroy();completeSlow(new Response('abc',{headers:{'content-type':'audio/mpeg','content-length':'3'}}));await loading;
 assert.equal(root.hidden,true);assert.equal(root.children.length,0);assert.equal(loaded.length,2);
 mode='off';panel.setAccess(true);await wait();assert.equal(buttons().length,0);
 console.log('PASS: explicit A/B load, session ownership, truncated file rejection, stale response discarded, closed fallback.');
})().catch(err=>{console.error(err);process.exitCode=1;});
