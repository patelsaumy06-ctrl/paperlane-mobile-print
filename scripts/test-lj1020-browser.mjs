// SPDX-License-Identifier: GPL-2.0-only
// Local browser with simulated USB. This script neither installs nor executes
// the optional user-supplied HP archive and does not access a real printer.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH||'playwright-core');
const server=spawn(process.execPath,['scripts/preview.mjs'],{env:{...process.env,PAPERLANE_PREVIEW_PORT:'14324'}});
let browser;
try{
  await once(server.stdout,'data');
  browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const a={alternateSetting:0,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,
      endpoints:[{direction:'out',type:'bulk',endpointNumber:1},{direction:'in',type:'bulk',endpointNumber:1}]};
    const config={configurationValue:1,interfaces:[{interfaceNumber:0,alternate:a,alternates:[a]}]};
    window.writes=[];
    const device={configuration:config,configurations:[config],vendorId:0x03f0,productId:0x2b17,productName:'HP LaserJet 1020',
      async open(){this.opened=true;},async close(){this.opened=false;},async claimInterface(){},async releaseInterface(){},
      async controlTransferIn(){
        if(window.stalled)return new Promise(()=>{});
        const b=new TextEncoder().encode('00MFG:Hewlett-Packard;MDL:HP LaserJet 1020;CMD:ACL;'+(window.ready?'FWVER:20050309;':''));
        const data=new DataView(b.buffer);data.setUint16(0,b.length);return {data,status:'ok'};
      },
      async transferOut(ep,data){
        if(ep!==1||data.length>16384)throw Error('Invalid USB transfer');
        window.writes.push(data.slice());return {status:'ok',bytesWritten:data.length};
      }};
    Object.defineProperty(navigator,'usb',{value:{requestDevice:async()=>device}});
  });
  await page.goto('http://127.0.0.1:14324/');
  await page.waitForFunction(()=>document.querySelector('#offline-state').textContent.includes('Ready offline'));
  await context.setOffline(true);
  await page.reload();
  const idle=()=>page.waitForFunction(()=>!document.querySelector('#choose-printer').disabled);
  await page.evaluate(()=>{
    window.stalled=true;
    const timer=window.setTimeout.bind(window);
    window.setTimeout=(fn,ms,...args)=>timer(fn,ms===15000?25:ms,...args);
  });
  await page.click('#choose-printer');await idle();
  assert.match(await page.textContent('#driver-info'),/experimental.*reading the printer ID/);
  assert.ok(await page.isVisible('#hp-choose'));
  assert.equal(await page.isVisible('#print-test'),false);
  assert.equal(await page.evaluate(()=>window.writes.length),0);
  await page.evaluate(()=>{window.stalled=false;});
  await page.click('#choose-printer');await idle();
  assert.ok(await page.isVisible('#hp-setup'),await page.textContent('#message'));
  assert.equal(await page.isVisible('#print-test'),false);
  await page.setInputFiles('#hp-file',{name:'wrong.run',mimeType:'application/octet-stream',buffer:Buffer.alloc(128)});
  await idle();assert.match(await page.textContent('#message'),/does not match/);
  if(process.env.HP1020_PLUGIN){
    await page.setInputFiles('#hp-file',process.env.HP1020_PLUGIN);
    await page.waitForSelector('#hp-dialog[open]');
    assert.match(await page.inputValue('#hp-license'),/LICENSE TERMS FOR HP/);
    await page.click('#hp-cancel');
    await page.setInputFiles('#hp-file',process.env.HP1020_PLUGIN);
    await page.waitForSelector('#hp-dialog[open]');
    assert.equal(await page.evaluate(()=>window.writes.length),0);
    await page.click('#hp-load');await idle();
    assert.equal(await page.evaluate(()=>new Blob(window.writes).size),128999);
    assert.equal(await page.isVisible('#print-test'),false);
    console.log('Offline HP plug-in verification, cancellation and simulated firmware transfer passed');
  }
  await page.evaluate(()=>{window.ready=true;window.writes=[];});
  await page.click('#choose-printer');await idle();
  assert.ok(await page.isVisible('#print-test'));
  async function confirm(expected){
    await page.waitForFunction(()=>document.querySelector('#test-dialog[open]')||document.querySelector('#message.error:not([hidden])'));
    assert.ok(await page.isVisible('#test-dialog'),await page.textContent('#message'));
    assert.equal(await page.evaluate(()=>window.writes.length),0);
    await page.click('#confirm-test');await idle();
    const count=await page.evaluate(async()=>{
      const {inspectLjJob}=await import('./lj1020.mjs');
      const data=new Uint8Array(await new Blob(window.writes).arrayBuffer());
      window.writes=[];return inspectLjJob(data);
    });
    assert.equal(count,expected);
  }
  await page.click('#print-test');await confirm(1);
  await page.evaluate(async()=>{
    const {compressPage,makePdfJob}=await import('./color-pdf.mjs');
    const c=document.createElement('canvas');c.width=320;c.height=460;
    const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,320,460);
    g.fillStyle='black';g.fillRect(22,50,80,80);g.fillText('LaserJet',42,210);
    const dt=new DataTransfer();
    for(const type of ['image/png','image/jpeg']){
      const blob=await new Promise(r=>c.toBlob(r,type));
      dt.items.add(new File([blob],'sample.'+type.slice(6),{type}));
    }
    const part=await compressPage(c,false);
    dt.items.add(new File([makePdfJob([part,part],1)],'sample.pdf',{type:'application/pdf'}));
    const input=document.querySelector('#file');input.files=dt.files;input.dispatchEvent(new Event('change'));
  });
  await idle();
  await page.selectOption('#copies','2');
  await page.click('#main-action');await confirm(8);
  assert.deepEqual(errors,[]);
  console.log('Offline 1020 test page, PNG, JPEG, PDF and collated copies passed with simulated USB');
}finally{await browser?.close();server.kill();}
