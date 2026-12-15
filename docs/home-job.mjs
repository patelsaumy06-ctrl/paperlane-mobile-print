import {join} from './ipp-codec.mjs';
import {compressPage,makePdfJob} from './color-pdf.mjs';
import {rasterPage} from './pwg-raster.mjs?v=20';
import {MAX_JOB_BYTES} from './document-core.mjs';

export async function prepareHomePage(canvas,caps,color,sheets,signal){
  if(caps.color===false&&color)throw Error("This printer supports grayscale only.");
  if(caps.format==='application/pdf')return compressPage(canvas,color,signal);
  if(['image/pwg-raster','image/urf'].includes(caps.format))return {bytes:await rasterPage(canvas,caps.dpi,color,sheets,signal,caps.grayRaster,caps.paper,caps.format==='image/urf')};
  if(caps.format!=='image/jpeg')throw Error('Unsupported home printer format.');
  if(!color){
    const ctx=canvas.getContext('2d'), image=ctx.getImageData(0,0,canvas.width,canvas.height);
    for(let i=0;i<image.data.length;i+=4){
      image.data[i]=image.data[i+1]=image.data[i+2]=Math.round(.2126*image.data[i]+.7152*image.data[i+1]+.0722*image.data[i+2]);
    }
    ctx.putImageData(image,0,0);
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.94));
  if(blob?.type!=='image/jpeg')throw Error('JPEG preparation failed.');
  signal?.throwIfAborted();
  return {bytes:new Uint8Array(await blob.arrayBuffer())};
}
export function buildHomeJob(parts,copies,capabilities,color){
  const sheets=parts.length*copies;
  if(!Number.isInteger(copies)||copies<1||copies>3||!parts.length||sheets>20)throw Error('Invalid sheet count.');
  let documents;
  if(capabilities.paper&&!capabilities.papers?.some(p=>p.key===capabilities.paper.key&&p.width===capabilities.paper.width&&p.height===capabilities.paper.height))
    throw Error('Select an advertised paper size.');
  const duplex=capabilities.side&&capabilities.side!=='one-sided';
  if(duplex&&(capabilities.format!=='application/pdf'||!capabilities.sides.includes(capabilities.side)))
    throw Error('Unsupported duplex setting.');
  if(capabilities.format==='application/pdf'){
    const split=duplex&&parts.length%2===1;
    const pdf=makePdfJob(parts,split?1:copies,capabilities.paper);
    documents=Array(split?copies:1).fill(pdf);
  }
  else{
    const bytes=parts.map(p=>p.bytes);
    if(bytes.reduce((n,p)=>n+p.length,0)*copies+4>MAX_JOB_BYTES)throw Error('Job exceeds 32 MB. Choose fewer pages or copies.');
    const collated=Array.from({length:copies},()=>bytes).flat();
    const prefix=capabilities.format==='image/urf'?Uint8Array.of(85,78,73,82,65,83,84,0,0,0,0,sheets):Uint8Array.of(82,97,83,50);
    documents=capabilities.format==='image/jpeg'?collated:[join([prefix,...collated])];
  }
  if(documents.reduce((n,d)=>n+d.length,0)>MAX_JOB_BYTES)throw Error('Job exceeds 32 MB.');
  return {documents,capabilities:{...capabilities},color,sheets,length:documents.reduce((n,d)=>n+d.length,0)};
}
