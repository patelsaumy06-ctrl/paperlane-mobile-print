// SPDX-License-Identifier: GPL-2.0-only
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const archive = join(here,'jbigkit-2.1.tar.gz');
if (createHash('sha256').update(readFileSync(archive)).digest('hex') !==
    'de7106b6bfaf495d6865c7dd7ac6ca1381bd12e0d81405ea81e7f2167263d932')
  throw Error('Wrong JBIG-KIT archive.');
const tmp = mkdtempSync(join(tmpdir(),'paperlane-jbig-'));
try {
  execFileSync('tar',['-xf',archive,'-C',tmp,'jbigkit-2.1/libjbig']);
  const cwd = join(tmp,'jbigkit-2.1','libjbig');
  execFileSync(process.env.ZIG || 'zig',['cc','-target','wasm32-wasi','-mexec-model=reactor',
    '-O3','-UNDEBUG','-I.','-Wl,--strip-all','-Wl,-z,stack-size=524288','-Wl,--max-memory=8388608',
    '-Wl,--export=input','-Wl,--export=output','-Wl,--export=encode',
    join(here,'mf3010.c'),'jbig.c','jbig_ar.c','-o','mf3010.wasm'],{cwd,stdio:'inherit'});
  const wasm = readFileSync(join(cwd,'mf3010.wasm'));
  console.log(WebAssembly.Module.imports(new WebAssembly.Module(wasm)));
  writeFileSync(join(here,'../docs/mf3010.wasm'),wasm);
} finally {
  rmSync(tmp,{recursive:true,force:true});
}
