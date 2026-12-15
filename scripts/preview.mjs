import http from 'node:http';
import {readFile} from 'node:fs/promises';
const port=Number(process.env.PAPERLANE_PREVIEW_PORT||4322);
const exact=['lj1020.mjs','lj1020-setup.mjs','lj1020.wasm','compatibility.mjs','driver-limits.mjs','driver-data.mjs','raster-engines.mjs','media.mjs','batch.mjs','editor.mjs','layout.mjs','photo.mjs','thumbnails.mjs','mf3010.mjs','mf3010-raster.mjs','mf3010-worker.mjs','mf3010-render.mjs','mf3010.wasm','install.js','sw.js','offline-assets.js','manifest.webmanifest','app-192.png','app-512.png','maskable.png','index.html','app.js','usb.mjs','usb-print.mjs','spl-test.mjs','printer-models.mjs','color-pdf.mjs','color-job.mjs','home-job.mjs','inkjet-models.mjs','inkjet-job.mjs','inkjet-worker.mjs','deskjet.mjs','escpr.mjs','gutenprint.mjs','inkjet.wasm','ipp-codec.mjs','ipp-usb.mjs','pwg-raster.mjs','document-core.mjs','document-render.mjs','style.css','icon.svg','printer.svg','COPYING.txt','THIRD-PARTY.txt','paperlane-starter.zip'];
const types={webmanifest:'application/manifest+json',png:'image/png',html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',svg:'image/svg+xml',zip:'application/zip',txt:'text/plain',wasm:'application/wasm',bcmap:'application/octet-stream',pfb:'application/octet-stream',ttf:'font/ttf'};
http.createServer(async(req,res)=>{
 let name;try{name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html';}catch{res.writeHead(400);res.end();return;}
 if((!exact.includes(name)&&!/^vendor\/pdfjs\/[a-zA-Z0-9_./-]+$/.test(name))||name.split('/').some(p=>p==='..'||p==='.')){res.writeHead(404);res.end();return;}
 try{const bytes=await readFile(new URL('../docs/'+name,import.meta.url));res.writeHead(200,{'Content-Type':types[name.split('.').at(-1)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);}
 catch{res.writeHead(404);res.end();}
}).listen(port,'127.0.0.1',()=>console.log('Paperlane mobile preview: http://127.0.0.1:'+port));
