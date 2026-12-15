// SPDX-License-Identifier: GPL-2.0-only
import {driverLimit} from './driver-limits.mjs';
import {laserProfile,discovered,discover} from './compatibility.mjs';
import {PROFILE} from './spl-test.mjs';
import {printerInterfaces} from './usb.mjs?v=21';
import {inkjetProfile} from './inkjet-models.mjs?v=10';

export const samsung = {name: 'Samsung SCX-4650 4x21S', language: 'spl', color: false};
const colorModels = [
  {vendorId: 0x03f0, name: 'HP Color LaserJet Enterprise M553', language: 'pdf',
    descriptor: /^(?:HP\s+)?Color LaserJet (?:Enterprise )?M553(?:dn|n|x)?(?: Series)?$/i},
  {vendorId: 0x04a9, name: 'Canon Color imageCLASS LBP654Cdw', language: 'postscript',
    descriptor: /^(?:Canon\s+)?(?:(?:Color )?imageCLASS )?LBP654C(?:dw)?(?: Series)?$/i},
  {vendorId: 0x04a9, name: 'Canon Color imageCLASS LBP664Cdw', language: 'postscript',
    descriptor: /^(?:Canon\s+)?(?:(?:Color )?imageCLASS )?LBP664C(?:dw)?(?: Series)?$/i},
  {vendorId: 0x04b8, name: 'Epson WorkForce Pro WF-C5790', language: 'postscript',
    descriptor: /^(?:EPSON\s+)?(?:WorkForce Pro )?WF-C5790(?: Series)?$/i}
];
const mfName=/^(?:Canon\s+)?(?:(?:imageCLASS|i-SENSYS)\s+)?MF3010(?:\s+Series)?$/i;
function mfInterface(device){
  const target=printerInterfaces(device).find(i=>i.configuration===1 && i.interface===1 &&
    i.alternate===0 && i.subclass===1 && i.protocol===2 && i.output===1 && i.input===2);
  if(!target)throw Error('MF3010 requires printer interface 1 with bulk OUT 1 and IN 2. Reconnect and use Check USB access only. No data was sent.');
  return target;
}
// The USB class permits discovery. Only validated profiles or IPP may send jobs.
export const chooserFilters = [{classCode:7}];
export function homeInterface(device) {
  const configs=device.configuration?[device.configuration]:(device.configurations || []);
  for(const config of configs)for(const iface of config.interfaces)for(const alt of iface.alternates){
    if(alt.interfaceClass!==7||alt.interfaceSubclass!==1||alt.interfaceProtocol!==4)continue;
    const bulk=alt.endpoints.filter(e=>e.type==='bulk');
    const input=bulk.find(e=>e.direction==='in'),out=bulk.find(e=>e.direction==='out');
    if(input&&out)return {config:config.configurationValue,iface:iface.interfaceNumber,alt:alt.alternateSetting,input:input.endpointNumber,out:out.endpointNumber};
  }
  return null;
}

export function identifyPrinter(device) {
  if (device.vendorId === PROFILE.vendorId && device.productId === PROFILE.productId) return samsung;
  const name=device.productName?.trim()||'';
  if(device.vendorId===0x04a9 && (device.productId===0x2759 || mfName.test(name))){
    if(device.productId!==0x2759 || (name && !mfName.test(name)))
      throw Error('Canon model and USB ID do not match the MF3010 profile (04a9:2759). Use Check USB access only.');
    mfInterface(device);
    return {name:'Canon MF3010',language:'mf3010',color:false,
      status:'Experimental UFR II LT · A4 plain paper · Test one sheet first. Physical output unverified.'};
  }
  const lj1020=/^(?:HP\s+)?LaserJet\s+1020(?:\s+Plus)?(?:\s+Series)?$/i;
  if(device.vendorId===0x03f0&&(device.productId===0x2b17||lj1020.test(name))){
    if(device.productId!==0x2b17||name&&!lj1020.test(name))
      throw Error('HP LaserJet 1020 needs USB ID 03f0:2b17 and a matching model name. Export the USB report.');
    return {name:name||'HP LaserJet 1020',language:'lj1020',protocol:'ZjStream',inkjet:true,monoRaster:true,color:false,
      firmware:'Check after each power-on',status:'Experimental ZjStream · 600 dpi · A4 plain paper'};
  }
  const ipp=homeInterface(device);
  // Keep existing direct profiles when their raw printer interface is available.
  const direct=!ipp||printerInterfaces(device).some(i=>[1,2].includes(i.protocol)&&i.output!==null);
  const model = /^(?:Brother\s+)?(HL-L(?:8260CDW|8360CDW|9310CDW))(?:\s+series)?$/i.exec(device.productName?.trim());
  if (direct && device.vendorId === 0x04f9 && model) {
    return {name: 'Brother ' + model[1].toUpperCase(), language: 'pdf', color: true};
  }
  const profile = colorModels.find(entry => entry.vendorId === device.vendorId &&
    entry.descriptor.test(device.productName?.trim()));
  if (direct && profile) return {name: profile.name, language: profile.language, color: true};

  if(ipp)return {name:device.productName || 'USB printer',language:'ipp',color:false};
  const limit=driverLimit(device);
  if(limit)throw Error(limit.reason+' No data was sent.');
  const inkjet=inkjetProfile(device);
  if(inkjet)return inkjet;
  const extra=laserProfile(device)||discovered(device);
  if(extra)return extra;
  throw Error('No matching built-in driver and no IPP-over-USB interface. Tap “Check USB access only” for details.');
}

export async function selectPrinter(device){
  try{return identifyPrinter(device);}
  catch(e){
    if(!e.message.startsWith('No matching built-in'))throw e;
    const model=await discover(device);
    if(model)return model;
    throw e;
  }
}

export function printInterface(device, language) {
  const model = identifyPrinter(device);
  if (model.language !== language) throw Error('The printer changed. Select it again and review the document.');
  if (language === 'ipp') throw Error('This printer requires IPP over USB.');
  if (language === 'mf3010') return mfInterface(device);
  if (model.language === 'spl') return {...PROFILE, protocol: 2};
  const interfaces = printerInterfaces(device).filter(iface => {
    if (![1, 2].includes(iface.protocol) || !iface.output) return false;
    if (!model.inkjet&&!model.identity) return true;
    const config = device.configurations.find(c => c.configurationValue === iface.configuration);
    const entry = config?.interfaces.find(i => i.interfaceNumber === iface.interface);
    return entry?.alternates.some(a => a.alternateSetting === iface.alternate && a.interfaceSubclass === 1);
  });
  if(language==='lj1020'){
    const bidirectional=interfaces.filter(i=>i.protocol===2&&i.input>0);
    if(bidirectional.length!==1)throw Error('HP LaserJet 1020 requires a bidirectional printer interface with bulk IN and OUT. Export the USB report.');
    return bidirectional[0];
  }
  const target = interfaces.find(iface => iface.protocol === 2) || interfaces[0];
  if (!target) throw Error('This printer needs a USB printer-class interface with a bulk output endpoint.');
  return target;
}
