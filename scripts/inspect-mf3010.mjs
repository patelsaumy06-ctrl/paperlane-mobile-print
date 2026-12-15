// SPDX-License-Identifier: GPL-2.0-only
// Local inspection only. Never access USB or log document content.
import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {inspectMf3010Job} from '../docs/mf3010.mjs';
import {MAX_JOB_BYTES} from '../docs/document-core.mjs';

if(process.argv.length<3)throw Error('Pass one or more MF3010 reference .prn files.');
for(const path of process.argv.slice(2)){
  if(statSync(path).size>MAX_JOB_BYTES)throw Error('File exceeds the 32 MiB Paperlane limit.');
  const bytes=readFileSync(path);
  const pages=inspectMf3010Job(bytes);
  console.log(JSON.stringify({size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
    pages:pages.map(bands=>({bandLengths:bands.map(b=>b.length),
      jbigSha256:createHash('sha256').update(Buffer.concat(bands)).digest('hex')}))},null,2));
}
