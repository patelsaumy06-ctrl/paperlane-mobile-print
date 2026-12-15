// SPDX-License-Identifier: GPL-2.0-only
// Generate a plain PDF 1.4 print job. Only pixels drawn by Paperlane enter the file.
import {MAX_JOB_BYTES, MAX_SHEETS} from './document-core.mjs';
const encode = value => new TextEncoder().encode(value);
export function wrapPdfJob(pdf) {
  const escape = '\x1b%-12345X';
  const header = encode(escape+'@PJL JOB\r\n@PJL SET PAPER=A4\r\n@PJL SET DUPLEX=OFF\r\n@PJL SET COPIES=1\r\n@PJL ENTER LANGUAGE=PDF\r\n');
  const footer = encode(escape+'@PJL EOJ\r\n'+escape);
  const size = header.length + pdf.length + footer.length;
  if (size > MAX_JOB_BYTES) throw Error('Job exceeds 32 MB. Select fewer pages.');
  const job = new Uint8Array(size);
  job.set(header);
  job.set(pdf, header.length);
  job.set(footer, header.length + pdf.length);
  return job;
}

export async function compressPage(canvas, color, signal) {
  const {width, height} = canvas;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  let row = 0;
  const pixels = new ReadableStream({
    pull(stream) {
      signal?.throwIfAborted();
      if (row === height) { stream.close(); return; }
      const rows = Math.min(48, height - row);
      const rgba = context.getImageData(0, row, width, rows).data;
      const samples = new Uint8Array(width * rows * (color ? 3 : 1));
      let dest = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (color) {
          samples[dest++] = rgba[i]; samples[dest++] = rgba[i+1]; samples[dest++] = rgba[i+2];
        } else {
          samples[dest++] = Math.round(.2126 * rgba[i] + .7152 * rgba[i+1] + .0722 * rgba[i+2]);
        }
      }
      row += rows;
      stream.enqueue(samples);
    }
  });
  const compressed = pixels.pipeThrough(new CompressionStream('deflate'));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  return {width, height, color, bytes};
}

export function makePdfJob(pages, copies, paper={width:210,height:297}) {
  const width=(paper.width*72/25.4).toFixed(2),height=(paper.height*72/25.4).toFixed(2);
  if (!pages.length || !Number.isInteger(copies) || copies < 1 || copies > 3 || pages.length * copies > MAX_SHEETS)
    throw Error('Invalid sheet count.');
  const chunks = [], offsets = [0];
  let length = 0;
  function append(value) {
    const bytes = typeof value === 'string' ? encode(value) : value;
    length += bytes.length;
    if (length > MAX_JOB_BYTES) throw Error('Job exceeds 32 MB. Select fewer pages.');
    chunks.push(bytes);
  }
  function object(id, ...parts) {
    offsets[id] = length;
    append(id + ' 0 obj\n');
    for (const part of parts) append(part);
    append('\nendobj\n');
  }
  append('%PDF-1.4\n%'); append(Uint8Array.of(195, 200, 205, 210)); append('\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const sheets = pages.length * copies, firstSheet = 4 + pages.length;
  const kids = Array.from({length:sheets}, (_, i) => (firstSheet+i) + ' 0 R');
  object(2, '<< /Type /Pages /Count '+sheets+' /Kids ['+kids.join(' ')+'] >>');
  const paint = 'q '+width+' 0 0 '+height+' 0 0 cm /PrintImage Do Q\n';
  object(3, '<< /Length '+paint.length+' >>\nstream\n'+paint+'endstream');
  pages.forEach(({width,height,color,bytes}, index) => {
    object(4+index, '<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+
      ' /ColorSpace /'+(color?'DeviceRGB':'DeviceGray')+' /BitsPerComponent 8 /Filter /FlateDecode /Length '+bytes.length+
      ' >>\nstream\n', bytes, '\nendstream');
  });
  for (let i=0; i<sheets; i++) {
    const imageId = 4 + i % pages.length;
    object(firstSheet+i, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+width+' '+height+'] /Contents 3 0 R '+
      '/Resources << /XObject << /PrintImage '+imageId+' 0 R >> >> >>');
  }
  const xref = length;
  append('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10,'0')+' 00000 n \n');
  append('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  const result = new Uint8Array(length);
  let cursor = 0;
  for (const chunk of chunks) { result.set(chunk,cursor); cursor += chunk.length; }
  return result;
}
