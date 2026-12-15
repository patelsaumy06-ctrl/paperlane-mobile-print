// SPDX-License-Identifier: GPL-2.0-only
// Optional integration test. Only the USB device is simulated.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const server=spawn(process.execPath,['scripts/preview.mjs'],{
  env:{...process.env,PAPERLANE_PREVIEW_PORT:'14322'},stdio:['ignore','pipe','inherit']
});
let browser;
try {
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Preview failed');})]);
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')console.error(m.text());});
  await page.addInitScript(()=>{
    const alt={alternateSetting:0,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,
      endpoints:[{direction:'out',type:'bulk',endpointNumber:1},{direction:'in',type:'bulk',endpointNumber:2}]};
    const config={configurationValue:1,interfaces:[{interfaceNumber:1,alternate:alt,alternates:[alt]}]};
    window.chunks=[];
    const device={vendorId:0x04a9,productId:0x2759,productName:'MF3010',configuration:config,configurations:[config],
      async open(){this.opened=true;},async close(){this.opened=false;},async claimInterface(){},async releaseInterface(){},
      async controlTransferIn(){return {status:'ok',data:new DataView(Uint8Array.of(24).buffer)};},
      async transferOut(ep,bytes){if(ep!==1)throw Error('Wrong endpoint');window.chunks.push(bytes.slice());return {status:'ok',bytesWritten:bytes.length};}};
    Object.defineProperty(navigator,'usb',{value:{requestDevice:async()=>device}});
  });
  await page.goto('http://127.0.0.1:14322/');
  await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Ready offline'));
  await context.setOffline(true);
  await page.reload();
  await page.click('#choose-printer');
  await page.waitForSelector('#print-test:visible');
  await page.locator('details.setup summary').click();
  await page.click('#mf-status');
  await page.waitForFunction(()=>document.querySelector('#usb-result-detail').textContent.includes('Online'));
  assert.equal(await page.evaluate(()=>window.chunks.length),0);
  await page.locator('details.setup summary').click();
  async function confirm(sheets){
    await page.waitForFunction(()=>document.querySelector('dialog[open]')||
      (!document.querySelector('#main-action').disabled&&document.querySelector('#message.error:not([hidden])')));
    assert.ok(await page.locator('#test-dialog').isVisible(),await page.locator('#message').textContent());
    assert.equal(await page.evaluate(()=>window.chunks.length),0);
    await page.click('#confirm-test');
    await page.waitForFunction(()=>window.chunks.length && !document.querySelector('#choose-printer').disabled);
    const report=await page.evaluate(async()=>{
      const {inspectMf3010Job}=await import('./mf3010.mjs');
      const bytes=new Uint8Array(await new Blob(window.chunks).arrayBuffer());
      window.chunks=[];
      return inspectMf3010Job(bytes).map(b=>b.reduce((sum,x)=>sum+x.length,0));
    });
    assert.equal(report.length,sheets);
    assert.ok(report.every(size=>size>94),'Unexpected blank sheet');
    console.log('Offline JBIG page sizes',report);
  }
  await page.click('#print-test');
  await confirm(1);
  await page.evaluate(async()=>{
    const {compressPage,makePdfJob}=await import('./color-pdf.mjs');
    const c=document.createElement('canvas');c.width=300;c.height=420;
    const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,300,420);g.fillStyle='black';g.fillRect(20,20,50,380);
    const dt=new DataTransfer();
    for(const type of ['image/png','image/jpeg']){
      const blob=await new Promise(r=>c.toBlob(r,type));
      dt.items.add(new File([blob],'image.'+type.slice(6),{type}));
    }
    const first=await compressPage(c,false);
    g.fillRect(130,130,120,180);
    const second=await compressPage(c,false);
    dt.items.add(new File([makePdfJob([first,second],1)],'two.pdf',{type:'application/pdf'}));
    const input=document.querySelector('#file');
    input.files=dt.files;input.dispatchEvent(new Event('change'));
  });
  await page.waitForFunction(()=>document.querySelector('#main-action-label').textContent==='Review & print');
  await page.selectOption('#copies','2');
  await page.selectOption('#quality','photo');
  await page.click('#main-action');
  await confirm(8);
  await page.selectOption('#copies','1');
  await page.selectOption('#mf-dpi','600');
  await page.fill('#page-range','4');
  await page.selectOption('#rotation','90');
  await page.evaluate(()=>{
    document.querySelector('#main-action').click();
    document.querySelector('#stop-test').click();
  });
  await page.waitForFunction(()=>document.querySelector('#message').textContent.includes('Preparation stopped'));
  assert.equal(await page.evaluate(()=>window.chunks.length),0);
  await page.click('#main-action');
  await confirm(1);
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  server.kill();
}
