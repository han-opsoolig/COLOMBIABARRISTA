import {test} from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,lstatSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
import {DriveAutoDJCache} from './drive-autodj-cache.mjs';

for(const kind of ['drive','upload']) test(kind+': one explicit synthetic selection, exact content and safe retirement',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cb08-preview-cache-')),mediaDir=join(root,'preview-media'),cacheDB=join(root,'preview-index.db');
 mkdirSync(mediaDir,{mode:0o700});
 const bytes=Buffer.from('fixture bytes, not audio'),sha=createHash('sha256').update(bytes).digest('hex');
 const id=kind==='upload'?'22222222-2222-4222-8222-222222222222':'drv_'+Buffer.from(sha,'hex').toString('base64url'),s={uid:'fixture-owner',sessionValid:true,isDJ:true};
 const now=1700000000000,row={id,sourceSha256:sha,sourceSize:bytes.length,format:'mp3',version:'1',status:'approved_broadcast',ownerUid:s.uid,allowLocalPlayback:true,allowAutoDJ:true,rights:{composition:true,recording:true,internetRadioColombia:true,evidenceRef:'synthetic fixture',sourceSha256:sha,validUntil:now+3600000}};
 if(kind==='upload')Object.assign(row,{sourceKind:'upload',uploadId:id,uploadReviewStatus:'approved_local_playback',uploadOwnerUid:s.uid,uploadSha256:sha,uploadSize:bytes.length});
 let reads=0,indexes=0,retired=0,queued=true,permission=true,mapping=null,path='';
 const provider={catalog:async()=>permission?[row]:[],checkedBytes:async()=>{reads++;return {bytes,entry:row,detectedFormat:'mp3'};}};
 const azura={
  confirmIsolation:async()=>true,
  registerExisting:async x=>{indexes++;path=x.path;const st=lstatSync(path);mapping={stationId:7,mediaId:71,uniqueId:'fixture-unique',songId:'fixture-song',size:st.size,mtime:1,path,privateOnly:true,samePhysicalFile:true,otherConsumers:false};return mapping;},
  inspect:async()=>mapping,isUnreferenced:async()=>!queued,retire:async()=>{retired++;return true;}
 };
 const config={enabled:true,environment:'preview',syntheticOnly:true,exclusiveWindow:true,projectURL:'https://gltchebgbopeppejhevi.supabase.co',shortcode:'cb08-preview',stationID:7,playlistID:9,playlistName:'CB08 QA fixture',mediaDir,cacheDB,syntheticSHA256:[sha]};
 const cache=new DriveAutoDJCache({config,provider,azura,clock:()=>now});
 try{
  permission=false;await assert.rejects(cache.materializeSelected(s,id),/rights_or_synthetic_gate/);assert.equal(reads,0);
  permission=true;if(kind==='upload'){row.uploadReviewStatus='pending_review';await assert.rejects(cache.materializeSelected(s,id),/rights_or_synthetic_gate/);assert.equal(reads,0);row.uploadReviewStatus='approved_local_playback';row.uploadSha256='0'.repeat(64);await assert.rejects(cache.materializeSelected(s,id),/rights_or_synthetic_gate/);assert.equal(reads,0);row.uploadSha256=sha;}
  const lease=await cache.materializeSelected(s,id);assert.equal(lease.mediaId,71);assert.equal(lease.mediaSha256,sha);assert.equal(await cache.verifyLease(lease,row,s),true);
  assert.deepEqual(await cache.materializeSelected(s,id),lease);assert.equal(reads,1);assert.equal(indexes,1);
  const another={uid:'fixture-other-dj',sessionValid:true,isDJ:true};
  const originalRights=row.rights;
  row.rights={...originalRights,recording:false};assert.equal(await cache.verifyLease(lease,row,s),false);
  row.rights=originalRights;assert.equal(await cache.verifyLease(lease,row,another),false);if(kind==='upload')assert.equal(await cache.verifyLease(lease,row,{...another,isAdmin:true}),false);
  assert.equal(await cache.verifyLease(lease,row,{...s,sessionValid:false}),false);
  await assert.rejects(cache.retire(another,id),/retirement_forbidden/);assert.equal(retired,0);
  assert.equal(await cache.readLease(id)!==null,true);
  await assert.rejects(cache.retire(s,id),/active_or_queued_media_preserved/);assert.equal(retired,0);assert.equal(existsSync(path),true);
  queued=false;permission=false;assert.equal(await cache.retire(s,id),true);assert.equal(await cache.readLease(id),null);assert.equal(existsSync(path),false);assert.equal(retired,1);
 }finally{cache.close();rmSync(root,{recursive:true,force:true});}
});
