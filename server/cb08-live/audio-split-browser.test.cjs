'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), {chromium}=require('playwright'), {pathToFileURL}=require('node:url'), path=require('node:path');
test('Chromium OfflineAudioContext five monitor modes, master isolation and independent left gain',{timeout:30000},async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CB_CHROMIUM||undefined,args:['--disable-background-networking','--disable-sync','--no-first-run','--mute-audio']});
  try{
    const page=await browser.newPage();
    await page.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
    await page.goto(pathToFileURL(path.join(__dirname,'audio-split-qa.html')).href);
    await page.waitForFunction(()=>document.getElementById('result').textContent.includes('"checks"'),null,{timeout:15000});
    const report=JSON.parse(await page.locator('#result').textContent());
    assert.equal(Object.keys(report.checks).length,12);
    assert(Object.values(report.checks).every(Boolean),JSON.stringify(report));
    console.log(JSON.stringify(report));
  } finally { await browser.close(); }
});
