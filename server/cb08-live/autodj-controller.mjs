import {UUID,REV,uniqueSources} from './live-contract.mjs';
const err=(code,status)=>Object.assign(Error(status),{code,status});
const check=(ok,c,s)=>{if(!ok)throw err(c,s);};
const json=b=>{try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));}catch{throw err(400,'invalid_json');}};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const owner=(l,a)=>l&&l.uid===a.uid&&l.sid===a.sid;
const parseCatalog=x=>{
 check(Array.isArray(x)&&x.length<=200,503,'catalog_invalid');
 const ids=x.map(t=>t?.id);check(uniqueSources(ids)&&x.every(t=>t?.allowAutoDJ===true&&typeof t.title==='string'&&t.title.length>0&&t.title.length<=120&&typeof t.artist==='string'&&t.artist.length<=100&&/^[a-f0-9]{64}$/.test(t.sha256||'')&&Number.isSafeInteger(t.mediaId)&&t.mediaId>0),503,'catalog_invalid');
 return new Map(x.map(t=>[t.id,t]));
};
const parsePlan=p=>{
 check(p&&REV.test(p.revision||'')&&uniqueSources(p.sourceIds)&&typeof p.enabled==='boolean',503,'plan_invalid');
 return p;
};
export class AutoDjController{
 constructor({adapter}){check(adapter&&['catalog','read','compareAndSet','prepare','verifyPrepared','commit','verifyCommitted','rollback','proveAuto'].every(k=>typeof adapter[k]==='function'),503,'autodj_adapter_missing');this.adapter=adapter;this.lock=false;}
 async getSnapshot(auth){const cfg=parsePlan(await this.adapter.read(auth)),cat=parseCatalog(await this.adapter.catalog(auth));return {cfg,cat};}
 async view(auth,bridge){
   const {cfg,cat}=await this.getSnapshot(auth),state=await bridge.status(auth);
   return {status:'ok',revision:cfg.revision,draftReady:cfg.sourceIds.length>0&&cfg.sourceIds.every(id=>cat.has(id)),appliedRevision:cfg.appliedRevision??null,appliedSourceIds:cfg.appliedSourceIds??[],tracks:[...cat.values()].map(t=>({id:t.id,title:t.title,artist:t.artist})),sourceIds:[...cfg.sourceIds],enabled:cfg.enabled,mode:state.mode,autoDjReady:state.autoDjReady};
 }
 approvedRows(cfg,cat){check(cfg.sourceIds.length>0&&cfg.sourceIds.every(id=>cat.has(id)),409,'no_approved_program');return cfg.sourceIds.map(id=>cat.get(id));}
 async handle(name,auth,body,bridge,reauthorize){
  if(name==='auto_get')return {code:200,body:await this.view(auth,bridge)};
  if(name==='auto_put'){
   check(!this.lock,409,'autodj_busy');const p=json(body);check(p&&Object.keys(p).sort().join(',')==='revision,sourceIds'&&REV.test(p.revision||'')&&uniqueSources(p.sourceIds),400,'invalid_plan');
   this.lock=true;
   try{
    const {cfg,cat}=await this.getSnapshot(auth);check(p.revision===cfg.revision,409,'revision_conflict');
    check(p.sourceIds.every(id=>cat.has(id)),403,'autodj_rights_required');
    const current=await reauthorize();check(current.sessionValid&&current.isDJ&&current.uid===auth.uid&&current.sid===auth.sid,403,'forbidden');
    const fresh=parseCatalog(await this.adapter.catalog(current));check(p.sourceIds.every(id=>fresh.has(id)),403,'autodj_rights_required');
    // This is persistence of a plan, never a live change or media assignment in AzuraCast.
    const saved=parsePlan(await this.adapter.compareAndSet(current,cfg.revision,[...p.sourceIds]));
    check(same(saved.sourceIds,p.sourceIds)&&saved.revision!==cfg.revision,503,'persistence_unconfirmed');
    const readback=parsePlan(await this.adapter.read(current));check(readback.revision===saved.revision&&same(readback.sourceIds,saved.sourceIds),503,'persistence_unconfirmed');
    const state=await bridge.status(current);return {code:200,body:{status:'ok',saved:true,revision:readback.revision,draftReady:readback.sourceIds.length>0&&readback.sourceIds.every(id=>fresh.has(id)),appliedRevision:readback.appliedRevision??null,appliedSourceIds:readback.appliedSourceIds??[],sourceIds:readback.sourceIds,autoDjReady:state.autoDjReady,mode:state.mode}};
   }finally{this.lock=false;}
  }
  check(name==='auto_activate',405,'method_not_allowed');
  const p=json(body);check(p&&Object.keys(p).every(k=>k==='revision'||k==='leaseId')&&REV.test(p.revision||'')&&(p.leaseId===undefined||UUID.test(p.leaseId)),400,'invalid_activation');
  check(!this.lock&&!bridge.transitioning&&!bridge.reservation&&!bridge.closing,409,'autodj_busy');
  const lease=bridge.active;
  check(lease?owner(lease,auth)&&p.leaseId===lease.id:p.leaseId===undefined,409,'lease_conflict');
  this.lock=true;bridge.transitioning=true;
  let prepared=null,committed=false,released=false;
  try{
   const initialState=await bridge.status(auth);check(lease?initialState.mode==='live'&&initialState.ownLease===true&&initialState.leaseId===lease.id&&bridge.active===lease:initialState.mode==='off'&&!initialState.ownLease&&!bridge.active,409,'signal_state_not_coherent');
   const {cfg,cat}=await this.getSnapshot(auth);check(cfg.revision===p.revision,409,'revision_conflict');
   const rows=this.approvedRows(cfg,cat);
   // No mutation when empty/unapproved. Adapter must implement prepare as isolated reversible transaction,
   // never enable any rejected track. Real adapter is not configured in this candidate server.
   prepared=await this.adapter.prepare(auth,{revision:cfg.revision,sourceIds:[...cfg.sourceIds],media:rows.map(t=>({id:t.id,mediaId:t.mediaId,sha256:t.sha256}))});
   check(prepared&&await this.adapter.verifyPrepared(prepared),503,'autodj_prepare_unconfirmed');
   const current=await reauthorize();check(current.sessionValid&&current.isDJ&&current.uid===auth.uid&&current.sid===auth.sid,403,'forbidden');
   const fresh=await this.getSnapshot(current);check(fresh.cfg.revision===cfg.revision&&same(fresh.cfg.sourceIds,cfg.sourceIds),409,'revision_conflict');
   const rowsNow=this.approvedRows(fresh.cfg,fresh.cat);check(same(rows.map(x=>[x.id,x.mediaId,x.sha256]),rowsNow.map(x=>[x.id,x.mediaId,x.sha256])),403,'autodj_rights_changed');
   // A playlist ready/committed while live source remains preferred, and independent config readback.
   if(lease){const stillLive=await bridge.status(current);check(stillLive.mode==='live'&&stillLive.ownLease===true&&stillLive.leaseId===lease.id&&bridge.active===lease,409,'live_not_confirmed');}
   await this.adapter.commit(prepared);
   check(await this.adapter.verifyCommitted(prepared),503,'autodj_commit_unconfirmed');committed=true;
   const finalAuth=await reauthorize();check(finalAuth.sessionValid&&finalAuth.isDJ&&finalAuth.uid===auth.uid&&finalAuth.sid===auth.sid,403,'forbidden');
   const final=await this.getSnapshot(finalAuth);check(final.cfg.revision===cfg.revision&&same(final.cfg.sourceIds,cfg.sourceIds),409,'revision_conflict');
   check(same(rows.map(x=>[x.id,x.mediaId,x.sha256]),this.approvedRows(final.cfg,final.cat).map(x=>[x.id,x.mediaId,x.sha256])),403,'autodj_rights_changed');
   check(await this.adapter.verifyCommitted(prepared),503,'autodj_pre_release_queue_unconfirmed');
   // Never stop another session. If lease independently expired, don't re-open it.
   if(lease){const stillLive=await bridge.status(finalAuth);check(stillLive.mode==='live'&&stillLive.ownLease===true&&stillLive.leaseId===lease.id&&bridge.active===lease,409,'live_lost_before_release');}
   if(lease&&bridge.active===lease){await bridge.release(lease,'autodj_selected');released=true;}
   check(!bridge.active&&!bridge.closing&&!bridge.poisoned,503,'lease_release_unconfirmed');
   const proof=await this.adapter.proveAuto(prepared);check(proof===true,503,'autodj_signal_unconfirmed');
   return {code:200,body:{status:'ok',mode:'auto',autoDjReady:true,ownLease:false}};
  }catch(e){
   // Before a successful lease release, compensate only our prepare/commit if adapter CAS allows.
   // After release never resurrect old live or unapproved playlist. Report uncertainty instead.
   if(prepared&&!released){try{await this.adapter.rollback(prepared,{committed});}catch{throw err(503,'autodj_rollback_unconfirmed');}}
   throw e;
  }finally{this.lock=false;bridge.transitioning=false;}
 }
}
