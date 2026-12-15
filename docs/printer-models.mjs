// SPDX-License-Identifier: GPL-2.0-only
import {PROFILE} from './spl-test.mjs';
import {printerInterfaces} from './usb.mjs';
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
// Printers we can identify but have no verified, licensed driver for.
// The Canon MF3010 speaks UFR II LT, a proprietary host-based protocol whose
// only known implementation is Canon's closed Linux binary. No guessed commands are sent.
const knownUnsupported = [
  {vendorId: 0x04a9, name: 'Canon imageCLASS MF3010', code: 'UFR2LT_UNSUPPORTED',
    descriptor: /^(?:Canon\s+)?(?:imageCLASS\s+)?MF3010(?:\s+Series)?$/i,
    message: 'Canon imageCLASS MF3010 was detected, but it needs Canon’s UFR II LT print protocol, which this app cannot use yet. No data was sent to the printer.'}
];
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
  // Recognised but unprintable: never reaches a driver, never enables Print.
  const known=knownUnsupported.find(entry=>entry.vendorId===device.vendorId&&entry.descriptor.test(device.productName?.trim()||''));
  if(known){const error=Error(known.message);error.code=known.code;error.printerName=known.name;throw error;}
  const inkjet=inkjetProfile(device);
  if(inkjet)return inkjet;
  throw Error('No matching built-in driver and no IPP-over-USB interface. Tap “Check USB access only” for details.');
}

export function printInterface(device, language) {
  const model = identifyPrinter(device);
  if (model.language !== language) throw Error('The printer changed. Select it again and review the document.');
  if (language === 'ipp') throw Error('This printer requires IPP over USB.');
  if (model.language === 'spl') return {...PROFILE, protocol: 2};
  const interfaces = printerInterfaces(device).filter(iface => {
    if (![1, 2].includes(iface.protocol) || iface.output === null) return false;
    if (!model.inkjet) return true;
    const config = device.configurations.find(c => c.configurationValue === iface.configuration);
    const entry = config?.interfaces.find(i => i.interfaceNumber === iface.interface);
    return entry?.alternates.some(a => a.alternateSetting === iface.alternate && a.interfaceSubclass === 1);
  });
  const target = interfaces.find(iface => iface.protocol === 2) || interfaces[0];
  if (!target) throw Error('This printer needs a USB printer-class interface with a bulk output endpoint.');
  return target;
}
