import test from 'node:test';
import assert from 'node:assert/strict';
import {sendTestJob} from '../docs/usb-print.mjs';
test('Brother document uses the discovered interface and endpoint; driver mismatches and IPP-only interfaces refuse writes',async()=>{
 const {device,calls,received}=fake({vendorId:0x04f9});
 device.productName='HL-L8360CDW series';
 const iface=device.configuration.interfaces[0];
 iface.interfaceNumber=4;
 iface.alternate.endpoints[0].endpointNumber=5;
 const bytes=Uint8Array.of(1,2,3);
 await assert.rejects(sendTestJob(device,bytes),/printer changed/);
 assert.deepEqual(calls,[]);
 await sendTestJob(device,bytes,{language:'pdf'});
 assert.deepEqual(calls,['open','claim:4','write:5','release:4','close']);
 assert.deepEqual(received[0],bytes);
 calls.length=0; iface.alternate.interfaceProtocol=4;
 await assert.rejects(sendTestJob(device,bytes,{language:'pdf'}),/interface/);
 assert.deepEqual(calls,[]);
});
function fake({vendorId=0x04e8,productId=0x345b,write,protocol=2,closeError=false}={}){
 const calls=[],received=[];
 const alternate={alternateSetting:0,interfaceClass:7,interfaceProtocol:protocol,endpoints:[{direction:'out',type:'bulk',endpointNumber:2}]};
 const config={configurationValue:1,interfaces:[{interfaceNumber:1,alternate,alternates:[alternate]}]};
 const device={vendorId,productId,opened:false,configurations:[config],configuration:config,
  get serialNumber(){throw Error('Do not read serial');},
  async open(){calls.push('open');this.opened=true;},async claimInterface(n){calls.push('claim:'+n);},
  async releaseInterface(n){calls.push('release:'+n);},async close(){calls.push('close');if(closeError)throw Error('disconnect');this.opened=false;},
  async transferOut(endpoint,data){calls.push('write:'+endpoint);received.push(data.slice());return write?write(data,calls):{status:'ok',bytesWritten:data.length};}};
 return {device,calls,received};
}
test('uses verified interface and bounded chunks, closes after acknowledged transfer',async()=>{
 const {device,calls,received}=fake();const bytes=Uint8Array.from({length:40000},(_,i)=>i&255);
 const result=await sendTestJob(device,bytes);
 assert.equal(result.transferComplete,true);assert.equal(result.bytesSent,40000);assert.equal('printed' in result,false);
 assert.deepEqual(calls,['open','claim:1','write:2','write:2','write:2','release:1','close']);
 assert.ok(received.every(b=>b.length<=16384));assert.deepEqual(Buffer.concat(received),Buffer.from(bytes));
});
test('document-sized payloads exceed the old test-page limit; oversized jobs never open USB',async()=>{
 const {device,received}=fake(),bytes=new Uint8Array(1024*1024+17).fill(0x5a);
 const result=await sendTestJob(device,bytes);
 assert.equal(result.bytesSent,bytes.length);assert.deepEqual(Buffer.concat(received),Buffer.from(bytes));
 const oversized=fake();await assert.rejects(sendTestJob(oversized.device,new Uint8Array(32*1024*1024+1)));
 assert.deepEqual(oversized.calls,[]);
});
test('rejects other printers and mismatched interfaces without opening or writing',async()=>{
 for(const options of [{vendorId:1},{productId:2},{protocol:4}]){const {device,calls}=fake(options);await assert.rejects(sendTestJob(device,new Uint8Array(2)));assert.deepEqual(calls,[]);}
});
test('continues only acknowledged short writes without duplicating bytes',async()=>{
 const accepted=[];const {device}=fake({write:data=>{const n=Math.min(7,data.length);accepted.push(...data.subarray(0,n));return {status:'ok',bytesWritten:n};}});
 const bytes=Uint8Array.from({length:33},(_,i)=>i);const r=await sendTestJob(device,bytes);assert.equal(r.bytesSent,33);assert.deepEqual(accepted,[...bytes]);
});
test('stalled transfer is not retried and reports ambiguous output',async()=>{
 const {device,calls}=fake({write:()=>({status:'stall',bytesWritten:0})});
 await assert.rejects(sendTestJob(device,new Uint8Array(10)),e=>e.printReport.outputMayHaveStarted&&!e.printReport.transferComplete);
 assert.equal(calls.filter(x=>x.startsWith('write')).length,1);assert.equal(calls.at(-1),'close');
});
test('timeout closes the device, does not retry and does not claim print success',async()=>{
 const {device,calls}=fake({write:()=>new Promise(()=>{})});
 await assert.rejects(sendTestJob(device,new Uint8Array(10),{timeoutMs:15}),e=>e.name==='TimeoutError'&&e.printReport.outputMayHaveStarted);
 assert.equal(calls.at(-1),'close');assert.equal(device.opened,false);
});
test('user cancellation stops future chunks and closes the connection',async()=>{
 const controller=new AbortController();const {device,calls}=fake();
 await assert.rejects(sendTestJob(device,new Uint8Array(40000),{signal:controller.signal,onProgress:()=>controller.abort()}),e=>e.name==='AbortError'&&e.printReport.bytesSent===16384);
 assert.equal(calls.filter(x=>x.startsWith('write')).length,1);assert.equal(calls.at(-1),'close');
});
test('reports cleanup errors and does not close a connection owned by another operation',async()=>{
 const {device}=fake({closeError:true});const r=await sendTestJob(device,new Uint8Array(10));assert.match(r.cleanupWarning,/Unplug/);
 const other=fake();other.device.opened=true;await assert.rejects(sendTestJob(other.device,new Uint8Array(1)),/already/);assert.deepEqual(other.calls,[]);
});
