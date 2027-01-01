import {randomUUID,createHmac} from 'node:crypto';
export const BASE='/api/radio/call', CONSENT='CB08-CALL-1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_MS=30000, HEARTBEAT_MS=12000, SESSION_MS=10*60*1000, SIGNAL_LIMIT=128;
const err=(code,status)=>Object.assign(Error(status),{code,status});
const check=(x,code,status)=>{if(!x)throw err(code,status)};
const validAuth=a=>a?.sessionValid===true&&typeof a.isDJ==='boolean'&&UUID.test(a.uid||'')&&UUID.test(a.sid||'');
const own=(a,b)=>a&&b&&a.uid===b.uid&&a.sid===b.sid;
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===k;
const relayCandidate=c=>typeof c==='string'&&c.length<=1024&&/^candidate:[^\r\n]+ typ relay(?: |$)/.test(c)&&(!/ raddr /i.test(c)||/ raddr (?:0\.0\.0\.0|::)(?: |$)/i.test(c))&&!/\btyp (?:host|srflx|prflx)\b/i.test(c);
export function validateSignal(type,p){
 if(type==='ice')return keys(p,'candidate,sdpMLineIndex,sdpMid')&&relayCandidate(p.candidate)&&(p.sdpMid===null||typeof p.sdpMid==='string'&&p.sdpMid.length<=32)&&(p.sdpMLineIndex===null||p.sdpMLineIndex===0)||keys(p,'candidate,sdpMLineIndex,sdpMid,usernameFragment')&&relayCandidate(p.candidate)&&(p.sdpMid===null||typeof p.sdpMid==='string'&&p.sdpMid.length<=32)&&(p.sdpMLineIndex===null||p.sdpMLineIndex===0)&&(p.usernameFragment===null||typeof p.usernameFragment==='string'&&p.usernameFragment.length<=64);
 if(!['offer','answer'].includes(type)||!keys(p,'sdp')||typeof p.sdp!=='string'||p.sdp.length>16384)return false;
 const l=p.sdp.split(/\r?\n/);return l[0]==='v=0'&&l.filter(s=>s.startsWith('m=')).length===1&&l.some(s=>/^m=audio \d+ UDP\/TLS\/RTP\/SAVPF /.test(s))&&l.every(s=>!s.startsWith('a=candidate:')||relayCandidate(s.slice(2)))&&!l.some(s=>/^a=(?:sctp|remote-candidates)/i.test(s))&&l.some(s=>/^a=fingerprint:sha-256 /.test(s))&&l.filter(s=>s.startsWith('c=')).every(s=>/^c=IN IP[46] (?:0\.0\.0\.0|::)$/.test(s))&&l.filter(s=>s.startsWith('o=')).every(s=>/ IN IP[46] (?:127\.0\.0\.1|0\.0\.0\.0|::1|::)$/.test(s));
}
export function turnIssuer({secret,urls,clock=Date.now}){
 check(typeof secret==='string'&&secret.length>=32&&Array.isArray(urls)&&urls.length>0&&urls.every(s=>/^turns?:[a-z0-9.-]+:\d{2,5}(?:\?transport=(?:tcp|udp))?$/i.test(s)),500,'invalid_turn_config');
 // RFC draft coturn TURN REST credentials; avoid user IDs in username.
 return ()=>{const username=Math.ceil((clock()+SESSION_MS+60000)/1000)+':'+randomUUID();return [{urls:[...urls],username,credential:createHmac('sha1',secret).update(username).digest('base64')}]};
}
export class CallController {
 constructor({enabled=false,productionProof=false,authorize,liveOwner,ice,clock=Date.now}){
 this.enabled=enabled===true&&productionProof===true&&typeof authorize==='function'&&typeof liveOwner==='function'&&typeof ice==='function';
 this.authorize=authorize;this.liveOwner=liveOwner;this.ice=ice;this.clock=clock;this.current=null;this.lastEnded=null;this.limit=new Map();
 // one serialized station authority, same process as unique live lease. No distributed replicas.
 this.serial=Promise.resolve();this.pending=0;
 }
 locked(fn){if(this.pending>=8)return Promise.resolve({code:429,body:{enabled:this.enabled,call:null,status:"call_busy"}});this.pending++;const r=this.serial.then(fn).finally(()=>this.pending--);this.serial=r.catch(()=>{});return r;}
 async auth(bearer){let a;try{a=await this.authorize(bearer,AbortSignal.timeout(2500));}catch{throw err(401,'authentication_required')}check(validAuth(a),401,'authentication_required');return a}
 role(a,c){return own(a,c.listener)?'listener':own(a,c.dj)?'dj':null}
 end(c){if(this.current!==c)return;const now=this.clock();this.lastEnded={id:c.id,revision:c.revision+1,status:'ended',listener:{uid:c.listener.uid,sid:c.listener.sid},dj:{uid:c.dj.uid,sid:c.dj.sid},expiresAt:now+30000};this.current=null;c.signal=[];c.listener.bearer=null;c.dj.bearer=null;c.ice=null;}
 async refresh(){
 const c=this.current;if(!c)return;
 const now=this.clock();
 if(now>=c.expiresAt||(c.status!=='requested'&&['listener','dj'].some(r=>now-c[r].last>HEARTBEAT_MS))){this.end(c);return}
 try{
  const live=await this.liveOwner(AbortSignal.timeout(2500));check(live?.mode==='live'&&live.leaseId===c.leaseId&&own(live,c.dj)&&live.microphone===true,403,'live_lease_unavailable');
  const [listener,dj]=await Promise.all([this.auth(c.listener.bearer),this.auth(c.dj.bearer)]);
  check(own(listener,c.listener)&&own(dj,c.dj)&&dj.isDJ&&dj.grant?.microphone===true,403,'role_revoked');
 }catch{this.end(c)}
 }
 view(a,c=this.current){
 if(!c)return null;const role=this.role(a,c);if(!role)return null;
 return {id:c.id,revision:c.revision,status:c.status,role,expiresAt:c.expiresAt,...(['accepted','connected'].includes(c.status)&&c.ice?{iceServers:c.ice[role],iceTransportPolicy:'relay'}:{})};
 }
 result(a,code=200,extra={}){return {code,body:{enabled:this.enabled,call:this.view(a)||this.view(a,this.lastEnded&&this.lastEnded.expiresAt>this.clock()?this.lastEnded:null),...extra}}}
 async handle({bearer,method,path,body,after=0}){
 if(!this.enabled)return {code:503,body:{enabled:false,call:null,status:'call_unavailable'}};
 return this.locked(async()=>{try{
  const a=await this.auth(bearer);await this.refresh();const now=this.clock();
  if(path===BASE&&method==='GET')return this.result(a);
  if(path===BASE+'/request'&&method==='POST'){
   check(keys(body,'consentBroadcast,consentVersion')&&body.consentBroadcast===true&&body.consentVersion===CONSENT,400,'consent_required');
   check(!this.current,409,'station_busy');
   for(const [id,t] of this.limit)if(now-t>60000)this.limit.delete(id);
   check(this.limit.size<1024&&(!this.limit.has(a.uid)||now-this.limit.get(a.uid)>=60000),429,'request_rate');
   const live=await this.liveOwner(AbortSignal.timeout(2500));
   check(live?.mode==='live'&&UUID.test(live.leaseId||'')&&UUID.test(live.uid||'')&&UUID.test(live.sid||'')&&live.microphone===true&&typeof live.bearer==='string'&&a.uid!==live.uid,409,'dj_unavailable');
   const dj=await this.auth(live.bearer);check(own(dj,live)&&dj.isDJ&&dj.grant?.microphone===true,409,'dj_unavailable');
   this.limit.set(a.uid,now);
   this.current={id:randomUUID(),revision:1,status:'requested',expiresAt:now+REQUEST_MS,leaseId:live.leaseId,listener:{uid:a.uid,sid:a.sid,bearer,last:now,connected:false},dj:{uid:dj.uid,sid:dj.sid,bearer:live.bearer,last:now,connected:false},signal:[],seq:0,ice:null};
   return this.result(a,201);
  }
  const m=new RegExp('^'+BASE+'/([0-9a-f-]{36})/(decision|signal|signals|heartbeat|end)$','i').exec(path);
  const c=this.current,role=c&&this.role(a,c);
  check(m&&c&&m[1]===c.id&&role,404,'not_found');c[role].bearer=bearer;
  if(m[2]==='decision'&&method==='POST'){
   check(role==='dj'&&c.status==='requested'&&keys(body,'decision,leaseId,revision')&&body.revision===c.revision&&body.leaseId===c.leaseId&&['accept','reject'].includes(body.decision),409,'decision_conflict');
   if(body.decision==='reject'){this.end(c);return this.result(a)}
   c.ice={listener:this.ice(),dj:this.ice()};c.status='accepted';c.revision++;c.expiresAt=now+SESSION_MS;c.listener.last=c.dj.last=now;return this.result(a)
  }
  if(m[2]==='end'&&method==='POST'){check(keys(body,'revision')&&body.revision===c.revision,409,'revision_conflict');this.end(c);return this.result(a)}
  check(['accepted','connected'].includes(c.status),409,'call_not_accepted');
  if(m[2]==='heartbeat'&&method==='POST'){
   check(keys(body,'iceConnected')&&typeof body.iceConnected==='boolean',400,'heartbeat_invalid');
   c[role].last=now;c[role].connected=body.iceConnected;
   const s=c.listener.connected&&c.dj.connected?'connected':'accepted';if(s!==c.status){c.status=s;c.revision++}
   return this.result(a)
  }
  if(m[2]==='signal'&&method==='POST'){
    check(keys(body,'payload,type')&&validateSignal(body.type,body.payload),400,'signal_invalid');
    check(c.signal.length<SIGNAL_LIMIT,429,'signal_limit');
    check(body.type==='ice'||body.type==='offer'&&role==='listener'&&!c.signal.some(x=>x.type==='offer')||body.type==='answer'&&role==='dj'&&c.signal.some(x=>x.type==='offer')&&!c.signal.some(x=>x.type==='answer'),409,'signal_order');
    c.signal.push({seq:++c.seq,role,type:body.type,payload:body.payload});return this.result(a)
  }
  if(m[2]==='signals'&&method==='GET'){check(Number.isSafeInteger(after)&&after>=0&&after<=SIGNAL_LIMIT,400,'cursor_invalid');return this.result(a,200,{signals:c.signal.filter(x=>x.role!==role&&x.seq>after).slice(0,16).map(({seq,type,payload})=>({seq,type,payload}))})}
  throw err(405,'method_not_allowed')
 }catch(e){return {code:e.code||503,body:{enabled:this.enabled,status:e.status||'call_unavailable',call:null}}}})
 }
 // Called before accepting EACH tagged live PCM packet; absence of tag cannot attest content.
 async validateCallChunk({id,uid,sid,leaseId}){if(!this.enabled||this.pending)return false;return this.locked(async()=>{const before=this.current;if(!before||before.status!=='connected'||before.id!==id||before.leaseId!==leaseId||!own(before.dj,{uid,sid}))return false;await this.refresh();return this.current===before&&before.status==='connected'})}
}
