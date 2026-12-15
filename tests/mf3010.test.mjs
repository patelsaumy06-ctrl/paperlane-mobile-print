// SPDX-License-Identifier: GPL-2.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {identifyPrinter,printInterface} from '../docs/printer-models.mjs';
import {checkMf3010Status,sendTestJob,matchesPrinter} from '../docs/usb-print.mjs';
import {probePrinter} from '../docs/usb.mjs';
import {createEncoder,rasterBands} from '../docs/mf3010-raster.mjs';
import {buildMf3010Job,inspectMf3010Job,stride,height,width,bandRows} from '../docs/mf3010.mjs';

const reference = name => readFileSync(new URL('./fixtures/mf3010/'+name+'.prn',import.meta.url));
const wasm = new WebAssembly.Module(readFileSync(new URL('../docs/mf3010.wasm',import.meta.url)));
const encode = createEncoder(wasm);

function printer(status=24){
  const calls=[],out=[];
  const alt={alternateSetting:0,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,
    endpoints:[{direction:'out',type:'bulk',endpointNumber:1},{direction:'in',type:'bulk',endpointNumber:2}]};
  const scanner={...alt,interfaceClass:255,endpoints:[{direction:'out',type:'bulk',endpointNumber:3}]};
  const config={configurationValue:1,interfaces:[scanner,alt].map((a,i)=>({interfaceNumber:i,alternate:a,alternates:[a]}))};
  const d={vendorId:0x04a9,productId:0x2759,productName:'MF3010',configurations:[config],configuration:null,
    async open(){calls.push('open');this.opened=true;},
    async selectConfiguration(n){calls.push('config '+n);this.configuration=config;},
    async claimInterface(n){calls.push('claim '+n);},
    async controlTransferIn(setup,n){
      calls.push('status');
      assert.deepEqual(setup,{requestType:'class',recipient:'interface',request:1,index:1,value:0});
      assert.equal(n,1);
      return status===null?{status:'stall'}:{status:'ok',data:new DataView(Uint8Array.of(status).buffer)};
    },
    async transferOut(ep,data){
      assert.equal(ep,1);assert.ok(data.length<=16384);
      const n=Math.min(data.length,8000);
      out.push(data.slice(0,n));return {status:'ok',bytesWritten:n};
    },
    async clearHalt(direction,n){calls.push('clear '+direction+' '+n);},
    async releaseInterface(n){calls.push('release '+n);},
    async close(){calls.push('close');this.opened=false;}
  };
  return {d,config,alt,calls,out};
}
const send=(d,bytes=reference('square'),options={})=>sendTestJob(d,bytes,{language:'mf3010',...options});

test('MF3010 composite USB profile validates identity and avoids the scanner',async()=>{
  const {d,calls}=printer();
  for(const name of ['','MF3010','Canon imageCLASS MF3010','i-SENSYS MF3010','Canon MF3010 Series']){
    d.productName=name;
    assert.equal(identifyPrinter(d).language,'mf3010');
    assert.equal(matchesPrinter(d),true);
    assert.equal(printInterface(d,'mf3010').input,2);
  }
  const access=await probePrinter(d);
  assert.equal(access.interfaces[0].output,1);
  assert.deepEqual(calls,['open','config 1','claim 1','release 1','close']);
});

test('conflicting names, IDs, interfaces and endpoints never enable the MF3010 driver',async()=>{
  for(const change of [
    ({d})=>d.productId++,({d})=>d.vendorId++,({d})=>d.productName='Canon MF30100',
    ({d})=>d.productName='Canon G3010 series',({alt})=>alt.interfaceSubclass=0,
    ({alt})=>alt.interfaceProtocol=1,({alt})=>alt.alternateSetting=1,
    ({config})=>config.interfaces[1].interfaceNumber=0,({config})=>config.configurationValue=2,
    ({alt})=>alt.endpoints.pop(),({alt})=>alt.endpoints[0].endpointNumber=3,
    ({alt})=>alt.endpoints[1].type='interrupt'
  ]){
    const p=printer();change(p);
    assert.equal(matchesPrinter(p.d),false);
    await assert.rejects(send(p.d));assert.deepEqual(p.calls,[]);
  }
});

test('independent blank and square rasters match entire Canon jobs byte for byte',()=>{
  assert.equal(stride,621);assert.equal(height,4676);assert.equal(width,4960);
  for(const name of ['blank','square']){
    const bands=[];
    for(let y=0;y<height;y+=bandRows){
      const rows=Math.min(bandRows,height-y),pixels=new Uint8Array(stride*rows);
      if(name==='square')for(let j=0;j<rows;j++)
        if(y+j>=400&&y+j<800)pixels.fill(255,j*stride+75,j*stride+150);
      bands.push(encode(pixels,y));
    }
    assert.equal(bands.length,19);
    assert.deepEqual(Buffer.from(buildMf3010Job([bands],1)),reference(name));
  }
});

test('Canon reference jobs including long records, fragmented packets and page transitions',()=>{
  for(const name of ['blank','line','text','square','medium','noise','double','triple']){
    const bytes=reference(name),pages=inspectMf3010Job(bytes);
    assert.equal(pages.length,name==='double'?2:name==='triple'?3:1);
    if(name==='noise')assert.ok(pages[0][2].length>65535);
    if(name==='medium')assert.equal(pages[0][2].length,36375);
    assert.deepEqual(Buffer.from(buildMf3010Job(pages,1)),bytes);
  }
  const single=name=>inspectMf3010Job(reference(name))[0];
  const parts=['square','text','blank'].map(single);
  assert.deepEqual(Buffer.from(buildMf3010Job(parts,1)),reference('triple'));
  const collated=inspectMf3010Job(buildMf3010Job(parts,2));
  assert.deepEqual(collated.map(page=>page[0].length),[24,44,24,24,44,24]);
  assert.throws(()=>buildMf3010Job(parts,4));
  assert.throws(()=>buildMf3010Job(Array(11).fill(parts[0]),2));
  assert.throws(()=>buildMf3010Job([parts[0].slice(1)],1));
});

test('WASM recompresses independently decoded Canon line, text and dense rasters exactly',()=>{
  for(const name of ['line','text','medium','noise']){
    const raster=gunzipSync(readFileSync(new URL('./fixtures/mf3010/'+name+'.raw.gz',import.meta.url)));
    assert.equal(raster.length,stride*height);
    const bands=[];
    for(let y=0;y<height;y+=bandRows)
      bands.push(encode(raster.subarray(y*stride,(y+bandRows)*stride),y));
    assert.deepEqual(Buffer.from(buildMf3010Job([bands],1)),reference(name));
  }
});

test('300 dpi RGBA to JBIG covers every row, matches Canon square, bounds strip memory',()=>{
  const bands=[];
  for(let y=0;y<height;y+=1536){
    const rows=Math.min(height-y,1536);
    const pixels=new Uint8ClampedArray(2480*rows*3).fill(255);
    assert.ok(pixels.byteLength<12*1024*1024);
    if(!y)for(let j=300;j<600;j++)for(let x=300;x<600;x++)
      pixels.fill(0,(j*2480+x)*4,(j*2480+x)*4+3);
    bands.push(...rasterBands(pixels,300,y,rows,'text',encode));
  }
  assert.deepEqual(Buffer.from(buildMf3010Job([bands],1)),reference('square'));
  const api=new WebAssembly.Instance(wasm,{wasi_snapshot_preview1:{fd_close:()=>8,fd_seek:()=>8,fd_write:()=>8}}).exports;
  assert.throws(()=>api.memory.grow(129),RangeError);
});

test('600 dpi black is MSB first with white padding, gray tones dither and invalid inputs fail',()=>{
  const rgba=new Uint8ClampedArray(width*102*4).fill(255);
  for(let y=0;y<102;y++)for(const x of [0,2,7,4959])rgba.fill(0,(y*width+x)*4,(y*width+x)*4+3);
  const pack=mode=>rasterBands(rgba,600,4608,68,mode,b=>b)[0];
  const packed=pack('text');
  assert.equal(packed.length,68*621);
  assert.equal(packed[0],0xa1);assert.equal(packed[619],1);assert.equal(packed[620],0);
  for(let i=0;i<rgba.length;i+=4)rgba.fill(128,i,i+3);
  assert.equal(pack('text')[0],255);
  const halftone=pack('photo');
  assert.notEqual(halftone[0],halftone[621]);
  assert.throws(()=>rasterBands(rgba,300,0,256,'text',encode));
  assert.throws(()=>encode(new Uint8Array(100),0));
});

test('wrong language, truncated or corrupt framing cannot open the device',async()=>{
  const {d,calls}=printer();
  await assert.rejects(sendTestJob(d,Uint8Array.of(1),{language:'pdf'}));
  for(const bytes of [Buffer.from('%PDF-1.4'),reference('text').subarray(0,-1),reference('noise')]){
    if(bytes.length>5000)bytes[775]^=1;
    await assert.rejects(send(d,bytes),/Invalid MF3010/);
  }
  assert.deepEqual(calls,[]);
});

test('class status and short bulk writes preserve the complete job without claiming completion',async()=>{
  const {d,calls,out}=printer();
  const status=await checkMf3010Status(d);
  assert.match(status.port,/Online/);assert.equal(out.length,0);assert.equal(status.transferComplete,false);
  const bytes=reference('noise');
  const result=await send(d,bytes);
  assert.equal(result.transferComplete,true);assert.equal(result.bytesSent,bytes.length);
  assert.deepEqual(Buffer.concat(out),bytes);
  assert.deepEqual(calls.slice(-4),['claim 1','status','release 1','close']);
});

test('paper, offline and error port states block output and unavailable status is reported',async()=>{
  for(const [bits,reason] of [[56,/paper/],[8,/offline/],[16,/error/]]){
    const {d,out,calls}=printer(bits);
    await assert.rejects(send(d),reason);
    assert.equal(out.length,0);assert.equal(calls.at(-1),'close');
  }
  assert.match((await checkMf3010Status(printer(null).d)).port,/unavailable/);
});

test('stall recovery, disconnect, timeout and cancellation never retry ambiguous data',async()=>{
  for(const fault of ['stall','disconnect','timeout','cancel']){
    const {d,calls}=printer();
    const controller=new AbortController();
    d.transferOut=async()=>{
      calls.push('write');
      if(fault==='disconnect')throw new DOMException('unplug','NetworkError');
      if(fault==='cancel')controller.abort();
      if(fault==='stall')return {status:'stall'};
      return new Promise(()=>{});
    };
    await assert.rejects(send(d,reference('square'),{signal:controller.signal,timeoutMs:30}),e=>{
      assert.ok(e.printReport.outputMayHaveStarted);
      if(fault==='timeout')assert.equal(e.name,'TimeoutError');
      if(fault==='cancel')assert.equal(e.name,'AbortError');
      return true;
    });
    assert.equal(calls.includes('clear out 1'),fault==='stall');
    assert.equal(calls.filter(x=>x==='write').length,1);assert.equal(calls.at(-1),'close');
  }
});
