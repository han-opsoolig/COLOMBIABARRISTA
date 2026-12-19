'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const assetPath = process.env.MONTANINI_ASSET_DIR || __dirname;
const fixture = name => fs.readFileSync(path.join(assetPath, name));
const moduleSource = process.env.MONTANINI_RENDER_SOURCE || fixture('montanini-webgl.js').toString();
const moduleURL = 'data:text/javascript;base64,' + Buffer.from(moduleSource.replace(
  "new URL('./montanini-r01.glb', import.meta.url)",
  "new URL('https://example.invalid/montanini-r01.glb')")).toString('base64');

test('the public entry point mounts the interactive viewport and controls', () => {
  const html = process.env.MONTANINI_HTML_SOURCE || fixture('juego-de-barrismo.html').toString();
  const entry = process.env.MONTANINI_ENTRY_SOURCE || fixture('montanini-visor.js').toString();
  assert.match(html, /id="mont-canvas"/);
  assert.match(html, /src="\/montanini-visor\.js\?v=r01-2"/);
  for (const action of ['left','right','in','out','reset']) {
    assert.ok(html.includes('data-mont-action="' + action + '"'), action);
  }
  assert.match(entry, /import\('\.\/montanini-webgl\.js\?v=r01-2'\)/);
  assert.match(entry, /await mount\(canvas/);
});

test('without WebGL the real GLB renders, rotates, zooms and resets', async (t) => {
  const { mount } = await import(moduleURL);
  const glb = fixture('montanini-r01.glb');
  let realFetch = global.fetch, oldResize = global.ResizeObserver;
  let oldRequest = global.requestAnimationFrame, oldCancel = global.cancelAnimationFrame;
  t.after(() => {
    global.fetch=realFetch; global.ResizeObserver=oldResize;
    global.requestAnimationFrame=oldRequest; global.cancelAnimationFrame=oldCancel;
  });
  let calls = 0, id = 0;
  let frame, snapshot, size, rgbColors, detached = false;
  global.fetch = async url => {
    assert.equal(String(url), 'https://example.invalid/montanini-r01.glb');
    calls++;
    return new Response(glb, { headers: { 'Content-Length': String(glb.length) } });
  };
  global.ResizeObserver = class {
    observe() {}
    disconnect() { detached = true; }
  };
  global.requestAnimationFrame = fn => {frame=fn; return ++id;};
  global.cancelAnimationFrame = () => {frame=null;};
  const hashes = () => {
    assert.equal(typeof frame,'function');
    const run=frame; frame=null; run();
    return snapshot;
  };
  const ctx = {
    createImageData: (width,height) => ({width,height,data:new Uint8ClampedArray(width*height*4)}),
    putImageData({width,height,data}) {
      snapshot=createHash('sha256').update(data).digest('hex');
      size=[width,height];
      rgbColors=new Set();
      for(let i=0;i<data.length;i+=4) rgbColors.add((data[i]<<16)|(data[i+1]<<8)|data[i+2]);
    },
  };
  const hooks=new Map();
  const canvas={
    clientWidth:360, clientHeight:240, hidden:false,
    getContext: type => type==='2d' ? ctx : null,
    addEventListener: (name,fn) => hooks.set(name,fn),
    removeEventListener: name => hooks.delete(name),
    setPointerCapture() {},
  };
  const viewer=await mount(canvas,()=>assert.fail('Unexpected context loss'));
  viewer.draw();
  const first=hashes();
  assert.equal(calls,1);
  assert.deepEqual(size,[360,240]);
  assert.ok(rgbColors.size>15,'The genuine model draws many material/light colors');
  assert.ok(rgbColors.has(0x162924),'Background remains behind the visible model');
  viewer.adjust('right');
  const turned=hashes();
  assert.notEqual(turned,first);
  viewer.adjust('in');
  assert.notEqual(hashes(),turned);
  viewer.adjust('reset');
  assert.equal(hashes(),first);
  hooks.get('pointerdown')({pointerType:'touch',pointerId:1,clientX:30,clientY:20});
  hooks.get('pointermove')({pointerType:'touch',pointerId:1,clientX:115,clientY:20});
  assert.notEqual(hashes(),first);
  canvas.clientWidth=1440; canvas.clientHeight=960;
  viewer.draw();
  hashes();
  assert.deepEqual(size,[640,427]);
  viewer.dispose();
  assert.equal(hooks.size,0);
  assert.equal(detached,true);
});
