import {decorateDjProductionHome,isDjProdHome} from './dj-cloud-production-home.mjs';
import {handleDjPreviewHome} from './dj-cloud-preview-home.mjs';
import {handleMaxHome} from './max-home-activation.mjs';
import {handleMaxRuntime} from './max-runtime-worker.mjs';
import {handleGameProfile} from './game-profile-worker.mjs';
import {handleBallCollection} from './ball-collection-worker.mjs';
export {ColombiaBarristaGameDeviceRegistry} from './game-profile-worker.mjs';
import {handleStadiumMedia} from './stadium-media-worker.mjs';
import {handleDjCloud} from './dj-cloud-worker.mjs';
import {handleUpload} from './dj-cloud-upload-worker.mjs';
import {handleDjLive} from './server/cb08-live/dj-live-worker.mjs';
import {handleCalls} from './server/cb08-live/call-worker.mjs';

const PATH='/_cb/count', PROD='https://colombiabarrista.com.co', HOUR=3600000;
const PAIRS={page_view:['home','game','culture'],game_click:['home','culture'],radio_start:['home']};
const LIMIT=250000, MAX_ATTEMPTS=8, MAX_HOURS=48;
const HOSTS={us:'https://us.i.posthog.com',eu:'https://eu.i.posthog.com'};
const headers={'cache-control':'no-store','x-content-type-options':'nosniff'};
const empty=status=>new Response(null,{status,headers});
const isAllowed=(event,page)=>typeof event==='string'&&Object.hasOwn(PAIRS,event)&&PAIRS[event].includes(page);
const hourOf=ms=>Math.floor(ms/HOUR)*HOUR;
const active=env=>env.CB_POSTHOG_ENABLED==='1'&&Object.hasOwn(HOSTS,env.CB_POSTHOG_REGION)&&
  /^phc_[A-Za-z0-9_-]{8,200}$/.test(env.CB_POSTHOG_TOKEN||'');
export async function stableId(key){
  const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('cb-aggregates-v1/'+key));
  const u=new Uint8Array(data).slice(0,16);
  u[6]=(u[6]&15)|128;u[8]=(u[8]&63)|128;
  const h=[...u].map(b=>b.toString(16).padStart(2,'0')).join('');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
}
async function readPayload(req){
  if(!/^application\/json(?:\s*;\s*charset\s*=\s*utf-8)?$/i.test(req.headers.get('content-type')||''))return null;
  const declared=req.headers.get('content-length');
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>128))return null;
  if(!req.body)return null;
  const reader=req.body.getReader(), decoder=new TextDecoder('utf-8',{fatal:true});let size=0,s='';
  try{
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>128){await reader.cancel();return null;}s+=decoder.decode(value,{stream:true});}
    const x=JSON.parse(s+decoder.decode());
    return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===2&&
      Object.hasOwn(x,'event')&&Object.hasOwn(x,'page')&&isAllowed(x.event,x.page)?x:null;
  }catch{return null;}
}
export async function collector(request,env){
  const url=new URL(request.url);
  if(url.pathname!==PATH)return null;
  if(url.origin!==PROD||url.search)return empty(404);
  if(request.method!=='POST')return empty(405);
  if(request.headers.get('sec-gpc')==='1'||request.headers.get('dnt')==='1')return empty(204);
  if(request.headers.get('origin')!==PROD)return empty(403);
  const fetchSite=request.headers.get('sec-fetch-site');
  if(fetchSite&&fetchSite!=='same-origin')return empty(403);
  if(!active(env)||!env.CB_COUNTER)return empty(204);
  const parsed=await readPayload(request);
  if(!parsed)return empty(400);
  try{
    const stub=env.CB_COUNTER.get(env.CB_COUNTER.idFromName('aggregate-colombia-barrista-v1'));
    const response=await stub.fetch('https://counter.internal/count',{method:'POST',body:JSON.stringify(parsed),
      headers:{'content-type':'application/json'}});
    return empty(response.ok?204:503);
  }catch{return empty(503);}
}
export async function submitHour(rows,env,{fetchFn=fetch,now=Date.now()}={}){
  const hour=rows[0].hour,attempt=1+Math.max(...rows.map(row=>row.attempt));
  const stamp=new Date(hour).toISOString();
  const events=await Promise.all(rows.map(async row=>({
    event:'colombia_barrista_hourly',uuid:await stableId(hour+'/'+row.event+'/'+row.page),
    distinct_id:'cb-aggregate-service-v1',timestamp:stamp,
    options:{process_person_profile:false,disable_skew_correction:true},
    properties:{metric:row.event,page:row.page,count:row.n,$geoip_disable:true}
  })));
  const retry=new Set(events.map(e=>e.uuid)),final=new Set();
  let after=0;
  try{
    const response=await fetchFn(HOSTS[env.CB_POSTHOG_REGION]+'/i/v1/analytics/events',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+env.CB_POSTHOG_TOKEN,'Content-Type':'application/json','User-Agent':'cb-aggregates/1.0.0','PostHog-Sdk-Info':'cb-aggregates/1.0.0',
        'PostHog-Request-Id':await stableId('request/'+hour),'PostHog-Attempt':String(attempt),
        'PostHog-Request-Timestamp':new Date(now).toISOString()},
      body:JSON.stringify({created_at:new Date(hour+HOUR).toISOString(),batch:events})
    });
    const ra=response.headers.get('retry-after');
    if(ra){const parsed=/^\d+$/.test(ra)?Number(ra)*1000:Date.parse(ra)-now;if(Number.isFinite(parsed)&&parsed>0)after=Math.min(parsed,48*HOUR);}
    if(response.status===200){
      if(response.headers.get('posthog-request-id')!==await stableId('request/'+hour))return {events,final,retry,after};
      const body=await response.json();
      if(body?.results&&typeof body.results==='object')for(const e of events){
        const r=body.results[e.uuid]?.result;
        if(r==='ok'||r==='warning'||r==='drop'){final.add(e.uuid);retry.delete(e.uuid);}
      }
    }else if(![404,408,429,500,502,503,504].includes(response.status)&&response.status>=400){
      for(const e of events){final.add(e.uuid);retry.delete(e.uuid);}
    }
  }catch{/* Retry retained deterministic IDs, no response data is logged. */}
  return {events,final,retry,after};
}
export class ColombiaBarristaHourlyCounter{
  constructor(ctx,env){
    this.env=env;this.storage=ctx.storage;this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS counts(
       hour INTEGER NOT NULL,event TEXT NOT NULL,page TEXT NOT NULL,n INTEGER NOT NULL,
       attempt INTEGER NOT NULL DEFAULT 0,next_attempt INTEGER NOT NULL,
       PRIMARY KEY(hour,event,page))`);
  }
  async schedule(){
    const next=[...this.sql.exec('SELECT min(next_attempt) AS due FROM counts')][0]?.due;
    if(next===null||next===undefined)return;
    const t=Math.max(next,Date.now()+1000), current=await this.storage.getAlarm();
    if(current===null||current<=Date.now()||current>t)await this.storage.setAlarm(t);
  }
  async fetch(req){
    if(!active(this.env)||new URL(req.url).pathname!=='/count'||req.method!=='POST')return empty(404);
    const x=await readPayload(req);if(!x)return empty(400);
    const hour=hourOf(Date.now());
    this.sql.exec(`INSERT INTO counts(hour,event,page,n,next_attempt) VALUES(?,?,?,1,?)
       ON CONFLICT(hour,event,page) DO UPDATE SET n=min(n+1,?)`,hour,x.event,x.page,hour+HOUR,LIMIT);
    await this.schedule();return empty(204);
  }
  async alarm(){
    if(!active(this.env))return;  // disabled means never send
    try{
      const now=Date.now();
      this.sql.exec('DELETE FROM counts WHERE hour<?',hourOf(now)-MAX_HOURS*HOUR);
      const candidates=[...this.sql.exec(`SELECT hour,event,page,n,attempt FROM counts
        WHERE hour<? AND next_attempt<=? ORDER BY hour,event,page LIMIT 12`,hourOf(now),now)];
      const hours=new Map();
      for(const row of candidates){if(!hours.has(row.hour))hours.set(row.hour,[]);hours.get(row.hour).push(row);}
      for(const [hour,rows] of hours){
        const {events,final,after}=await submitHour(rows,this.env);
        this.storage.transactionSync(()=>{
          for(let i=0;i<rows.length;i++){
            const row=rows[i], next=row.attempt+1;
            if(final.has(events[i].uuid)||next>=MAX_ATTEMPTS){
              this.sql.exec('DELETE FROM counts WHERE hour=? AND event=? AND page=?',hour,row.event,row.page);
            }else{
              const jitter=0.75+Math.random()*0.5;
              const delay=Math.max(after,1000*Math.min(3600,30*2**(next-1))*jitter);
              this.sql.exec('UPDATE counts SET attempt=?,next_attempt=? WHERE hour=? AND event=? AND page=?',
                next,Math.round(Date.now()+delay),hour,row.event,row.page);
            }
          }
        });
      }
      await this.schedule();
    }catch{
      await this.storage.setAlarm(Date.now()+60000);
    }
  }
}
export default {async fetch(request,env) {
  const djPreview=await handleDjPreviewHome(request,env);
  if(djPreview)return djPreview;
  const home=await handleMaxHome(request,env);
  if(home)return decorateDjProductionHome(request,env,home);
  const max=await handleMaxRuntime(request,env);
  if(max)return max;
  const balls=await handleBallCollection(request,env);
  if(balls)return balls;
  const game=await handleGameProfile(request,env);
  if(game)return game;
  const stadium=await handleStadiumMedia(request,env.CB_STADIUM_MEDIA);
  if(stadium)return stadium;
  const response=await collector(request,env);
  if(response)return response;
  // Live uses a named environment independent from the cloud-upload stage mode.
  // Greeting API has no deployed durable adapter yet: reserve paths and fail closed.
  const greetingPath=new URL(request.url).pathname;
  if(['/api/dj/greetings','/api/device/greetings','/api/radio/greetings'].some(base=>greetingPath===base||greetingPath.startsWith(base+'/')))return new Response(JSON.stringify({status:'unavailable'}),{status:503,headers:{...headers,'content-type':'application/json','cache-control':'private, no-store'}});
  const call=await handleCalls(request,{...env,CB_DJ_ENV:env.CB_DJ_LIVE_ENV});
  if(call)return call;
  const live=await handleDjLive(request,{...env,CB_DJ_ENV:env.CB_DJ_LIVE_ENV});
  if(live)return live;
  const upload=await handleUpload(request,env);
  if(upload)return upload;
  const library=await handleDjCloud(request,env);
  if(library)return library;let assetRequest=request;if(isDjProdHome(request,env)){const h=new Headers(request.headers);for(const k of ['if-none-match','if-modified-since','range'])h.delete(k);assetRequest=new Request(request.url,{method:'GET',headers:h});}return decorateDjProductionHome(request,env,await env.ASSETS.fetch(assetRequest));
}};

