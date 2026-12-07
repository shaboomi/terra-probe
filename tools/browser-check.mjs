import { createRequire } from 'node:module';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { readMesh } from '../src/mesh.mjs';
const require=createRequire(path.join(process.env.USERPROFILE,'.100x','resolve.js'));
const {chromium}=require('playwright');
const server=createApp();await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
await mkdir('.100x/browser-check',{recursive:true});
try{
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.locator('#demo').click();
  for(const text of ['Check released switch','Check pressed switch','Check released switch']){await page.getByRole('button',{name:text,exact:true}).click();}
  await page.locator('#safe').check();await page.locator('#home').click();
  await page.waitForFunction(()=>document.getElementById('home').textContent.includes('homed'));
  await page.locator('#start').click();
  await page.waitForFunction(()=>document.body.classList.contains('motion-active'));
  const running=await page.evaluate(()=>({stop:document.getElementById('headerStop').getBoundingClientRect().toJSON(),map:document.getElementById('map').getBoundingClientRect().toJSON(),phase:document.getElementById('phase').textContent}));
  assert.ok(running.stop.y>=0&&running.stop.bottom<844);assert.ok(running.map.y>=0&&running.map.y<500);assert.match(running.phase,/Demo/);
  await page.screenshot({path:'.100x/browser-check/phone-running.png'});
  await page.waitForFunction(()=>document.getElementById('phase').textContent.includes('Mesh complete'));
  const downloadJson=page.waitForEvent('download');await page.locator('#exportJson').click();const json=await downloadJson;
  const mesh=readMesh(JSON.parse(await readFile(await json.path(),'utf8')));assert.equal(mesh.points.length,35);assert.equal(mesh.complete,true);assert.equal(mesh.source,'demo');
  assert.match(json.suggestedFilename(),/demo-mesh/);
  const downloadCsv=page.waitForEvent('download');await page.locator('#exportCsv').click();assert.equal((await readFile(await (await downloadCsv).path(),'utf8')).trim().split('\r\n').length,36);
  await page.locator('#theme').click();await page.screenshot({path:'.100x/browser-check/phone-daylight.png',fullPage:true});
  await page.setViewportSize({width:1440,height:1000});await page.locator('#theme').click();await page.screenshot({path:'.100x/browser-check/desktop-complete.png',fullPage:true});
  await page.locator('#nx').fill('3');await page.locator('#ny').fill('3');await page.locator('#start').click();
  await page.waitForFunction(()=>{const v=document.getElementById('progress').value;return v>0&&v<1;});
  await page.locator('#headerStop').click();await page.waitForFunction(()=>document.getElementById('phase').textContent.includes('Stopped'));
  const partialDownload=page.waitForEvent('download');await page.locator('#exportJson').click();const pd=await partialDownload;
  const partial=readMesh(JSON.parse(await readFile(await pd.path(),'utf8')));assert.equal(partial.complete,false);assert.ok(partial.points.length>0&&partial.points.length<9);assert.match(pd.suggestedFilename(),/partial/);
  await page.locator('#disconnect').click();
  await page.locator('#meshFile').setInputFiles({name:'complete.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(mesh))});
  await page.waitForFunction(()=>document.getElementById('phase').textContent.includes('Saved demo mesh'));
  await page.locator('#meshFile').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"version":999}')});
  await page.waitForFunction(()=>!document.getElementById('error').hidden);assert.match(await page.locator('#error').textContent(),/supported/);
  assert.match(await page.locator('#measured').textContent(),/35/);
  for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  assert.deepEqual(errors,[]);
  console.log('PASS browser flow: 35-point demo; JSON/CSV downloads; visible phone stop and map; explicit demo status; stop yields partial export; valid/invalid file reopen; four widths; 0 page errors.');
}finally{await context.close();await browser.close();server.stop();server.closeAllConnections();}
