// SPDX-License-Identifier: GPL-2.0-only
import {identity,verifyIdentity} from './compatibility.mjs';
import {printInterface, identifyPrinter} from './printer-models.mjs?v=23';
export function matchesPrinter(device){try { identifyPrinter(device); return true; } catch { return false; }}
export function sendTestJob(device,bytes,options={}){
 return session(device,bytes,options,false);
}
// Remember only a successfully verified read size for this USB device.
const identityLengths=new WeakMap();
export async function checkLj1020(device,signal){
 const options={language:'lj1020',signal};
 try{
  return await session(device,null,options,true);
 }catch(error){
  const report=error.printReport;
  if(error.name!=='TimeoutError'||report?.stage!=='reading the printer ID'||
     report.cleanupWarning||device.opened||signal?.aborted)throw error;
  // Some USB stacks stall on a large control read. Never retry a write.
  const identityLength=report.identityLength===1024?256:1024;
  try{
   const retry=await session(device,null,{...options,identityLength},true);
   retry.attempts=2;
   return retry;
  }catch(second){
   if(second.printReport)second.printReport.attempts=2;
   throw second;
  }
 }
}
export async function loadLj1020Firmware(device,data,signal){
 const {verifyFirmware}=await import('./lj1020-setup.mjs');
 const copy=new Uint8Array(data);
 await verifyFirmware(copy);
 return session(device,copy,{language:'lj1020',signal},false,true);
}
export function checkMf3010Status(device,signal){
 return session(device,null,{language:'mf3010',signal},true);
}
// USB printer class 1.1 §4.2.2. This is port status, never a job acknowledgement.
async function readPort(device,target){
 const r=await device.controlTransferIn({requestType:'class',recipient:'interface',
   request:1,value:0,index:target.interface},1);
 if(r.status==='stall')return {message:'Port status unavailable'};
 if(r.status!=='ok'||r.data?.byteLength!==1)throw Error('Invalid MF3010 port status. Reconnect and check the printer.');
 const bits=r.data.getUint8(0);
 const fault=bits&32?'Out of paper. Load plain A4 and retry.':
  !(bits&16)?'Printer offline. Check power and the printer panel.':
  !(bits&8)?'Printer reports an error. Check the panel, paper path and cover.':null;
 return {bits,fault,message:fault||'Online, no error reported'};
}
async function session(device,bytes,{signal,onProgress=()=>{},timeoutMs=15000,language='spl',identityLength=identityLengths.get(device)??1024},statusOnly,firmware=false){
 const report={bytesSent:0,totalBytes:bytes?.length||0,transferComplete:false,cleanupWarning:null};
 let target;
 let claimed=false,attempted=false,attemptedOpen=false,finished=false;
 const checkAbort=()=>{if(signal?.aborted)throw new DOMException('Stopped by user','AbortError');};
 async function bounded(operation,stage='communicating with the printer'){
  report.stage=stage;
  checkAbort();let timer,abortHandler;
  try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(new DOMException('USB timed out while '+stage+'. Reconnect the USB cable and select the printer again.','TimeoutError')),timeoutMs);
   abortHandler=()=>reject(new DOMException('Stopped by user','AbortError'));
   signal?.addEventListener('abort',abortHandler,{once:true});
  })]);}finally{clearTimeout(timer);signal?.removeEventListener('abort',abortHandler);}
 }
 try{
  target = printInterface(device, language);
  if(!statusOnly){
   if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>32*1024*1024)throw new Error('Print job is empty or exceeds 32 MB. Choose fewer pages.');
   if(language==='lj1020'&&!firmware){
    const {inspectLjJob}=await import('./lj1020.mjs');
    inspectLjJob(bytes);
   }
   if(language==='mf3010'){
    const {inspectMf3010Job}=await import('./mf3010.mjs');
    inspectMf3010Job(bytes);
   }
  }
  if(device.opened)throw new Error('The printer already has an open connection. Reconnect it before testing.');
  const config=[...device.configurations].find(c=>c.configurationValue===target.configuration);
  const iface=config?.interfaces.find(i=>i.interfaceNumber===target.interface);
  const alt=iface?.alternates.find(a=>a.alternateSetting===target.alternate && a.interfaceClass===7 && a.interfaceProtocol===target.protocol);
  if(!alt?.endpoints.some(e=>e.direction==='out'&&e.type==='bulk'&&e.endpointNumber===target.output))throw new Error('The printer interface differs from the verified profile. No data was sent.');
  attemptedOpen=true;
  await bounded(async()=>{await device.open();if(finished&&device.opened)await device.close();},'opening the printer');
  if(device.configuration?.configurationValue!==target.configuration)await bounded(()=>device.selectConfiguration(target.configuration),'selecting the USB configuration');
  await bounded(()=>device.claimInterface(target.interface),'claiming the USB interface');claimed=true;
  const current=device.configuration.interfaces.find(i=>i.interfaceNumber===target.interface);
  if(current.alternate.alternateSetting!==target.alternate)await bounded(()=>device.selectAlternateInterface(target.interface,target.alternate),'selecting the USB interface');
  const active=device.configuration.interfaces.find(i=>i.interfaceNumber===target.interface)?.alternate;
  if(active?.alternateSetting!==target.alternate||active.interfaceClass!==7||active.interfaceProtocol!==target.protocol||
    !active.endpoints.some(e=>e.type==='bulk'&&e.direction==='out'&&e.endpointNumber===target.output))
    throw Error('The active USB printer endpoint changed. Reconnect and select the printer again.');
  if(language==='lj1020'){
   if(active.interfaceSubclass!==1||!active.endpoints.some(e=>e.type==='bulk'&&e.direction==='in'&&e.endpointNumber===target.input))
    throw Error('HP LaserJet 1020 interface changed. Select the printer again.');
   const {firmwareState}=await import('./lj1020-setup.mjs');
   report.interface=target;
   report.identityLength=identityLength;
   report.identity=await bounded(()=>identity(device,target,identityLength),'reading the printer ID');
   report.stage='checking the firmware version';
   report.firmwareVersion=firmwareState(report.identity);
   identityLengths.set(device,identityLength);
   if(statusOnly)return report;
   if(firmware&&report.firmwareVersion)throw Error('HP firmware is already loaded. Select the printer again.');
   if(!firmware&&!report.firmwareVersion)throw Error('HP firmware is missing. Select the LaserJet again to load firmware.');
  }
  if(identifyPrinter(device).identity)await bounded(()=>verifyIdentity(device,target,language));
  if(language==='mf3010'){
   printInterface(device,language);
   if(active?.alternateSetting!==target.alternate||
     !active.endpoints.some(e=>e.type==='bulk'&&e.direction==='out'&&e.endpointNumber===target.output)||
     !active.endpoints.some(e=>e.type==='bulk'&&e.direction==='in'&&e.endpointNumber===target.input))
    throw Error('MF3010 printer endpoints changed. Reconnect and select the printer again.');
   report.interface=target;
   const port=await bounded(()=>readPort(device,target));
   report.port=port.message;
   report.portBits=port.bits;
   if(statusOnly)return report;
   if(port.fault)throw Error(port.fault);
  }
  while(report.bytesSent<bytes.length){
   checkAbort();const chunk=bytes.subarray(report.bytesSent,report.bytesSent+16384);attempted=true;
   const result=await bounded(()=>device.transferOut(target.output,chunk),firmware?'sending firmware':'sending print data');
   if(result.status==='stall'&&device.clearHalt){
    await bounded(()=>device.clearHalt('out',target.output));
    throw Error((language==='mf3010'?'MF3010 ':'')+'USB output stalled. The halt was cleared. Check the printer before retrying.');
   }
   if(result.status!=='ok'||!Number.isInteger(result.bytesWritten)||result.bytesWritten<1||result.bytesWritten>chunk.length)throw new Error('The printer did not acknowledge this USB transfer.');
   report.bytesSent+=result.bytesWritten;onProgress({...report});
  }
  report.transferComplete=true;return report;
 }catch(error){
  if(language==='mf3010' && ['NetworkError','InvalidStateError','NotFoundError'].includes(error.name)){
   error=Error(attempted?'MF3010 USB transfer interrupted. Check power and reconnect the cable.':
    'Could not initialize MF3010 USB access. Close other print apps and reconnect the printer.',{cause:error});
  }
  report.outputMayHaveStarted=attempted;error.printReport=report;throw error;
 }
 finally{
  finished=true;
  // A timed-out write may still be pending: close first on failure to abort it.
  // Never retry ambiguous writes or reset printer firmware.
  async function cleanup(operation){let timer;try{await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('cleanup timeout')),2000);})]);}catch{report.cleanupWarning='Unplug and reconnect the USB cable before another attempt.';}finally{clearTimeout(timer);}}
  if((report.transferComplete||(!attempted&&(report.port||report.identity)))&&claimed)await cleanup(()=>device.releaseInterface(target.interface));
  if(attemptedOpen&&device.opened)await cleanup(()=>device.close());
 }
}
