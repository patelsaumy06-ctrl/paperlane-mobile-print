// SPDX-License-Identifier: GPL-2.0-only
// Minimal WASI environment. No file, USB or network handles are exposed.
export function renderGutenprint(module,driver,rgba,width,height){
  const memory=new WebAssembly.Memory({initial:192,maximum:1536});
  const view=()=>new DataView(memory.buffer);
  const unavailable=()=>8;
  let diagnostics='';
  const wasi={
    environ_sizes_get(a,b){view().setUint32(a,0,true);view().setUint32(b,0,true);return 0;},
    environ_get:()=>0,
    fd_close:unavailable,fd_read:unavailable,fd_seek:unavailable,path_open:unavailable,
    fd_fdstat_get:unavailable,fd_fdstat_set_flags:unavailable,
    fd_prestat_get:unavailable,fd_prestat_dir_name:unavailable,
    fd_write(fd,iov,count,written){
      if(fd!==1 && fd!==2)return 8;
      let total=0;
      for(let i=0;i<count;i++,iov+=8){
        const n=view().getUint32(iov+4,true);
        if(diagnostics.length<800)diagnostics+=new TextDecoder().decode(
          new Uint8Array(memory.buffer,view().getUint32(iov,true),Math.min(n,800)));
        total+=n;
      }
      view().setUint32(written,total,true);return 0;
    },
    random_get(ptr,n){
      for(let i=0;i<n;i+=65536)crypto.getRandomValues(new Uint8Array(memory.buffer,ptr+i,Math.min(n-i,65536)));
      return 0;
    },
    proc_exit(){throw Error('Inkjet conversion stopped. '+diagnostics);}
  };
  const api=new WebAssembly.Instance(module,{env:{memory},wasi_snapshot_preview1:wasi}).exports;
  api._initialize();
  if(!Number.isInteger(width)||width<1||width>1240||!Number.isInteger(height)||height<1||height>1754||
     rgba.length!==width*height*4)throw Error('Invalid inkjet page.');
  const name=new TextEncoder().encode(driver+'\0');
  const id=api.malloc(name.length),pixels=api.malloc(rgba.length);
  if(!id||!pixels)throw Error('Insufficient memory for this page.');
  new Uint8Array(memory.buffer,id,name.length).set(name);
  new Uint8Array(memory.buffer,pixels,rgba.length).set(rgba);
  const size=api.render(id,pixels,width,height);
  if(size===-5)throw Error('Inkjet page exceeded the output or memory limit.');
  if(size<=0)throw Error('Inkjet conversion failed ('+size+'). '+diagnostics.trim());
  return new Uint8Array(memory.buffer,api.output(),size).slice();
}
