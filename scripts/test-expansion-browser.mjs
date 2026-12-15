// SPDX-License-Identifier: GPL-2.0-only
// Real service worker, print workers and encoders. In-memory USB device only.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const server=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,PAPERLANE_PREVIEW_PORT:'14323'}});
let browser;
try{
  await once(server.stdout,'data');
  browser=await chromium.launch({channel:'chrome',headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const a={alternateSetting:0,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,
      endpoints:[{direction:'out',type:'bulk',endpointNumber:1}]};
    const config={configurationValue:1,interfaces:[{interfaceNumber:1,alternate:a,alternates:[a]}]};
    const device={configuration:config,configurations:[config],productId:0x9999,
      async open(){this.opened=true;},async close(){this.opened=false;},async claimInterface(){},async releaseInterface(){},
      async controlTransferIn(){
        const raw=new TextEncoder().encode('00MFG:Office;MDL:Example;CMD:PJL,PCLXL,PCL5E;SN:excluded;');
        const data=new DataView(raw.buffer);data.setUint16(0,raw.length);return {data,status:'ok'};
      },
      async transferOut(ep,data){
        if(ep!==1)throw Error('Invalid output');
        window.writes.push(data.slice());return {status:'ok',bytesWritten:data.length};
      }};
    Object.defineProperty(navigator,'usb',{value:{requestDevice:async()=>Object.assign(device,window.model)}});
  });
  await page.goto('http://127.0.0.1:14323/');
  await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Ready offline'));
  await page.reload();
  const cached=()=>page.evaluate(async()=>!!await caches.match(new URL('inkjet.wasm',location.href)));
  assert.equal(await cached(),false);
  async function select(vendorId,productName){
    await page.evaluate(model=>{window.model=model;window.writes=[];},{vendorId,productName});
    await page.click('#choose-printer');
    await page.waitForFunction(()=>!document.querySelector('#choose-printer').disabled);
    assert.ok(await page.locator('#print-test').isVisible(),await page.locator('#message').textContent());
  }
  await select(0x04a9,'MG3010');
  assert.ok(await cached());
  await context.setOffline(true);
  await page.reload();
  for(const [vendor,name,marker] of [[0x04a9,'MG3010','xmlns:ivec'],[0x04b8,'M100','setq'],
    [0x04f9,'DCP-L2520D','1030m'],[7,'Office','HP-PCL XL']]){
    await select(vendor,name);
    if(vendor===7){
      await page.click('details.setup summary');
      await page.selectOption('#driver-choice','pclxl');
      assert.ok(!(await page.textContent('#driver-info')).includes('excluded'));
      await page.click('details.setup summary');
    }
    await page.click('#print-test');
    await page.waitForFunction(()=>document.querySelector('dialog[open]')||document.querySelector('#message.error:not([hidden])'));
    assert.ok(await page.locator('#test-dialog').isVisible(),await page.textContent('#message'));
    assert.equal(await page.evaluate(()=>window.writes.length),0);
    await page.click('#confirm-test');
    await page.waitForFunction(()=>!document.querySelector('#choose-printer').disabled);
    const header=await page.evaluate(()=>new TextDecoder().decode(window.writes[0]));
    assert.ok(header.includes(marker),name+' missing '+marker);
    console.log('Offline worker and simulated USB passed for',name);
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.kill();}
