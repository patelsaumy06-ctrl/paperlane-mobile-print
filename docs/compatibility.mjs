// SPDX-License-Identifier: GPL-2.0-only
import {driverLimit} from './driver-limits.mjs';
import data from './driver-data.mjs';
import {printerInterfaces,usbTimeout} from './usb.mjs?v=21';

export const engines={
  'qpdl-4960':['SPL / QPDL v3',600],brlaser:['Brother HBP',600], 'qpdl-v3':['SPL / QPDL v3',600],
  pcl5e:['PCL 5e',300],pcl5c:['PCL 5c',300,true],pclxl:['PCL XL',300],
  postscript:['PostScript 3',null],zpl:['ZPL II',203,false,[100,150]],
  tspl:['TSPL',203,false,[100,150]],escpos:['ESC/POS',203,false,[80,150]],
  escp:['ESC/P',60,false]
};
export const samsungV3=['M2020','M2020W','M2070','M2070W','ML-1865W'];
export const samsungStandard=['ML-1660','ML-1910','ML-2525','ML-2525W','ML-2580','ML-2580N',
 'ML-3050','ML-3051','ML-3310','SCX-3200','SCX-3400','SCX-4600','SCX-4623F','SCX-4623FW','ML-2160','ML-2165'];
function profile(name,language){
  const [format,dpi,color=false,size]=engines[language];
  const paper=size?{width:size[0],height:size[1],label:size.join(' × ')+' mm'}:undefined;
  return {name,language,color,paper,inkjet:language!=='postscript',experimental:true,
    monoRaster:['brlaser','qpdl-4960','qpdl-v3','pcl5e','zpl','tspl','escpos','escp'].includes(language),
    status:'Experimental · '+format+(dpi?' · '+dpi+' dpi':'')+' · '+(paper?.label||'A4')};
}
export const laserIds=new Map([
  [0x04f9,new Map([[0x0324,'DCP-L2520D'],[0x0322,'DCP-L2520DW'],[0x0328,'DCP-L2540DW'],[0x0331,'MFC-L2700DW']])],
  [0x04e8,new Map([[0x344f,'SCX-3400'],[0x3301,'ML-1660'],[0x3296,'ML-2580N']])]
]);
export function laserProfile(device){
  const name=device.productName?.trim()||laserIds.get(device.vendorId)?.get(device.productId)||'';
  const key=name.toUpperCase().replace(/ SERIES$/,'');
  if(device.vendorId===0x04f9&&data.brother[key.replace(/^BROTHER /,'')]==='brlaser')
    return profile(name,'brlaser');
  if(device.vendorId===0x04e8&&samsungStandard.includes(key.replace(/^SAMSUNG /,'')))return profile(name,'qpdl-4960');
  if(device.vendorId===0x04e8&&samsungV3.includes(key.replace(/^SAMSUNG /,'').replace(/^SL-(?=M\d)/,'')))
    return profile(name,'qpdl-v3');
  return null;
}

// USB Printer Class 1.1 §4.2.1. The big-endian length includes itself.
// Retain only identification fields. Never include serials or arbitrary extensions.
export function parseDeviceId(view){
  if(!view||view.byteLength<3)throw Error('Missing IEEE 1284 device ID.');
  const size=view.getUint16(0);
  if(size>view.byteLength||size<3)throw Error('Incomplete IEEE 1284 device ID.');
  const fields={},names={MANUFACTURER:'MFG',MODEL:'MDL','COMMAND SET':'CMD'};
  const raw=new TextDecoder().decode(new Uint8Array(view.buffer,view.byteOffset+2,size-2));
  for(const field of raw.split(';')){
    const index=field.indexOf(':');
    if(index<1)continue;
    const key=field.slice(0,index).trim().toUpperCase(),k=names[key]||key;
    if(!['MFG','MDL','CMD','CID','FWVER'].includes(k))continue;
    const value=field.slice(index+1).trim();
    if(!/^[\x20-\x7e]+$/.test(value)||fields[k]&&fields[k]!==value)throw Error('Invalid device identification.');
    fields[k]=value;
  }
  return fields;
}
export function advertisedDrivers({MFG,MDL,CMD='',CID}){
  if(!MFG||!MDL)return [];
  const tokens=CMD.toUpperCase().split(',').map(t=>t.trim());
  const has=(...names)=>names.some(n=>tokens.includes(n));
  const choices=[];
  if(has('POSTSCRIPT3','POSTSCRIPT 3','BR-SCRIPT3','BR-SCRIPT 3'))choices.push('postscript');
  if(has('PCL5C','PCL 5C'))choices.push('pcl5c');
  if(has('PCL5E','PCL 5E'))choices.push('pcl5e');
  if(has('PCLXL','PCL XL')&&has('PJL'))choices.push('pclxl');
  if(/^Brother$/i.test(MFG)&&CID==='Brother Laser Type1'&&has('PJL')&&has('HBP'))choices.push('brlaser');
  // Density and media must be known independently of the command set.
  if(/^Zebra\b/i.test(MFG)&&/\bZD220\b/i.test(MDL)&&has('ZPLII','ZPL II'))choices.push('zpl');
  if(/^TSC\b/i.test(MFG)&&/^(TSC )?TE200$/i.test(MDL)&&has('TSPL','TSPL2','TSPL-EZ'))choices.push('tspl');
  if(/^Epson$/i.test(MFG)){
    if(/^(EPSON )?TM-T20II$/i.test(MDL)&&has('ESC/POS'))choices.push('escpos');
    if(/^(EPSON )?LX-310$/i.test(MDL)&&has('ESC/P'))choices.push('escp');
  }
  return choices;
}

const sessions=new WeakMap();
export function discovered(device){
  const s=sessions.get(device);
  return s?.language?{...profile(s.id.MDL,s.language),identity:s.id,choices:[...s.choices]}:null;
}
export function chooseDriver(device,language){
  const s=sessions.get(device);
  if(!s?.choices.includes(language))throw Error('The printer did not advertise this language.');
  s.language=language;
  return discovered(device);
}
export async function identity(device,target,length=1024){
  const value=[...device.configurations].findIndex(c=>c.configurationValue===target.configuration);
  if(value<0)throw Error('USB configuration changed.');
  const result=await device.controlTransferIn({requestType:'class',recipient:'interface',request:0,value,
    index:(target.interface<<8)|target.alternate},length);
  if(result.status!=='ok')throw Error('Printer identification unavailable.');
  return parseDeviceId(result.data);
}
export async function verifyIdentity(device,target,language){
  const s=sessions.get(device);
  if(!s?.language)return;
  if(language!==s.language||JSON.stringify(s.target)!==JSON.stringify(target)||
    JSON.stringify(await identity(device,target))!==JSON.stringify(s.id))
    throw Error('Printer identification changed. Select the printer again.');
}
export async function discover(device,timeout=4500){
  sessions.delete(device);
  const candidates=printerInterfaces(device).filter(i=>i.subclass===1&&[1,2].includes(i.protocol)&&i.output>0);
  const target=candidates.find(i=>i.protocol===2)||candidates[0];
  if(!target||device.opened||!device.controlTransferIn)return null;
  let expired=false,timer,claimed=false;
  async function run(){
    await device.open();
    if(expired){await device.close();return;}
    if(device.configuration?.configurationValue!==target.configuration)await device.selectConfiguration(target.configuration);
    if(expired)return;
    await device.claimInterface(target.interface);
    claimed=true;
    if(expired)return;
    const current=device.configuration.interfaces.find(i=>i.interfaceNumber===target.interface);
    if(current.alternate.alternateSetting!==target.alternate)await device.selectAlternateInterface(target.interface,target.alternate);
    if(expired)return;
    return identity(device,target);
  }
  try{
    const id=await Promise.race([run(),new Promise((_,reject)=>{
      timer=setTimeout(()=>{expired=true;reject(Error('USB identification timed out. Reconnect the printer.'));},timeout);
    })]);
    const choices=advertisedDrivers(id);
    sessions.set(device,{target,id,choices,language:choices[0]});
    return discovered(device);
  }finally{
    clearTimeout(timer);
    if(claimed&&!expired)await usbTimeout(()=>device.releaseInterface(target.interface),1500).catch(()=>{});
    if(device.opened)await usbTimeout(()=>device.close(),2000);
  }
}
export function diagnostic(device,model){
  const limit=driverLimit(device);
  return {manufacturer:device.manufacturerName,name:device.productName,vendorId:device.vendorId,productId:device.productId,
    interfaces:printerInterfaces(device),endpoints:[...(device.configurations||[])].flatMap(c=>c.interfaces.flatMap(i=>
      i.alternates.filter(a=>a.interfaceClass===7).map(a=>({configuration:c.configurationValue,interface:i.interfaceNumber,
        alternate:a.alternateSetting,endpoints:a.endpoints.map(e=>({direction:e.direction,type:e.type,number:e.endpointNumber,packetSize:e.packetSize}))})))),
    identity:sessions.get(device)?.id,driver:model?.language,
    protocol:model?.protocol||model?.capabilities?.format||engines[model?.language]?.[0]||model?.language||limit?.protocol,
    compatibility:!model?.language?(limit?'blocked':'unsupported'):model.language==='spl'?'verified':model.capabilities?'driverless':'experimental',
    firmware:model?.firmware||limit?.firmware||'No firmware supplied',description:model?.status};
}
