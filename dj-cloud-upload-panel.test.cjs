'use strict';
const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=fs.readFileSync('dj-cloud-panel.js','utf8');
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.attrs={};this.handlers={};this.disabled=false;this.value='';}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(k,v){this.attrs[k]=v;}
 addEventListener(k,v){this.handlers[k]=v;}
}
const window={},root=new Element('div'),calls=[],loaded=[];
let userId='mock-dj',pendingRows=[],off=false,stallReserve=false,resumeReserve=null, onReserveStarted=null;
const uuid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const session=()=>({data:{session:{user:{id:userId},access_token:'mock-access-credential'}}});
const fetchFixture=async(url,opt)=>{
 calls.push({url,method:opt.method,credentials:opt.credentials,auth:opt.headers.Authorization,body:opt.body});
 if(url==='/api/dj/cloud'&&opt.method==='GET')return Response.json({status:'ok',tracks:[]});
 if(url.endsWith('/uploads')&&opt.method==='GET')return Response.json(off?{status:'unavailable'}:{status:'ok',uploads:pendingRows},{status:off?503:200});
 if(url.endsWith('/uploads')&&opt.method==='POST'){
   if(stallReserve)await new Promise(resolve=>{resumeReserve=resolve;onReserveStarted?.();});
   const m=JSON.parse(opt.body);pendingRows=[{id:uuid,title:m.title,sha256:m.sha256,status:'reserved'}];
   return Response.json({status:'reserved',upload:pendingRows[0]},{status:201});
 }
 if(url.endsWith('/'+uuid)&&opt.method==='PUT'){pendingRows[0].status='pending_review';return Response.json({status:'pending_review'},{status:201});}
 throw Error('unexpected route');
};
vm.runInNewContext(source,{window,AbortController,crypto,fetch:fetchFixture,document:{createElement:tag=>new Element(tag)}});
const panel=window.CBDjCloud.mount(root,{client:{auth:{getSession:async()=>session()}},studio:{loadCloudBlob:(...x)=>loaded.push(x)},userId:'mock-dj',uploadEnabled:true});
const wait=()=>new Promise(setImmediate);
const locate=()=>{const section=root.children.find(e=>e.tag==='section');const form=section.children.find(e=>e.tag==='form');const fields=form.children.filter(e=>e.tag==='label').map(l=>l.children[0]);const submit=form.children.find(e=>e.tag==='button');return {section,form,fields,submit};};
function populate(v){v.fields[0].files=[new File([new Uint8Array([82,73,70,70,0,0,0,0,87,65,86,69])],'fixture.wav',{type:'audio/wav'})];['Título','Autor','Original','QA privado'].forEach((s,i)=>v.fields[i+1].value=s);}
(async()=>{
 let n=0;const check=(v,msg)=>{assert.ok(v,msg);n++;console.log('PASS',msg)};
 check(root.hidden===true&&calls.length===0,'hidden before authorized mount');
 panel.setAccess(true);await wait();let v=locate();check(v.form.children.filter(e=>e.tag==='label').length===5,'five labeled inputs');
 check(v.submit.disabled===false,'upload enabled only after backend GET');
 populate(v);await v.form.handlers.submit({preventDefault(){}});
 check(calls.filter(c=>c.method==='POST').length===1&&calls.filter(c=>c.method==='PUT').length===1,'same profile reserves and uploads');
 check(loaded.length===0&&pendingRows[0].status==='pending_review','no auto-load or playback on upload');
 check(calls.every(c=>c.credentials==='omit'&&c.auth==='Bearer mock-access-credential'&&c.url.startsWith('/api/dj/cloud')),'same-origin token only; no second login');
 const beforeCount=calls.length;stallReserve=true;
 const ready=new Promise(resolve=>{onReserveStarted=resolve});const delayed=v.form.handlers.submit({preventDefault(){}});let guard;await Promise.race([ready,new Promise((_,reject)=>{guard=setTimeout(()=>reject(Error('reserve not started')),3000)})]).finally(()=>clearTimeout(guard));check(typeof resumeReserve==='function','reserve started');
 panel.destroy();resumeReserve();await delayed;check(calls.slice(beforeCount).every(c=>c.method!=='PUT')&&root.hidden&&root.children.length===0,'logout after reservation cancels upload and clears UI');
 stallReserve=false;off=true;panel.setAccess(true);await wait();v=locate();check(v.submit.disabled,'backend unavailable fails closed');
 console.log('TOTAL',n,'PASS frontend fixture, no DOM real browser/prod');
})().catch(e=>{console.error(e);process.exitCode=1;});
