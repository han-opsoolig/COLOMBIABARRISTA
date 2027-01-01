// Additive CB08 PR62 candidate. No I/O on import. Preview-only, synthetic-only;
// official provider and a verified, dedicated AzuraCast media adapter are injected.
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {constants,createReadStream,existsSync,lstatSync,realpathSync,chmodSync,statfsSync} from 'node:fs';
import {open,unlink} from 'node:fs/promises';
import {dirname,join,isAbsolute} from 'node:path';

const SHA=/^[a-f0-9]{64}$/;
const DRIVE_ID=/^drv_[A-Za-z0-9_-]{43}$/;
const UPLOAD_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ID={test:id=>DRIVE_ID.test(id)||UPLOAD_ID.test(id)};
const canonicalSource=r=>DRIVE_ID.test(r.id)?(r.sourceKind===undefined||r.sourceKind==='drive')&&r.id==='drv_'+Buffer.from(r.sourceSha256,'hex').toString('base64url'):UPLOAD_ID.test(r.id)&&r.sourceKind==='upload'&&r.uploadId===r.id&&r.uploadReviewStatus==='approved_local_playback'&&r.ownerUid===r.uploadOwnerUid&&r.sourceSha256===r.uploadSha256&&r.sourceSize===r.uploadSize&&['mp3','wav'].includes(r.format);
const FMT=new Set(['mp3','aac','m4a','wav','ogg','flac']);
const TTL=30*60*1000, MAX_BYTES=64*1024*1024, MAX_TRACK=32*1024*1024, MAX_ENTRIES=8, MIN_FREE=64*1024*1024;
const good=(x,s)=>{if(!x)throw Error(s);};
const pos=x=>Number.isSafeInteger(x)&&x>0;
const str=x=>typeof x==='string'&&x.length>0&&x.length<=200&&!/[\x00-\x1f\x7f]/.test(x);
function privatePath(p,directory){
 good(typeof p==='string'&&isAbsolute(p)&&realpathSync(p)===p,'canonical_path_required');
 const st=lstatSync(p);good(!st.isSymbolicLink()&&(directory?st.isDirectory():st.isFile())&&(st.mode&0o077)===0,'private_path_required');
 return st;
}
const sourceIdentity=(r,s,clock,allowed)=>Boolean(r&&ID.test(r.id||'')&&SHA.test(r.sourceSha256||'')&&canonicalSource(r)&&pos(r.sourceSize)&&r.sourceSize<=MAX_TRACK&&/^[0-9]+$/.test(r.version||'')&&FMT.has(r.format)&&r.status==='approved_broadcast'&&r.revokedAt==null&&r.allowLocalPlayback===true&&r.allowAutoDJ===true&&str(r.ownerUid)&&(r.sourceKind!=='upload'||r.ownerUid===s.uid)&&(r.ownerUid===s.uid||r.sharedWithDJ===true||s.isAdmin===true)&&r.rights?.composition===true&&r.rights?.recording===true&&r.rights?.internetRadioColombia===true&&str(r.rights.evidenceRef)&&r.rights.sourceSha256===r.sourceSha256&&Number.isSafeInteger(r.rights.validUntil)&&r.rights.validUntil>clock()&&allowed.has(r.sourceSha256));
const sameSource=(a,b)=>a.id===b.id&&a.sourceSha256===b.sourceSha256&&a.sourceSize===b.sourceSize&&a.version===b.version&&a.format===b.format&&a.ownerUid===b.ownerUid&&a.sourceKind===b.sourceKind&&a.uploadId===b.uploadId&&a.uploadOwnerUid===b.uploadOwnerUid&&a.uploadSha256===b.uploadSha256&&a.uploadSize===b.uploadSize&&a.uploadReviewStatus===b.uploadReviewStatus;
function auth(s){good(s?.isDJ===true&&s.sessionValid===true&&str(s.uid),'dj_session_required');}
async function shaFile(p){
 const st=lstatSync(p);good(st.isFile()&&!st.isSymbolicLink()&&st.nlink===1&&st.size<=MAX_TRACK&&(st.mode&0o077)===0,'cache_file_invalid');
 const fd=await open(p,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const before=await fd.stat();good(before.dev===st.dev&&before.ino===st.ino,'cache_file_changed');
  const h=createHash('sha256');for await(const chunk of createReadStream(p,{fd:fd.fd,autoClose:false}))h.update(chunk);
  const after=await fd.stat(),current=lstatSync(p);
  good(before.dev===after.dev&&before.ino===after.ino&&before.size===after.size&&before.mtimeMs===after.mtimeMs&&current.dev===after.dev&&current.ino===after.ino,'cache_file_changed');
  return {sha:h.digest('hex'),size:after.size,mtime:after.mtimeMs,dev:after.dev,ino:after.ino};
 }finally{await fd.close();}
}
const sameFile=(a,b)=>a.sha===b.sha&&a.size===b.size&&a.dev===b.dev&&a.ino===b.ino&&a.mtime===b.mtime;
const publicLease=m=>Object.freeze({stationId:m.stationId,playlistId:m.playlistId,sourceSha256:m.sourceSha256,sourceSize:m.sourceSize,sourceVersion:m.sourceVersion,mediaSha256:m.mediaSha256,mediaId:m.mediaId,uniqueId:m.uniqueId,songId:m.songId,size:m.size,mtime:m.mtime,createdAt:m.createdAt,expiresAt:m.expiresAt});

export class DriveAutoDJCache {
 constructor({config,provider,azura,clock=Date.now}={}){
  const c=config;
  good(c?.enabled===true&&c.environment==='preview'&&c.syntheticOnly===true&&c.exclusiveWindow===true&&typeof c.shortcode==='string'&&/^[a-z0-9_-]{6,60}$/.test(c.shortcode)&&c.shortcode!=='colombiabarrista'&&c.projectURL==='https://gltchebgbopeppejhevi.supabase.co'&&pos(c.stationID)&&c.stationID>1&&pos(c.playlistID)&&c.playlistID>2&&typeof c.playlistName==='string'&&c.playlistName.startsWith('CB08 QA '),'staging_gate_closed');
  good(Array.isArray(c.syntheticSHA256)&&c.syntheticSHA256.length<=MAX_ENTRIES&&c.syntheticSHA256.every(x=>SHA.test(x)),'synthetic_allowlist_required');
  good(typeof provider?.catalog==='function'&&typeof provider?.checkedBytes==='function'&&['confirmIsolation','registerExisting','inspect','retire','isUnreferenced'].every(k=>typeof azura?.[k]==='function'),'approved_adapters_required');
  privatePath(c.mediaDir,true);privatePath(dirname(c.cacheDB),true);
  good(dirname(c.cacheDB)!==c.mediaDir&&c.cacheDB.includes('preview')&&c.mediaDir.includes('preview'),'isolated_paths_required');
  if(existsSync(c.cacheDB))privatePath(c.cacheDB,false);
  const db=new DatabaseSync(c.cacheDB);
  chmodSync(c.cacheDB,0o600);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS leases(id TEXT PRIMARY KEY,source_sha TEXT UNIQUE NOT NULL,bytes INTEGER NOT NULL CHECK(bytes>0),state TEXT NOT NULL CHECK(state IN ('reserved','registered','ready','reconciling')),record TEXT NOT NULL);");
  this.db=db;this.c=c;this.provider=provider;this.azura=azura;this.clock=clock;this.allowed=new Set(c.syntheticSHA256);this.busy=false;
 }
 close(){this.db.close();}
 tx(f){this.db.exec('BEGIN IMMEDIATE');try{const x=f();this.db.exec('COMMIT');return x;}catch(e){this.db.exec('ROLLBACK');throw e;}}
 path(r){good(SHA.test(r.sourceSha256)&&FMT.has(r.format),'invalid_source_id');return join(this.c.mediaDir,r.sourceSha256+'.'+r.format);}
 free(bytes){const x=statfsSync(this.c.mediaDir,{bigint:true});good(x.bavail*x.bsize>=BigInt(bytes+MIN_FREE),'cache_disk_reserve');}
 async isolate(){good(await this.azura.confirmIsolation({stationId:this.c.stationID,playlistId:this.c.playlistID,playlistName:this.c.playlistName,mediaDir:this.c.mediaDir})===true,'station_isolation_unconfirmed');}
 get(id){const x=this.db.prepare('SELECT state,record FROM leases WHERE id=?').get(id);return x?{state:x.state,record:JSON.parse(x.record)}:null;}
 write(id,state,r){good(this.db.prepare('UPDATE leases SET state=?,record=? WHERE id=?').run(state,JSON.stringify(r),id).changes===1,'lease_missing');}
 async approved(session,id){
  auth(session);good(ID.test(id),'invalid_source_id');const all=await this.provider.catalog(session);
  good(Array.isArray(all)&&all.length<=200,'catalog_invalid');const rows=all.filter(x=>x?.id===id);
  good(rows.length===1&&sourceIdentity(rows[0],session,this.clock,this.allowed),'rights_or_synthetic_gate');return rows[0];
 }
 // Explicit selection only; never bulk-prefetch. Failed/uncertain mutations retain reservations.
 async materializeSelected(session,id){
  good(!this.busy,'cache_busy');this.busy=true;
  try {
   await this.isolate();const row=await this.approved(session,id),now=this.clock();
   const old=this.get(id);
   if(old){good(old.state==='ready'&&await this.verifyLease(old.record,row,session),'reconciliation_required');return publicLease(old.record);}
   const p=this.path(row);this.free(row.sourceSize);
   const r={id,format:row.format,ownerUid:row.ownerUid,stationId:this.c.stationID,playlistId:this.c.playlistID,sourceSha256:row.sourceSha256,sourceVersion:row.version,sourceSize:row.sourceSize,createdAt:now,expiresAt:Math.min(now+TTL,row.rights.validUntil)};
   this.tx(()=>{
    const q=this.db.prepare('SELECT COUNT(*) AS n,COALESCE(SUM(bytes),0) AS bytes FROM leases').get();
    good(q.n<MAX_ENTRIES&&q.bytes+row.sourceSize<=MAX_BYTES,'global_cache_quota');
    good(!existsSync(p),'untracked_cache_file');
    this.db.prepare('INSERT INTO leases VALUES (?,?,?,?,?)').run(id,row.sourceSha256,row.sourceSize,'reserved',JSON.stringify(r));
   });
   let created=false,registered=false;
   try{
    const x=await this.provider.checkedBytes(session,row);
    good(x.bytes instanceof Uint8Array&&x.bytes.byteLength===row.sourceSize&&x.detectedFormat===row.format&&sameSource(row,x.entry)&&sourceIdentity(x.entry,session,this.clock,this.allowed),'source_changed');
    good(createHash('sha256').update(x.bytes).digest('hex')===row.sourceSha256,'source_integrity_failed');
    good(sameSource(row,await this.approved(session,id)),'rights_changed');
    this.free(row.sourceSize);
    const fd=await open(p,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);created=true;
    try{await fd.writeFile(x.bytes);await fd.sync();}finally{await fd.close();}
    const f=await shaFile(p);good(f.sha===row.sourceSha256&&f.size===row.sourceSize,'cache_integrity_failed');
    await this.isolate();good(sameSource(row,await this.approved(session,id)),'rights_changed');
    // registerExisting MUST index this very file, not upload/copy/transcode it. An
    // exception or lost network response is uncertain; keep journal and file.
    this.write(id,'registered',{...r,localFile:f});registered=true;
    const m=await this.azura.registerExisting(Object.freeze({...r,path:p,localFile:f}));
    good(m&&pos(m.mediaId)&&str(m.uniqueId)&&str(m.songId)&&pos(m.size)&&pos(m.mtime)&&m.size===f.size,'azura_index_unconfirmed');
    const record={...r,localFile:f,mediaSha256:f.sha,mediaId:m.mediaId,uniqueId:m.uniqueId,songId:m.songId,size:m.size,mtime:m.mtime};
    this.write(id,'registered',record);
    const fresh=await this.approved(session,id);good(sameSource(row,fresh)&&await this.verifyRegistered(record,fresh,session,true),'azura_readback_unconfirmed');
    this.write(id,'ready',record);
    return publicLease(record);
   }catch(e){
    if(!registered){
     // Only remove a file created by this reservation, before any index call.
     try{if(created)await unlink(p);this.db.prepare('DELETE FROM leases WHERE id=? AND state=?').run(id,'reserved');}catch{this.write(id,'reconciling',r);}
    }
    throw e;
   }
  }finally{this.busy=false;}
 }
 async readLease(id){const x=this.get(id);return x?.state==='ready'&&x.record.expiresAt>this.clock()?publicLease(x.record):null;}
 async verifyLease(lease,row,session){return this.verifyRegistered(lease,row,session,false);}
 async verifyRegistered(lease,row,session,registration){
  try{
   auth(session);await this.isolate();
   // Never trust an old catalogue row or a source/rights tuple cached by a caller.
   const fresh=await this.approved(session,row.id);
   good(sameSource(row,fresh)&&sourceIdentity(row,session,this.clock,this.allowed),'rights_or_owner_changed');
   const x=this.get(row.id),m=x?.record;
   good(m&&x.state===(registration?'registered':'ready')&&m.expiresAt>this.clock()&&m.expiresAt<=fresh.rights.validUntil&&m.ownerUid===fresh.ownerUid&&m.stationId===this.c.stationID&&m.playlistId===this.c.playlistID&&m.sourceSha256===fresh.sourceSha256&&m.sourceSize===fresh.sourceSize&&m.sourceVersion===fresh.version&&m.format===fresh.format&&m.mediaSha256===fresh.sourceSha256&&Object.entries(publicLease(m)).every(([key,value])=>lease?.[key]===value),'lease_mismatch');
   const p=this.path(m),exact=await shaFile(p),remote=await this.azura.inspect({stationId:m.stationId,playlistId:m.playlistId,mediaId:m.mediaId,path:p});
   good(sameFile(exact,m.localFile)&&remote?.stationId===m.stationId&&remote.mediaId===m.mediaId&&remote.uniqueId===m.uniqueId&&remote.songId===m.songId&&remote.size===m.size&&remote.mtime===m.mtime&&remote.path===p&&remote.privateOnly===true&&remote.samePhysicalFile===true&&remote.otherConsumers===false,'index_or_file_changed');
   // Recheck authoritative rights, owner and session after the asynchronous index
   // inspection, before handing a ready lease to the controller.
   const final=await this.approved(session,row.id);
   good(sameSource(fresh,final)&&m.expiresAt>this.clock()&&m.expiresAt<=final.rights.validUntil,'rights_or_owner_changed');
   const current=this.get(row.id);
   return current?.state===(registration?'registered':'ready')&&JSON.stringify(current.record)===JSON.stringify(m);
  }catch{return false;}
 }
 async authorizeRetirement(session,m){
  auth(session);
  // Ownership of the immutable reservation or a verified DJ administrator;
  // rights revocation must not prevent the authorized owner from retiring.
  good(str(m?.ownerUid)&&(m.ownerUid===session.uid||session.isAdmin===true),'retirement_forbidden');
  const rows=await this.provider.catalog(session);
  good(Array.isArray(rows)&&rows.length<=200,'dj_session_unconfirmed');
 }
 // Explicit cleanup, never on-air deletion or global queue mutation. A retirement
 // callback must detach only this cache ID in the dedicated playlist and prove no active decoder or queue references.
 async retire(session,id){
  auth(session);good(!this.busy,'cache_busy');this.busy=true;
  try{
   await this.isolate();const x=this.get(id);good(x?.state==='ready','reconciliation_required');
   const m=x.record;await this.authorizeRetirement(session,m);const p=this.path(m),f=await shaFile(p);good(sameFile(f,m.localFile),'cache_file_changed');
   good(this.db.prepare("UPDATE leases SET state='reconciling' WHERE id=? AND state='ready'").run(id).changes===1,'cache_busy');
   const proof=await this.azura.isUnreferenced({stationId:m.stationId,playlistId:m.playlistId,mediaId:m.mediaId,path:p});
   if(proof!==true){this.db.prepare("UPDATE leases SET state='ready' WHERE id=? AND state='reconciling'").run(id);throw Error('active_or_queued_media_preserved');}
   await this.authorizeRetirement(session,m);
   good(await this.azura.retire({stationId:m.stationId,playlistId:m.playlistId,mediaId:m.mediaId,path:p})===true,'retirement_unconfirmed');
   good(await this.azura.isUnreferenced({stationId:m.stationId,playlistId:m.playlistId,mediaId:m.mediaId,path:p})===true,'retirement_unconfirmed');
   good(sameFile(await shaFile(p),m.localFile),'cache_file_changed');
   await unlink(p);this.db.prepare('DELETE FROM leases WHERE id=? AND state=?').run(id,'reconciling');return true;
  }finally{this.busy=false;}
 }
}
