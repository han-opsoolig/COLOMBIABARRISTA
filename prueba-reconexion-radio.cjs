'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const file=process.env.TRIBUNA_TEST_FILE||require('node:path').join(__dirname,'tribuna.js');
const src=fs.readFileSync(file,'utf8');
function fixture(){
  const liveUrl='https://radio.colombiabarrista.com.co/listen/colombiabarrista/radio.mp3';
  const make=()=>({hidden:false,textContent:'',dataset:{},events:{},addEventListener(k,v){this.events[k]=v}});
  const ids=new Map(), id=s=>ids.get(s)||ids.set(s,make()).get(s);
  let now=0, next=0, loads=0, starts=0, plays=0, fail=null;
  const timers=new Map();
  const setTimeout=(fn,delay)=>{timers.set(++next,{fn,time:now+delay});return next;};
  const clearTimeout=id=>timers.delete(id);
  const advance=async delay=>{
    const end=now+delay;
    while(true){
      const pair=[...timers].sort((a,b)=>a[1].time-b[1].time).find(([,t])=>t.time<=end);
      if(!pair)break;
      timers.delete(pair[0]);now=pair[1].time;pair[1].fn();await Promise.resolve();
    }
    now=end;await Promise.resolve();
  };
  const audio=Object.assign(id('trib-audio'),{
    pause(){}, load(){loads++;}, removeAttribute(){delete this.src;},
    getAttribute(){return this.src||null;},
    play(){assert.equal(this.src,liveUrl);plays++;return fail?fail():Promise.resolve();}
  });
  const win=Object.assign(make(),{RADIO_CONFIG:{liveUrl,statusUrl:'https://example.invalid/api'},dispatchEvent(){},
    CBCounts:{radioStart(){starts++;}}});
  const doc=Object.assign(make(),{getElementById:id});
  vm.runInNewContext(src,{window:win,document:doc,AbortController,setTimeout,clearTimeout,setInterval(){},
    CustomEvent:function(){},Date,
    fetch:async()=>({ok:true,json:async()=>({is_online:false})})});
  const click=(from='trib-play')=>id(from).events.click({isTrusted:true});
  const event=(k)=>audio.events[k]({isTrusted:true});
  const status=()=>id('trib-status').textContent;
  return {id,audio,win,advance,click,event,status,get plays(){return plays;},get loads(){return loads;},
    get starts(){return starts;},fail(fn){fail=fn;}};
}
test('no autoplay; buttons use one public stream, share announcements and count one play',async()=>{
  const f=fixture();
  assert.equal(f.plays,0);
  await f.click('trib-account-play');
  assert.equal(f.plays,1);
  assert.match(f.status(),/Conectando/);
  f.event('playing');
  assert.equal(f.starts,1);
  assert.equal(f.status(),f.id('trib-account-status').textContent);
  f.event('waiting');f.event('playing');
  await f.advance(15000);
  assert.equal(f.plays,1);
  assert.equal(f.starts,1);
  f.click();
  assert.equal(f.audio.src,undefined);
});
test('silent stall triggers 1s/3s/7s retry, then stops at the limit',async()=>{
  const f=fixture();await f.click();
  await f.advance(14999);assert.equal(f.plays,1);
  await f.advance(1);assert.match(f.status(),/1 de 3/);
  await f.advance(999);assert.equal(f.plays,1);
  await f.advance(1);assert.equal(f.plays,2);
  await f.advance(15000);assert.match(f.status(),/2 de 3/);
  await f.advance(3000);assert.equal(f.plays,3);
  await f.advance(15000);assert.match(f.status(),/3 de 3/);
  await f.advance(7000);assert.equal(f.plays,4);
  await f.advance(15000);
  assert.match(f.status(),/No se pudo mantener/);
  assert.equal(f.audio.src,undefined);
  await f.advance(90000);assert.equal(f.plays,4);
});
test('pending retry cancels on pause, sign-out or no listener access',async()=>{
  for(const cancel of [f=>f.click(),f=>f.win.events['cb-radio-stop'](),f=>{f.id('member-tribuna').hidden=true;}]) {
    const f=fixture();await f.click();
    f.event('error');f.event('error');assert.match(f.status(),/1 de 3/);
    cancel(f);await f.advance(10000);
    assert.equal(f.plays,1);assert.equal(f.audio.src,undefined);
  }
});
test('network error recovers and never double-counts; 30s of playback re-arms retry',async()=>{
  const f=fixture();await f.click();f.event('playing');
  f.event('ended');await f.advance(1000);f.event('playing');
  assert.equal(f.plays,2);assert.equal(f.starts,1);
  f.event('error');assert.match(f.status(),/2 de 3/);
  await f.advance(3000);f.event('playing');
  await f.advance(30000);
  f.event('error');assert.match(f.status(),/1 de 3/);
});
test('media permission errors never retry; old rejection cannot stop a new playback',async()=>{
  const f=fixture();
  f.fail(()=>Promise.reject({name:'NotAllowedError'}));
  await f.click();assert.match(f.status(),/navegador bloqueó/);
  await f.advance(90000);assert.equal(f.plays,1);
  let reject;
  f.fail(()=>new Promise((_,r)=>{reject=r;}));
  const old=f.click();f.click();
  f.fail(null);await f.click();f.event('playing');
  reject({name:'NotAllowedError'});await old;
  assert.equal(f.status(),'Reproduciendo en vivo.');
});
