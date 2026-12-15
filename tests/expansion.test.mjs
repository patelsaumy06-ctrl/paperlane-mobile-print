// SPDX-License-Identifier: GPL-2.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {identifyPrinter,selectPrinter,printInterface} from '../docs/printer-models.mjs';
import {advertisedDrivers,chooseDriver,discover,parseDeviceId,diagnostic} from '../docs/compatibility.mjs';
import {sendTestJob} from '../docs/usb-print.mjs';
import {monochrome,encodeRaster} from '../docs/raster-engines.mjs';
import {deskjetPage} from '../docs/deskjet.mjs';
import {escprPage} from '../docs/escpr.mjs';
import {renderGutenprint} from '../docs/gutenprint.mjs';
import {homeCapabilities} from '../docs/ipp-codec.mjs';
import {buildHomeJob,prepareHomePage} from '../docs/home-job.mjs';
import {advertisedPaper} from '../docs/media.mjs';
import {layoutPlan} from '../docs/layout.mjs';
import {buildInkjetJob} from '../docs/inkjet-job.mjs';
const black=Uint8Array.of(0,0,0,255),white=Uint8Array.of(255,255,255,255);
function reply(value){
  const data=Buffer.from('00'+value);
  data.writeUInt16BE(data.length);
  return new DataView(data.buffer,data.byteOffset,data.byteLength);
}
function device(){
  const alt={alternateSetting:1,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,
    endpoints:[{direction:'out',endpointNumber:3,type:'bulk'}]};
  const iface={interfaceNumber:2,alternate:{alternateSetting:0},alternates:[alt]};
  const configuration={configurationValue:5,interfaces:[iface]};
  return {vendorId:7,productId:8,productName:'Unknown',configurations:[configuration],writes:0,
    id:'MANUFACTURER:Office;MODEL:A;COMMAND SET:PJL,PCLXL,PCL 5e;SN:private;',
    async open(){this.opened=true;},async close(){this.opened=false;},
    async selectConfiguration(n){assert.equal(n,5);this.configuration=configuration;},
    async claimInterface(n){assert.equal(n,2);},async releaseInterface(n){assert.equal(n,2);},
    async selectAlternateInterface(i,a){assert.equal(i,2);assert.equal(a,1);iface.alternate=alt;},
    async controlTransferIn(setup,n){
      assert.deepEqual(setup,{requestType:'class',recipient:'interface',value:0,request:0,index:513});
      assert.equal(n,1024);return {status:'ok',data:reply(this.id)};
    },
    async transferOut(ep,data){assert.equal(ep,3);assert.ok(data.length<=16384);this.writes++;return {status:'ok',bytesWritten:data.length};}};
}
test('strict model coverage, USB ID fallback and exclusions',()=>{
  for(const [vendorId,names,language] of [
    [0x04b8,'M100,M105,M200,M205,M1100,M1120,ET-M1100','escpr-mono'],
    [0x04a9,'G1010','bjc-G1000-series'],[0x04a9,'G2012,G3012','bjc-G3000-series'],
    [0x04a9,'MG3070S','bjc-MG3000-series'],[0x04a9,'MG3010','bjc-PIXMA-MG3010'],[0x04a9,'E470','bjc-PIXMA-E470'],
    [0x03f0,'DeskJet 2338,DeskJet Plus 4100,Smart Tank 515','pcl3gui'],
    [0x03f0,'Smart Tank 525,Smart Tank 580-590,Smart Tank 675','pcl3gui600'],
    [0x04f9,'HL-L2300D,DCP-L2520D','brlaser'],
    [0x04e8,'SL-M2070W,ML-1865W,M2020','qpdl-v3'],[0x04e8,'SCX-3400,ML-2165,ML-2525','qpdl-4960']
  ])for(const name of names.split(',')){
    const d={...device(),vendorId,productName:name+' Series'};
    const p=identifyPrinter(d);
    assert.equal(p.language,language);
    if(language==='escpr-mono')assert.equal(p.color,false);
    assert.equal(printInterface(d,language).output,3);
    assert.throws(()=>identifyPrinter({...d,productName:name+'X-invalid'}));
  }
  assert.equal(identifyPrinter({vendorId:0x04a9,productId:0x183b}).language,'bjc-G3000-series');
  for(const [vendorId,productName] of [[0x04a9,'LBP2900B'],[0x04e8,'ML-1676P'],[0x03f0,'LaserJet 1020'],[0x04b8,'M1050']])
    assert.throws(()=>identifyPrinter({vendorId,productName}));
});
test('IEEE 1284 choices are device bound, redacted and checked again before output',async()=>{
  const d=device(),p=await selectPrinter(d);
  assert.equal(p.language,'pcl5e');
  assert.equal(d.writes,0);assert.equal(d.opened,false);
  assert.ok(!JSON.stringify(diagnostic(d,p)).includes('private'));
  assert.throws(()=>chooseDriver(d,'zpl'));
  assert.equal(chooseDriver(d,'pclxl').language,'pclxl');
  assert.throws(()=>printInterface(d,'pcl5e'));
  await sendTestJob(d,new Uint8Array(32769),{language:'pclxl'});
  assert.equal(d.writes,3);
  d.id='MFG:Office;MDL:B;CMD:PJL,PCLXL;';
  await assert.rejects(sendTestJob(d,black,{language:'pclxl'}),/changed/);
  assert.equal(d.writes,3);assert.equal(d.opened,false);
  assert.throws(()=>parseDeviceId(new DataView(Uint8Array.of(0,255,65).buffer)));
  assert.throws(()=>parseDeviceId(reply('CMD:PCL5e;CMD:PCL5c;')));
});
test('language gates and bounded identification timeout',async()=>{
  for(const [MFG,MDL,CMD,expected] of [['Xerox','A','PCL,PDF,POSTSCRIPT',[]],
    ['Ricoh','B','PCL5C,POSTSCRIPT 3',['postscript','pcl5c']],['Zebra','ZD220','ZPLII',['zpl']],
    ['TSC','TE200','TSPL2',['tspl']],['TSC','TE300','TSPL2',[]],
    ['EPSON','TM-T20II','ESC/POS',['escpos']],['EPSON','LX-310','ESC/P',['escp']]])
    assert.deepEqual(advertisedDrivers({MFG,MDL,CMD}),expected);
  const d=device();d.controlTransferIn=()=>new Promise(()=>{});
  await assert.rejects(discover(d,15),/timed out/);
  assert.equal(d.opened,false);assert.equal(d.writes,0);
});
test('USB stall recovery never repeats an ambiguous write',async()=>{
  const d=device();await selectPrinter(d);let cleared=0;
  d.transferOut=async()=>{d.writes++;return {status:'stall'};};
  d.clearHalt=async(dir,ep)=>{assert.equal(dir,'out');assert.equal(ep,3);cleared++;};
  await assert.rejects(sendTestJob(d,black,{language:'pcl5e'}),/stalled/);
  assert.equal(cleared,1);assert.equal(d.writes,1);assert.equal(d.opened,false);
});
test('Gutenprint renders nonempty A4 output for new Canon profiles',async()=>{
  const module=new WebAssembly.Module(await readFile(new URL('../docs/inkjet.wasm',import.meta.url)));
  for(const productName of ['Canon PIXMA MG3010','E470']){
    const {language}=identifyPrinter({vendorId:0x04a9,productName});
    const bytes=renderGutenprint(module,language,new Uint8Array(16*22*4).fill(75),16,22);
    assert.ok(Buffer.from(bytes).includes('xmlns:ivec="http://www.canon.com/ns/cmd/'));assert.ok(bytes.length>500);
  }
});
test('Epson mono quality byte and HP 600 dpi CRD and mode 10',()=>{
  const mono=Buffer.from(escprPage(black,1,1,new Date(),true));
  assert.equal(mono[mono.indexOf('setq')+6],1);
  assert.ok(mono.includes('dsnd')&&mono.includes('endj'));
  const hp=Buffer.from(deskjetPage(black,1,1,true));
  assert.ok(hp.includes(Buffer.from([1,2,88,2,88,10,1,32,1])));
  assert.ok(hp.includes('\x1b*t600R\x1b*r4800S'));
});
test('monochrome uses black MSB, white padding, and transparency',()=>{
  assert.deepEqual([...monochrome(black,1,1,9,9,'text').slice(0,2)],[255,128]);
  assert.ok(!monochrome(new Uint8Array(4),1,1,8,8,'text').some(Boolean));
  assert.throws(()=>encodeRaster('unknown',black,1,1));
  assert.throws(()=>encodeRaster('pclxl',black,10000,10000));
});
test('Brother 1030 block lengths, record boundaries and full page height',()=>{
  const job=Buffer.from(encodeRaster('brlaser',black,1,1));
  let pos=job.indexOf('\x1b*b1030m')+8,lines=0;
  assert.ok(pos>8);
  while(job.toString('ascii',pos,pos+5)!=='1030M'){
    const split=job.indexOf('w',pos),n=Number(job.toString('ascii',pos,split));
    assert.ok(n<16352&&n>=3);pos=split+1;
    assert.equal(job[pos],0);const count=job[pos+1];assert.ok(count<=64);
    const end=pos+n;pos+=2;
    for(let i=0;i<count;i++){
      const edits=job[pos++];
      if(edits===1){
        assert.deepEqual([...job.subarray(pos,pos+4)],[7,255,255,86]);pos+=608;
      }else assert.ok(edits===255||i>0&&edits===0);
    }
    assert.equal(pos,end);lines+=count;
  }
  assert.equal(lines,6817);assert.ok(job.includes('@PJL EOJ'));
});
test('QPDL v3 band widths and checksum',()=>{
  for(const [lang,width] of [['qpdl-v3',4864],['qpdl-4960',4960]]){
    const job=Buffer.from(encodeRaster(lang,black,1,1)),p=job.indexOf('QPDL\n')+5+17;
    assert.equal(job[p],12);assert.equal(job.readUInt16BE(p+2),width);
    const end=p+11+job.readUInt32BE(p+7);
    assert.equal(job.readUInt32BE(end-4),job.subarray(p+11,end-4).reduce((a,b)=>a+b,0));
  }
});
test('PCL5 row sizes and binary PCL XL padded little-endian image',()=>{
  for(const [lang,stride] of [['pcl5e',285],['pcl5c',6840]]){
    const out=Buffer.from(encodeRaster(lang,white,1,1));
    assert.ok(out.includes('\x1b*b'+stride+'W'));assert.ok(out.includes('\x1b*rB\f'));
    assert.ok(out.length<32*1024*1024);
  }
  const xl=Buffer.from(encodeRaster('pclxl',white,1,1));
  const start=xl.indexOf(Buffer.from([0xb1,0xfa]));
  assert.ok(start>0);assert.equal(xl.readUInt32LE(start+2),4);
  assert.deepEqual([...xl.subarray(start+6,start+11)],[255,0,0,0,0xb2]);
});
test('thermal sizes and bit polarity, dot matrix column mode and bounded copies',()=>{
  const job=lang=>Buffer.from(encodeRaster(lang,black,1,1));
  const ts=job('tspl');assert.ok(ts.includes('BITMAP 0,0,100,1200,0,'));
  assert.equal(ts[60000],0);
  const zpl=job('zpl').toString();assert.equal(zpl.match(/\^GFA,60000/g).length,2);
  assert.ok(zpl.endsWith('^FS^XZ'));
  const pos=job('escpos');assert.deepEqual([...pos.subarray(2,10)],[29,118,48,0,72,0,128,0]);
  const dot=job('escp');assert.ok(dot.includes(Buffer.from([27,42,0,200,1])));
  const part={language:'escpos',bytes:pos};
  assert.equal(buildInkjetJob([part,part],3,'escpos').length,pos.length*6);
});
test('advertised media, custom dimensions, PDF duplex and odd-copy separation',()=>{
  for(const name of ['iso_a5_148x210mm','iso_a3_297x420mm','na_letter_8.5x11in','na_legal_8.5x14in','custom_card_100x150mm'])
    assert.ok(advertisedPaper(name));
  assert.equal(advertisedPaper('custom_max_100x150mm'),null);
  assert.equal(advertisedPaper('custom_bad_1000x1500mm'),null);
  const caps=homeCapabilities(new Map([['operations-supported',[2]],['color-supported',[true]],
    ['document-format-supported',['application/pdf']],['media-supported',['na_letter_8.5x11in']],
    ['sides-supported',['one-sided','two-sided-long-edge']]]));
  const plan=layoutPlan({count:1},'1',1,{paper:caps.paper,margins:[5,5,5,5],kind:'1'});
  assert.equal(plan.layouts[0][0].w,205.9);
  caps.side='two-sided-long-edge';
  const job=buildHomeJob([{width:1,height:1,color:false,bytes:black}],2,caps,false);
  assert.equal(job.documents.length,2);
  assert.ok(Buffer.from(job.documents[0]).includes('/MediaBox [0 0 612.00 792.00]'));
  caps.side='two-sided-short-edge';
  assert.throws(()=>buildHomeJob([{bytes:black}],1,caps,false),/duplex/);
});
test('Apple Raster needs explicit URF capabilities and has UNIRAST and page headers',async()=>{
  const attrs=new Map([['operations-supported',[2]],['color-supported',[false]],
    ['document-format-supported',['image/urf']],['media-supported',['iso_a5_148x210mm']]]);
  assert.throws(()=>homeCapabilities(attrs),/format/);
  attrs.set('urf-supported',['W8','RS300-600']);
  const caps=homeCapabilities(attrs);
  const part=await prepareHomePage({width:1,height:1,getContext:()=>({getImageData:()=>({data:white})})},caps,false,2);
  const data=Buffer.from(buildHomeJob([part],2,caps,false).documents[0]);
  assert.equal(data.subarray(0,8).toString(),'UNIRAST\0');assert.equal(data.readUInt32BE(8),2);
  assert.deepEqual([...data.subarray(12,15)],[8,0,1]);
  assert.equal(data.readUInt32BE(24),1748);assert.equal(data.readUInt32BE(28),2480);
  assert.equal(data.readUInt32BE(32),300);
});
