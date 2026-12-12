import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Worker as NodeWorker} from 'node:worker_threads';
import {identifyPrinter,printInterface} from '../docs/printer-models.mjs';
import {buildInkjetJob,prepareInkjetPage} from '../docs/inkjet-job.mjs';
import {deskjetPage,HP_WIDTH,HP_HEIGHT,mode10} from '../docs/deskjet.mjs';
import {escprPage,packEpson} from '../docs/escpr.mjs';
import {renderGutenprint} from '../docs/gutenprint.mjs';
import {sendTestJob} from '../docs/usb-print.mjs';

function device(vendorId,productName,protocol=2){
  const alternate={alternateSetting:0,interfaceClass:7,interfaceSubclass:1,interfaceProtocol:protocol,
    endpoints:[{type:'bulk',direction:'out',endpointNumber:3},{type:'bulk',direction:'in',endpointNumber:4}]};
  const configuration={configurationValue:1,interfaces:[{interfaceNumber:2,alternate,alternates:[alternate]}]};
  const writes=[];
  return {vendorId,productName,configuration,configurations:[configuration],writes,
    async open(){this.opened=true;},async close(){this.opened=false;},
    async claimInterface(n){assert.equal(n,2);},async releaseInterface(n){assert.equal(n,2);},
    async transferOut(n,bytes){
      assert.equal(n,3);assert.ok(bytes.length<=16384);
      writes.push(Buffer.from(bytes));return {status:'ok',bytesWritten:bytes.length};
    }};
}
for(const [vendorId,productId,language,names] of [
  [0x04b8,0x1188,'escpr',['EPSON L3210 Series','Epson EcoTank L3210','L3210']],
  [0x04a9,0x183a,'bjc-G3000-series',['Canon G2010 series','Canon PIXMA G2010','G2010']],
  [0x03f0,0x3654,'pcl3gui',['DeskJet 2300 series','HP DeskJet 2331 All-in-One Printer','DeskJet 2331']]
])test(names[1]+' selects the color profile by name or missing-name USB ID',()=>{
  for(const name of [...names,null,'  ']){
    const d={...device(vendorId,name),productId};
    const model=identifyPrinter(d);
    assert.ok(model.inkjet && model.color);
    assert.equal(model.language,language);
    assert.equal(printInterface(d,language).output,3);
    if(model.name.includes('2300'))assert.match(model.status,/2331/);
  }
  assert.equal(identifyPrinter(device(vendorId,names[2],4)).language,'ipp');
  assert.throws(()=>identifyPrinter({...device(vendorId,null),productId:productId+1}));
  assert.throws(()=>identifyPrinter({...device(vendorId,names[2]+'0'),productId}));
  assert.throws(()=>identifyPrinter({...device(0x04f9,null),productId}));
});

test('exact inkjet matching, IPP priority, unsupported protocols and wrong driver protection',async()=>{
  for(const [vendor,name,lang] of [[0x03f0,'HP DeskJet Ink Advantage 2135','pcl3gui'],
    [0x04a9,'Canon PIXMA MG2570S','bjc-MG2500-series'],[0x04b8,'EPSON L3250 Series','escpr'],
    [0x04b8,'EcoTank ET-2800','escpr'],[0x04b8,'L130','escp2-l130']]){
    const d=device(vendor,name);
    assert.equal(identifyPrinter(d).language,lang);
    assert.equal(printInterface(d,lang).output,3);
    assert.equal(identifyPrinter(device(vendor,name,4)).language,'ipp');
    assert.throws(()=>printInterface(device(vendor,name,3),lang),/bulk output/);
    const other=device(vendor,name);
    other.configuration.interfaces[0].alternate.interfaceSubclass=0;
    assert.throws(()=>printInterface(other,lang),/bulk output/);
    await assert.rejects(sendTestJob(d,new Uint8Array([1]),{language:'pdf'}),/changed/);
    assert.equal(d.writes.length,0);
  }
  for(const [vendor,name] of [[0x04b8,'ET-M1100'],[0x04b8,'L31100'],[0x04a9,'G2001'],
    [0x03f0,'Canon PIXMA G2000'],[0x03f0,'DeskJet 21300'],[0x04a9,'MG2500 Scanner']])
    assert.throws(()=>identifyPrinter(device(vendor,name)));
});

function readMode10(bytes,seed){
  const row=seed.slice();
  let x=0,p=0;
  function extension(){let n=0,b;do{b=bytes[p++];n+=b;}while(b===255);return n;}
  function pixel(){return bytes[p++]*65536+bytes[p++]*256+bytes[p++];}
  while(p<bytes.length){
    const cmd=bytes[p++];
    assert.equal(cmd&96,0);
    const skip=(cmd>>3)&3;
    x+=skip+(skip===3?extension():0);
    if(cmd&128){
      const rgb=pixel(),n=(cmd&7)+2+((cmd&7)===7?extension():0);
      row.fill(rgb,x,x+n);x+=n;
    }else for(let n=0;n<=(cmd&7);n++)row[x++]=pixel();
  }
  assert.ok(x<=row.length);assert.equal(p,bytes.length);
  return row;
}

test('HP mode 10 seed offsets, full RGB literals and extended runs round-trip',()=>{
  const seed=new Uint32Array(2400).fill(0x7fffff);
  for(const x of [0,1,2,3,257,258,777,2399]){
    const row=seed.slice();
    for(let i=x;i<Math.min(row.length,x+50);i++)row[i]=(i*3949)&0x7fffff;
    row.fill(0x123456,x+50);
    assert.deepEqual(readMode10(mode10(row,seed),seed),row);
  }
  assert.equal(mode10(seed,seed).length,0);
});

test('DeskJet page contains the expected red and blue samples on 3296 rows',async()=>{
  const page=Buffer.from(deskjetPage(Uint8Array.of(255,0,0,255,0,0,255,255),2,1));
  assert.ok(page.includes('@PJL ENTER LANGUAGE=PCL3GUI\n'));
  let p=page.indexOf('\x1b*p0Y')+5;
  let row=new Uint32Array(HP_WIDTH).fill(0x7fffff);
  for(let y=0;y<HP_HEIGHT;y++){
    const last=page.indexOf(87,p);
    const cmd=page.subarray(p,last).toString();
    assert.match(cmd,/^\x1b\*b\d+$/);
    const n=Number(cmd.slice(3));
    if(n)row=readMode10(page.subarray(last+1,last+1+n),row);
    p=last+1+n;
    if(y===1648){assert.equal(row[600],255<<15);assert.equal(row[1800],127);}
  }
  assert.ok(page.subarray(p).toString().startsWith('\x1b*rC\f'));
  await transfer(device(0x03f0,'DeskJet 2130 Series'),page);
  await transfer(device(0x03f0,'HP DeskJet 2331 All-in-One Printer'),page);
});
async function transfer(d,bytes){
  const {language}=identifyPrinter(d);
  const report=await sendTestJob(d,bytes,{language});
  assert.ok(report.transferComplete);assert.equal(d.opened,false);
  assert.deepEqual(Buffer.concat(d.writes),Buffer.from(bytes));
}

test('ESC/P-R reference A4 frame matches Epson 1.8.10 with normalized clock',async()=>{
  // Reference filter: L3110, 2892 × 4125 at 360 dpi, COLOR A4 PLAIN_NORMAL None Auto 0 0 0 Printer.
  const w=2892,h=4125,rgba=new Uint8Array(w*h*4).fill(255);
  for(let x=0;x<w*3;x++){
    const offset=4*Math.floor(x/3)+x%3;
    rgba[10*w*4+offset]=x%3?0:255;
    rgba[11*w*4+offset]=x%255;
  }
  const bytes=escprPage(rgba,w,h);
  bytes.fill(0,47,54);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'dc312d5d19d0971f74112202ea726213378d2c161d92aec120bfbfd172a9515a');
  assert.deepEqual([...packEpson(new Uint8Array(129*3))],[128,0,0,0]);
  await transfer(device(0x04b8,'EPSON L3110 Series'),bytes);
  await transfer(device(0x04b8,'EPSON L3210 Series'),bytes);
});

test('inkjet limits, collation, cancellation and incompatible parts',async()=>{
  const parts=[1,2].map(n=>({language:'escpr',bytes:Uint8Array.of(n)}));
  assert.deepEqual([...buildInkjetJob(parts,2,'escpr')],[1,2,1,2]);
  assert.throws(()=>buildInkjetJob(parts,1,'pcl3gui'),/changed/);
  assert.throws(()=>buildInkjetJob(parts,4,'escpr'),/count/);
  assert.throws(()=>buildInkjetJob([{language:'escpr',bytes:new Uint8Array(12*1024*1024)}],3,'escpr'),/32 MB/);
  await assert.rejects(prepareInkjetPage(null,'escpr',true,AbortSignal.abort()),{name:'AbortError'});
});

const wasm=new WebAssembly.Module(await readFile(new URL('../docs/inkjet.wasm',import.meta.url)));
test('worker loads the local driver and transfers the page through the mobile preparation API',async t=>{
  const original=globalThis.Worker;
  t.after(()=>{globalThis.Worker=original;});
  globalThis.Worker=class {
    constructor(url){
      const bridge=[
        "import {readFile} from 'node:fs/promises';",
        "import {parentPort} from 'node:worker_threads';",
        "globalThis.self=globalThis;",
        "self.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);",
        "globalThis.fetch=async u=>new Response(await readFile(u));",
        "await import("+JSON.stringify(url.href)+");",
        "parentPort.on('message',data=>self.onmessage({data}));"
      ].join('\n');
      this.thread=new NodeWorker(new URL('data:text/javascript,'+encodeURIComponent(bridge)));
      this.thread.on('message',data=>this.onmessage({data}));
      this.thread.on('error',error=>this.onerror(error));
    }
    postMessage(...args){this.thread.postMessage(...args);}
    terminate(){this.thread.terminate();}
  };
  const canvas={width:2,height:1,getContext(){return {
    getImageData:()=>({data:Uint8ClampedArray.of(255,0,0,255,0,0,255,255)})
  };}};
  const a=await prepareInkjetPage(canvas,'pcl3gui',true);
  const b=await prepareInkjetPage(canvas,'pcl3gui',false);
  assert.notDeepEqual(a.bytes,b.bytes);
  const c=await prepareInkjetPage(canvas,'escp2-l130',true);
  assert.ok(Buffer.from(c.bytes).includes('REMOTE1'));
  const abort=new AbortController();
  const pending=prepareInkjetPage(canvas,'bjc-G2000-series',true,abort.signal);
  abort.abort();
  await assert.rejects(pending,{name:'AbortError'});
});

const profiles=['G1000','G2000','G2010','G3000','G4000','MG2400','MG2500','E400','E410','iP2700','iP2800','TS3100',
  'L120','L130','L210','L310','L1300','L1800'];
for(const model of profiles)test(model+' renders a color sample using the bundled driver and sends a complete job',async()=>{
  const canon=!model.startsWith('L');
  const d=device(canon?0x04a9:0x04b8,model+' series');
  const {language}=identifyPrinter(d);
  const rgba=new Uint8Array(64*90*4).fill(255);
  for(let i=0;i<64;i++){
    const pos=(10*64+i)*4;
    rgba[pos+i%3]=0;
    rgba[pos+(i+1)%3]=0;
  }
  const page=Buffer.from(renderGutenprint(wasm,language,rgba,64,90));
  assert.ok(page.length>2000);
  if(canon){
    assert.ok(page.subarray(0,5).equals(Buffer.from('<?xml')));
    assert.ok(page.includes('\x1b[K')&&page.includes('\x1b(d'));
    assert.ok(page.subarray(-6).equals(Buffer.from('</cmd>')));
  }else{
    assert.ok(page.includes('@EJL 1284.4')&&page.includes('REMOTE1'));
    assert.ok(page.subarray(-16).includes('JE'));
  }
  await transfer(d,page);
});
