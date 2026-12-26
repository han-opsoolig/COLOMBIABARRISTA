// Test-only module copy with deterministic dummy stage policy. Actual Worker has no runtime override.
import {mkdtempSync,copyFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const dir=mkdtempSync(join(tmpdir(),'cb-stage-fixture-'));
const src=fileURLToPath(new URL('./',import.meta.url));
const h=id=>createHash('sha256').update('cb-stage-uid-v1/'+id).digest('base64url');
const fixture={origin:'https://preview-fixture.example.workers.dev',ref:'abcdefghijklmnopqrst',provider:'https://abcdefghijklmnopqrst.supabase.co',allowed:[h('11111111-1111-4111-8111-111111111111'),h('22222222-2222-4222-8222-222222222222')]};
let m;
try{
 for(const f of ['game-profile-worker.mjs','game-stage-lab.mjs'])copyFileSync(join(src,f),join(dir,f));
 writeFileSync(join(dir,'game-stage-policy.mjs'),'export const STAGE_POLICY='+JSON.stringify(fixture)+';');
 m=await import(pathToFileURL(join(dir,'game-profile-worker.mjs')).href);
}finally{rmSync(dir,{recursive:true,force:true});}
export const handleGameProfile=m.handleGameProfile,ColombiaBarristaGameDeviceRegistry=m.ColombiaBarristaGameDeviceRegistry,handleStageOnlyRequest=m.handleStageOnlyRequest;
