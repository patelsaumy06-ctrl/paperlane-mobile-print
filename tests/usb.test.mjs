import test from 'node:test';
import assert from 'node:assert/strict';
import {probePrinter,usbErrorMessage} from '../docs/usb.mjs';

function fakePrinter({configured=true,claimError=null,releaseError=null,printerClass=7}={}) {
  const calls=[];
  const alternate={alternateSetting:0,interfaceClass:printerClass,interfaceProtocol:2,endpoints:[{direction:'out',type:'bulk',endpointNumber:1}]};
  const config={configurationValue:1,interfaces:[{interfaceNumber:0,alternate,alternates:[alternate]}]};
  const device={productName:'Test printer',manufacturerName:'Test manufacturer',vendorId:1,productId:2,opened:false,
    get serialNumber(){throw new Error('Serial number must not be accessed');},
    configurations:[config],configuration:configured?config:null,
    async open(){calls.push('open');this.opened=true;},
    async selectConfiguration(id){calls.push('select:'+id);this.configuration=config;},
    async claimInterface(id){calls.push('claim:'+id);if(claimError)throw claimError;},
    async selectAlternateInterface(){calls.push('alternate');},
    async releaseInterface(id){calls.push('release:'+id);if(releaseError)throw releaseError;},
    async close(){calls.push('close');this.opened=false;},
    async transferOut(){throw new Error('Print data must never be sent');},
    async controlTransferOut(){throw new Error('Control payload must never be sent');}};
  return {device,calls};
}
test('verifies USB access, releases it, and never marks printing supported',async()=>{
  const {device,calls}=fakePrinter(); const result=await probePrinter(device);
  assert.equal(result.access,true); assert.equal(result.printingSupported,false);
  assert.deepEqual(calls,['open','claim:0','release:0','close']); assert.equal(device.opened,false);
  assert.equal('serialNumber' in result,false);
});
test('selects a configuration only when none is active',async()=>{
  const {device,calls}=fakePrinter({configured:false}); await probePrinter(device);
  assert.deepEqual(calls,['open','select:1','claim:0','release:0','close']);
});
test('closes on a denied claim and preserves failure diagnostics',async()=>{
  const error=new DOMException('Denied','SecurityError'); const {device,calls}=fakePrinter({claimError:error});
  await assert.rejects(probePrinter(device),e=>e.report.access===false&&e.name==='SecurityError');
  assert.deepEqual(calls,['open','claim:0','close']);
});
test('does not open storage or other non-printer interfaces',async()=>{
  const {device,calls}=fakePrinter({printerClass:8});
  await assert.rejects(probePrinter(device),e=>e.code==='NO_PRINTER_INTERFACE');
  assert.deepEqual(calls,[]);
});
test('reports cleanup failure without pretending the connection is released',async()=>{
  const {device,calls}=fakePrinter({releaseError:new Error('Disconnected')});
  const result=await probePrinter(device);
  assert.match(result.cleanupWarning,/Unplug/); assert.equal(calls.at(-1),'close');
});
test('distinguishes cancellation from permission and cable failures',()=>{
  assert.match(usbErrorMessage({name:'NotFoundError'}),/No printer was selected/);
  assert.match(usbErrorMessage({name:'SecurityError'}),/blocked/);
  assert.match(usbErrorMessage({name:'NetworkError'}),/could not open/);
});
