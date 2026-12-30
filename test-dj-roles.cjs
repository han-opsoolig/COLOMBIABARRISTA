'use strict';
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const script=fs.readFileSync(require('node:path').join(__dirname,'script.js'),'utf8');
const from=script.indexOf('function el(id)'),to=script.indexOf('async function confirmRole');
const code=script.slice(from,to)+'\nthis.app={showAccountRole,selectStaffPanel,mountRehearsal,clearRole,syncDjLibrary,toggleRehearsal};';
function boot(hash,role,{enabled=false,mode="ok"}={}) {
 const elements=new Map();
 class E {
   constructor(){this.hidden=true;this.open=false;this.content={cloneNode:()=>({isTemplate:true})};this.childNodes=[];this.events={};this.dataset={};}
   replaceChildren(...child){this.childNodes=child;}
   append(...child){this.childNodes.push(...child);}
   querySelector(){return {focus(){},addEventListener(){}};}
   scrollIntoView(){}
   addEventListener(key,fn){this.events[key]=fn;}
   setAttribute(){}
 }
 const get=id=>{if(!elements.has(id))elements.set(id,new E());return elements.get(id);};
 get("dj-cloud-library").dataset.enabled=enabled?"1":"0";
 let mounts=0,clears=0,optionalMounts=0;
 const access=[];const loc={hash}, ctx={authClient:{},currentAccount:'acct',currentAccountUser:{},currentRole:null,rehearsal:null,djCloud:null,djLive:null,djAutoDJ:null,weeklyTravel:null,weeklyTravelAdmin:null,location:loc,history:{replaceState(_,__,target){loc.hash=target;}},document:{getElementById:get,querySelectorAll:()=>[],createElement:()=>new E()},window:{CBDjCloud:mode==="missing"?undefined:{mount(root,opts){++optionalMounts;assert.equal(opts.userId,'acct');if(mode==="throws")throw Error("Optional module unavailable");return {setAccess:v=>access.push(v),destroy:()=>access.push('destroy')}}},CBStudioDJ:{mount(root,opts){assert.equal(opts.userId,'acct');assert.equal(root.childNodes[0].isTemplate,true);++mounts;return {destroy(){++clears}}}},dispatchEvent(){}},Event:class {}};
 vm.runInNewContext(code,ctx);
 ctx.app.showAccountRole(role,true);
 return {app:ctx.app,ctx,get,access,mounts:()=>mounts,clears:()=>clears,optionalMounts:()=>optionalMounts};
}
const html=fs.readFileSync(require('node:path').join(__dirname,'index.html'),'utf8');
assert.match(html,/id="dj-cloud-library"[^>]*data-enabled="0"[^>]*hidden/);
assert.match(html,/<details id="dj-rehearsal" open>/);
assert.match(html,/id="dj-en-vivo"[^>]*data-live-enabled="0"/);
assert.match(html,/id="dj-programar"[^>]*data-autodj-enabled="0"/);
const cabin=html.split('id="cabina-dj"')[1].split('id="member-chat"')[0],template=html.split('id="dj-template"')[1];
assert.doesNotMatch(cabin,/iframe|station\/1\/(?:playlists|files)|azuracast\/dj|dj-web-open/i);
for(const id of ['dj-rehearsal-mount','dj-cloud-mount','dj-live-start','dj-live-stop','dj-activate-auto'])assert.equal(cabin.split('id="'+id+'"').length,2);
for(const id of ['deckA','deckB','dj-mode-toggle','dj-autodj-done','dj-live-ball','dj-add-cloud'])assert.equal(template.split('id="'+id+'"').length,2);
assert.doesNotMatch(script,/createElement\('iframe'\)|dj-web-open/);
function abrirEnsayo(a){a.get('dj-rehearsal').open=true;a.app.toggleRehearsal();}
let a=boot('#auth-section','listener',{enabled:true});assert.equal(a.mounts(),0);
a.get('dj-rehearsal').open=true;a.app.mountRehearsal();assert.equal(a.mounts(),0);
a=boot('#cabina-dj','admin');assert.equal(a.mounts(),0);assert.equal(a.get('panel-admin').hidden,false);
a=boot('#auth-section','dj');assert.equal(a.mounts(),1);assert.equal(a.get('cabina-dj').hidden,false);
assert.equal(a.get('dj-cloud-library').hidden,true);assert.equal(a.optionalMounts(),0);assert.deepEqual(a.access,[]);
abrirEnsayo(a);assert.equal(a.mounts(),1);
for(const mode of ['missing','throws']){
 a=boot('#auth-section','dj',{enabled:true,mode});assert.equal(a.mounts(),1);abrirEnsayo(a);assert.equal(a.mounts(),1);assert.equal(a.clears(),0);
 assert.equal(a.get('dj-rehearsal-mount').childNodes[0].isTemplate,true);
 assert.equal(a.get('dj-cloud-library').hidden,true);
}
a=boot('#auth-section','dj',{enabled:true});assert.deepEqual(a.access,[true]);abrirEnsayo(a);assert.deepEqual(a.access,[true,true]);
a.get('dj-cloud-library').open=true;a.app.syncDjLibrary();assert.deepEqual(a.access,[true,true,true]);assert.equal(a.mounts(),1);
a.get('dj-rehearsal').open=false;a.app.toggleRehearsal();assert.equal(a.clears(),1);assert.equal(a.access.at(-1),'destroy');
a.get('dj-rehearsal').open=true;a.app.toggleRehearsal();assert.equal(a.mounts(),2);assert.equal(a.access.at(-1),true);
a.app.clearRole();assert.equal(a.access.at(-1),'destroy');assert.equal(a.clears(),2);
a=boot('#auth-section','admin-dj');assert.equal(a.mounts(),0);a.app.selectStaffPanel(true);assert.equal(a.mounts(),1);abrirEnsayo(a);assert.equal(a.mounts(),1);assert.equal(a.get('panel-admin').hidden,true);a.app.selectStaffPanel(false);assert.equal(a.clears(),1);assert.equal(a.get('dj-rehearsal').open,false);a.app.selectStaffPanel(true);assert.equal(a.mounts(),2);abrirEnsayo(a);assert.equal(a.mounts(),2);
a=boot('#cabina-dj','admin-dj');assert.equal(a.mounts(),1);assert.equal(a.get('cabina-dj').hidden,false);assert.equal(a.ctx.location.hash,'#cabina-dj');
console.log('PASS: one authorized mixer, no alternate login/iframe, no mixer for listener/admin-only, flags OFF, cloud gate, independent editor, cleanup on collapse/revocation, admin+DJ switches, deep links.');
