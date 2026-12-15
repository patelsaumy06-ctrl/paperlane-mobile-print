import {A4, attrsWanted, homeCapabilities, ippRequest, join, readIpp} from './ipp-codec.mjs?v=20';
import {homeInterface} from './printer-models.mjs?v=20';

const encoder=new TextEncoder(), decoder=new TextDecoder('latin1');
const RESPONSE_LIMIT=256*1024;
let requestId=1;
function badHttp(){throw Error('The printer returned an invalid HTTP-over-USB response.');}

// Return null until all framed bytes (including chunk trailers) have arrived.
export function httpBody(bytes) {
  const wire=decoder.decode(bytes), split=wire.indexOf('\r\n\r\n');
  if(split<0){if(bytes.length>16384)badHttp();return null;}
  const head=wire.slice(0,split), start=split+4;
  if(!/^HTTP\/1\.[01] 2\d\d\b/.test(head))throw Error('USB printer response: '+head.split('\r\n')[0].slice(0,80));
  if(/^transfer-encoding:\s*chunked\s*$/im.test(head)){
    const chunks=[]; let pos=start;
    while(true){
      const end=wire.indexOf('\r\n',pos);
      if(end<0)return null;
      const match=/^([\da-f]+)(?:;[^\r\n]*)?$/i.exec(wire.slice(pos,end));
      if(!match)badHttp();
      const n=parseInt(match[1],16); pos=end+2;
      if(n>RESPONSE_LIMIT)badHttp();
      if(!n)return wire.startsWith('\r\n',pos)||wire.indexOf('\r\n\r\n',pos)>=0?join(chunks):null;
      if(bytes.length<pos+n+2)return null;
      chunks.push(bytes.subarray(pos,pos+n));pos+=n;
      if(!wire.startsWith('\r\n',pos))badHttp();
      pos+=2;
    }
  }
  const match=/^content-length:[ \t]*(\d+)[ \t]*\r?$/im.exec(head);
  if(!match || +match[1]>RESPONSE_LIMIT)badHttp();
  return bytes.length<start+(+match[1])?null:bytes.subarray(start,start+(+match[1]));
}
async function session(device,signal,action,report) {
  const target=homeInterface(device);
  if(!target || device.opened)throw Error('Reconnect your USB printer and select it again.');
  let closed=false, claimed=false;
  async function bounded(fn,timeout=15000,abort=signal){
    abort?.throwIfAborted();
    let timer,stop;
    try{return await Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new DOMException('USB timed out','TimeoutError')),timeout);
      stop=()=>reject(new DOMException('USB stopped','AbortError'));
      abort?.addEventListener('abort',stop,{once:true});
    })]);}finally{clearTimeout(timer);abort?.removeEventListener('abort',stop);}
  }
  try {
    await bounded(async()=>{await device.open();if(closed&&device.opened)await device.close();});
    if(device.configuration?.configurationValue!==target.config)await bounded(()=>device.selectConfiguration(target.config));
    await bounded(()=>device.claimInterface(target.iface));claimed=true;
    if(device.configuration.interfaces.find(i=>i.interfaceNumber===target.iface)?.alternate?.alternateSetting!==target.alt)
      await bounded(()=>device.selectAlternateInterface(target.iface,target.alt));
    return await action(async(prefix,payload,onWrite)=>{
      const header=encoder.encode('POST /ipp/print HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/ipp\r\nAccept: application/ipp\r\nContent-Length: '+(prefix.length+payload.length)+'\r\n\r\n');
      for(const part of [header,prefix,payload]){
        for(let pos=0;pos<part.length;){
          const slice=part.subarray(pos,pos+16384);
          const result=await bounded(()=>device.transferOut(target.out,slice));
          if(result.status==='stall'&&device.clearHalt)await bounded(()=>device.clearHalt('out',target.out));
          if(result.status!=='ok'||!Number.isInteger(result.bytesWritten)||result.bytesWritten<1||result.bytesWritten>slice.length)
            throw Error('USB write was not acknowledged.');
          pos+=result.bytesWritten;
          if(part===payload)onWrite?.(result.bytesWritten);
        }
      }
      let bytes=new Uint8Array();
      for(let reads=0;reads<4096;reads++){
        const response=await bounded(()=>device.transferIn(target.input,16384));
        if(response.status==='stall'&&device.clearHalt)await bounded(()=>device.clearHalt('in',target.input));
        if(response.status!=='ok')throw Error('USB response read failed.');
        const v=response.data;
        if(!v?.byteLength){if(reads>16)throw Error('Missing USB printer response.');continue;}
        if(bytes.length+v.byteLength>RESPONSE_LIMIT)throw Error('USB printer response exceeded the limit.');
        bytes=join([bytes,new Uint8Array(v.buffer,v.byteOffset,v.byteLength)]);
        const body=httpBody(bytes);
        if(body)return body;
      }
      throw Error('Incomplete USB printer response.');
    });
  } finally {
    closed=true;
    try{if(claimed&&device.opened)await bounded(()=>device.releaseInterface(target.iface),1500,null);}catch{}
    if(device.opened){
      try{await bounded(()=>device.close(),2000,null);}
      catch{
        const warning='USB did not close cleanly. Reconnect the cable before printing again.';
        if(report)report.cleanupWarning=warning;
        else throw Error(warning);
      }
    }
  }
}
export async function inspectHomePrinter(device){
  const id=requestId++;
  const requested=attrsWanted.map((v,i)=>[0x44,i===0?'requested-attributes':'',v]);
  return session(device,null,async exchange=>homeCapabilities(readIpp(
    await exchange(ippRequest(11,id,requested),new Uint8Array()),id)));
}
export async function sendHomeJob(device,job,{signal,onProgress}={}){
  const {documents,capabilities,color,sheets}=job;
  const totalBytes=documents.reduce((sum,d)=>sum+d.length,0);
  if(!documents.length||documents.length>20||totalBytes>32*1024*1024)throw Error('Invalid print job.');
  const report={totalBytes,bytesSent:0,acceptedSheets:0,transferComplete:false,outputMayHaveStarted:false};
  try{
    await session(device,signal,async exchange=>{
      for(const document of documents){
        signal?.throwIfAborted();
        const id=requestId++, options=[];
        if(capabilities.media)options.push([0x44,'media',capabilities.paper?.key||A4]);
        if(capabilities.simplex)options.push([0x44,'sides',capabilities.side||'one-sided']);
        const mode=color?'color':'monochrome';
        if(capabilities.modes.includes(mode))options.push([0x44,'print-color-mode',mode]);
        const prefix=ippRequest(2,id,[[0x49,'document-format',capabilities.format]],options);
        report.outputMayHaveStarted=true;
        const response=await exchange(prefix,document,n=>{report.bytesSent+=n;onProgress?.(report);});
        readIpp(response,id);
        report.acceptedSheets+=sheets/documents.length;
      }
      report.transferComplete=true;
    },report);
    return report;
  } catch(error){error.printReport=report;throw error;}
}
