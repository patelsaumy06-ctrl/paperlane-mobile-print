import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {identifyPrinter} from '../docs/printer-models.mjs';
import {makePdfJob, compressPage, wrapPdfJob} from '../docs/color-pdf.mjs';

test('RGB and grayscale store the expected channels and collated pages have valid object offsets',async()=>{
 const canvas={width:2,height:1,getContext:()=>({getImageData:()=>({data:Uint8Array.of(255,0,0,255,0,255,0,255)})})};
 const color=await compressPage(canvas,true), gray=await compressPage(canvas,false);
 assert.deepEqual([...inflateSync(color.bytes)],[255,0,0,0,255,0]);
 assert.deepEqual([...inflateSync(gray.bytes)],[54,182]);
 const pdf=makePdfJob([color,gray],2), text=Buffer.from(pdf).toString('latin1');
 const xref=Number(/startxref\n(\d+)/.exec(text)[1]);
 assert.equal(text.slice(xref,xref+4),'xref');
 const offsets=text.slice(xref).split('\n').slice(3,12);
 offsets.forEach((entry,i)=>assert.ok(text.slice(Number(entry.slice(0,10))).startsWith((i+1)+' 0 obj')));
 assert.deepEqual([...text.matchAll(/\/PrintImage (\d+) 0 R/g)].map(match=>match[1]),['4','5','4','5']);
 assert.match(text,/\/ColorSpace \/DeviceRGB/);assert.match(text,/\/ColorSpace \/DeviceGray/);
 const wire=Buffer.from(wrapPdfJob(pdf)).toString('latin1');
 assert.ok(wire.includes('@PJL ENTER LANGUAGE=PDF\r\n'+text));
 assert.ok(wire.endsWith('\x1b%-12345X'));
});

test('all three Brother model descriptors match, unrelated models and vendors do not',()=>{
 for (const model of ['HL-L8260CDW','HL-L8360CDW','HL-L9310CDW']){
  assert.equal(identifyPrinter({vendorId:0x04f9,productName:'Brother '+model+' series'}).color,true);
 }
 for(const device of [{vendorId:0x04f9,productName:'Brother HL-L2300DX'},{vendorId:1,productName:'HL-L9310CDW'}])
  assert.throws(()=>identifyPrinter(device));
});
