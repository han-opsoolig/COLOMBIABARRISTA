const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const file=process.env.CB_CALL_UI_FIXTURE||'cb-radio-call.js',source=fs.readFileSync(file,'utf8'),id='12345678-1234-4abc-9234-123456789abc',lease='22345678-1234-4abc-9234-123456789abc',uid='32345678-1234-4abc-9234-123456789abc';
// Expose closed state ONLY inside VM test harness, never added to shipped source.
const instrumented=source.replace('return Object.freeze({endFromBridge()', 'return Object.freeze({testSet(x){({call,pc,mic,remote,permit,attached,hold}=x)},testGet(){return {call,pc,mic,permit,attached,hold,closing}},applyState,maybeAttach,finish,endFromBridge()');
assert.notEqual(instrumented,source);
function fixture(role){
 const t={enabled:true,stopped:0,stop(){this.enabled=false;this.stopped++}},peer={iceConnectionState:'connected',connectionState:'connected',closed:0,close(){this.closed++}},stream={getTracks:()=>[t],getAudioTracks:()=>[t]},remote={};
 let detach=0,finish=0,release=0,restore=false,hold=0,attach=0,serverRevision=0,attachTarget=null,revoked=0;
 const el=()=>({disabled:false,checked:true,textContent:'',setAttribute(){},addEventListener(){},removeEventListener(){}}); const elements=new Map(),deferred={};
 const audio={...el(),paused:false,srcObject:remote,pause(){this.paused=true},play(){return deferred.play||Promise.resolve()},remove(){}};
 const doc={hidden:false,createElement:()=>audio,addEventListener(){},removeEventListener(){}};
 const win={CBRadioCallHold:{hold(){hold++;return {label:'held'}},release(x,{restore:r}){release++;restore=r}},addEventListener(){},removeEventListener(){}};
 const root={querySelector(k){if(!elements.has(k))elements.set(k,el());return elements.get(k)},append(){}};
 const ctx={window:win,document:doc,AbortController,Date,Set,Promise,fetch(){throw Error('unexpected')},setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){}};
 vm.runInNewContext(instrumented,ctx);
 const state=(status,revision)=>({enabled:true,call:{id,status,role,revision,expiresAt:Date.now()+600000}});
 const permit={finish(){finish++;this.revoked=true;return Promise.resolve()},updateExpiry(){},revoked:false};
 const studio={detachCallAudio(){detach++},attachCallAudio(x){attach++;attachTarget=x;return deferred.attach||Promise.resolve()}};
 let initial=true;
 const api=win.CBRadioCall.mount(root,{client:{auth:{getSession:async()=>({data:{session:{user:{id:uid,is_anonymous:false},access_token:'fixture'}}})}},userId:uid,role,studio,getLiveLease:()=>lease,prepareCallPermit:()=>permit,onRevoked(){revoked++},fetcher:async(path,o)=>{if(initial){initial=false;return {ok:true,status:200,json:async()=>({enabled:true,call:null})};}if(o.method==='GET')return {ok:true,status:200,json:async()=>state('accepted',serverRevision||3)};return {ok:true,status:200,json:async()=>({enabled:true,call:null})}}});
 const set=async({status='connected',revision=3,attached=true}={})=>{await new Promise(r=>setImmediate(r));api.testSet({call:{...state(status,revision).call,expiresAt:new Date(Date.now()+600000).toISOString()},pc:peer,mic:stream,remote,permit:role==='dj'?permit:null,attached,hold:role==='listener'&&attached?{label:'held'}:null});};
 return {api,set,state,peer,t,audio,deferred,permit,stats:()=>({detach,finish,release,restore,hold,attach,attachTarget,revoked}),rev:n=>serverRevision=n};
}
test('D7 downgrade revision newer: DJ detaches master, stops mic and permit; peer closes',async()=>{const f=fixture('dj');await f.set();f.rev(4);await f.api.applyState(f.state('accepted',4));assert.equal(f.t.enabled,false);assert.equal(f.t.stopped,1);assert.equal(f.peer.closed,1);assert.equal(f.stats().detach,1);assert.equal(f.stats().finish,1);assert.equal(f.api.testGet().permit,null);assert.equal(f.api.testGet().pc,null);});
test('D7 downgrade restores ONLY caller public player, not DJ or audience',async()=>{const f=fixture('listener');await f.set();f.rev(4);await f.api.applyState(f.state('accepted',4));assert.equal(f.t.enabled,false);assert.equal(f.audio.paused,true);assert.equal(f.audio.srcObject,null);assert.equal(f.stats().release,1);assert.equal(f.stats().restore,true);assert.equal(f.stats().detach,0)});
test('stale accepted ignored after confirmed connected',async()=>{const f=fixture('dj');await f.set();await f.api.applyState(f.state('accepted',2));assert.equal(f.api.testGet().call.status,'connected');assert.equal(f.peer.closed,0);assert.equal(f.stats().detach,0)});
test('stale ended ignored when revision lower than active',async()=>{const f=fixture('dj');await f.set();await f.api.applyState(f.state('ended',2));assert.equal(f.api.testGet().call?.status,'connected');assert.equal(f.peer.closed,0)});
test('same revision conflicting state fails closed',async()=>{const f=fixture('listener');await f.set();await f.api.applyState(f.state('accepted',3));assert.equal(f.api.testGet().pc,null);assert.equal(f.t.enabled,false);assert.equal(f.stats().release,1)});
test('in-flight attachment late callback cannot reactivate mic after downgrade',async()=>{const f=fixture('dj');await f.set({attached:false});let un;f.deferred.attach=new Promise(r=>un=r);const pending=f.api.maybeAttach();assert.equal(f.stats().attach,1);f.rev(4);await f.api.applyState(f.state('accepted',4));un();await pending;assert.equal(f.t.enabled,false);assert.equal(f.peer.closed,1);assert.ok(f.stats().detach>=1);assert.equal(f.stats().finish,1);assert.equal(f.api.testGet().attached,false)});
test('late old callback cannot detach newer attachment or enable new mic',async()=>{
 const f=fixture('dj');await f.set({attached:false});let oldRelease;f.deferred.attach=new Promise(r=>oldRelease=r);const old=f.api.maybeAttach();
 f.rev(4);await f.api.applyState(f.state('accepted',4));const detachAfterEnd=f.stats().detach;
 const newTrack={enabled:false,stop(){this.enabled=false}},newStream={getTracks:()=>[newTrack],getAudioTracks:()=>[newTrack]},newPeer={iceConnectionState:'connected',connectionState:'connected',close(){}};
 f.api.testSet({call:{...f.state('connected',5).call,id:'42345678-1234-4abc-9234-123456789abc',expiresAt:new Date(Date.now()+600000).toISOString()},pc:newPeer,mic:newStream,remote:{},permit:null,attached:false,hold:null});
 let newRelease;f.deferred.attach=new Promise(r=>newRelease=r);const next=f.api.maybeAttach();assert.equal(f.stats().attach,2);
 oldRelease();await old;assert.equal(f.stats().detach,detachAfterEnd);assert.equal(newTrack.enabled,false);assert.equal(f.api.testGet().attached,false);
 newRelease();await next;assert.equal(newTrack.enabled,true);assert.equal(f.api.testGet().attached,true);
});
