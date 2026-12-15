import test from 'node:test';
import assert from 'node:assert/strict';
import {identifyPrinter} from '../docs/printer-models.mjs';
import {matchesPrinter, sendTestJob} from '../docs/usb-print.mjs';

const printerClass = (protocol = 2) => {
  const alt = {alternateSetting: 0, interfaceClass: 7, interfaceSubclass: 1, interfaceProtocol: protocol,
    endpoints: [{direction: 'out', type: 'bulk', endpointNumber: 2}]};
  const config = {configurationValue: 1, interfaces: [{interfaceNumber: 0, alternate: alt, alternates: [alt]}]};
  return {configurations: [config], configuration: config};
};
const mf3010 = (productName = 'Canon imageCLASS MF3010', extra = {}) =>
  ({vendorId: 0x04a9, productId: 0x2759, productName, ...printerClass(), ...extra});

test('MF3010 names are identified as UFR II LT and refused with a specific message', () => {
  for (const name of ['Canon imageCLASS MF3010', 'imageCLASS MF3010', 'MF3010', 'Canon MF3010 Series']) {
    assert.throws(() => identifyPrinter(mf3010(name)), error => {
      assert.equal(error.code, 'UFR2LT_UNSUPPORTED');
      assert.match(error.message, /UFR II LT/);
      assert.match(error.message, /No data was sent/);
      assert.doesNotMatch(error.message, /No matching built-in driver/);
      return true;
    });
  }
});

test('MF3010 is never offered as a printable profile', () => {
  assert.equal(matchesPrinter(mf3010()), false);
});

test('MF3010 job is refused before any USB call', async () => {
  const calls = [];
  const device = mf3010('Canon imageCLASS MF3010', {
    async open() { calls.push('open'); }, async transferOut() { calls.push('transferOut'); return {status: 'ok', bytesWritten: 1}; }
  });
  await assert.rejects(sendTestJob(device, new Uint8Array([1, 2, 3]), {language: 'pdf'}));
  assert.deepEqual(calls, []);
});

test('similar Canon names and other drivers are unaffected', () => {
  for (const name of ['Canon imageCLASS MF3011', 'Canon MF30100'])
    assert.throws(() => identifyPrinter(mf3010(name)), error => error.code !== 'UFR2LT_UNSUPPORTED');
  assert.equal(identifyPrinter({vendorId: 0x04a9, productName: 'Canon G3010 series', ...printerClass()}).inkjet, true);
});
