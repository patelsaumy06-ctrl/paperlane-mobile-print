// SPDX-License-Identifier: GPL-2.0-only
// Match USB descriptors, including series names shared by regional variants.
// If Chrome omits the name, use only these documented vendor/product pairs.
// A nonempty, unrecognized name is never overridden by a USB ID.
import data from './driver-data.mjs';
export const unnamedDevices=new Map([
  [0x04b8,new Map([[0x1188,'Epson L3210 Series'],[0x08aa,'Epson M200 Series']])],
  [0x04a9,new Map([[0x183a,'Canon G2010 series'],[0x183b,'Canon G3010 series'],[0x180b,'Canon MG3000 series'],[0x180c,'Canon E470 series']])],
  [0x03f0,new Map([[0x3654,'HP DeskJet 2300 series'],[0x1853,'HP DeskJet 2700'],[0x1953,'HP DeskJet Plus 4100'],[0x1a53,'HP DeskJet 4100'],[0x740b,'HP DeskJet Ink Advantage Ultra 4800'],[0x1954,'HP Smart Tank 510'],[0x2a54,'HP Smart Tank 530'],[0x3b54,'HP Smart Tank 660-670']])]
]);
// Canon online manuals group these retail names under the same driver.
export const regional={
  G1910:'G1010 G1110 G1410 G1510 G1810',
  G2010:'G2012 G2110 G2111 G2410 G2510 G2610 G2810',
  G3010:'G3012 G3110 G3111 G3410 G3510 G3610 G3810',
  MG3000:'MG3070S MG3077S'
};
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
for(const [reference,names] of Object.entries(regional))
  for(const name of names.split(' '))canon.set(name,canon.get(reference)||data.canon[reference]);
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

export const deskjets='2700 2723 2729 2776 2778 4100 4123 4178 4800 4826 2332 2335 2338'.split(' ');
export const tanks='510 515 516 519 530'.split(' ');
export const normalTanks=['525','529','580','585','589','675','520 540','580-590','660-670',
 '210-220','5100','6000','7000','710-720','7300','750','7600','790'];
for(const id of deskjets)hp.add(id);
export {canon,hp,epson,escpr};
export function inkjetProfile(device){
  const name=device.productName?.trim().replace(/\s+/g,' ') ||
    unnamedDevices.get(device.vendorId)?.get(device.productId);
  if(!name)return null;
  const match=(pattern)=>pattern.exec(name)?.[1].toUpperCase();
  let language,format;
  if(device.vendorId===0x03f0){
    const model=match(/^(?:HP )?DeskJet (?:Ink Advantage (?:Ultra )?|Plus )?(\d+)(?: All-in-One)?(?: Printer)?(?: Series)?$/i);
    const tank=match(/^(?:HP )?Smart Tank (?:Plus )?(\d+(?:[ _-]\d+)?)(?: All-in-One)?(?: Printer)?(?: Series)?$/i);
    if(hp.has(model)||tanks.includes(tank)){language='pcl3gui';format='PCL3GUI · draft';}
    if(normalTanks.includes(tank?.replace('520_540','520 540').replace('_','-'))){language='pcl3gui600';format='PCL3GUI · normal 600 dpi';}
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
  if(!language){
    const key=name.replace(/ Series$/i,'').toUpperCase();
    if(device.vendorId===0x04a9){
      language=data.canon[key.replace(/^(CANON )?(PIXMA |MAXIFY )?/,'')];
    }else if(device.vendorId===0x04b8){
      language=data.escp2[key]||data.escp2[key.replace(/^(EPSON )?(ECOTANK )?/,'')];
      format=language?.startsWith('escpr')?'ESC/P-R':'ESC/P2';
    }
  }
  if(language==='escpr-mono')return {name,language,inkjet:true,color:false,
    status:'Monochrome · ESC/P-R · 360 dpi · Experimental USB driver'};
  return language ? {name,language,inkjet:true,color:true,
    status:'Color and grayscale · '+format+' · Experimental USB driver'} : null;
}
