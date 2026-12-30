import {createHash,randomUUID} from 'node:crypto';
import {checkWav} from './greetings-core.mjs';
const E=(code,status)=>Object.assign(Error(status),{code,status}),must=(v,c,s)=>{if(!v)throw E(c,s)};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HASH=/^[0-9a-f]{64}$/;
const keyFor=id=>'cb08-private/greetings/'+id+'.wav',sha=b=>createHash('sha256').update(b).digest('hex');
const slotOK=x=>Number.isInteger(x)&&x>=1&&x<=5;
const clipLimit=1920044;
export class DurableGreetingStore {
 constructor({rpc,bucket,listenerAuth,deviceAuth,djAuth,leaseAuth,enabled=false,allowObjectRelease=false,gadgetEnabled=false}={}){
  must(enabled===true,503,'disabled');must(typeof rpc==='function'&&bucket?.put&&bucket?.get&&bucket?.head&&typeof listenerAuth==='function'&&typeof djAuth==='function'&&typeof leaseAuth==='function',503,'durable_store_required');
  Object.assign(this,{rpc,bucket,listenerAuth,deviceAuth,djAuth,leaseAuth,allowObjectRelease:allowObjectRelease===true,gadgetEnabled:gadgetEnabled===true});
 }
 async call(action,actor,sid,args={},signal){if(signal?.aborted)throw E(503,'unavailable');let r;
  try{r=await this.rpc({p_action:action,p_actor:actor??null,p_sid:sid??null,p_args:args},signal);}catch{throw E(503,'durable_store_unavailable');}
  if(signal?.aborted)throw E(503,'unavailable');if(r?.error&&typeof r.error==='object')throw E(503,'durable_store_unavailable');if(r&&Object.hasOwn(r,'data'))r=r.data;
  if(!r||typeof r!=='object'||Array.isArray(r))throw E(503,'durable_store_unavailable');if(Number.isInteger(r.code)&&typeof r.error==='string')throw E(r.code,r.error);return r;
 }
 async listener(token,canSend=true){const a=await this.listenerAuth(token);must(a?.sessionValid===true&&UUID.test(a.uid||'')&&UUID.test(a.sid||'')&&(!canSend||a.canSendGreeting===true),403,'listener_required');return a;}
 async device(token){must(this.gadgetEnabled&&typeof this.deviceAuth==='function',503,'device_pairing_disabled');const a=await this.deviceAuth(token);must(a?.active===true&&a.paired===true&&a.canSendGreeting===true&&UUID.test(a.id||''),403,'paired_device_required');return a;}
 async dj(token){const g=await this.djAuth(token);must(g?.active===true&&g.isDJ===true&&UUID.test(g.uid||'')&&UUID.test(g.sid||''),403,'dj_required');return g;}
 async listenerStatus(token){const a=await this.listener(token,false),r=await this.call('listener_status',a.uid,a.sid);return {...r,canSend:r.canSend===true&&a.canSendGreeting===true};}
 async ingest(token,b,consent){return this.ingestKind(token,b,consent,'gadget');}
 async ingestListener(token,b,consent){return this.ingestKind(token,b,consent,'listener');}
 async readExact(key,hash,bytes){must(typeof key==='string'&&HASH.test(hash||'')&&Number.isInteger(bytes)&&bytes>=8044&&bytes<=clipLimit,503,'audio_integrity');let ob;
  try{ob=await this.bucket.get(key);}catch{throw E(503,'audio_integrity');}
  must(ob,503,'audio_integrity');let data;
  if(Buffer.isBuffer(ob)){data=ob;}
  else{must(ob.size===bytes&&typeof ob.arrayBuffer==='function',503,'audio_integrity');data=Buffer.from(await ob.arrayBuffer());}
  must(data.length===bytes&&sha(data)===hash,503,'audio_integrity');return data;
 }
 async ingestKind(token,b,consent={},kind){const listener=kind==='listener',a=listener?await this.listener(token):await this.device(token);
  must(consent.consentVersion==='CB08-GREETING-1'&&consent.recorded===true&&consent.send===true&&consent.publicBroadcast===true,403,'explicit_consent_required');
  const durationMs=checkWav(b,kind),id=randomUUID(),hash=sha(b),owner=listener?a.uid:a.id,sid=listener?a.sid:null;
  const reserve=await this.call(listener?'reserve_listener':'reserve_gadget',owner,sid,{id,sha256:hash,bytes:b.length,durationMs,...consent});
  if(reserve.duplicate===true){must(UUID.test(reserve.id||'')&&reserve.status==='received',503,'reservation_conflict');return {id:reserve.id,status:'received',duplicate:true};}
  must(reserve.id===id&&reserve.key===keyFor(id)&&UUID.test(reserve.revision||''),503,'reservation_conflict');
  try{await this.bucket.put(reserve.key,b,{httpMetadata:{contentType:'audio/wav'},customMetadata:{sha256:hash}});await this.readExact(reserve.key,hash,b.length);}
  catch{try{await this.call('storage_uncertain',owner,sid,{id,revision:reserve.revision});}catch{}throw E(503,'storage_unconfirmed');}
  // RPC rechecks verified original session/device and source consent after the R2 write.
  let r;try{r=await this.call('storage_confirm',owner,sid,{id,revision:reserve.revision});}catch(e){try{await this.call('storage_uncertain',owner,sid,{id,revision:reserve.revision});}catch{}throw e;}must(r.id===id&&r.status==='received'&&r.duplicate===false,503,'storage_unconfirmed');return r;
 }
 async list(token,after='',limit=50){const a=await this.dj(token);must((!after||UUID.test(after))&&Number.isInteger(limit)&&limit>=1&&limit<=50,400,'invalid_request');return this.call('list',a.uid,a.sid,{after,limit});}
 async audio(token,id){const a=await this.dj(token);must(UUID.test(id||''),404,'greeting_unavailable');const m=await this.call('prepare_audio',a.uid,a.sid,{id});must(m.key===keyFor(id)&&UUID.test(m.revision||''),503,'audio_integrity');const b=await this.readExact(m.key,m.sha256,m.bytes);
  const fresh=await this.dj(token);must(fresh.uid===a.uid&&fresh.sid===a.sid,403,'dj_required');await this.call('finish_preview',a.uid,a.sid,{id,revision:m.revision});return b;}
 async releaseExact(item){if(!this.allowObjectRelease||!this.bucket.delete||!UUID.test(item?.id||'')||!UUID.test(item?.revision||''))return false;
  let res;try{res=await this.call('prepare_release',null,null,{id:item.id,revision:item.revision});}catch{return false;}
  if(res.id!==item.id||res.key!==keyFor(item.id)||!UUID.test(res.revision||'')||!HASH.test(res.sha256||''))return false;
  try{await this.bucket.delete(res.key);const head=await this.bucket.head(res.key);if(head!==null)throw E(503,'release_unconfirmed');await this.call('confirm_release',null,null,{id:res.id,revision:res.revision});return true;}
  catch{try{await this.call('uncertain_release',null,null,{id:res.id,revision:res.revision});}catch{}return false;}
 }
 async result(r){const {_release,...publicResult}=r;if(this.allowObjectRelease&&Array.isArray(_release)){for(const item of _release.slice(0,1000))await this.releaseExact(item);}return publicResult;}
 async decide(token,id,{decision,reviewed,revision}={}){const a=await this.dj(token);must(UUID.test(id||'')&&UUID.test(revision||'')&&['approve','reject'].includes(decision)&&reviewed===true,409,'invalid_decision');return this.result(await this.call('decide',a.uid,a.sid,{id,decision,reviewed,revision}));}
 async assign(token,slot,id,revision=null){const a=await this.dj(token);must(slotOK(slot)&&UUID.test(id||'')&&(!revision||UUID.test(revision)),409,'slot_conflict');return this.call('assign',a.uid,a.sid,{slot,id,revision});}
 async clear(token,slot=null){const a=await this.dj(token);must(slot===null||slotOK(slot),400,'invalid_slot');return this.result(await this.call('clear',a.uid,a.sid,{slot}));}
 async claim(token,slot,{leaseId}={}){const a=await this.dj(token);must(slotOK(slot)&&UUID.test(leaseId||''),400,'invalid_lease');must(await this.leaseAuth(a,leaseId)===true,403,'current_live_owner_required');const r=await this.call('claim',a.uid,a.sid,{slot,leaseId,leaseVerified:true});must(UUID.test(r.claimId||'')&&UUID.test(r.sourceId||'')&&r.audioUrl==='/api/dj/greetings/'+r.sourceId+'/audio',503,'claim_conflict');
  if(await this.leaseAuth(a,leaseId)!==true)throw E(403,'current_live_owner_required');return r;
 }
 async validateClaim({uid,sid,leaseId,claimId,sourceId},signal){try{if(signal?.aborted||![uid,sid,leaseId,claimId,sourceId].every(v=>UUID.test(v||'')))return false;if(await this.leaseAuth({uid,sid},leaseId,signal)!==true)return false;const r=await this.call('validate_claim',uid,sid,{id:sourceId,leaseId,claimId},signal);return !signal?.aborted&&r.valid===true&&await this.leaseAuth({uid,sid},leaseId,signal)===true;}catch{return false;}}
 async complete(token,slot,{claimId,outcome}={}){const a=await this.dj(token);must(slotOK(slot)&&UUID.test(claimId||'')&&['played','cancelled'].includes(outcome),409,'claim_conflict');return this.result(await this.call('complete',a.uid,a.sid,{slot,claimId,outcome}));}
 async revokeListener(token,id){const a=await this.listener(token,false);must(UUID.test(id||''),404,'greeting_unavailable');return this.result(await this.call('revoke_listener',a.uid,a.sid,{id}));}
 async revokeDevice(token){const a=await this.device(token);return this.result(await this.call('revoke_device',a.id,null));}
 async reconcileExact(item){if(!UUID.test(item?.id||'')||!UUID.test(item?.revision||'')||item.key!==keyFor(item.id)||!HASH.test(item.sha256||''))return false;try{const h=await this.bucket.head(item.key);let objectState;if(h===null)objectState='absent';else{await this.readExact(item.key,item.sha256,item.bytes);objectState='verified';}await this.result(await this.call('reconcile_storage',null,null,{id:item.id,revision:item.revision,objectState}));return true;}catch{return false;}}
 async cleanup(){const r=await this.call('maintenance',null,null);const {releaseCandidates,reconcileCandidates,...result}=r;if(Array.isArray(reconcileCandidates)){for(const item of reconcileCandidates.slice(0,100))await this.reconcileExact(item);}if(this.allowObjectRelease&&Array.isArray(releaseCandidates)){for(const item of releaseCandidates.slice(0,100))await this.releaseExact(item);}return result;}
}

