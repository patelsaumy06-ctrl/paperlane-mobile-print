// SPDX-License-Identifier: GPL-2.0-only
// Match USB descriptors, including series names shared by regional variants.
// If Chrome omits the name, use only these documented vendor/product pairs.
// A nonempty, unrecognized name is never overridden by a USB ID.
const unnamedDevices=new Map([
  [0x04b8,new Map([[0x1188,'Epson L3210 Series']])],
  [0x04a9,new Map([[0x183a,'Canon G2010 series']])],
  [0x03f0,new Map([[0x3654,'HP DeskJet 2300 series']])]
]);
const groups = [
  ['bjc-iP2700-series','IP2700 IP2701 IP2702 IP2740 IP2760 IP2770 IP2772 IP2780 IP2788'],
  ['bjc-iP2800-series','IP2800 IP2810 IP2820 IP2840 IP2850 IP2870 IP2872 IP2880 IP2890 IP2899'],
  ['bjc-E400-series','E400 E401 E404 E408 E409'],
  ['bjc-E410-series','E410 E414 E417 E418'],
  ['bjc-MG2400-series','MG2400 MG2410 MG2420 MG2440 MG2450 MG2460 MG2470 MG2490'],
  ['bjc-MG2500-series','MG2500 MG2510 MG2520 MG2522 MG2525 MG2540 MG2540S MG2545S MG2550 MG2550S MG2555S MG2560 MG2570 MG2570S MG2580 MG2580S MG2590'],
  ['bjc-G1000-series','G1000 G1100 G1200 G1400 G1500 G1800 G1900 G1910'],
  ['bjc-G2000-series','G2000 G2002 G2100 G2200 G2400 G2500 G2600 G2800 G2900 G2910 G2915'],
  // G2010 uses the G3010 compatibility profile (Gutenprint model 17001000).
  ['bjc-G3000-series','G2010 G3000 G3010 G3100 G3200 G3400 G3500 G3600 G3800 G3900 G3910 G3915'],
  ['bjc-G4000-series','G4000 G4010 G4100 G4200 G4400 G4500 G4600 G4800 G4900 G4902 G4910 G4911'],
  ['bjc-TS3100-series','TS3100 TS3110 TS3120 TS3130 TS3130S TS3140 TS3150 TS3160 TS3170 TS3190 TS3195']
];
const canon=new Map(groups.flatMap(([driver,names])=>names.split(' ').map(name=>[name,driver])));
const hp=new Set('1010 1011 1012 1015 1018 1110 1111 1112 1115 1118 1200 1510 1511 1512 1513 1514 1515 1516 2130 2131 2132 2134 2135 2136 2138 2300 2331 3630 3632 3633 3634 3635 3636 3638'.split(' '));
const epson=new Set(['L120','L130','L210','L310','L1300','L1800']);
// ESC/P-R 1.8.10 profiles with the same 360 dpi A4 plain-paper geometry,
// plus the ESC/P-R1 L3210 using that geometry in compatibility mode.
const escpr=new Set((
  'ET-1110 ET-1810 ET-2400 ET-2500 ET-2550 ET-2600 ET-2610 ET-2650 ET-2700 ET-2710 ET-2720 ET-2750 ET-2760 '+
  'ET-2800 ET-2810 ET-2820 ET-2850 ET-2860 ET-2870 ET-4500 ET-4700 ET-4800 ET-7700 ET-7750 '+
  'L1110 L1270 L3050 L3060 L3070 L3100 L3110 L3150 L3160 L3210 L3250 L3260 L3270 L3280 L364 L375 L385 L386 L395 L396 L405 '+
  'L4150 L4160 L4260 L4350 L455 L475 L485 L486 L495 L5190 L5290 L5310 L565 L575 L7160 L7180 L805 L810 L850'
).split(' '));

export function inkjetProfile(device){
  const name=device.productName?.trim().replace(/\s+/g,' ') ||
    unnamedDevices.get(device.vendorId)?.get(device.productId);
  if(!name)return null;
  const match=(pattern)=>pattern.exec(name)?.[1].toUpperCase();
  let language,format;
  if(device.vendorId===0x03f0){
    const model=match(/^(?:HP )?DeskJet (?:Ink Advantage )?(\d+)(?: All-in-One)?(?: Printer)?(?: Series)?$/i);
    if(hp.has(model)){language='pcl3gui';format='PCL3GUI · draft';}
    if(model==='2300')format+=' · includes DeskJet 2331';
  }else if(device.vendorId===0x04a9){
    const model=match(/^(?:Canon )?(?:PIXMA )?([a-z]+\d+s?)(?: Series)?$/i);
    language=canon.get(model);
    format='Canon BJ raster';
  }else if(device.vendorId===0x04b8){
    const model=match(/^(?:EPSON )?(?:EcoTank )?((?:L|ET-)\d+)(?: Series)?$/i);
    if(escpr.has(model)){language='escpr';format='ESC/P-R';}
    if(epson.has(model)){language='escp2-'+model.toLowerCase();format='ESC/P2';}
  }
  return language ? {name,language,inkjet:true,color:true,
    status:'Color and grayscale · '+format+' · Experimental USB driver'} : null;
}
