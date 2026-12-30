'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require('node:path').join(__dirname,'script.js'),'utf8');
const pick=(start,end)=>script.slice(script.indexOf(start),script.indexOf(end));
const source=[pick('const CB_DJ_TEST_PREVIEW','let authClient = null;'),pick('async function submitAuth','function handleRegister'),pick('async function initializeAuth','document.addEventListener(\'click\',event=>{\n    if(currentAccount)return;')].join('\n')+'\nthis.qa={initializeAuth,submitAuth,isDjFixtureEmail};';
const stage='https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev',prod='https://colombiabarrista.com.co';
function fixture(origin,email='cb08-lab-dj@example.invalid'){
 const location=new URL(origin), seen=[],messages=[],nodes={btnTabRegister:{},loginEmail:{value:email},loginPassword:{value:'fictional-test-only'},formLogin:{querySelector:()=>recovery,contains:b=>b===login}},login={disabled:true},register={disabled:true},recovery={hidden:false};
 const form={reportValidity:()=>true,querySelector:()=>login,reset(){}};
 const sdk={auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}}),signInWithPassword:async({email})=>{seen.push(['login',email]);return {data:{session:null}}},signUp:async()=>{seen.push(['signup']);throw Error('unexpected');}}};
 const ctx={location,authClient:null,CB_MEMBER_CLUBS:[],weeklyTravel:null,weeklyTravelAdmin:null,el:id=>nodes[id],switchTab:t=>seen.push(['tab',t]),showAuthMessage:x=>messages.push(x),renderSession(){},authError:()=> 'failed',document:{getElementById:id=>nodes[id],querySelectorAll:()=>[login,register]},window:{supabase:{createClient:(url,key)=>{seen.push(['client',url,key]);return sdk;}}}};
 vm.runInNewContext(source,ctx);
 return {ctx,login,register,recovery,seen,messages,evt:{preventDefault(){},currentTarget:form},nodes};
}
test('only exact HTTPS DJ preview initializes staging login, registration and recovery stay blocked',async()=>{
 const x=fixture(stage);await x.ctx.qa.initializeAuth();
 assert.equal(x.seen.find(a=>a[0]==='client')[1],'https://gltchebgbopeppejhevi.supabase.co');
 assert.equal(x.login.disabled,false);assert.equal(x.register.disabled,true);assert.equal(x.nodes.btnTabRegister.hidden,true);assert.equal(x.recovery.hidden,true);
 await x.ctx.qa.submitAuth(x.evt,'register');assert.equal(x.seen.some(a=>a[0]==='signup'),false);
 await x.ctx.qa.submitAuth(x.evt,'login');assert.equal(x.seen.filter(a=>a[0]==='login').length,1);
});
test('stage rejects real email before SDK login and unrelated previews never initialize',async()=>{
 const x=fixture(stage,'real@example.com');await x.ctx.qa.initializeAuth();await x.ctx.qa.submitAuth(x.evt,'login');assert.equal(x.seen.some(a=>a[0]==='login'),false);
 for(const origin of ['https://another.workers.dev','http://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev','https://pluto-dj-upload-20261229-colombiabarrista.promotoresdeculturabga.workers.dev.evil.example']){
  const y=fixture(origin);await y.ctx.qa.initializeAuth();assert.equal(y.seen.some(a=>a[0]==='client'),false);assert.equal(y.login.disabled,true);
 }
});
test('production form and Supabase remain unchanged; no lab client on production origin',async()=>{
 const x=fixture(prod,'real@example.com');await x.ctx.qa.initializeAuth();assert.equal(x.seen.find(a=>a[0]==='client')[1],'https://cubrswxcnhvmltlnbmtg.supabase.co');assert.equal(x.login.disabled,false);assert.equal(x.register.disabled,false);assert.equal(x.recovery.hidden,false);
 await x.ctx.qa.submitAuth(x.evt,'login');assert.equal(x.seen.filter(a=>a[0]==='login').length,1);
});
