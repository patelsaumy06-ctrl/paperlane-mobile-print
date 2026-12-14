import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync, inflateSync} from 'node:zlib';
import {makeColorJob} from '../docs/color-job.mjs';
import {chooserFilters, identifyPrinter} from '../docs/printer-models.mjs';
import {sendTestJob} from '../docs/usb-print.mjs';

const rgb = {width:2, height:1, color:true, bytes:deflateSync(Buffer.from([255,0,0,0,255,0]))};
const gray = {width:2, height:1, color:false, bytes:deflateSync(Buffer.from([60,180]))};

for (const [vendorId, productName, language] of [
  [0x03f0, 'HP Color LaserJet M553', 'pdf'],
  [0x03f0, 'Color LaserJet Enterprise M553dn', 'pdf'],
  [0x04a9, 'Canon LBP654C', 'postscript'],
  [0x04a9, 'Canon Color imageCLASS LBP664Cdw', 'postscript'],
  [0x04b8, 'WF-C5790 Series', 'postscript'],
]) {
  test(productName+' selects and sends the matching wire format', async () => {
    const captured = [];
    const alt = {alternateSetting:0,interfaceClass:7,interfaceProtocol:2,
      endpoints:[{direction:'out',type:'bulk',endpointNumber:6}]};
    const config = {configurationValue:1,interfaces:[{interfaceNumber:3,alternate:alt,alternates:[alt]}]};
    const device = {vendorId,productName,configurations:[config],configuration:config,
      async open(){this.opened=true},async close(){this.opened=false},
      async claimInterface(n){assert.equal(n,3)},async releaseInterface(n){assert.equal(n,3)},
      async transferOut(n,bytes){assert.equal(n,6); captured.push(bytes); return {status:'ok',bytesWritten:bytes.length}}
    };
    assert.ok(chooserFilters.some(filter=>filter.vendorId===undefined && filter.classCode===7));
    const model = identifyPrinter(device);
    assert.equal(model.language,language);
    assert.equal(model.color,true);
    const job = makeColorJob(model.language,[rgb,gray],2);
    await sendTestJob(device,job,{language:model.language});
    const wire = Buffer.concat(captured);
    assert.deepEqual(wire,Buffer.from(job));
    if(language==='pdf'){
      assert.match(wire.toString('latin1'),/@PJL ENTER LANGUAGE=PDF\r\n%PDF-1.4/);
      return;
    }
    const ps = wire.toString('ascii');
    assert.ok(ps.startsWith('%!PS-Adobe-3.0'));
    const rasters=[...ps.matchAll(/paintRaster\n([\s0-9A-F]+)>\nrestore showpage/g)]
      .map(match=>inflateSync(Buffer.from(match[1].replace(/\s/g,''),'hex')));
    assert.deepEqual(rasters,[rgb,gray,rgb,gray].map(p=>inflateSync(p.bytes)));
    assert.equal((ps.match(/\/DeviceRGB setcolorspace/g)||[]).length,2);
    assert.equal((ps.match(/\/DeviceGray setcolorspace/g)||[]).length,2);
  });
}

test('similar names, unrelated vendors and excessive PostScript jobs are refused',()=>{
  for(const [vendorId,productName] of [[0x04b8,'WF-C5710 Series'],[0x04a9,'Canon LBP663C'],[0x03f0,'Color LaserJet M5530'],[0x03f0,'WF-C5790 Series']])
    assert.throws(()=>identifyPrinter({vendorId,productName}));
  assert.throws(()=>makeColorJob('postscript',[{...rgb,bytes:new Uint8Array(6*1024*1024)}],3),/32 MB/);
  assert.throws(()=>makeColorJob('postscript',[gray],4),/sheet count/);
});
