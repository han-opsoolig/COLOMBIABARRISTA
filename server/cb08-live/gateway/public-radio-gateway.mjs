// Isolated candidate: only explicit approved public mount/status paths. No admin/API/general forward proxy.
import http from 'node:http';
import {pipeline} from 'node:stream';
import {projectedSpectrum} from './station-spectrum.mjs';
const HOST='radio.colombiabarrista.com.co';
const PROD_ORIGINS=['https://colombiabarrista.com.co','https://www.colombiabarrista.com.co','https://radio.colombiabarrista.com.co'];
const STATUS='/api/nowplaying/colombiabarrista',MP3='/listen/colombiabarrista/radio.mp3';
const LIMIT=65536;
const safeText=(v,n)=>typeof v==='string'&&!/[\u0000-\u001f\u007f-\u009f]/.test(v)&&!/(?:https?:\/\/|www\.|[@]|\b(?:token|password|secret|api[_-]?key)\s*[:=])/i.test(v)?v.trim().slice(0,n):'';
const num=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max?n:null;
export function sanitizeStatus(d){if(d?.station?.shortcode!=='colombiabarrista'||typeof d.is_online!=='boolean'||typeof d.live?.is_live!=='boolean')throw Error('invalid_status');
 const song=d.now_playing?.song;const playedAt=num(d.now_playing?.played_at,4102444800),duration=typeof d.now_playing?.duration==='number'&&Number.isFinite(d.now_playing.duration)&&d.now_playing.duration>=0&&d.now_playing.duration<=86400?d.now_playing.duration:0;
 return {is_online:d.is_online,live:{is_live:d.live.is_live},now_playing:{played_at:playedAt??0,duration,song:{title:safeText(song?.title,160),artist:safeText(song?.artist,120)}},listeners:{current:num(d.listeners?.current,10000000)}};
}
function cfgCheck(cfg){
 if(cfg?.enabled!==true)return false;
 if(!['production','staging'].includes(cfg.environment)||typeof cfg.host!=='string'||!Array.isArray(cfg.origins)||cfg.origins.length<1||cfg.origins.length>3)throw Error('gateway_config');
 const parsed=new URL(cfg.upstream);
 if(parsed.protocol!=='http:'||parsed.hostname!=='127.0.0.1'||parsed.pathname!=='/'||parsed.search||parsed.hash||parsed.username||parsed.password||!parsed.port)throw Error('loopback_explicit_required');
 if(cfg.upstreamHost!==undefined&&cfg.upstreamHost!==HOST&&cfg.upstreamHost!==cfg.host)throw Error('upstream_host_mismatch');
 if(cfg.environment==='production'){if(cfg.host!==HOST||cfg.origins.some(o=>!PROD_ORIGINS.includes(o)))throw Error('production_origin_mismatch');}
 else{if(cfg.host===HOST||cfg.origins.some(o=>PROD_ORIGINS.includes(o))||cfg.syntheticOnly!==true)throw Error('staging_isolation_required');}
 if(!Number.isInteger(cfg.maxStreams)||cfg.maxStreams<1||cfg.maxStreams>1000)throw Error('stream_cap_required');
 // No path invented; optional HD path must be explicitly verified by operator, and exact safe station path.
 if(cfg.hdMount!==undefined&&(!/^\/listen\/colombiabarrista\/[A-Za-z0-9_-]{1,80}\.mp3$/.test(cfg.hdMount)||cfg.hdMount===MP3||cfg.hdVerified!==true))throw Error('hd_mount_unverified');
 return true;
}
const headers=(req,cfg)=>{const o=req.headers.origin,allow=Array.isArray(cfg?.origins)&&cfg.origins.includes(o);return {'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-site','x-robots-tag':'noindex, nofollow',vary:'Origin',...(allow?{'access-control-allow-origin':o}:{})};};
const response=(req,res,cfg,status,body)=>{const b=Buffer.from(JSON.stringify(body));res.writeHead(status,{...headers(req,cfg),'content-type':'application/json; charset=utf-8','content-length':b.length});res.end(req.method==='HEAD'?undefined:b);};
export function gateway(cfg,{stationSpectrum=null,clock=Date.now}={}){const enabled=cfgCheck(cfg);let active=0,cached=null,pending=null;
 const upstream=(path,method,done)=>http.request(new URL(path,cfg.upstream),{method,headers:{host:cfg.upstreamHost??HOST,accept:path===STATUS?'application/json':'audio/mpeg','icy-metadata':'0','accept-encoding':'identity','user-agent':'CB-Public-Radio/1'},timeout:6000},done);
 const status=()=>{if(cached&&Date.now()-cached.at<4000)return Promise.resolve(cached.value);if(pending)return pending;
 pending=new Promise((resolve,reject)=>{let length=0,parts=[];let deadline;const r=upstream(STATUS,'GET',u=>{if(u.statusCode!==200||!/^application\/json(?:;|$)/i.test(u.headers['content-type']||'')||u.headers['content-encoding']&&u.headers['content-encoding']!=='identity'){u.destroy();reject(Error('bad_status_upstream'));return;}u.on('data',buf=>{length+=buf.length;if(length>LIMIT){u.destroy(Error('status_limit'));return;}parts.push(buf);});u.on('error',reject);u.on('end',()=>{try{const value=sanitizeStatus(JSON.parse(Buffer.concat(parts).toString('utf8')));cached={at:Date.now(),value};resolve(value);}catch(e){reject(e);}});});r.setTimeout(6000,()=>r.destroy(Error('status_timeout')));r.on('error',reject);r.once('close',()=>clearTimeout(deadline));deadline=setTimeout(()=>r.destroy(Error('status_deadline')),6500);r.end();}).finally(()=>pending=null);return pending;};
 return http.createServer({requestTimeout:10000,headersTimeout:10000},async(req,res)=>{
 const fail=(status,body)=>response(req,res,cfg,status,{status:body});
 if(!enabled)return fail(503,'unavailable');
 if(req.headers.host!==cfg.host||req.headers.origin&&!cfg.origins.includes(req.headers.origin))return fail(403,'forbidden');
 if(!['GET','HEAD'].includes(req.method))return fail(405,'method_not_allowed');
 if(!['/estado.json','/escuchar.mp3',...(cfg.hdMount?['/escuchar-hd.mp3']:[])].includes(req.url))return fail(404,'not_found');
 if(req.headers.range)return fail(416,'live_stream_not_seekable');
 if(req.url==='/estado.json'){try{const current=await status();const spectrum=current.is_online?projectedSpectrum(stationSpectrum,clock()):null;return response(req,res,cfg,200,{...current,...(spectrum?{spectrum}:{})});}catch{return fail(503,'status_unavailable');}}
 if(active>=cfg.maxStreams)return fail(503,'capacity_reached');active++;
 let u=null,closed=false,ready=false;const finish=()=>{if(closed)return;closed=true;active--;u?.destroy();up.destroy();};res.once('close',finish);
 const path=req.url==='/escuchar.mp3'?MP3:cfg.hdMount;
 const up=upstream(path,req.method,incoming=>{u=incoming;
  if(closed){u.destroy();return;}
  if(u.statusCode!==200||!/^audio\/mpeg(?:;|$)/i.test(u.headers['content-type']||'')||u.headers['icy-metaint']||u.headers['content-encoding']&&u.headers['content-encoding']!=='identity'){u.destroy();if(!res.headersSent)fail(502,'signal_unavailable');finish();return;}
  ready=true;res.writeHead(200,{...headers(req,cfg),'content-type':'audio/mpeg','x-accel-buffering':'no'});res.flushHeaders();
  if(req.method==='HEAD'){res.end();finish();return;}
  up.setTimeout(30000,()=>up.destroy(Error('upstream_idle')));
  pipeline(u,res,()=>finish());
 });
 up.on('timeout',()=>up.destroy(Error('upstream_timeout')));up.on('error',()=>{if(!res.headersSent&&!closed)fail(502,'signal_unavailable');else if(ready&&!res.destroyed)res.destroy();finish();});up.end();
 });
}
