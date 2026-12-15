// SPDX-License-Identifier: GPL-2.0-only
// MF3010, plain A4. Wire values from CNRCUPSMF3010ZK + rastertoufr2 6.40.
// See drivers/MF3010.md for the reference corpus and limitations.
import {MAX_JOB_BYTES, MAX_SHEETS} from './document-core.mjs';
import {join} from './ipp-codec.mjs';

export const width = 4960, height = 4676, stride = 621, bandRows = 256;
export const bandCount = Math.ceil(height / bandRows);
const hex = s => Uint8Array.from(s.match(/../g) || [], x => parseInt(x,16));
const u16 = n => [n >>> 8, n & 255];
const u32 = n => [...u16(n >>> 16), ...u16(n)];
const maxFragment = 65534; // one payload byte is the PDL channel
const bih = hex('0000010000001368000012440000008000000048');

function packetHeader(op, length, more) {
  const n = length + (op === 0x1a ? 1 : 0);
  if (n > 65535) throw Error('MF3010 packet too large.');
  const out = new Uint8Array(op===0x1a ? 21 : 20);
  out.set([0xcd,0xca,0x10,more ? 2 : 0,0,op,0,1,...u16(n),255,255]);
  if (op===0x1a) out[20] = 1;
  return out;
}
function packet(op, body, more = false) {
  const data = typeof body === 'string' ? hex(body) : body;
  return join([packetHeader(op,data.length,more),data]);
}

// Fixed local title and owner "Paperlane". No filename or user identifier.
const label = '000c00030950617065726c616e65';
const start = join([
  packet(0x6b,'000600f000010101300003030000000d0001040004'+label+'0117'+label+'0006'+label),
  packet(0x14,'00000000'),
  ...['07d70001','07d91700000000','07d80f','08a5fefefffe000000000000000003'].map(v=>packet(0x15,v)),
  packet(0x17,'00000000'),
  ...['002e830000','07d70001','07e004','089003','07e100000000','086e010b0000',
      '003a0802580190','085a01','07ed03fe0002000000000000000003','097101','097200'].map(v=>packet(0x18,v))
]);
const finish = join([packet(0x1a,'131211'),packet(0x19,''),packet(0x16,''),packet(0x13,'00')]);
const prologue = hex('01c18510001084c200d8840258dd80c8f0840800e984019002c300c500c60051f200');
const pageStart = hex('03e78513801b68de8000c800caa10000cb0061e68001e500');

function bandHeader(page, index, length) {
  const y = index * bandRows;
  const rows = Math.min(bandRows,height-y);
  const sizes = length <= 65535 ? [0xa4,...u16(length),0x9d,...u16(length)]
    : [0xa8,...u32(length),0x9e,...u32(length)];
  const prefix = index ? [] : [...(page ? [0x13] : prologue),...pageStart];
  return packet(0x1a,Uint8Array.of(...prefix,0x62,0xe3,0x85,...u16(stride*8),...u16(rows),
    0xe8,0xa5,0,0,...u16(y),0xe1,5,0xd7,...sizes),true);
}

function checkBand(data, index) {
  if (!(data instanceof Uint8Array) || data.length > 2*stride*bandRows+256 ||
      data.length < (index ? 2 : 22) || data.at(-2)!==255 || data.at(-1)!==3 ||
      (!index && bih.some((v,i)=>data[i]!==v)))
    throw Error('Invalid MF3010 JBIG band. Nothing was sent.');
}

export function buildMf3010Job(pages, copies) {
  if (!Number.isInteger(copies) || copies<1 || copies>3 || !pages.length || pages.length*copies>MAX_SHEETS)
    throw Error('Invalid MF3010 sheet count.');
  const parts = [start];
  let size = start.length + finish.length;
  for (let page=0;page<pages.length*copies;page++) {
    const bands = pages[page % pages.length];
    if (bands.length!==bandCount) throw Error('Incomplete MF3010 page.');
    for (let i=0;i<bandCount;i++) {
      const data = bands[i];
      checkBand(data,i);
      const header = bandHeader(page,i,data.length);
      size += header.length + data.length + 21*Math.ceil(data.length/maxFragment);
      if (size > MAX_JOB_BYTES) throw Error('MF3010 job exceeds 32 MB. Choose fewer sheets.');
      parts.push(header);
      for (let j=0;j<data.length;j+=maxFragment) {
        const fragment=data.subarray(j,j+maxFragment);
        parts.push(packetHeader(0x1a,fragment.length,true),fragment);
      }
    }
  }
  parts.push(finish);
  return join(parts);
}

// Strictly parse the supported filter dialect. This validates structure, not
// arithmetic-coded pixels or device acceptance. Never used to replay PRNs.
export function inspectMf3010Job(bytes) {
  let pos=0;
  const pages=[];
  function invalid(){ throw Error('Invalid MF3010 job at byte '+pos+'. Review the document again.'); }
  function expect(part){
    if (part.some((v,i)=>v!==bytes[pos+i])) invalid();
    pos+=part.length;
  }
  if (!(bytes instanceof Uint8Array) || bytes.length>MAX_JOB_BYTES) invalid();
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  expect(start);
  while (pos < bytes.length-finish.length) {
    if (pages.length>=MAX_SHEETS) invalid();
    const bands=[];
    for(let i=0;i<bandCount;i++){
      const n = pos+21+(i?0:(pages.length?1:prologue.length)+pageStart.length)+16;
      if(n+5>bytes.length)invalid();
      const size=bytes[n]===0xa4?view.getUint16(n+1):view.getUint32(n+1);
      if(!size || size>2*stride*bandRows+256)invalid();
      expect(bandHeader(pages.length,i,size));
      const chunks=[];
      for(let left=size;left>0;left-=maxFragment){
        const length=Math.min(left,maxFragment);
        expect(packetHeader(0x1a,length,true));
        if(pos+length>bytes.length)invalid();
        chunks.push(bytes.subarray(pos,pos+length));
        pos+=length;
      }
      const band=chunks.length===1?chunks[0]:join(chunks);
      checkBand(band,i);
      bands.push(band);
    }
    pages.push(bands);
  }
  expect(finish);
  if (!pages.length || pos!==bytes.length)invalid();
  return pages;
}
