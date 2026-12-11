// SPDX-License-Identifier: GPL-2.0-only
import {PROFILE} from './spl-test.mjs';
import {printerInterfaces} from './usb.mjs';

export const samsung = {name: 'Samsung SCX-4650 4x21S', language: 'spl', color: false};
export const chooserFilters = [
  {vendorId: PROFILE.vendorId, productId: PROFILE.productId},
  {vendorId: 0x04f9, classCode: 7}
];

export function identifyPrinter(device) {
  if (device.vendorId === PROFILE.vendorId && device.productId === PROFILE.productId) return samsung;
  const model = /^(?:Brother\s+)?(HL-L(?:8260CDW|8360CDW|9310CDW))(?:\s+series)?$/i.exec(device.productName?.trim());
  if (device.vendorId === 0x04f9 && model) {
    return {name: 'Brother ' + model[1].toUpperCase(), language: 'pdf', color: true};
  }
  throw Error('This USB printer model does not have a Paperlane driver yet.');
}

export function printInterface(device, language) {
  const model = identifyPrinter(device);
  if (model.language !== language) throw Error('The printer changed. Select it again and review the document.');
  if (model.language === 'spl') return {...PROFILE, protocol: 2};
  const interfaces = printerInterfaces(device).filter(iface =>
    [1, 2].includes(iface.protocol) && iface.output !== null);
  const target = interfaces.find(iface => iface.protocol === 2) || interfaces[0];
  if (!target) throw Error('This printer needs a USB printer-class interface with a bulk output endpoint.');
  return target;
}
