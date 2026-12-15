// SPDX-License-Identifier: GPL-2.0-only
export const a4={label:'A4',width:210,height:297,key:'iso_a4_210x297mm'};
const names=new Map([['iso_a3_297x420mm','A3'],['iso_a5_148x210mm','A5'],
  ['na_letter_8.5x11in','Letter'],['na_legal_8.5x14in','Legal']]);

// Only concrete PWG sizes. A custom_min/max pair is not a supported sheet.
export function advertisedPaper(key){
  if(key===a4.key)return a4;
  if(typeof key!=='string'||key.length>63||/^custom_(min|max)_/.test(key))return null;
  const m=/^[a-z0-9._-]+_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(mm|in)$/.exec(key);
  if(!m)return null;
  const unit=m[3]==='mm'?1:25.4;
  const width=Number((m[1]*unit).toFixed(3)),height=Number((m[2]*unit).toFixed(3));
  if(width<40||height<40||width>320||height>450||height<width||height>width*4)return null;
  return {key,width,height,label:names.get(key)||width+' × '+height+' mm'};
}
