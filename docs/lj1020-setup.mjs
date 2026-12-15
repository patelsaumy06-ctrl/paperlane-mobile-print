// SPDX-License-Identifier: GPL-2.0-only
// HP supplies the firmware separately. No installer is executed and nothing
// is persisted. Only the exact, pinned 1020 payload can reach the USB session.
const archiveHash='1f3c6bdd25661a8a2e18153655d6f06f028c1d9c308d69c8ecfd7767a2d0c5aa';
const firmwareHash='9a6d03c858d9cf64ba86fdbe6cf0beec1297d2e45e606162b19f3857efae4ff4';
async function digest(data){
  const hash=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function verifyFirmware(data){
  if(!(data instanceof Uint8Array)||data.length!==128999||await digest(data)!==firmwareHash)
    throw Error('Firmware did not match HP LaserJet 1020. Nothing was sent.');
}
async function gunzipRange(blob,start,length){
  const reader=blob.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const output=new Uint8Array(length);
  let at=0;
  try{
    while(at<start+length){
      const {done,value}=await reader.read();
      if(done)throw Error('Incomplete HP plug-in file.');
      const first=Math.max(at,start),last=Math.min(at+value.length,start+length);
      if(last>first)output.set(value.subarray(first-at,last-at),first-start);
      at+=value.length;
    }
    return output;
  }finally{await reader.cancel();}
}
export async function prepareFirmware(file){
  if(file.size!==11490921||await digest(await file.arrayBuffer())!==archiveHash)
    throw Error('Choose the original HP hplip-3.24.4-plugin.run download. This file does not match. Nothing was sent.');
  // Offsets apply only to this exact Makeself archive. Read the original
  // license and hp_laserjet_1020.fw.gz directly, without unpacking to disk.
  const gzip=file.slice(14981);
  const packed=await gunzipRange(gzip,9882624,70412);
  const license=new TextDecoder().decode(await gunzipRange(gzip,11549184,4637));
  const data=await gunzipRange(new Blob([packed]),0,128999);
  await verifyFirmware(data);
  return {data,license};
}

export function firmwareState({MFG,MDL,CMD,FWVER}){
  if(!/^(?:Hewlett-Packard|HP)$/i.test(MFG)||!/^(?:HP )?LaserJet 1020(?: Plus)?$/i.test(MDL)||
    !CMD?.split(',').some(s=>s.trim().toUpperCase()==='ACL'))
    throw Error('The printer did not confirm HP LaserJet 1020 and ACL. Export the USB report. No data was sent.');
  if(FWVER===undefined)return null;
  if(!/^\d{8}$/.test(FWVER)||FWVER==='00000000')throw Error('Unrecognized LaserJet firmware status. Reconnect and check again.');
  return FWVER;
}
