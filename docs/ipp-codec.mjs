// IPP/1.1 binary encoding (RFC 8010). The URI refers to the USB device itself.
const utf8 = new TextEncoder();
const text = new TextDecoder();
export const URI = 'ipp://localhost/ipp/print';
export const A4 = 'iso_a4_210x297mm';
export const attrsWanted = ['printer-make-and-model','operations-supported','color-supported',
  'print-color-mode-supported','document-format-supported','media-supported','sides-supported',
  'pwg-raster-document-type-supported','pwg-raster-document-resolution-supported'];

export function join(parts) {
  const bytes = new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
  let offset=0;
  for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  return bytes;
}
function word(n){return Uint8Array.of(n>>>8,n);}
export function ippRequest(op,id,extra=[],job=[]) {
  const parts=[Uint8Array.of(1,1,0,op,id>>>24,id>>>16,id>>>8,id,1)];
  function add(tag,name,value) {
    const key=utf8.encode(name), data=utf8.encode(value);
    parts.push(Uint8Array.of(tag),word(key.length),key,word(data.length),data);
  }
  add(0x47,'attributes-charset','utf-8');
  add(0x48,'attributes-natural-language','en');
  add(0x45,'printer-uri',URI);
  for(const args of extra)add(...args);
  if(job.length){parts.push(Uint8Array.of(2));for(const args of job)add(...args);}
  parts.push(Uint8Array.of(3));
  return join(parts);
}
export function readIpp(bytes,id) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(bytes.length<9 || view.getUint32(4)!==id)throw Error('Unexpected IPP response identifier.');
  if(![1,2].includes(bytes[0])||bytes[8]!==1)throw Error('Invalid IPP response header.');
  const status=view.getUint16(2);
  if(status>=0x100)throw Error('Printer rejected the IPP request (0x'+status.toString(16)+').');
  const result=new Map();let pos=8,key='',group=0;
  while(pos<bytes.length){
    const tag=bytes[pos++];
    if(tag===3)return result;
    if(tag<16){key='';group=tag;continue;}
    if(pos+2>bytes.length)throw Error('Truncated IPP attribute.');
    const namesize=view.getUint16(pos);pos+=2;
    if(pos+namesize+2>bytes.length)throw Error('Truncated IPP attribute.');
    if(namesize){key=text.decode(bytes.subarray(pos,pos+namesize));pos+=namesize;}
    const length=view.getUint16(pos);pos+=2;
    if(pos+length>bytes.length)throw Error('Truncated IPP response.');
    const data=bytes.subarray(pos,pos+length);pos+=length;
    if(group!==4 && group!==2)continue;
    let value;
    if((tag===0x21||tag===0x23) && length===4)value=new DataView(data.buffer,data.byteOffset,4).getInt32(0);
    else if(tag===0x22 && length===1)value=data[0]===1;
    else if(tag===0x32 && length===9){
      const res=new DataView(data.buffer,data.byteOffset,9);
      if(data[8]!==3 || res.getInt32(0)!==res.getInt32(4))continue;
      value=res.getInt32(0);
    }else if([0x41,0x42,0x44,0x45,0x49].includes(tag))value=text.decode(data);
    else continue;
    if(!result.has(key))result.set(key,[]);
    result.get(key).push(value);
  }
  throw Error('Incomplete IPP response.');
}
export function homeCapabilities(attrs) {
  const get=key=>attrs.get(key)||[];
  if(!get('operations-supported').includes(2))throw Error('This printer did not advertise IPP Print-Job.');
  const modes=get('print-color-mode-supported');
  const colorFlag=get('color-supported');
  const mono=colorFlag.includes(false)||modes.includes('monochrome')||modes.includes('process-monochrome');
  const canColor=!colorFlag.includes(false)&&(modes.includes('color')||
   (colorFlag.includes(true)&&(!modes.length||modes.includes('auto'))));
  if(!canColor&&!mono)throw Error('The printer did not report a compatible color or monochrome mode.');
  const media=get('media-supported');
  if(media.length && !media.includes(A4))throw Error('This USB printer did not advertise A4 paper.');
  const formats=get('document-format-supported');
  const dpi=[300,360,150,600].find(n=>get('pwg-raster-document-resolution-supported').includes(n));
  const types=get('pwg-raster-document-type-supported');
  const raster=formats.includes('image/pwg-raster')&&dpi;
  const rgb=raster&&types.includes('srgb_8'),gray=raster&&types.includes('sgray_8');
  const format=formats.includes('application/pdf')?'application/pdf':
   rgb||(!canColor&&gray)?'image/pwg-raster':formats.includes('image/jpeg')?'image/jpeg':gray?'image/pwg-raster':null;
  if(!format)throw Error('No compatible format advertised. Paperlane supports PDF, JPEG and 8-bit sRGB or grayscale PWG Raster.');
  const color=canColor&&(format!=='image/pwg-raster'||!!rgb);
  return {format,dpi,modes,color,grayRaster:!!gray,media:media.includes(A4),simplex:get('sides-supported').includes('one-sided')};
}
