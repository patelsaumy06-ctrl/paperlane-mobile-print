import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {identifyPrinter, printInterface, homeInterface} from '../docs/printer-models.mjs';
import {inspectHomePrinter, sendHomeJob, httpBody} from '../docs/ipp-usb.mjs';
import {homeCapabilities, readIpp, A4} from '../docs/ipp-codec.mjs';
import {prepareHomePage, buildHomeJob} from '../docs/home-job.mjs';
import {packRgbLine} from '../docs/pwg-raster.mjs';

function attr(tag,key,data){
  data=Buffer.from(data);
  return Buffer.concat([Buffer.from([tag,0,key.length]),Buffer.from(key),
    Buffer.from([data.length>>8,data.length&255]),data]);
}
function attributes(format,mono) {
  return Buffer.concat([Buffer.from([4]),
    attr(0x23,'operations-supported',[0,0,0,11]),attr(0x23,'',[0,0,0,2]),
    attr(0x22,'color-supported',[mono?0:1]),attr(0x44,'print-color-mode-supported',mono?'monochrome':'color'),
    attr(0x44,'','monochrome'),attr(0x49,'document-format-supported',format),
    attr(0x44,'media-supported',A4),attr(0x44,'sides-supported','one-sided'),
    attr(0x44,'pwg-raster-document-type-supported',mono?'sgray_8':'srgb_8'),
    attr(0x32,'pwg-raster-document-resolution-supported',[0,0,1,44,0,0,1,44,3])]);
}
// Synthetic family names. No model-specific capabilities are assumed.
function fake(vendorId,productName,format,{chunked=false,rejectAt=0,mono=false}={}){
  const alt={interfaceClass:7,interfaceSubclass:1,interfaceProtocol:4,alternateSetting:1,
    endpoints:[{type:'bulk',direction:'out',endpointNumber:5},{type:'bulk',direction:'in',endpointNumber:6}]};
  const raw={...alt,alternateSetting:0,interfaceProtocol:2};
  const iface={interfaceNumber:3,alternate:raw,alternates:[raw,alt]};
  const cfg={configurationValue:1,interfaces:[iface]};
  const requests=[];
  let outgoing=[],incoming,claimed=false;
  return {vendorId,productName,configurations:[cfg],opened:false,requests,
    async open(){assert.equal(this.opened,false);this.opened=true;},
    async selectConfiguration(c){assert.equal(c,1);this.configuration=cfg;},
    async claimInterface(i){assert.equal(i,3);claimed=true;},
    async selectAlternateInterface(i,a){assert.equal(i,3);assert.equal(a,1);iface.alternate=alt;},
    async releaseInterface(i){assert.equal(i,3);claimed=false;},
    async close(){assert.equal(claimed,false);this.opened=false;},
    async transferOut(ep,b){
      assert.equal(ep,5);assert.ok(claimed);assert.equal(iface.alternate,alt);
      const n=Math.min(4093,b.length);
      outgoing.push(Buffer.from(b.subarray(0,n)));
      return {status:'ok',bytesWritten:n};
    },
    async transferIn(ep){
      assert.equal(ep,6);assert.ok(claimed);
      if(!incoming?.length){
        const wire=Buffer.concat(outgoing); outgoing=[];
        const boundary=wire.indexOf('\r\n\r\n');
        const head=wire.subarray(0,boundary).toString();
        assert.match(head,/^POST \/ipp\/print HTTP\/1.1\r\nHost: localhost\r\n/);
        const body=wire.subarray(boundary+4);
        assert.equal(body.length,+head.match(/Content-Length: (\d+)/)[1]);
        const op=body.readUInt16BE(2);
        assert.ok(op===11||op===2);
        requests.push(body);
        const status=requests.length===rejectAt?[4,10]:[0,0];
        const ipp=Buffer.concat([Buffer.from([1,1,...status]),body.subarray(4,8),Buffer.from([1]),
          attr(0x47,'attributes-charset','utf-8'),attr(0x48,'attributes-natural-language','en'),
          op===11?attributes(format,mono):Buffer.concat([Buffer.from([2]),attr(0x21,'job-id',[0,0,0,5])]),Buffer.from([3])]);
        incoming=Buffer.concat([Buffer.from('HTTP/1.1 200 OK\r\nContent-Type: application/ipp\r\n'+
          (chunked?'Transfer-Encoding: chunked\r\n\r\n'+ipp.length.toString(16)+'\r\n':'Content-Length: '+ipp.length+'\r\n\r\n')),
          ipp,Buffer.from(chunked?'\r\n0\r\n\r\n':'')]);
      }
      const part=incoming.subarray(0,23);incoming=incoming.subarray(part.length);
      return {status:'ok',data:new DataView(part.buffer,part.byteOffset,part.length)};
    }
  };
}
const canvas={width:2,height:1,getContext(){return {getImageData:()=>({data:Uint8Array.of(255,0,0,255,0,0,255,255)})};},
  toBlob(cb,type){cb(new Blob([Uint8Array.of(255,216,255,217)],{type}));}};
function decodeLine(data,start,width){
  const count=data[start++]+1, pixels=[];
  while(pixels.length<width*3){
    const n=data[start++];
    assert.ok(n!==undefined && n!==128);
    if(n<128){
      for(let i=0;i<=n;i++)pixels.push(...data.subarray(start,start+3));
      start+=3;
    }else{
      const end=start+3*(257-n);
      pixels.push(...data.subarray(start,end));start=end;
    }
  }
  assert.equal(pixels.length,width*3);
  return {pixels,count,end:start};
}
test('PWG pixel runs and literals round-trip across 128-pixel boundaries',()=>{
  for(const width of [1,2,127,128,129,256,511]){
    const pixels=Uint8Array.from({length:width*3},(_,i)=>i>450&&i<1100?37:i%251);
    const bytes=packRgbLine(pixels,256);
    const line=decodeLine(bytes,0,width);
    assert.equal(line.end,bytes.length);assert.equal(line.count,256);
    assert.deepEqual(line.pixels,[...pixels]);
  }
});
for(const [vendor,name,format] of [[0x03f0,'HP DeskJet','application/pdf'],[0x04a9,'Canon PIXMA','image/pwg-raster'],[0x04b8,'Epson EcoTank','image/jpeg']]){
  test(name+' simulated color negotiation and collated '+format+' over fragmented USB',async()=>{
    const device=fake(vendor,name,format,{chunked:vendor!==0x03f0});
    assert.equal(identifyPrinter(device).language,'ipp');
    assert.throws(()=>printInterface(device,'ipp'),/requires IPP/);
    const caps=await inspectHomePrinter(device);
    assert.equal(caps.format,format);assert.equal(device.opened,false);
    assert.equal(device.requests.length,1);
    const query=device.requests[0];
    assert.equal(query.readUInt16BE(2),11);assert.equal(query.at(-1),3);
    assert.ok(query.includes('document-format-supported'));
    const part=await prepareHomePage(canvas,caps,true,2);
    const job=buildHomeJob([part],2,caps,true);
    const report=await sendHomeJob(device,job);
    assert.equal(report.acceptedSheets,2);assert.equal(report.bytesSent,job.length);
    assert.equal(device.opened,false);
    assert.equal(device.requests.length,format==='image/jpeg'?3:2);
    for(const [i,packet] of device.requests.slice(1).entries()){
      assert.equal(packet.readUInt16BE(2),2);
      assert.ok(packet.includes(format)&&packet.includes(A4)&&packet.includes('one-sided'));
      assert.ok(packet.includes(attr(0x44,'print-color-mode','color')));
      assert.deepEqual(packet.subarray(-job.documents[i].length),Buffer.from(job.documents[i]));
    }
    const file=Buffer.from(job.documents[0]);
    if(format==='application/pdf'){
      assert.ok(file.subarray(0,5).equals(Buffer.from('%PDF-')));
      assert.ok(file.includes('/DeviceRGB')&&file.includes('/Count 2')&&!file.includes('@PJL'));
    }else if(format==='image/pwg-raster'){
      assert.equal(file.subarray(0,4).toString(),'RaS2');
      let offset=4;
      for(let sheet=0;sheet<2;sheet++){
        const number=i=>file.readUInt32BE(offset+i);
        assert.equal(number(276),300);assert.equal(number(372),2480);assert.equal(number(376),3507);
        assert.equal(number(400),19);assert.equal(number(452),2);
        offset+=1796;
        let rows=0;
        while(rows<3507){
          const line=decodeLine(file,offset,2480);rows+=line.count;offset=line.end;
          assert.deepEqual(line.pixels.slice(0,3),[255,0,0]);assert.deepEqual(line.pixels.slice(-3),[0,0,255]);
        }
        assert.equal(rows,3507);
      }
      assert.equal(offset,file.length);
    }else assert.deepEqual([...file],[255,216,255,217]);
  });
}
test('no unverified protocol, one-way USB, unsupported color, format or raster fallback',()=>{
  const d=fake(0x03f0,'DeskJet','image/jpeg');
  d.configurations[0].interfaces[0].alternates[1].endpoints.pop();
  assert.equal(homeInterface(d),null);
  assert.throws(()=>identifyPrinter(d),/no IPP/);
  const attrs=new Map([['operations-supported',[2]],['color-supported',[false]]]);
  assert.throws(()=>homeCapabilities(attrs),/format/);
  attrs.set('color-supported',[true]);
  attrs.set('document-format-supported',['image/pwg-raster']);
  assert.throws(()=>homeCapabilities(attrs),/format/);
  attrs.set('media-supported',['na_letter_8.5x11in']);
  assert.throws(()=>homeCapabilities(attrs),/format/);
});
test('rejected sheet stops subsequent requests and retains partial results',async()=>{
  const d=fake(0x04b8,'EcoTank','image/jpeg',{rejectAt:3});
  const caps=await inspectHomePrinter(d);
  const job=buildHomeJob([{bytes:Uint8Array.of(1)},{bytes:Uint8Array.of(2)}],2,caps,false);
  await assert.rejects(sendHomeJob(d,job),error=>{
    assert.equal(error.printReport.acceptedSheets,1);
    assert.equal(error.printReport.transferComplete,false);
    return /0x40a/.test(error.message);
  });
  assert.ok(d.requests[1].includes(attr(0x44,'print-color-mode','monochrome')));
  assert.equal(d.requests.length,3);assert.equal(d.opened,false);
});
test('invalid responses, wrong request IDs and early cancellation fail closed',async()=>{
  assert.throws(()=>httpBody(Buffer.from('HTTP/1.1 500 Error\r\n\r\n')),/500/);
  assert.throws(()=>readIpp(Uint8Array.of(1,1,0,0,0,0,0,2,3),1),/identifier/);
  const d=fake(0x04a9,'PIXMA','image/jpeg');
  const caps=await inspectHomePrinter(d);
  const job=buildHomeJob([{bytes:new Uint8Array(10)}],1,caps,true);
  await assert.rejects(sendHomeJob(d,job,{signal:AbortSignal.abort()}),{name:'AbortError'});
  assert.equal(d.requests.length,1);assert.equal(d.opened,false);
});

test('print screen checks the selected device, waits for confirmation and clears failed selections',async t=>{
  const html=await readFile(new URL('../docs/index.html',import.meta.url),'utf8');
  const elements=new Map();
  const element=()=>({
    classList:{toggle(){}},listeners:{},setAttribute(){},replaceChildren(){},append(){},scrollIntoView(){},
    addEventListener(event,handler){this.listeners[event]=handler;},
    click(){assert.ok(!this.disabled);return this.listeners.click();},
    showModal(){this.open=true;},close(){this.open=false;},
    getContext(){return {fillRect(){},fillText(){},save(){},translate(){},rotate(){},drawImage(){},restore(){},
      getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(180)})};}
  });
  for(const match of html.matchAll(/ id="([^"]+)"/g))elements.set(match[1],element());
  const byId=id=>elements.get(id);
  const d=fake(0x03f0,'DeskJet','application/pdf');
  let selected=d;
  globalThis.window={isSecureContext:true,addEventListener(){},scrollTo(){}};
  globalThis.document={getElementById:byId,querySelectorAll:()=>[],body:{dataset:{}},createElement:element};
  globalThis.location={hash:''};
  globalThis.createImageBitmap=async()=>({width:32,height:32,close(){}});
  navigator.usb={requestDevice:async()=>selected};
  t.after(()=>{
    delete navigator.usb;
    for(const key of ['window','document','location','createImageBitmap'])delete globalThis[key];
  });
  await import('../docs/app.js');
  assert.equal(byId('print-test').disabled,true);
  await byId('choose-printer').click();
  assert.equal(byId('color-setting').hidden,false);
  assert.equal(byId('output-color').value,'color');
  assert.match(byId('printer-capability').textContent,/IPP over USB · PDF/);
  await byId('print-test').click();
  assert.ok(byId('test-dialog').open);
  assert.equal(d.requests.length,1);
  await byId('cancel-test').click();
  assert.equal(d.requests.length,1);
  const file=new File([Uint8Array.of(255,216,255,217)],'private.jpg',{type:'image/jpeg'});
  byId('file').listeners.change({target:{files:[file]}});
  async function waitFor(ready){
    for(let i=0;i<300&&!ready();i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.ok(ready(),byId('message').textContent);
  }
  await waitFor(()=>byId('main-action-label').textContent==='Review & print');
  byId('main-action').click();
  await waitFor(()=>byId('test-dialog').open);
  assert.equal(d.requests.length,1);
  await byId('confirm-test').click();
  assert.match(byId('usb-result-title').textContent,/accepted/);
  assert.equal(d.requests.length,2);
  assert.ok(d.requests[1].includes('/DeviceRGB'));
  assert.ok(!d.requests[1].includes('private.jpg'));
  byId('file').listeners.change({target:{files:[file,file,file]}});
  await waitFor(()=>byId('file-name').textContent==='3 files'&&!byId('main-action').disabled);
  assert.equal(byId('phone-mode').disabled,true);
  await byId('batch-down').click();
  assert.equal(byId('batch-file').value,'2');
  await byId('batch-remove').click();
  assert.equal(byId('file-name').textContent,'2 files');
  byId('main-action').click();
  await waitFor(()=>byId('test-dialog').open);
  assert.match(byId('review-summary').textContent,/2 files .*pages 1, 2/);
  assert.equal(d.requests.length,2);
  await byId('confirm-test').click();
  assert.equal(d.requests.length,3);
  assert.ok(d.requests[2].includes('/Count 2'));
  byId('layout').value='2';
  byId('layout').listeners.change();
  byId('main-action').click();
  await waitFor(()=>byId('test-dialog').open);
  assert.match(byId('test-title').textContent,/Print 1 A4 sheet/);
  assert.equal(d.requests.length,3);
  await byId('confirm-test').click();
  assert.equal(d.requests.length,4);
  assert.ok(d.requests[3].includes('/Count 1'));
  selected=fake(0xabba,'Generic monochrome','application/pdf',{mono:true});
  await byId('choose-printer').click();
  assert.equal(byId('color-setting').hidden,true);
  assert.equal(byId('mono-options').hidden,true);
  assert.match(byId('printer-capability').textContent,/Grayscale .*IPP over USB/);
  byId('main-action').click();
  await waitFor(()=>byId('test-dialog').open);
  assert.equal(selected.requests.length,1);
  await byId('confirm-test').click();
  assert.equal(selected.requests.length,2);
  assert.ok(selected.requests[1].includes('/DeviceGray'));
  assert.ok(selected.requests[1].includes('monochrome'));
  await byId('remove-file').click();
  selected={vendorId:0x04b8,productName:'Legacy inkjet',configurations:[]};
  await byId('choose-printer').click();
  assert.match(byId('printer-capability').textContent,/no IPP/);
  assert.equal(byId('print-test').disabled,true);
  assert.equal(byId('color-setting').hidden,true);
  selected={vendorId:0x04e8,productId:0x345b};
  await byId('choose-printer').click();
  assert.equal(byId('print-test').disabled,false);
  assert.equal(byId('color-setting').hidden,true);
  assert.match(byId('printer-name').textContent,/Samsung/);
  assert.match(byId('printer-capability').textContent,/Black and white/);
});

test('unknown USB vendors use negotiated color PDF, never guessed raw commands',async()=>{
 const d=fake(0xdead,'Unlisted IPP device','application/pdf');
 assert.equal(identifyPrinter(d).language,'ipp');
 const caps=await inspectHomePrinter(d);
 assert.equal(caps.color,true);
 const page=await prepareHomePage(canvas,caps,true,1);
 await sendHomeJob(d,buildHomeJob([page],1,caps,true));
 assert.ok(d.requests[1].includes('/DeviceRGB'));
 d.configurations[0].interfaces[0].alternates.pop();
 assert.throws(()=>identifyPrinter(d),/no IPP/);
});
test('a monochrome IPP device gets single-channel PWG Raster',async()=>{
 const d=fake(0xabcd,'Unlisted mono','image/pwg-raster',{mono:true});
 const caps=await inspectHomePrinter(d);
 assert.equal(caps.color,false);
 await assert.rejects(prepareHomePage(canvas,caps,true,1),/grayscale/);
 const part=await prepareHomePage(canvas,caps,false,1);
 const job=buildHomeJob([part],1,caps,false);
 await sendHomeJob(d,job);
 assert.ok(d.requests[1].includes('monochrome'));
 const data=Buffer.from(job.documents[0]);
 const field=i=>data.readUInt32BE(4+i);
 assert.deepEqual([field(388),field(392),field(400),field(420)],[8,2480,18,1]);
 let pos=1800,rows=0;
 while(rows<3507){
  rows+=data[pos++]+1;
  let length=0;
  while(length<2480){
   const repeat=data[pos++]+1;
   assert.ok(repeat<=128);
   assert.equal(data[pos++],length<1240?54:18);
   length+=repeat;
  }
  assert.equal(length,2480);
 }
 assert.equal(rows,3507);
 assert.equal(pos,data.length);
});
