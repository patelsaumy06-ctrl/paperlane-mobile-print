// SPDX-License-Identifier: GPL-2.0-only
import {writeFileSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import data from '../docs/driver-data.mjs';
import {hp,tanks,normalTanks,regional,canon,epson,escpr,unnamedDevices} from '../docs/inkjet-models.mjs';
import {identifyPrinter,printInterface} from '../docs/printer-models.mjs';
import {engines,samsungV3,samsungStandard,laserIds,advertisedDrivers} from '../docs/compatibility.mjs';
import {driverLimit} from '../docs/driver-limits.mjs';

const vendors={Canon:0x04a9,Epson:0x04b8,HP:0x03f0,Samsung:0x04e8,Brother:0x04f9};
const rows=new Map(),hex=n=>n?.toString(16).padStart(4,'0')||'';
const targets=[
 ['Epson','M100 M105 M200 M205 M1100 M1120 M1050 M2050 M2140 L100 L200 L220 L360 L380 L8050 L18050 L11050'],
 ['Canon','MF3010 LBP2900B LBP6030B LBP6030W LBP6230DN MF244DW MF241D MF235 MF237W MF246DN MG3010 MG3070S E470 G1010 G1020 G2012 G2020 G2021 G3012 G3020 G3021 G3060 G3770 G4770 G5070 G6070 G7070 G570 G670 GX6070 GX7070'],
 ['HP','1020 1020_Plus P1005 P1102 P1106 P1108 M1005 M1136 M126NW Tank_1020','LaserJet '],
 ['HP','2332 2335 2338 2723 2729 2776 2778 4123 4178 4826','DeskJet '],
 ['HP','515 516 519 525 529 530 580 585 589 675','Smart Tank '],
 ['Brother','HL-L2321D HL-L2361DN HL-L2366DW DCP-L2520D DCP-L2541DW MFC-L2701D MFC-L2701DW DCP-T220 DCP-T225 DCP-T420W DCP-T425W DCP-T520W DCP-T525W DCP-T720DW DCP-T725DW DCP-T820DW DCP-T825DW MFC-T920DW'],
 ['Samsung','ML-1676P ML-1865W ML-2160 ML-2161 ML-2165 ML-2525 SCX-3201 SCX-3401 SCX-3405 SCX-4623 SL-M2020 SL-M2020W SL-M2070 SL-M2070W SL-M2071 SL-M2071W']
];
const knownIds={'Canon MF3010':'2759','Samsung SCX-4650 4x21S':'345b','Canon G2020':'18bd','Canon G3020':'18bf','Canon G3060':'18c3',
 'Epson L200':'0873','Epson L380':'1120','Canon LBP2900B':'2676','HP LaserJet 1020':'2b17','HP LaserJet 1020 Plus':'2b17',
 'HP LaserJet P1005':'4117','HP LaserJet M1005':'3217','HP LaserJet P1102':'002a','HP LaserJet P1106':'002a',
 'HP LaserJet P1108':'002a','HP LaserJet M1136':'042a','HP LaserJet M126NW':'222a'};
function direct(brand,model){
  const mf=model==='MF3010',scx=model==='SCX-4650 4x21S';
  const lj=brand==='HP'&&/^LaserJet 1020( Plus)?$/.test(model);
  const vendorId=vendors[brand],productId=lj?0x2b17:mf?0x2759:scx?0x345b:undefined;
  const alt={interfaceClass:7,interfaceSubclass:1,interfaceProtocol:2,alternateSetting:0,
    endpoints:[{endpointNumber:scx?2:1,direction:'out',type:'bulk'},{endpointNumber:2,direction:'in',type:'bulk'}]};
  const configurations=[{configurationValue:1,interfaces:[{interfaceNumber:1,alternates:[alt]}]}];
  const device={vendorId,productId,productName:brand+' '+model,configurations};
  let p;
  try{p=identifyPrinter(device);}catch(e){
    if(!driverLimit(device)&&!e.message.startsWith('No matching'))throw e;
    return null;
  }
  assert.equal(printInterface(device,p.language).output,scx?2:1);
  return p;
}
function metadata(language){
  if(language?.startsWith('bjc'))return ['BJ raster','Gutenprint','profile','native'];
  if(language?.startsWith('escp2'))return ['ESC/P2','Gutenprint','profile','native'];
  if(language?.startsWith('pcl3gui'))return ['PCL3GUI','HPLIP',language.endsWith('600')?600:300,'RGB mode 10'];
  if(language?.startsWith('escpr'))return ['ESC/P-R','Epson PPD',360,'RGB / pixel runs'];
  if(language==='spl'||language?.startsWith('qpdl'))return ['QPDL v3','SpliX',600,'mono 0x11'];
  if(language==='lj1020')return ['ZjStream','foo2zjs reference',600,'mono JBIG'];
  if(language==='mf3010')return ['UFR II LT','Canon filter comparison', '600x400','mono JBIG'];
  if(language==='brlaser')return ['Brother HBP','brlaser',600,'mono 1030'];
  if(language)return [language,'legacy specification','150 input','Flate'];
  return [];
}
function missing(brand,model){
  if(brand==='Brother')return model.includes('-T')?'Need inkjet stream or IPP negotiation':'Need exact HBP profile or advertised PDL';
  if(brand==='Samsung')return 'Check actual series descriptor and QPDL version, margins and band width';
  if(brand==='Epson')return 'Need exact plain A4 PPD or compatible encoder and device ID';
  if(brand==='Canon')return 'Need exact Canon profile or on-device series descriptor';
  return 'Need advertised compatible PDL or model-specific driver';
}
function register(brand,model,target=false){
  const key=brand+' '+model;
  if(rows.has(key))return;
  const p=direct(brand,model),limit=driverLimit({vendorId:vendors[brand],productName:key});
  if(!target)assert.ok(p,key);
  const [protocol,source,dpi,raster]=metadata(p?.language);
  const ids=[...unnamedDevices.get(vendors[brand])||[],...laserIds.get(vendors[brand])||[]]
    .filter(([,n])=>[model,key].some(v=>n.toUpperCase().replace(/ SERIES$/,'')===v.toUpperCase())).map(([id])=>hex(id));
  const verified=p?.language==='spl';
  const status=verified?'verified':p?'experimental':limit?'blocked':'unsupported';
  const category=brand==='Brother'&&model.includes('-T')||/^(DeskJet|Smart Tank)/.test(model)||
    brand==='Epson'||brand==='Canon'&&!/^(MF|LBP|Color)/.test(model)?'inkjet':'laser';
  const series=brand==='Canon'?Object.entries(regional).find(([,names])=>names.split(' ').includes(model))?.[0]:undefined;
  rows.set(key,{brand,model,series,aliases:brand==='Canon'?regional[model]:undefined,target,category,status,vid:hex(vendors[brand]),pid:knownIds[key]||ids.join(' '),
    protocol:protocol||limit?.protocol,driver:p?.language,source,builtIn:!!p,driverless:'probe required',
    automated:p?'descriptor + engine family':'no print test',physical:verified?'owner printed':'unconfirmed',
    color:p?.color,dpi,paper:p?'A4':'',sides:p?'simplex':'',raster,firmware:p?.language==='lj1020'?'Power-on HP firmware required':limit?.firmware,
    interface:p?.language==='lj1020'?'7/1/2 bulk IN and OUT':p?.language==='mf3010'?'1/1/0 OUT1 IN2':verified?'1/1/0 OUT2':p?'7/1/1 or 7/1/2 bulk OUT':'',
    ieee1284:p?.language==='lj1020'?'HP LaserJet 1020 ACL FWVER':p?.language==='brlaser'?'Brother PJL,HBP Type1':'',margins:source==='Epson PPD'?'8.4 pt':source==='brlaser'?'8/8/8/16 pt':'',
    license:p?'GPL-2.0-only app (see notices)':'',
    limitation:p?.language==='lj1020'?'Needs FWVER or user-supplied HP plug-in':limit?.reason||(verified?'Only tested configuration':p?'Check one printed sheet':missing(brand,model))});
}
for(const [brand,names,prefix=''] of targets)for(const model of names.split(' '))register(brand,prefix+model.replaceAll('_',' '),true);
for(const [brand,models] of Object.entries({
  Canon:[...canon.keys(),...Object.keys(data.canon),'Color imageCLASS LBP654Cdw','Color imageCLASS LBP664Cdw'],
  Epson:[...epson,...escpr,...Object.keys(data.escp2),'WorkForce Pro WF-C5790'],
  Brother:[...Object.keys(data.brother),'HL-L8260CDW','HL-L8360CDW','HL-L9310CDW'],
  Samsung:['SCX-4650 4x21S',...samsungStandard,...samsungV3.map(m=>/^M\d/.test(m)?'SL-'+m:m)],
  HP:[...[...hp].map(m=>'DeskJet '+m),...[...tanks,...normalTanks].map(m=>'Smart Tank '+m),'Color LaserJet Enterprise M553']
}))for(const model of models)register(brand,model);
for(const [brand,model,CMD,category] of [['Zebra','ZD220','ZPLII','label'],['TSC','TE200','TSPL2','label'],
  ['Epson','TM-T20II','ESC/POS','receipt'],['Epson','LX-310','ESC/P','dot matrix']]){
  const [driver]=advertisedDrivers({MFG:brand,MDL:model,CMD});
  const [protocol,dpi,color,size]=engines[driver];
  rows.set(brand+' '+model,{brand,model,category,status:'experimental',protocol,driver,source:'command reference',
    builtIn:true,driverless:'probe required',automated:'language + encoder',physical:'unconfirmed',color:!!color,
    dpi:driver==='escp'?'60x72':dpi,paper:size?.join('x')||'A4',sides:'simplex',interface:'7/1/1 or 7/1/2 bulk OUT',
    ieee1284:CMD,license:'GPL-2.0-only app',limitation:'Requires live model and command set, preconfigure stock'});
}
const all=[...rows.values()],requested=all.filter(r=>r.target);
assert.equal(requested.length,112);
function save(file,text){
  const url=new URL('../'+file,import.meta.url);
  if(process.argv.includes('--check'))assert.ok(readFileSync(url,'utf8').replaceAll('\r\n','\n')===text,'Regenerate '+file);
  else writeFileSync(url,text);
}
const fields=Object.keys(all[0]);
const csv=v=>'"'+String(v??'').replaceAll('"','""')+'"';
save('PRINTERS.csv',fields.join(',')+'\n'+all.map(r=>fields.map(k=>csv(r[k])).join(',')).join('\n')+'\n');
const lines=['# Compatibility by descriptor','',
  'Generated by npm run report. [Full registry](PRINTERS.csv) · [Evidence and limitations](COMPATIBILITY.md) · [Hardware workflow](VALIDATION.md)',
  '', 'Counts include series names and regional descriptors. They do not count distinct physical devices. IPP and negotiated languages require a live response. No fixed driverless count is inferred from the brand.',
  '', '|Status|All entries|Requested models|','|---|---:|---:|'];
for(const status of ['verified','experimental','partial','driverless','unsupported','blocked']){
  const count=a=>a.filter(r=>r.status===status).length;
  lines.push('|'+status+'|'+count(all)+'|'+count(requested)+'|');
}
console.log(lines.slice(-6).join('\n'));
lines.push('','|Manufacturer|Model|Language|Driver|Status|Remaining requirement|','|---|---|---|---|---|---|');
for(const r of requested)lines.push('|'+[r.brand,r.model,r.protocol||'unknown',r.driver||'—',r.status,r.limitation].join('|')+'|');
save('REQUESTED.md',lines.join('\n')+'\n');
