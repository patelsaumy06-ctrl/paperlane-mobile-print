// SPDX-License-Identifier: GPL-2.0-only
import {printInterface, identifyPrinter} from './printer-models.mjs?v=10';
export function matchesPrinter(device){try { identifyPrinter(device); return true; } catch { return false; }}
export async function sendTestJob(device,bytes,{signal,onProgress=()=>{},timeoutMs=15000,language='spl'}={}){
 const report={bytesSent:0,totalBytes:bytes?.length||0,transferComplete:false,cleanupWarning:null};
 let target;
 let claimed=false,attempted=false,attemptedOpen=false,finished=false;
 const checkAbort=()=>{if(signal?.aborted)throw new DOMException('Stopped by user','AbortError');};
 async function bounded(operation){
  checkAbort();let timer,abortHandler;
  try{return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(new DOMException('USB operation timed out','TimeoutError')),timeoutMs);
   abortHandler=()=>reject(new DOMException('Stopped by user','AbortError'));
   signal?.addEventListener('abort',abortHandler,{once:true});
  })]);}finally{clearTimeout(timer);signal?.removeEventListener('abort',abortHandler);}
 }
 try{
  target = printInterface(device, language);
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>32*1024*1024)throw new Error('Print job is empty or exceeds 32 MB. Choose fewer pages.');
  if(device.opened)throw new Error('The printer already has an open connection. Reconnect it before testing.');
  const config=[...device.configurations].find(c=>c.configurationValue===target.configuration);
  const iface=config?.interfaces.find(i=>i.interfaceNumber===target.interface);
  const alt=iface?.alternates.find(a=>a.alternateSetting===target.alternate && a.interfaceClass===7 && a.interfaceProtocol===target.protocol);
  if(!alt?.endpoints.some(e=>e.direction==='out'&&e.type==='bulk'&&e.endpointNumber===target.output))throw new Error('The printer interface differs from the verified profile. No data was sent.');
  attemptedOpen=true;
  await bounded(async()=>{await device.open();if(finished&&device.opened)await device.close();});
  if(device.configuration?.configurationValue!==target.configuration)await bounded(()=>device.selectConfiguration(target.configuration));
  await bounded(()=>device.claimInterface(target.interface));claimed=true;
  const current=device.configuration.interfaces.find(i=>i.interfaceNumber===target.interface);
  if(current.alternate.alternateSetting!==target.alternate)await bounded(()=>device.selectAlternateInterface(target.interface,target.alternate));
  while(report.bytesSent<bytes.length){
   checkAbort();const chunk=bytes.subarray(report.bytesSent,report.bytesSent+16384);attempted=true;
   const result=await bounded(()=>device.transferOut(target.output,chunk));
   if(result.status!=='ok'||!Number.isInteger(result.bytesWritten)||result.bytesWritten<1||result.bytesWritten>chunk.length)throw new Error('The printer did not acknowledge this USB transfer.');
   report.bytesSent+=result.bytesWritten;onProgress({...report});
  }
  report.transferComplete=true;return report;
 }catch(error){report.outputMayHaveStarted=attempted;error.printReport=report;throw error;}
 finally{
  finished=true;
  // A timed-out write may still be pending: close first on failure to abort it.
  // Never retry ambiguous writes or reset printer firmware.
  async function cleanup(operation){let timer;try{await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('cleanup timeout')),2000);})]);}catch{report.cleanupWarning='Unplug and reconnect the USB cable before another attempt.';}finally{clearTimeout(timer);}}
  if(report.transferComplete&&claimed)await cleanup(()=>device.releaseInterface(target.interface));
  if(attemptedOpen&&device.opened)await cleanup(()=>device.close());
 }
}
