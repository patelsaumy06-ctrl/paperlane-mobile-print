// SPDX-License-Identifier: GPL-2.0-only
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {identifyPrinter,printInterface} from '../docs/printer-models.mjs';
import {checkLj1020,loadLj1020Firmware,sendTestJob} from '../docs/usb-print.mjs';
import {prepareFirmware,firmwareState} from '../docs/lj1020-setup.mjs';
import {encodeLjPage,buildLjJob,inspectLjJob,width,height} from '../docs/lj1020.mjs';
const module=new WebAssembly.Module(readFileSync(new URL('../docs/lj1020.wasm',import.meta.url)));
const blank=()=>new Uint8Array(width/8*height);
const page=data=>({language:'lj1020',bytes:encodeLjPage(module,data)});
const empty=page(blank());
const date=new Date('2026-12-15T14:20:54Z');
// Reference hashes from an independent foo2zjs run. See drivers/LJ1020.md.
// The generated clock is fixed and the entire print job is compared.
const expected={
  blank:'a7bdf6aa22133df92c4c019d9985fbcde4929fc9271c487078aa12479ca5384c',
  square:'dcba9d1f1031fb6755e523df1cc07a89b7f172b79bb0e55901c07ad9f17c4c50',
  stripes:'6a93b54b638ea62ba961c583c5f0fb427b9594d79721f24799430f7633770f47',
  noise:'877df3a5e01e5ddf26863dd8bc0893765b93f00474bfb44e153ef31613cc99c4',
  two:'a277f93b13b01b7378387e68e71281b39318a37963ca1f8dc147b2b44304f95c'
};
test('LaserJet 1020 matches foo2zjs plain A4 600 dpi reference streams',()=>{
  const square=blank(),stripes=blank(),noise=blank();
  for(let y=204;y<804;y++)square.fill(255,y*596+38,y*596+113);
  for(let y=0;y<6824;y+=75)stripes.fill(255,y*596,(y+1)*596);
  let seed=123;
  for(let i=0;i<620*7016;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const y=Math.floor(i/620)-96,x=i%620-12;
    if(y>=0&&y<6824&&x>=0&&x<596)noise[y*596+x]=seed>>>24;
  }
  const solid=page(square);
  for(const [name,parts] of Object.entries({blank:[empty],square:[solid],stripes:[page(stripes)],noise:[page(noise)],two:[solid,empty]})){
    const job=Buffer.from(buildLjJob(parts,1,date));
    assert.equal(inspectLjJob(job),parts.length);
    assert.ok(job.includes('JobAttr4=20261215142054'));
    assert.equal(createHash('sha256').update(job).digest('hex'),expected[name],name);
  }
  assert.equal(inspectLjJob(buildLjJob([solid,empty],3)),6);
  assert.throws(()=>buildLjJob([solid],4));
  assert.throws(()=>encodeLjPage(module,blank().subarray(1)));
});
function usb(){
  const alternate={alternateSetting:0,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,endpoints:[
    {endpointNumber:1,type:'bulk',direction:'out'},{endpointNumber:2,type:'bulk',direction:'in'}]};
  const configuration={configurationValue:1,interfaces:[{interfaceNumber:0,alternate,alternates:[alternate]}]};
  return {vendorId:0x03f0,productId:0x2b17,productName:'HP LaserJet 1020',configuration,configurations:[configuration],
    writes:[],opened:false,ready:false,async open(){this.opened=true;},async close(){this.opened=false;},
    async claimInterface(i){assert.equal(i,0);},async releaseInterface(){},
    async controlTransferIn(s){
      assert.deepEqual(s,{requestType:'class',recipient:'interface',request:0,index:0,value:0});
      const bytes=Buffer.from('00MFG:Hewlett-Packard;MDL:HP LaserJet 1020;CMD:ACL;CLS:PRINTER;SN:hidden;'+(this.ready?'FWVER:20050309;':''));
      bytes.writeUInt16BE(bytes.length,0);
      return {status:'ok',data:new DataView(bytes.buffer,bytes.byteOffset,bytes.length)};
    },async transferOut(ep,b){assert.equal(ep,1);assert.ok(b.length<=16384);this.writes.push(b);return {status:'ok',bytesWritten:b.length};}};
}
test('1020 and 1020 Plus require the correct USB ID, class and endpoints',()=>{
  const device=usb();
  for(const name of ['HP LaserJet 1020','LaserJet 1020 Plus','']){
    const d={...device,productName:name};
    assert.equal(identifyPrinter(d).language,'lj1020');
    assert.equal(printInterface(d,'lj1020').input,2);
  }
  assert.throws(()=>identifyPrinter({...device,productId:1}));
  assert.throws(()=>identifyPrinter({...device,productName:'LaserJet Tank 1020'}));
  device.configuration.interfaces[0].alternate.endpoints.pop();
  assert.throws(()=>printInterface(device,'lj1020'),/bidirectional/);
});
test('firmware status is read without output and checked again for every print',async()=>{
  const device=usb(),job=buildLjJob([empty],1);
  const probe=await checkLj1020(device);
  assert.equal(probe.firmwareVersion,null);
  assert.ok(!JSON.stringify(probe).includes('hidden'));
  await assert.rejects(sendTestJob(device,job,{language:'lj1020'}),/firmware is missing/);
  assert.equal(device.writes.length,0);
  assert.equal(device.opened,false);
  device.ready=true;
  assert.equal((await checkLj1020(device)).firmwareVersion,'20050309');
  const broken=job.slice();broken[broken.length-1]=0;
  await assert.rejects(sendTestJob(device,broken,{language:'lj1020'}),/Invalid LaserJet/);
  await assert.rejects(sendTestJob(device,job.slice(0,-30),{language:'lj1020'}),/Invalid LaserJet/);
  assert.equal(device.writes.length,0);
  await sendTestJob(device,job,{language:'lj1020'});
  assert.deepEqual(Buffer.concat(device.writes),Buffer.from(job));
  assert.equal(device.opened,false);
});
test('unknown identity, firmware and nonmatching plug-in fail closed',async()=>{
  assert.throws(()=>firmwareState({MFG:'HP',CMD:'ACL',MDL:'LaserJet P1005'}));
  assert.throws(()=>firmwareState({MFG:'HP',CMD:'ACL',MDL:'LaserJet 1020',FWVER:'unknown'}));
  const device=usb();
  await assert.rejects(loadLj1020Firmware(device,new Uint8Array(128999)),/did not match/);
  await assert.rejects(prepareFirmware(new Blob([new Uint8Array(11490921)])),/does not match/);
  device.controlTransferIn=async()=>({status:'stall'});
  await assert.rejects(checkLj1020(device),/unavailable/);
  assert.equal(device.writes.length,0);assert.equal(device.opened,false);
});

test('1020 retries only a closed read-only ID timeout and remembers the successful length',async()=>{
  const device=usb();
  device.configuration.interfaces[0].alternate.endpoints[1].endpointNumber=1;
  const read=device.controlTransferIn;
  const lengths=[];
  let closes=0;
  device.close=async()=>{device.opened=false;closes++;};
  device.controlTransferIn=async function(request,length){
    lengths.push(length);
    if(length===1024)throw new DOMException('Read timeout','TimeoutError');
    assert.ok(closes>0);
    return read.call(this,request);
  };
  assert.equal((await checkLj1020(device)).attempts,2);
  device.ready=true;
  assert.equal((await checkLj1020(device)).firmwareVersion,'20050309');
  assert.deepEqual(lengths,[1024,256,256]);
  assert.equal(device.writes.length,0);
  assert.equal(device.opened,false);
});

test('1020 stops after two ID timeouts and never retries a claim or write',async()=>{
  for(const [method,stage,count] of [
    ['controlTransferIn','reading the printer ID',2],
    ['claimInterface','claiming the USB interface',1],
    ['transferOut','sending print data',1]
  ]){
    const device=usb();
    device.ready=true;
    let calls=0;
    device[method]=async()=>{calls++;throw new DOMException('Timeout','TimeoutError');};
    const action=method==='transferOut'?sendTestJob(device,buildLjJob([empty],1),{language:'lj1020'}):checkLj1020(device);
    await assert.rejects(action,error=>error.printReport.stage===stage);
    assert.equal(calls,count);
    assert.equal(device.opened,false);
  }
});
