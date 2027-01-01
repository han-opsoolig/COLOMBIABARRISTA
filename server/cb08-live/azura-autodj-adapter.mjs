// AzuraCast 0.24.1 candidate, disabled until dedicated playlist + editorial registry + isolated QA.
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
const err=(code,status)=>Object.assign(Error(status),{code,status});
const req=(ok,code,status)=>{if(!ok)throw err(code,status);};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=a=>[...a].sort((a,b)=>a-b);
const positive=x=>Number.isSafeInteger(x)&&x>0;
export class DurablePlan {
 constructor(path){req(typeof path==='string'&&path.startsWith('/'),500,'durable_absolute_path_required');this.db=new DatabaseSync(path);this.db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS plan(id INTEGER PRIMARY KEY CHECK(id=1),revision TEXT NOT NULL,ids TEXT NOT NULL,enabled INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS operation(id INTEGER PRIMARY KEY CHECK(id=1),ticket TEXT NOT NULL,state TEXT NOT NULL);');this.db.prepare('INSERT OR IGNORE INTO plan(id,revision,ids,enabled) VALUES (1,?,?,0)').run(randomUUID(), '[]');this.tx(()=>{const columns=new Set(this.db.prepare('PRAGMA table_info(plan)').all().map(x=>x.name));if(!columns.has('applied_revision'))this.db.exec('ALTER TABLE plan ADD COLUMN applied_revision TEXT');if(!columns.has('applied_ids'))this.db.exec("ALTER TABLE plan ADD COLUMN applied_ids TEXT NOT NULL DEFAULT '[]'");});}
 close(){this.db.close();}
 tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const val=fn();this.db.exec('COMMIT');return val;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 read(){const p=this.db.prepare('SELECT * FROM plan').get();return {revision:p.revision,sourceIds:JSON.parse(p.ids),enabled:p.enabled===1,appliedRevision:p.applied_revision,appliedSourceIds:JSON.parse(p.applied_ids)};}
 pending(){return this.db.prepare('SELECT * FROM operation').get();}
 cas(rev,ids){return this.tx(()=>{req(!this.pending(),409,'reconciliation_required');const result=this.db.prepare('UPDATE plan SET revision=?,ids=? WHERE revision=?').run(randomUUID(),JSON.stringify(ids),rev);req(result.changes===1,409,'revision_conflict');return this.read();});}
 claim(rev){return this.tx(()=>{req(this.read().revision===rev&&!this.pending(),409,'operation_conflict');const id=randomUUID();this.db.prepare('INSERT INTO operation VALUES (1,?,?)').run(id,'claimed');return id;});}
 mark(id,state){const result=this.db.prepare('UPDATE operation SET state=? WHERE ticket=?').run(JSON.stringify(state),id);req(result.changes===1,409,'operation_conflict');}
 finish(id,rev,enabled,{applied=false}={}){this.tx(()=>{const p=this.read();req(this.pending()?.ticket===id&&p.revision===rev,409,'operation_conflict');if(applied){req(enabled&&p.sourceIds.length>0,409,'applied_unconfirmed');this.db.prepare('UPDATE plan SET enabled=1,applied_revision=?,applied_ids=?').run(rev,JSON.stringify(p.sourceIds));}else if(!enabled){this.db.prepare("UPDATE plan SET enabled=0,applied_revision=NULL,applied_ids='[]'").run();}else{this.db.prepare('UPDATE plan SET enabled=1').run();}this.db.prepare('DELETE FROM operation WHERE ticket=?').run(id);});}
}
export class AzuraAutoAdapter {
 constructor({baseURL,apiKey,stationID,playlistID,playlistName,store,catalog,prove,fetcher=fetch,exclusiveWindow=false}){
  const u=new URL(baseURL);req(u.protocol==='https:'||u.hostname==='127.0.0.1',500,'invalid_azura_origin');
  req(positive(stationID)&&positive(playlistID)&&playlistID>2&&typeof playlistName==='string'&&playlistName.length>0&&exclusiveWindow===true,500,'dedicated_exclusive_playlist_required');
  req(typeof apiKey==='string'&&apiKey.length>0&&store instanceof DurablePlan&&typeof catalog==='function'&&typeof prove==='function',500,'missing_server_config');
  Object.assign(this,{base:u.origin,apiKey,stationID,playlistID,playlistName,store,editorial:catalog,proof:prove,fetcher});
 }
 async api(path,method='GET',body){const r=await this.fetcher(this.base+'/api/station/'+this.stationID+path,{method,headers:{'X-API-Key':this.apiKey,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(8000)});req(r.ok,503,'azura_http_'+r.status);const rd=r.body?.getReader();req(rd,503,'azura_response_missing');let n=0,parts=[];try{while(true){const x=await rd.read();if(x.done)break;n+=x.value.length;if(n>2097152){await rd.cancel();throw err(503,'azura_response_limit');}parts.push(Buffer.from(x.value));}return JSON.parse(Buffer.concat(parts).toString('utf8'));}finally{rd.releaseLock();}}
 async catalog(auth){const rows=await this.editorial(auth);req(Array.isArray(rows)&&rows.every(r=>r.allowAutoDJ===true&&positive(r.mediaId)&&typeof r.uniqueId==='string'&&typeof r.songId==='string'&&positive(r.size)&&positive(r.mtime)),503,'editorial_mapping_invalid');return rows;}
 async read(){return this.store.read();}
 async compareAndSet(auth,rev,ids){return this.store.cas(rev,ids);}
 path(s=''){return '/playlist/'+this.playlistID+s;}
 async target(){
  const p=await this.api(this.path());
  req(p.id===this.playlistID&&p.name===this.playlistName&&p.source==='songs'&&p.order==='sequential'&&p.type==='default'&&typeof p.is_enabled==='boolean',503,'dedicated_target_mismatch');
  const all=await this.api('/playlists?rowCount=1000');const items=Array.isArray(all)?all:all.rows;req(Array.isArray(items)&&(!Number.isFinite(all.total)||all.total===items.length)&&items.some(x=>x.id===this.playlistID)&&items.every(x=>x.id===this.playlistID||x.is_enabled===false),409,'other_enabled_or_incomplete_playlist_inventory');return p;
 }
 async order(){const rows=await this.api(this.path('/order'));req(Array.isArray(rows),503,'order_invalid');const order=rows.map(r=>({assoc:r.id,media:r.media?.id,weight:r.weight}));req(order.every(x=>positive(x.assoc)&&positive(x.media)&&positive(x.weight))&&['assoc','media','weight'].every(k=>new Set(order.map(x=>x[k])).size===order.length),409,'ambiguous_order');return order.sort((a,b)=>a.weight-b.weight);}
 async media(id){const m=await this.api('/file/'+id);req(m.id===id&&Array.isArray(m.playlists)&&m.playlists.every(p=>positive(p.id)&&p.count===1&&!p.folder)&&new Set(m.playlists.map(p=>p.id)).size===m.playlists.length,409,'ambiguous_media_membership');return {id,uniqueId:m.unique_id,songId:m.song_id,size:m.size,mtime:m.mtime,lists:sorted(m.playlists.map(p=>p.id))};}
 approvedMatch(m,r){return m.uniqueId===r.uniqueId&&m.songId===r.songId&&m.size===r.size&&m.mtime===r.mtime;}
 async snapshot(ids){const p=await this.target(),order=await this.order();const files=[];for(const id of sorted(new Set([...ids,...order.map(x=>x.media)]))){files.push(await this.media(id));}req(order.every(x=>files.find(f=>f.id===x.media)?.lists.includes(this.playlistID))&&files.filter(f=>f.lists.includes(this.playlistID)).length===order.length,409,'membership_order_disagreement');return {enabled:p.is_enabled,order,files};}
 async check(t){const now=await this.snapshot(t.ids);req(eq(now,t.last),409,'external_change_reconciliation_required');return now;}
 mark(t,phase){this.store.mark(t.ticket,{phase,revision:t.revision,before:t.before,last:t.last,desired:t.desired,ids:t.ids});}
 async write(t,path,body,method='PUT'){const old=await this.check(t);this.mark(t,'before_write:'+path);await this.api(path,method,body);const next=await this.snapshot(t.ids);
  const mediaMatch=path.match(/^\/file\/(\d+)$/), fileId=mediaMatch?Number(mediaMatch[1]):null;
  req(eq(old.files.map(({lists,...x})=>x),next.files.map(({lists,...x})=>x)),409,'media_changed_during_write');
  req(old.files.every(f=>eq(next.files.find(x=>x.id===f.id).lists,f.id===fileId?sorted(body.playlists):f.lists)),409,'unexpected_membership_change');
  if(fileId){req(next.enabled===old.enabled&&eq(next.order.filter(x=>x.media!==fileId),old.order.filter(x=>x.media!==fileId)),409,'unexpected_order_change');}
  else if(path.endsWith('/order')){req(next.enabled===old.enabled&&eq(sorted(next.order.map(x=>x.assoc)),sorted(old.order.map(x=>x.assoc)))&&next.order.every(x=>body.order[x.assoc]===x.weight&&old.order.find(y=>y.assoc===x.assoc)?.media===x.media),409,'unexpected_order_change');}
  else if(path.endsWith('/toggle')){req(next.enabled!==old.enabled&&eq(next.order,old.order),409,'unexpected_toggle_change');}
  else {req(eq(next,old),409,'unexpected_queue_change');}
  t.last=next;this.mark(t,'verified_readback:'+path);}
 async setMembership(t,id,want){const cur=t.last.files.find(x=>x.id===id);const lists=sorted([...cur.lists.filter(x=>x!==this.playlistID),...(want?[this.playlistID]:[])]);if(eq(cur.lists,lists))return;await this.write(t,'/file/'+id,{playlists:lists});req(eq(t.last.files.find(x=>x.id===id).lists,lists),503,'membership_unconfirmed');}
 async setOrder(t,desired,weights){const map={};desired.forEach((id,i)=>{const row=t.last.order.find(x=>x.media===id);req(row,503,'missing_assoc');map[row.assoc]=weights?.[i]??i+1;});req(Object.keys(map).length===t.last.order.length,503,'order_set_mismatch');await this.write(t,this.path('/order'),{order:map});req(eq(t.last.order.map(x=>x.media),desired)&&eq(t.last.order.map(x=>x.weight),weights??desired.map((_,i)=>i+1)),503,'order_unconfirmed');}
 async prepare(auth,plan){
  const rows=await this.catalog(auth),resolved=plan.media.map(m=>rows.find(r=>r.id===m.id&&r.mediaId===m.mediaId&&r.sha256===m.sha256));req(resolved.every(Boolean)&&new Set(resolved.map(r=>r.mediaId)).size===resolved.length&&resolved.length>0,403,'rights_required');
  const desired=resolved.map(r=>r.mediaId),before=await this.snapshot(desired);
  req(resolved.every(r=>this.approvedMatch(before.files.find(m=>m.id===r.mediaId),r)),409,'media_mapping_changed');
  req(!before.enabled||!!this.store.read().appliedRevision&&eq(before.order.map(x=>x.media),desired),409,'enabled_target_requires_safe_window');
  const t={ticket:this.store.claim(plan.revision),revision:plan.revision,before,last:before,auth,ids:before.files.map(f=>f.id),desired,rows:resolved};this.mark(t,'snapshot');
  try{
    if(!before.enabled){for(const f of before.files)await this.setMembership(t,f.id,desired.includes(f.id));await this.setOrder(t,desired);await this.write(t,this.path('/reshuffle'));}
    req(eq(t.last.order.map(x=>x.media),desired),503,'prepare_unconfirmed');this.mark(t,'prepared');return t;
  }catch(e){try{await this.rollback(t);}catch{}throw e;}
 }
 async assertQueue(t){const all=await this.api('/queue?rowCount=1000'),rows=Array.isArray(all)?all:all.rows;const ids=new Set(t.rows.map(r=>r.songId));req(Array.isArray(rows)&&(!Number.isFinite(all.total)||all.total===rows.length)&&rows.every(r=>r.is_played===false&&r.playlist===this.playlistName&&r.playlist_source==='songs'&&r.is_request===false&&(!r.autodj_custom_uri)&&ids.has(r.song?.id)),409,'unsafe_station_queue');return true;}
 async verifyPrepared(t){await this.check(t);return eq(t.last.order.map(x=>x.media),t.desired);}
 async commit(t){await this.check(t);await this.assertQueue(t);if(!t.last.enabled)await this.write(t,this.path('/toggle'));req(t.last.enabled,503,'enable_unconfirmed');this.mark(t,'committed');}
 async verifyCommitted(t){await this.check(t);return t.last.enabled&&eq(t.last.order.map(x=>x.media),t.desired)&&await this.assertQueue(t);}
 async rollback(t){await this.check(t);if(t.last.enabled&&!t.before.enabled){await this.write(t,this.path('/toggle'));req(!t.last.enabled,503,'disable_unconfirmed');}if(!t.before.enabled){for(const f of t.before.files)await this.setMembership(t,f.id,f.lists.includes(this.playlistID));await this.setOrder(t,t.before.order.map(x=>x.media),t.before.order.map(x=>x.weight));}req(t.last.enabled===t.before.enabled&&eq(t.last.files.map(f=>f.lists),t.before.files.map(f=>f.lists)),503,'rollback_unconfirmed');this.store.finish(t.ticket,t.revision,t.before.enabled);}
 async proveAuto(t){await this.check(t);const ok=await this.proof({stationID:this.stationID,playlistID:this.playlistID,approvedSongIds:t.rows.map(r=>r.songId),approvedSources:t.rows.map(r=>({id:r.id,mediaId:r.mediaId,sha256:r.sha256,songId:r.songId})),auth:t.auth});if(ok===true){this.store.finish(t.ticket,t.revision,true,{applied:true});return true;}this.mark(t,'signal_unconfirmed_reconciliation_required');return false;}
}
