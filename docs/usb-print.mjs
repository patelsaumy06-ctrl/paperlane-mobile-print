// SPDX-License-Identifier: GPL-2.0-only
import {PROFILE} from './spl-test.mjs';
export function matchesPrinter(device){return device.vendorId===PROFILE.vendorId && device.productId===PROFILE.productId;}
export async function sendTestJob(device,bytes,{signal,onProgress=()=>{},timeoutMs=15000}={}){
 const report={bytesSent:0,totalBytes:bytes?.length||0,transferComplete:false,cleanupWarning:null};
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
  if(!matchesPrinter(device))throw new Error('Printing is only supported for Samsung USB 04e8:345b. No data was sent.');
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>32*1024*1024)throw new Error('Print job is empty or exceeds 32 MB. Choose fewer pages.');
  if(device.opened)throw new Error('The printer already has an open connection. Reconnect it before testing.');
  const config=[...device.configurations].find(c=>c.configurationValue===PROFILE.configuration);
  const iface=config?.interfaces.find(i=>i.interfaceNumber===PROFILE.interface);
  const alt=iface?.alternates.find(a=>a.alternateSetting===PROFILE.alternate && a.interfaceClass===7 && a.interfaceProtocol===2);
  if(!alt?.endpoints.some(e=>e.direction==='out'&&e.type==='bulk'&&e.endpointNumber===PROFILE.output))throw new Error('The printer interface differs from the verified profile. No data was sent.');
  attemptedOpen=true;
  await bounded(async()=>{await device.open();if(finished&&device.opened)await device.close();});
  if(device.configuration?.configurationValue!==PROFILE.configuration)await bounded(()=>device.selectConfiguration(PROFILE.configuration));
  await bounded(()=>device.claimInterface(PROFILE.interface));claimed=true;
  const current=device.configuration.interfaces.find(i=>i.interfaceNumber===PROFILE.interface);
  if(current.alternate.alternateSetting!==PROFILE.alternate)await bounded(()=>device.selectAlternateInterface(PROFILE.interface,PROFILE.alternate));
  while(report.bytesSent<bytes.length){
   checkAbort();const chunk=bytes.subarray(report.bytesSent,report.bytesSent+16384);attempted=true;
   const result=await bounded(()=>device.transferOut(PROFILE.output,chunk));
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
  if(report.transferComplete&&claimed)await cleanup(()=>device.releaseInterface(PROFILE.interface));
  if(attemptedOpen&&device.opened)await cleanup(()=>device.close());
 }
}
