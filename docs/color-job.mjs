// SPDX-License-Identifier: GPL-2.0-only
import {MAX_JOB_BYTES, MAX_SHEETS} from './document-core.mjs';
import {makePdfJob, wrapPdfJob} from './color-pdf.mjs';

const encoder = new TextEncoder();
const digits = encoder.encode('0123456789ABCDEF');
const tooLarge = () => new Error('The print job exceeds 32 MB. Select fewer pages or copies.');

// ASCII encoding keeps USB end-of-job control bytes out of the raster stream.
function hexRaster(bytes) {
  const lines = Math.ceil(bytes.length / 64);
  const output = new Uint8Array(2 * bytes.length + lines + 2);
  let pos = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (i % 64 === 0) output[pos++] = 10;
    output[pos++] = digits[bytes[i] >> 4];
    output[pos++] = digits[bytes[i] & 15];
  }
  output[pos++] = 62;
  output[pos] = 10;
  return output;
}

function makePostScriptJob(pages, copies) {
  const sheets = pages.length * copies;
  if (!pages.length || !Number.isInteger(copies) || copies < 1 || copies > 3 || sheets > MAX_SHEETS)
    throw Error('Invalid sheet count.');
  const chunks = [];
  let size = 0;
  function append(part) {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    size += bytes.length;
    if (size > MAX_JOB_BYTES) throw tooLarge();
    chunks.push(bytes);
  }
  append('%!PS-Adobe-3.0\n%%LanguageLevel: 3\n%%Pages: '+sheets+'\n%%EndComments\n');
  append('<< /PageSize [595.28 841.89] /Duplex false /NumCopies 1 >> setpagedevice\n');
  // Run the procedure before reading inline data. Drain through the hex end marker
  // even if the image operator stops as soon as the final scan line is decoded.
  append('/paintRaster { /encoded currentfile /ASCIIHexDecode filter def\n'+
    '/pixels encoded /FlateDecode filter def\n'+
    '<< /ImageType 1 /Width w /Height h /BitsPerComponent 8 /Decode decodeArray '+
    '/ImageMatrix [w 0 0 h neg 0 h] /DataSource pixels >> image encoded flushfile } bind def\n');
  const estimatedSize = pages.reduce((sum, p) => sum + p.bytes.length*2 + Math.ceil(p.bytes.length/64) + 2, 0);
  if (estimatedSize*copies > MAX_JOB_BYTES) throw tooLarge();
  const images = pages.map(page => hexRaster(page.bytes));
  for (let i=0; i<sheets; i++) {
    const index = i % pages.length;
    const {width,height,color} = pages[index];
    append('%%Page: '+(i+1)+' '+(i+1)+'\nsave\n595.28 841.89 scale\n');
    append('/w '+width+' def /h '+height+' def\n');
    append(color ? '/DeviceRGB setcolorspace /decodeArray [0 1 0 1 0 1] def\n' :
      '/DeviceGray setcolorspace /decodeArray [0 1] def\n');
    append('paintRaster\n');
    append(images[index]);
    append('restore showpage\n');
  }
  append('%%EOF\n\x04');
  const job = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { job.set(chunk, offset); offset += chunk.length; }
  return job;
}

export function makeColorJob(language, pages, copies) {
  if (language === 'pdf') return wrapPdfJob(makePdfJob(pages, copies));
  if (language === 'postscript') return makePostScriptJob(pages, copies);
  throw Error('This printer has no color driver.');
}
