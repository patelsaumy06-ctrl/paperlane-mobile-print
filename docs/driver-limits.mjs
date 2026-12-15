// SPDX-License-Identifier: GPL-2.0-only
// Diagnostic evidence only. These entries do not authorize a print path.
export const limits=[
  [0x04a9,0x2676,'LBP2900|LBP2900B','CAPT','CAPT needs a bidirectional job and status exchange. No compatible CAPT driver is installed.'],
  [0x04a9,null,'LBP6030B|LBP6030W|LBP6230DN','UFR II LT','The MF3010 raster profile does not establish compatibility with this laser printer. A model-specific USB job is required.'],
  [0x04a9,0x27d1,'MF230|MF235|MF237W','UFR II LT','The MF230 series needs its own validated print profile.'],
  [0x04a9,0x27d2,'MF240|MF244DW|MF241D|MF246DN','UFR II LT','The MF240 series needs its own validated print profile.'],
  [0x03f0,0x2b17,'LaserJet 1020|LaserJet 1020 Plus','ZjStream','A powered-on printer requires firmware. Paperlane includes no HP firmware or ZjStream loader.',true],
  [0x03f0,0x4117,'LaserJet P1005','Host-based','The printer needs model-specific firmware and a host raster driver.',true],
  [0x03f0,0x3217,'LaserJet M1005','Host-based','The M1005 host raster protocol is unavailable.'],
  [0x03f0,0x002a,'LaserJet P1102|LaserJet P1106|LaserJet P1108','Host-based','This LaserJet needs a matching host raster driver. DeskJet data is incompatible.'],
  [0x03f0,0x042a,'LaserJet M1136','Host-based','No validated M1136 print stream is available.'],
  [0x03f0,0x222a,'LaserJet M126NW','HBPL1','A compatible HBPL1 print encoder is unavailable.']
];
export function driverLimit(device){
  const name=(device.productName||'').trim().replace(/^(HP |Canon )/i,'').replace(/^(imageCLASS |i-SENSYS )/i,'').replace(/ (series|MFP)$/i,'');
  const row=limits.find(([vid,pid,names])=>vid===device.vendorId&&
    (pid!==null&&pid===device.productId||names.toUpperCase().split('|').includes(name.toUpperCase())));
  if(row)return {protocol:row[3],reason:row[4],firmware:row[5]?'Required, not supplied':null};
}
