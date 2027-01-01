import {randomUUID, timingSafeEqual} from 'node:crypto';
import {validEnvironment} from './environment.mjs';
import {BASE,CHUNK,LEASE_MS,UUID,REV,BEARER,route,validSeq,uniqueSources,validPlan,validSecret,sign} from './live-contract.mjs';
const error=(code,status)=>Object.assign(Error(status),{code,status});
const requireCheck=(v,c,s)=>{if(!v)throw error(c,s);};
const json=(b)=>{try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}catch{throw error(400,'invalid_json');}};
const own=(lease,auth)=>lease&&lease.uid===auth.uid&&lease.sid===auth.sid;
function validAuth(a){return a&&UUID.test(a.uid||'')&&UUID.test(a.sid||'')&&typeof a.isDJ==='boolean'&&typeof a.sessionValid==='boolean'&&(a.grant===null||(a.grant&&REV.test(a.grant.approvalRevision||'')&&typeof a.grant.microphone==='boolean'&&uniqueSources(a.grant.sourceIds)));}
function grantAllows(g,p){return g&&g.approvalRevision===p.approvalRevision&&(!p.microphone||g.microphone)&&p.sourceIds.every(x=>g.sourceIds.includes(x));}
const publicGrant=g=>g?{sourceIds:[...g.sourceIds],approvalRevision:g.approvalRevision,microphone:g.microphone}:undefined;
export class LiveBridge{
 constructor({authorize,createSink,proof,secret,mode,autoDj=null,validateGreetingClaim=null,clock=Date.now,checkTimeout=1800}){
   requireCheck(typeof authorize==='function'&&typeof createSink==='function'&&typeof proof==='function'&&validSecret(secret)&&validEnvironment(mode),503,'bridge_config');
   this.mode=mode;this.autoDj=autoDj;this.validateGreetingClaim=validateGreetingClaim;this.transitioning=false;this.authorize=authorize;this.createSink=createSink;this.proof=proof;this.secret=secret;this.clock=clock;this.checkTimeout=checkTimeout;this.active=null;this.reservation=null;this.nonces=new Map();this.proofCache=null;this.closing=null;this.poisoned=false;
   this.timer=setInterval(()=>{const l=this.active;if(l&&(this.clock()-l.last>LEASE_MS||l.sink.failed?.()))void this.release(l,'watchdog').catch(()=>{});},200);this.timer.unref?.();
 }
 async verifiedProxy(method,path,h,b){
  const time=h.get('x-cb-proxy-time')||'',nonce=h.get('x-cb-proxy-nonce')||'',sig=h.get('x-cb-proxy-signature')||'',bearer=h.get('authorization')||'',seq=h.get('x-cb-sequence')||'',greetingClaim=h.get('x-cb-greeting-claim')||'',greetingSource=h.get('x-cb-greeting-source')||'',callId=h.get('x-cb-call-id')||'';
  requireCheck(h.get('x-cb-environment')===this.mode&&BEARER.test(bearer)&&UUID.test(nonce)&&/^\d{13}$/.test(time)&&Math.abs(this.clock()-Number(time))<=10000&&/^[0-9a-f]{64}$/.test(sig),401,'proxy_auth');
  const expected=await sign(this.secret,method,path,time,nonce,bearer,seq,b,this.mode,greetingClaim,greetingSource,callId);
  requireCheck(timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(expected,'hex')),401,'proxy_auth');
  for(const [k,expiry] of this.nonces)if(expiry<this.clock())this.nonces.delete(k);
  requireCheck(!this.nonces.has(nonce)&&this.nonces.size<2048,409,'proxy_replay');this.nonces.set(nonce,Number(time)+10001);
  return {bearer,greetingClaim,greetingSource,callId};
 }
 async getAuth(bearer){
   let auth;
   try{auth=await this.authorize(bearer,AbortSignal.timeout(this.checkTimeout));}catch{throw error(503,'authorization_unavailable');}
   requireCheck(validAuth(auth),401,'authentication_required');return auth;
 }
 async status(auth){
   const currently=this.active,owner=!!own(currently,auth);let p;
   try{p=await this.proof(currently,AbortSignal.timeout(this.checkTimeout),auth);}catch{p=null;}
   if(currently!==this.active)p=null; // don't apply a stale signal proof to a new lease
   let mode='unknown',autoDjReady=false;
   if(p?.fresh===true){
      if(this.active&&p.leaseId===this.active.id&&p.live===true&&this.active.sink.accepted?.()===true&&this.active.seq>0)mode='live';
      else if(this.active)mode='connecting';
      else if(p.live===false&&p.autoDjReady===true){mode='auto';autoDjReady=true;}
      else if(p.live===false&&p.autoDjReady===false)mode='off';
   }else if(this.active)mode='connecting';
   const same=owner&&currently===this.active;
   return {status:'ok',mode,autoDjReady,autoDjAvailable:!!this.autoDj,ownLease:!!same,...(same?{leaseId:currently.id,nextSeq:currently.seq}:{}),...(auth.grant?{authorization:publicGrant(auth.grant)}:{})};
 }
 async release(lease,reason){
   if(this.active!==lease)return false;
   this.active=null;lease.callBearer=null;this.closing=lease;
   try{await lease.sink.close(reason);}catch(e){this.poisoned=true;throw e;}finally{if(this.closing===lease)this.closing=null;}return true;
 }
 async request(method,path,headers,body){
   const r=route(path,method);
   try{
    requireCheck(r,405,'method_not_allowed');
    requireCheck(body.byteLength<=r.max&&(!r.type||headers.get('content-type')===r.type),400,'invalid_body');
    const {bearer,greetingClaim,greetingSource,callId}=await this.verifiedProxy(method,path,headers,body);
    requireCheck(!(greetingClaim||greetingSource)||(r.name==='chunk'&&UUID.test(greetingClaim)&&UUID.test(greetingSource)),400,'invalid_greeting_headers');
    requireCheck(!callId||(r.name==='chunk'&&UUID.test(callId)&&!greetingClaim&&!greetingSource),400,'invalid_call_header');
    let auth;try{auth=await this.getAuth(bearer);}catch(e){throw e;}
    // Confirm role and session on EACH packet. Revoked authenticated same session closes immediately.
    if(!auth.sessionValid||!auth.isDJ){if(own(this.active,auth))await this.release(this.active,'role_or_session_revoked');throw error(403,'forbidden');}
    if(own(this.active,auth)&&!grantAllows(auth.grant,this.active.plan))await this.release(this.active,'grant_revoked');
    if(r.name.startsWith('auto_')){requireCheck(this.autoDj,503,'autodj_unavailable');return await this.autoDj.handle(r.name,auth,body,this,()=>this.getAuth(bearer));}
    if(r.name==='status')return {code:200,body:await this.status(auth)};
    if(r.name==='start'){
     const plan=json(body);requireCheck(validPlan(plan),400,'invalid_plan');
     const state=await this.status(auth);requireCheck(!state.ownLease&&(state.mode==='off'||state.mode==='auto'&&state.autoDjReady===true),409,'signal_state_not_coherent');
     requireCheck(grantAllows(auth.grant,plan),403,'broadcast_rights_required');
     requireCheck(!this.poisoned,503,'cleanup_unconfirmed');requireCheck(!this.active&&!this.reservation&&!this.closing&&!this.transitioning,409,'broadcaster_busy');
     const reservation={id:randomUUID()};this.reservation=reservation;let sink;
     try{sink=await this.createSink(reservation.id);requireCheck(this.reservation===reservation&&!this.active&&!this.closing,409,'broadcaster_busy');
       const lease={id:reservation.id,uid:auth.uid,sid:auth.sid,plan:{...plan,sourceIds:[...plan.sourceIds]},seq:0,last:this.clock(),startedAt:this.clock(),sink,busy:false};
       this.active=lease;return {code:201,body:{status:'ok',mode:'connecting',autoDjReady:false,ownLease:true,leaseId:lease.id,uploadUrl:BASE+'/'+lease.id+'/chunk',chunkBytes:CHUNK,chunkMs:1000,nextSeq:0}};
     }catch(e){if(sink)await sink.close('start_failed');throw e;}finally{if(this.reservation===reservation)this.reservation=null;}
    }
    const l=this.active;requireCheck(l&&own(l,auth),404,'no_lease');
    if(r.name==='stop'){const p=json(body);requireCheck(p&&Object.keys(p).join(',')==='leaseId'&&p.leaseId===l.id,404,'no_lease');await this.release(l,'owner_stop');return {code:200,body:await this.status(auth)};}
    requireCheck(r.id===l.id&&grantAllows(auth.grant,l.plan),403,'forbidden');
    requireCheck(this.clock()-l.last<=LEASE_MS,409,'expired');
    const seq=headers.get('x-cb-sequence')||'';
    requireCheck(validSeq(seq)&&Number(seq)===l.seq&&!l.busy,409,'sequence_conflict');
    requireCheck(body.byteLength===CHUNK,400,'invalid_chunk');
    requireCheck(l.seq===0||this.clock()-l.last>=550,429,'packet_too_fast');
    l.busy=true; // One packet in flight, no retries or unbounded buffering.
    try{
     if(callId){let allowed=false;try{allowed=typeof this.validateCallChunk==='function'&&await this.validateCallChunk(callId,auth,l.id,bearer)===true}catch{}
       requireCheck(this.active===l&&this.clock()-l.last<=LEASE_MS,409,'expired');
       if(!allowed)return {code:403,body:{status:'call_claim_invalid',mode:'connecting',ownLease:true,leaseId:l.id,nextSeq:l.seq,autoDjReady:false}};}
     if(greetingClaim){let allowed=false;
       try{allowed=typeof this.validateGreetingClaim==='function'&&await this.validateGreetingClaim({uid:auth.uid,sid:auth.sid,leaseId:l.id,claimId:greetingClaim,sourceId:greetingSource},AbortSignal.timeout(this.checkTimeout))===true;}catch{}
       requireCheck(this.active===l&&this.clock()-l.last<=LEASE_MS,409,'expired');
       if(!allowed)return {code:403,body:{status:'greeting_claim_invalid',mode:'connecting',ownLease:true,leaseId:l.id,nextSeq:l.seq,autoDjReady:false}};
     }
     await l.sink.write(body);requireCheck(this.active===l&&!l.sink.failed?.(),503,'source_unavailable');l.seq++;l.last=this.clock();if(this.callAdapter?.controller.enabled&&l.plan.microphone)l.callBearer=bearer;return {code:200,body:{status:'ok',mode:'connecting',ownLease:true,leaseId:l.id,nextSeq:l.seq,autoDjReady:false}};}
    catch(e){await this.release(l,'write_failed');throw e;}finally{l.busy=false;}
   }catch(e){return {code:e.code||503,body:{status:e.status||'live_unavailable',mode:'unknown',autoDjReady:false,ownLease:false}};}
 }
 async close(){clearInterval(this.timer);if(this.active)await this.release(this.active,'shutdown');}
}
