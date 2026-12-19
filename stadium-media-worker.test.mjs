import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleStadiumMedia} from './stadium-media-worker.mjs';
const root='https://colombiabarrista.com.co';
const published='/estadios-media/test-venue/v1/model.glb';
const key='publicados/test-venue/v1/model.glb';
const revision={size:10,etag:'test',httpEtag:'"test"'};
const bytes=new TextEncoder().encode('abcdefghij');
const releases={'test-venue':['v1']};
const bucket={
  async head(k){ return k===key?revision:null; },
  async get(k,{range,onlyIf}) {
    assert.equal(k,key);
    assert.equal(onlyIf.etagMatches,'test');
    return {body:range?bytes.slice(range.offset,range.offset+range.length):bytes};
  }
};
const get=(path=published, options={})=>handleStadiumMedia(new Request(root+path,options),bucket,releases);
test('unrelated site routes and Montanini are untouched',async()=>{
  assert.equal(await get('/tarjetas/montanini/model.glb'),null);
  assert.equal(await get('/radio/'),null);
});
test('does not expose unapproved or maladapted object keys',async()=>{
  for(const route of ['/estadios-media','/estadios-media/test-venue/v2/model.glb','/estadios-media/test-venue/v1/credits.json','/estadios-media/private/v1/model.glb','/estadios-media/test-venue/v1/model%2Eglb'])
    assert.equal((await get(route)).status,404);
  assert.equal((await handleStadiumMedia(new Request(root+published),bucket)).status,404);
});
test('serves type, HEAD, conditional GET and content',async()=>{
  let response=await get(published,{method:'HEAD'});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Content-Length'),'10');
  assert.equal(response.headers.get('Content-Type'),'model/gltf-binary');
  assert.equal(await response.text(),'');
  response=await get(published,{headers:{'If-None-Match':'W/"test"'}});
  assert.equal(response.status,304);
  assert.equal(await (await get()).text(),'abcdefghij');
});
test('bounded range including suffix and unsatisfiable reads',async()=>{
  const a=await get(published,{headers:{Range:'bytes=1-2'}});
  assert.equal(a.status,206);
  assert.equal(a.headers.get('Content-Range'),'bytes 1-2/10');
  assert.equal(await a.text(),'bc');
  assert.equal(await (await get(published,{headers:{Range:'bytes=-3'}})).text(),'hij');
  assert.equal((await get(published,{headers:{Range:'bytes=12-15'}})).status,416);
  assert.equal((await get(published,{headers:{Range:'bytes=1-2','If-Range':'"other"'}})).status,200);
  assert.equal((await get(published,{method:'POST'})).status,405);
});
