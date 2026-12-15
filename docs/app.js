import {editPhoto} from './editor.mjs';
import {a4} from './media.mjs';
import {engines,chooseDriver,diagnostic} from './compatibility.mjs';
import {selectPrinter, printInterface, chooserFilters} from './printer-models.mjs?v=23';
import {inspectHomePrinter,sendHomeJob} from './ipp-usb.mjs?v=20';
import {prepareHomePage,buildHomeJob} from './home-job.mjs?v=20';
import {prepareInkjetPage,buildInkjetJob} from './inkjet-job.mjs';
import {compressPage} from './color-pdf.mjs';
import {makeColorJob} from './color-job.mjs';
import {probePrinter,usbErrorMessage} from './usb.mjs?v=21';
import {makeTestJob,encodeTestRaster,PAGE} from './spl-test.mjs?v=5';
import {sendTestJob,checkMf3010Status,checkLj1020,loadLj1020Firmware} from './usb-print.mjs?v=23.1';
import {layoutPlan,paintSheet} from './layout.mjs?v=21';
import {assembleJob,packRows,blackPixel,MAX_JOB_BYTES} from './document-core.mjs?v=5';
import {thumbnailGrid} from './thumbnails.mjs?v=19';
import {openBatch} from './batch.mjs?v=21';
if(!document.getElementById('choose-printer')){
 const fresh=new URL(location.href);
 if(fresh.searchParams.get('v')!=='23'){fresh.searchParams.set('v','23');location.replace(fresh.href);}
 else{document.body.prepend(Object.assign(document.createElement('p'),{textContent:'Please close this tab and reopen Paperlane to refresh it.'}));}
}else{
 const $=id=>document.getElementById(id);
 const usbAvailable=window.isSecureContext&&typeof navigator.usb?.requestDevice==='function';
 let selected=null,source=null,objectUrl=null,mode='usb',busy=false,loading=false,previewPage=1;
 let previewVersion=0,controller=null,previewController=null,prepared=null;
 const unselected = {name:'No printer selected',status:'Connect your printer with a USB cable.'};
 let printer = unselected;
 let usbDevice = null;
 const paper=()=>mode==='usb'&&usbDevice?(printer.capabilities?.paper||printer.paper||a4):a4;
 const sides=()=>printer.capabilities?.side||'one-sided';
 const sheetCount=plan=>sides()==='one-sided'?plan.sheets:Math.ceil(plan.layouts.length/2)*plan.copies;
 let usbReport;
 let setupDevice=null,firmwareData=null,preparedPlugin=null;
 function reviewPlugin(){
  if(!setupDevice||!preparedPlugin)return;
  firmwareData=preparedPlugin.data;
  $('hp-license').value=preparedPlugin.license;
  $('hp-dialog').showModal();
 }
 function clearHpSetup(){
  setupDevice=null;firmwareData=null;
  $('hp-file').value='';$('hp-license').value='';
  if($('hp-dialog').open)$('hp-dialog').close();
 }
 $('hp-choose').addEventListener('click',()=>$('hp-file').click());
 $('hp-file').addEventListener('change',async()=>{
  const file=$('hp-file').files[0],device=setupDevice;
  $('hp-file').value='';
  if(!file||busy||loading)return;
  preparedPlugin=null;
  $('hp-state').textContent='';
  busy=true;update();message('Verifying the HP download on this phone…');
  try{
   const {prepareFirmware}=await import('./lj1020-setup.mjs');
   const {data,license}=await prepareFirmware(file);
   if(device!==setupDevice)return;
   preparedPlugin={data,license};
   $('hp-state').textContent='HP plug-in verified for this tab. Select the LaserJet to check its firmware.';
   message('');
   reviewPlugin();
  }catch(error){message(error.message,true);}
  finally{busy=false;update();}
 });
 $('hp-cancel').addEventListener('click',()=>$('hp-dialog').close());
 $('hp-dialog').addEventListener('close',()=>{firmwareData=null;$('hp-license').value='';});
 $('hp-load').addEventListener('click',async()=>{
  const device=setupDevice,data=firmwareData;
  if(!device||!data||busy||loading)return;
  $('hp-dialog').close();firmwareData=null;
  busy=true;controller=new AbortController();update();
  message('Loading HP firmware. Keep the printer on and connected.');
  try{
   const r=await loadLj1020Firmware(device,data,controller.signal);
   clearHpSetup();
   printer={name:'HP LaserJet 1020',status:'Firmware sent. Wait for the printer to settle, then select it again to verify readiness.'};
   usbReport.transfer=r.bytesSent+' firmware bytes sent. No document sent.';
   usbReport.initialization='Firmware status needs rechecking';
   usbReport.firmware='Awaiting FWVER';
   displayReport();message(printer.status);
  }catch(error){
   clearHpSetup();
   const detail=error.printReport?.outputMayHaveStarted?'Firmware transfer interrupted. Wait for the printer to settle, then select it again.':error.message;
   usbReport.error=detail;
   usbReport.stage=error.printReport?.stage;
   if(error.printReport?.outputMayHaveStarted){
    usbReport.transfer=error.printReport.bytesSent+' firmware bytes acknowledged. Transfer incomplete.';
    usbReport.firmware='Recheck firmware before retrying';
   }
   displayReport();
   printer={name:'HP LaserJet 1020',status:detail};message(detail,true);
  }finally{controller=null;busy=false;update();}
 });
 function options(id,items,current){
  const select=$(id+'-choice');
  select.replaceChildren();
  for(const [value,textContent] of items)select.append(Object.assign(document.createElement('option'),{value,textContent}));
  select.value=current||'';
  $(id+'-setting').hidden=items.length<2;
 }
 function showDriver(device){
  const caps=printer.capabilities;
  options('driver',(printer.choices||[]).map(key=>[key,engines[key][0]]),printer.language);
  options('paper',(caps?.papers||[]).map(p=>[p.key,p.label]),caps?.paper?.key);
  options('sides',(caps?.sides||[]).map(s=>[s,s.replaceAll('-',' ')]),caps?.side);
  usbReport={version:'0.23.1',...diagnostic(device,printer),initialization:caps?'IPP capabilities read':printer.language?'Selected, awaiting job':'Unavailable',
    access:printer.identity||caps?'Interface claimed and released':'Permission granted',transfer:'No print data sent'};
  displayReport();
 }
 function displayReport(){
  $('driver-info').hidden=$('export-usb').hidden=false;
  const hex=n=>n?.toString(16).padStart(4,'0')||'????';
  $('driver-info').textContent=[usbReport.manufacturer,usbReport.name,hex(usbReport.vendorId)+':'+hex(usbReport.productId),
    usbReport.compatibility,usbReport.protocol,usbReport.driver,usbReport.identity?.CMD,
    ...((usbReport.interfaces||[]).map(i=>'USB '+i.configuration+'/'+i.interface+'/'+i.alternate+
      ' · 7/'+i.subclass+'/'+i.protocol+' · OUT '+(i.output??'–')+' IN '+(i.input??'–'))),
    usbReport.access,usbReport.initialization,usbReport.transfer,usbReport.firmware,usbReport.response,usbReport.error].filter(Boolean).join(' · ');
 }
 $('export-usb').addEventListener('click',()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(usbReport,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='paperlane-usb.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
 });
 $('driver-choice').addEventListener('change',()=>{
  if(busy||loading||!usbDevice)return;
  printer=chooseDriver(usbDevice,$('driver-choice').value);
  $('output-color').value=printer.color?'color':'gray';
  showDriver(usbDevice);update();layoutChanged();
 });
 $('paper-choice').addEventListener('change',()=>{
  const caps=printer.capabilities;
  caps.paper=caps.papers.find(p=>p.key===$('paper-choice').value)||caps.paper;
  layoutChanged();
 });
 $('sides-choice').addEventListener('change',()=>{
  printer.capabilities.side=$('sides-choice').value;
  layoutChanged();
 });
 navigator.usb?.addEventListener?.('disconnect',event=>{
  if(event.device!==usbDevice&&event.device!==setupDevice)return;
  clearHpSetup();
  controller?.abort();prepared=null;usbDevice=null;
  if(usbReport){usbReport.access='Disconnected';displayReport();}
  printer=unselected;
  for(const key of ['paper','driver','sides'])$(key+'-setting').hidden=true;
  $('test-dialog').close?.();message('Printer disconnected. Reconnect the USB cable and select the printer again.',true);
  update();preview();
 });
 const usesSpl=()=>printer.language==='spl';
 const usesMf=()=>printer.language==='mf3010';
 const useColor=()=>printer.color&&$('output-color').value==='color';
 const outputLabel = () => !usbDevice ? 'Original color' : usesMf() ?
   ($('quality').value==='photo'?'Dithered grayscale':'Black and white')+' · '+$('mf-dpi').value+' dpi rendering' :
   usesSpl()?'Black and white':useColor()?'Color':'Grayscale';
 const history=[];
 let queuedShare=null,receiving=false;
 const thumbs=thumbnailGrid($('thumb-grid'),{
  select(item){if(!busy&&!loading){previewPage=item.first;preview();}},
  move(item,target){
   if(source?.items.includes(item))editSelection(target,source.at(previewPage)===item?previewPage:item.first);
  }
 });
 function showScreen(next,focus=true){
  const screen=['print','activity','help'].includes(next)?next:'print';
  for(const name of ['print','activity','help'])$('screen-'+name).hidden=name!==screen;
  document.body.dataset.screen=screen;
  document.querySelectorAll('.bottom-nav [data-screen]').forEach(b=>{if(b.dataset.screen===screen)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  $('action-bar').hidden=screen!=='print';window.scrollTo({top:0,behavior:'instant'});
  if(focus)$(screen+'-title').focus({preventScroll:true});
 }
 document.querySelectorAll('[data-screen]').forEach(b=>b.addEventListener('click',()=>{showScreen(b.dataset.screen);location.hash=b.dataset.screen;}));
 window.addEventListener('hashchange',route);
 window.addEventListener('pageshow',()=>{if(location.hash.startsWith('#share='))route();});
 function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);$('message').hidden=!text;}
 function settings(){return {paper:paper(),rotation:Number($('rotation').value),quality:$('quality').value};}
 const edges=['top','right','bottom','left'].map(edge=>'margin-'+edge);
 let sheetIndex=0,viewPlan=null,layoutError='';
 function layoutOptions(){
  return {paper:paper(),kind:$('layout').value||'1',fill:$('fill-sheet').checked,margins:edges.map(id=>Number($(id).value)),
   repeat:Number($('passport-repeat').value),size:$('passport-size').value};
 }
 function planJob(){return layoutPlan(source,$('page-range').value,Number($('copies').value),layoutOptions());}
 function resetLayout(){
  $('fill-sheet').checked=false;$('layout').value='1';$('passport-size').value='35x45';$('passport-repeat').value='6';
  for(const id of edges)$(id).value='5';
  sheetIndex=0;
 }
 function refreshPlan(){
  viewPlan=null;layoutError='';
  $('smart-layout').hidden=mode!=='usb';
  if(!source)return;
  const {kind,margins}=layoutOptions();
  $('fill-option').hidden=!(source.count===1&&source.items[0].file.type!=='application/pdf'&&['2','4','6','9'].includes(kind));
  $('passport-settings').hidden=kind!=='passport';
  $('margin-summary').textContent=(new Set(margins).size===1?margins[0]:margins.join(' / '))+' mm';
  $('layout-hint').textContent=kind==='passport'?'Photos only. Center crop with cut lines. Check the required size and framing before printing.':
   kind==='id'?'Place a tightly cropped front first, then the back. Each pair fits two 85.6 × 54 mm frames on one sheet.':
   kind==='1'?'Fit each page inside the margins.':'Fill rows from left to right with a 3 mm gap. Photos and PDF pages fit without cropping.';
  if(mode!=='usb'){$('plan-summary').textContent='System print opens the original file.';return;}
  try{
   const plan=planJob();
   $('plan-summary').textContent=sheetCount(plan)+' '+paper().label+' sheet'+(sheetCount(plan)===1?'':'s')+' · '+plan.label+' · '+sides();
   if(kind!=='1'){
    viewPlan=plan;
    if(!plan.layouts[sheetIndex]?.some(slot=>slot.page===previewPage)){
     sheetIndex=Math.max(0,plan.layouts.findIndex(slots=>slots.some(slot=>slot.page===previewPage)));
    }
   }
  }catch(e){layoutError=e.message;$('plan-summary').textContent=layoutError;}
 }
 function update(){
  refreshPlan();
  if(queuedShare&&!busy&&!loading&&!receiving&&!$('test-dialog').open)queueMicrotask(openQueuedShare);
  const batch=source?.items.length>1;
  const photo=source?.at(previewPage);
  $('edit-photo').hidden=mode!=='usb'||!photo||photo.file.type==='application/pdf';
  $('edit-photo').disabled=busy||loading;
  $('edit-photo').textContent=photo?.edits?'Edit photo · adjusted':'Edit photo';
  $('open-file').textContent=photo?.edits?'Open original photo':'Open full document';
  $('batch-list').hidden=!batch;
  thumbs.update(batch?source.at(previewPage):null,busy||loading);
  $('batch-file').disabled=busy||loading;
  if(batch){
   const current=source.at(previewPage);
   const index=source.items.indexOf(current);
   $('batch-file').value=String(current.first);
   $('batch-up').disabled=busy||loading||index===0;
   $('batch-down').disabled=busy||loading||index===source.items.length-1;
   $('batch-remove').disabled=busy||loading;
   $('batch-status').textContent='File '+(index+1)+' of '+source.items.length+' · '+current.file.name;
  }else $('batch-status').textContent='';
  $('open-file').hidden=!!batch;
  $('remove-file').textContent=batch?'Clear all':'×';
  $('remove-file').setAttribute('aria-label',batch?'Remove all files':'Remove document');
  $('choose-printer').disabled = busy || loading || !usbAvailable;
  for(const id of ['output-color','paper-choice','driver-choice','sides-choice'])$(id).disabled=busy||loading;
  $('printer-name').textContent = printer.name;
  $('printer-capability').textContent = printer.status || (printer.color ? 'Color and grayscale · USB printing' : 'Black and white · USB printing');
  $('usb-support').hidden=usbAvailable;
  $('hp-setup').hidden=!!usbDevice||!usbAvailable;
  $('hp-choose').disabled=busy||loading;
  $('print-test').hidden=!usbDevice;
  $('choose-printer').textContent=usbDevice?'Change printer':'Select USB printer';
  $('color-setting').hidden = !printer.color;
  $('mono-options').hidden = !usbDevice || !(usesSpl()||usesMf()||printer.monoRaster);
  $('mf-resolution').hidden=$('mf-diagnostics').hidden=!usbDevice||!usesMf();
  $('mf-status').disabled=$('mf-dpi').disabled=busy||loading;
  $('drop-zone').hidden=!!selected;$('file-card').hidden=!selected;$('document-settings').hidden=!source;
  $('document-badge').textContent=loading?'OPENING':source?source.count+' PAGE'+(source.count===1?'':'S'):'UP TO 20 FILES';
  $('phone-options').hidden=mode!=='phone';$('usb-options').hidden=mode!=='usb';
  for(const route of ['phone','usb']){$(route+'-mode').classList.toggle('active',mode===route);$(route+'-mode').setAttribute('aria-pressed',mode===route);$(route+'-mode').disabled=busy||loading||(route==='phone'&&batch);}
  for(const id of ['layout','fill-sheet','passport-repeat','passport-size','reset-margins',...edges,'choose-files','choose-photos','choose-camera','remove-file','page-range','copies','rotation','quality'])$(id).disabled=busy||loading;
  const pos=viewPlan?sheetIndex+1:previewPage,total=viewPlan?viewPlan.layouts.length:source?.count;
  $('preview-prev').disabled=busy||loading||pos<=1||!!layoutError;
  $('preview-next').disabled=busy||loading||pos>=(total||1)||!!layoutError;
  $('preview-position').textContent=source?(viewPlan?'Sheet ':'Page ')+pos+' of '+total:'Opening…';
  $('device-print').disabled=!selected||busy||loading;
  let canShare=false;try{canShare=!batch&&!!selected&&!!navigator.canShare?.({files:[selected]});}catch{}
  $('share-file').hidden=!canShare;$('share-file').disabled=busy||loading;
  $('connect-usb').disabled=busy||loading||!usbAvailable;$('print-test').disabled=busy||loading||!usbAvailable||!usbDevice;
  $('main-action').disabled=busy||loading||!!(setupDevice&&source&&mode==='usb')||!!(source&&mode==='usb'&&(!usbAvailable||(usbDevice&&layoutError)));
  $('main-action-label').textContent=busy?'Working…':loading?'Opening document…':!source?'Choose files':mode==='usb'&&!usbAvailable?'Open in Android Chrome':mode==='phone'?'Open document to print':setupDevice?'Load HP firmware':!usbDevice?'Select USB printer':layoutError?'Check print settings':'Review & print';
  $('action-hint').textContent=busy?'Keep this page open':!source?'Choose files to get started':mode==='phone'?selected.name:setupDevice?'Choose the HP file under Printer':!usbDevice?'Select a printer to continue':paper().label+' · '+outputLabel()+' · '+printer.name;
  $('action-type').textContent=mode==='usb'?'USB printing':'System printing';
  $('privacy-copy').textContent=mode==='usb'?'Files are processed locally on your device.':'Your file stays here until you open or share it.';
 }
 function renderHistory(){
  $('activity-empty').hidden=!!history.length;$('usb-history').hidden=!history.length;
  $('usb-history-list').replaceChildren(...history.map(item=>{const row=document.createElement('div');row.className='job-row';
   const box=document.createElement('div'),h=document.createElement('strong'),p=document.createElement('p');h.textContent=item.title;p.textContent=item.time+' · '+item.detail;box.append(h,p);row.append(box);return row;}));
 }
 function result(title,detail,report){
  $('usb-result').hidden=false;$('usb-result-title').textContent=title;$('usb-result-detail').textContent=detail;
  $('usb-diagnostics').value=report;history.unshift({title,detail,time:new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})});history.splice(10);renderHistory();
  $('usb-result').scrollIntoView({block:'center',behavior:'instant'});
 }
 async function clearFile(){
  previewVersion++;previewController?.abort();prepared=null;
  thumbs.render([]);
  const old=source;source=null;selected=null;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;
  $('batch-file').replaceChildren();$('open-file').removeAttribute?.('href');
  $('preview').replaceChildren();update();await old?.close();
 }
 function renderSelection(){
   const batch=source.items.length>1;
   selected=source.items[0].file;
   thumbs.render(batch?source.items:[]);
   if(batch){
    mode='usb';
    $('batch-file').replaceChildren(...source.items.map(({file,first,last},index)=>{
     const option=document.createElement('option');
     option.value=String(first);
     option.textContent=(index+1)+'. '+(first===last?'Page '+first:'Pages '+first+'-'+last)+' · '+file.name;
     return option;
    }));
   }else{
    $('batch-file').replaceChildren();
    objectUrl=URL.createObjectURL(selected);$('open-file').href=objectUrl;
   }
   $('file-name').textContent=batch?source.items.length+' files':selected.name;
   $('file-kind').textContent=batch?'USB':selected.type==='application/pdf'?'PDF':selected.type==='image/png'?'PNG':'JPG';
   $('file-size').textContent=Math.ceil(source.size/1024)+' KB · '+(batch?'Print together via USB':'stored on this phone');
 }
 function editSelection(action,page=previewPage){
  if(busy||loading||!source||source.items.length<2||$('test-dialog').open)return;
  let edited;
  try{edited=source.edit(page,action,$('page-range').value);}
  catch(error){message(error.message,true);return;}
  prepared=null;
  previewPage=edited.page;
  $('page-range').value=edited.range;
  renderSelection();
  message(edited.range==='none'?'You removed all selected pages. Enter a new page range or choose all.':'',edited.range==='none');
  preview();
 }
 for(const action of ['up','down','remove']){
  $('batch-'+action).addEventListener('click',()=>editSelection(action));
 }
 async function chooseFiles(files){
  if(!files.length||busy||loading)return;
  loading=true;message('Opening on your phone…');update();
  try{
   await clearFile();
   source=await openBatch(files,undefined,async(item,doc,n)=>{
    message('Preparing thumbnail '+n+' of '+files.length+'…');
    await thumbs.capture(item,doc);
   });
   renderSelection();
   const batch=source.items.length>1;
   resetLayout();previewPage=1;$('page-range').value=!batch&&source.count>20?'1-20':'all';
   $('copies').value='1';$('rotation').value='0';
   $('quality').value=source.items.every(item=>item.file.type==='application/pdf')?'text':'photo';
   message(batch&&source.count>20?'This batch has '+source.count+' pages. Select up to 20 source pages per job.':'');
  }catch(e){await clearFile();message(e.message||'Could not open these files.',true);}
  finally{loading=false;update();}
  if(source)await preview();
 }
 $('batch-file').addEventListener('change',()=>{previewPage=Number($('batch-file').value);preview();});
 for(const [button,input] of [['choose-files','file'],['choose-photos','photo-file'],['choose-camera','camera-file']]){
  $(button).addEventListener('click',()=>$(input).click());
  $(input).addEventListener('change',e=>{const files=Array.from(e.target.files);e.target.value='';chooseFiles(files).catch(e=>message(e.message,true));});
 }
 $('drop-zone').addEventListener('dragover',e=>e.preventDefault());
 $('drop-zone').addEventListener('drop',e=>{e.preventDefault();chooseFiles(Array.from(e.dataTransfer.files)).catch(e=>message(e.message,true));});
 $('remove-file').addEventListener('click',()=>{if(!busy&&!loading)clearFile().then(()=>message(''));});
 async function preview(){
  if(!source)return;const version=++previewVersion;previewController?.abort();const local=new AbortController();previewController=local;
  const canvas=document.createElement('canvas');canvas.width=Math.round(864*paper().width/paper().height);canvas.height=864;canvas.setAttribute('aria-label',paper().label+' '+outputLabel()+' print layout, page '+previewPage);
  $('preview').replaceChildren();$('preview-note').textContent='Preparing preview…';update();
  try{
   const opts=settings();
   if(layoutError)throw Error(layoutError);
   const plan=viewPlan,slots=plan?.layouts[sheetIndex];
   if(mode==='phone')await source.paint(previewPage,canvas,{...opts,signal:local.signal,margin:15,original:true});
   else{
    const sheet=slots||layoutPlan(source,String(previewPage),1,layoutOptions()).layouts[0];
    await paintSheet(source,sheet,canvas,{...opts,kind:plan?.kind||'1',signal:local.signal});
   }
   if (usbDevice && (!printer.color || $('output-color').value === 'gray')) {
   const context=canvas.getContext('2d'),data=context.getImageData(0,0,canvas.width,864);
   for(let y=0;y<864;y++)for(let x=0;x<canvas.width;x++){const i=(y*canvas.width+x)*4,v=!(usesSpl()||usesMf()||printer.monoRaster) ? Math.round(.2126*data.data[i]+.7152*data.data[i+1]+.0722*data.data[i+2]) : blackPixel(data.data[i],data.data[i+1],data.data[i+2],data.data[i+3],x,y,opts.quality)?0:255;data.data[i]=data.data[i+1]=data.data[i+2]=v;data.data[i+3]=255;}
   context.putImageData(data,0,0);
   }
   if(version===previewVersion){
    $('preview').replaceChildren(canvas);
    $('preview-note').textContent=plan?plan.label+' · Source pages '+[...new Set(slots.map(slot=>slot.page))].join(', '):paper().label+' layout preview · printed detail may differ at full resolution';
   }
  }catch(e){if(!local.signal.aborted&&version===previewVersion)$('preview-note').textContent='Preview unavailable: '+e.message;}
 }
 $('edit-photo').addEventListener('click',async()=>{
  if(!source||busy||loading||mode!=='usb')return;
  const item=source.at(previewPage);
  if(item.file.type==='application/pdf')return;
  loading=true;previewController?.abort();update();
  try{
   const slot=viewPlan?.layouts[0][0]||{w:210-Number($('margin-left').value)-Number($('margin-right').value),
    h:297-Number($('margin-top').value)-Number($('margin-bottom').value)};
   const image=await source.sample(item);
   const edits=await editPhoto(item,image,slot.w>0&&slot.h>0?slot:{w:200,h:287},settings().rotation,viewPlan?.kind==='passport');
   if(edits){
    prepared=null;
    const unchanged=edits.rotation===0&&edits.scale===100&&edits.brightness===100&&edits.crop.join(',')==='0,0,1,1';
    item.edits=unchanged?undefined:edits;
    if(source.items.length>1){
     await thumbs.capture(item,{paint:(_,canvas,opts)=>source.paint(item.first,canvas,opts)});
     thumbs.render(source.items);
    }
    message('');
   }
  }catch(error){message(error.message||'Unable to edit this photo.',true);}
  finally{loading=false;preview();}
 });
 $('choose-printer').addEventListener('click', async () => {
  busy = true; update(); message('');
  let device,model;
  try {
   device = await navigator.usb.requestDevice({filters:chooserFilters});
   clearHpSetup();usbDevice = null; prepared = null; $('usb-result').hidden=true;
   model = await selectPrinter(device);
   $('hp-setup').open=false;
   if(model.language==='ipp'){
    printer={name:model.name,status:'Checking color and paper formats over USB…'};
    update();
    model.capabilities=await inspectHomePrinter(device);
    model.color=model.capabilities.color;
    const format={'application/pdf':'PDF','image/pwg-raster':'PWG Raster','image/jpeg':'JPEG','image/urf':'Apple Raster'}[model.capabilities.format];
    model.status=(model.color?'Color and grayscale':'Grayscale')+' · IPP over USB · '+format;
   }else printInterface(device, model.language);
   printer = model; prepared = null;
   if(model.language==='lj1020'){
    message('Checking LaserJet 1020 firmware…');
    const report=await checkLj1020(device);
    if(report.cleanupWarning)throw Error(report.cleanupWarning);
    model.firmware=report.firmwareVersion?'HP firmware '+report.firmwareVersion:'HP firmware required';
    if(!report.firmwareVersion){
     setupDevice=device;
     model.status='Power-on firmware required. Choose the HP file below or select the printer again after setup.';
    }else model.status+=' · '+model.firmware;
    showDriver(device);
    Object.assign(usbReport,{identity:report.identity,access:'Interface claimed and released',
      initialization:model.firmware,attempts:report.attempts||1,identityLength:report.identityLength,response:report.firmwareVersion?'FWVER '+report.firmwareVersion:'No FWVER'});
    displayReport();
    if(setupDevice){
     update();$('hp-setup').open=true;message('');reviewPlugin();return;
    }
   }else showDriver(device);
   usbDevice = device;
   if(/^(bjc-|escp2)/.test(model.language)){
    message('Loading the Gutenprint driver for offline use…');
    const response=await fetch(new URL('./inkjet.wasm',import.meta.url),{cache:'no-cache'}).catch(()=>{throw Error('Select this printer while online once to save the Gutenprint driver.');});
    if(!response.ok)throw Error('Open Paperlane online once with this printer selected to save its driver.');
    await response.arrayBuffer();
    if(usbDevice!==device)throw Error('Printer disconnected while loading the driver.');
    usbReport.initialization='Gutenprint module loaded';displayReport();
   }
   $('output-color').value = model.color?'color':'gray';
   message('Selected '+model.name+'.');
  } catch (error) {
   if(device){
    clearHpSetup();usbDevice=null;
    const hp=model?.language==='lj1020';
    printer=hp?{...model,firmware:'Firmware status unknown',status:error.message}:
     {name:device.productName || 'USB printer',status:error.message};
    showDriver(device);
    if(hp){
     $('hp-setup').open=true;
     const report=error.printReport;
     usbReport.initialization='Setup incomplete';
     usbReport.stage=report?.stage||'checking USB configuration';
     usbReport.attempts=report?.attempts||1;
     usbReport.identityLength=report?.identityLength;
     usbReport.cleanupWarning=report?.cleanupWarning;
    }
    usbReport.error=error.message;displayReport();
    message('Printing unavailable. '+error.message,true);
   }else if(error.name!=='NotFoundError')message(usbErrorMessage(error),true);
  } finally { busy = false; update(); preview(); }
 });
 $('output-color').addEventListener('change', () => { prepared=null; update(); preview(); });
 function navigate(step){
  if(viewPlan){sheetIndex+=step;previewPage=viewPlan.layouts[sheetIndex][0].page;}
  else previewPage+=step;
  preview();
 }
 $('preview-prev').addEventListener('click',()=>navigate(-1));
 $('preview-next').addEventListener('click',()=>navigate(1));
 function layoutChanged(){
  prepared=null;sheetIndex=0;
  if(source&&$('layout').value!=='1'){
   try{
    const plan=planJob();
    if(!plan.pages.includes(previewPage))previewPage=plan.pages[0];
   }catch{}
  }
  preview();
 }
 for(const id of ['page-range','passport-repeat',...edges])$(id).addEventListener('input',layoutChanged);
 for(const id of ['layout','passport-size','fill-sheet'])$(id).addEventListener('change',layoutChanged);
 $('copies').addEventListener('change',()=>{prepared=null;preview();});
 $('reset-margins').addEventListener('click',()=>{for(const id of edges)$(id).value='5';layoutChanged();});
 for(const id of ['rotation','quality','mf-dpi'])$(id).addEventListener('change',()=>{prepared=null;preview();});
 for(const route of ['phone','usb'])$(route+'-mode').addEventListener('click',()=>{mode=route;message('');update();preview();});
 $('device-print').addEventListener('click',()=>{if(objectUrl)window.open(objectUrl,'_blank','noopener');});
 $('share-file').addEventListener('click',async()=>{try{await navigator.share({files:[selected],title:selected.name});}catch(e){if(e.name!=='AbortError')message('Sharing is unavailable. Use Open full document.',true);}});
 function prepareStandardPage(canvas,sheets,signal){
  const color=useColor();
  if(printer.inkjet)return prepareInkjetPage(canvas,printer.language,color,signal,$('quality').value,paper());
  return printer.language==='ipp' ? prepareHomePage(canvas,printer.capabilities,color,sheets,signal) : compressPage(canvas,color,signal);
 }
 async function buildStandardJob(parts,copies){
  if(printer.language==='lj1020')return (await import('./lj1020.mjs')).buildLjJob(parts,copies);
  if(printer.inkjet)return buildInkjetJob(parts,copies,printer.language);
  return printer.language==='ipp' ? buildHomeJob(parts,copies,printer.capabilities,useColor()) : makeColorJob(printer.language,parts,copies);
 }
 async function prepareMf(plan,test=false){
  message('Loading the MF3010 driver…');
  const {renderMf3010}=await import('./mf3010-render.mjs').catch(()=>{
   throw Error('MF3010 driver unavailable. Reopen Paperlane online and wait for Ready offline.');
  });
  return renderMf3010(test?null:source,plan,{...settings(),dpi:Number($('mf-dpi').value),signal:controller.signal,
   progress:(page,fraction)=>message('Preparing MF3010 sheet '+(page+1)+' of '+plan.layouts.length+' · '+Math.floor(fraction*100)+'%')});
 }
 async function renderSheets(plan,opts){
  if(usesMf())return prepareMf(plan);
  const canvas=document.createElement('canvas');canvas.width=!usesSpl() ? Math.round(1754*paper().width/paper().height) : PAGE.width/2;canvas.height=!usesSpl() ? 1754 : PAGE.height/2;
  const parts=[];let total=0;
  try{
   for(let index=0;index<plan.layouts.length;index++){
    if(controller.signal.aborted)throw new DOMException('Preparation stopped','AbortError');
    message('Preparing '+paper().label+' sheet '+(index+1)+' of '+plan.layouts.length+' on your phone…');
    await paintSheet(source,plan.layouts[index],canvas,{...opts,kind:plan.kind,signal:controller.signal,samsung:usesSpl()});
    if (!usesSpl()) {
     const page = await prepareStandardPage(canvas,plan.sheets,controller.signal);
     controller.signal.throwIfAborted();
     total += page.bytes.length;
     if (total > MAX_JOB_BYTES) throw Error('Job exceeds 32 MB. Choose fewer pages.');
     parts.push(page);
     continue;
    }
    const raster=new Uint8Array(PAGE.stride*PAGE.height),context=canvas.getContext('2d',{willReadFrequently:true});
    for(let row=0;row<canvas.height;row+=64){
     if(controller.signal.aborted)throw new DOMException('Preparation stopped','AbortError');
     const rows=Math.min(64,canvas.height-row);packRows(context.getImageData(0,row,canvas.width,rows).data,canvas.width,row,rows,raster,PAGE.stride,opts.quality);
     if(row%256===0)await new Promise(resolve=>setTimeout(resolve,0));
    }
    const bytes=encodeTestRaster(raster);total+=bytes.length;
    if(total*plan.copies>MAX_JOB_BYTES)throw Error('This print job is too large. Choose fewer pages or use Text mode.');
    parts.push(bytes);
   }
   return !usesSpl() ? buildStandardJob(parts,plan.copies) : assembleJob(parts,plan.copies);
  }finally{canvas.width=canvas.height=1;}
 }
 async function prepareDocument(){
  if(busy||loading||!source||!usbDevice)return;
  let plan;try{plan=planJob();}catch(e){return message(e.message,true);}
  busy=true;controller=new AbortController();$('stop-test').hidden=false;prepared=null;previewController?.abort();update();
  try{
   const opts=settings(),bytes=await renderSheets(plan,opts);
   prepared={bytes,plan,name:$('file-name').textContent,type:'document'};
   $('test-title').textContent='Print '+sheetCount(plan)+' '+paper().label+' sheet'+(sheetCount(plan)===1?'':'s')+'?';
   $('review-summary').textContent=prepared.name+' · pages '+plan.pages.join(', ')+' · '+plan.copies+' cop'+(plan.copies===1?'y':'ies');
   $('review-description').textContent=outputLabel()+' · '+plan.label+' · margins '+plan.margins.join('/')+' mm · '+sides()+' · '+(opts.rotation?'rotated '+opts.rotation+'°':'no extra rotation')+'. Printer: '+printer.name+'.'+(printer.inkjet||usesMf()?' Experimental driver. Try a single test page first.':'');
   $('confirm-test').textContent='Print '+sheetCount(plan)+' sheet'+(sheetCount(plan)===1?'':'s');message('');$('test-dialog').showModal();
  }catch(e){prepared=null;message(e.name==='AbortError'?'Preparation stopped. Nothing was sent.':e.message,true);}
  finally{controller=null;busy=false;$('stop-test').hidden=true;update();}
 }
 $('main-action').addEventListener('click',()=>{if(!source)return $('file').click();if(mode==='phone')return $('device-print').click();if(!usbDevice)return $('choose-printer').click();prepareDocument();});
 $('print-test').addEventListener('click', async () => {
  if (busy || loading || !usbDevice) return;
  busy = true; update();
  if(printer.inkjet||usesMf()){
   controller=new AbortController();
   $('stop-test').hidden=false;
   message('Preparing the test page on this phone…');
  }
  try {
   let bytes;
   if(usesMf())bytes=await prepareMf({layouts:[[]],copies:1},true);
   else if (!usesSpl()) {
    const canvas = document.createElement('canvas');
    canvas.width = 620; canvas.height = Math.round(620*paper().height/paper().width);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white'; ctx.fillRect(0,0,620,canvas.height);
    ctx.fillStyle = 'black'; ctx.font = '24px sans-serif';
    ctx.fillText('Paperlane USB print test',32,75);
    ctx.font = '18px sans-serif'; ctx.fillText(printer.name,32,112);
    const swatches=useColor()?['Red','Green','Blue','Black']:['#ccc','#888','#444','#000'];
    swatches.forEach((label,index) => {
     const x=32+index*140;
     ctx.fillStyle=label; ctx.fillRect(x,145,105,75);
     ctx.fillStyle='black'; ctx.fillText(useColor()?label:['Light','Mid','Dark','Black'][index],x,250);
    });
    const page = await prepareStandardPage(canvas,1,controller?.signal);
    bytes = await buildStandardJob([page],1);
   } else { bytes = makeTestJob(); }
   prepared={bytes,plan:{pages:[1],copies:1,sheets:1},type:'test'};
   $('test-title').textContent='Print one test page?';
   $('review-summary').textContent=printer.name+' · one '+paper().label+' sheet · '+outputLabel();
   $('review-description').textContent=usesMf()?'Experimental MF3010 driver. Load plain A4. Check the text, square and six lines.':printer.inkjet?'Experimental driver. Load the selected media and check the four labeled swatches on the page.':'Print the built-in test pattern to check the paper output.';
   $('confirm-test').textContent='Print one test page'; message(''); $('test-dialog').showModal();
  } catch(error) { message(error.name==='AbortError'?'Preparation stopped. Nothing was sent.':error.message,true); }
  finally { controller=null; $('stop-test').hidden=true; busy=false; update(); }
 });
 $('cancel-test').addEventListener('click',()=>{prepared=null;$('test-dialog').close();});
 $('test-dialog').addEventListener('cancel',()=>{prepared=null;});
 $('stop-test').addEventListener('click',()=>controller?.abort());
 $('confirm-test').addEventListener('click',async()=>{
  if(busy||!prepared)return;const job=prepared;prepared=null;$('test-dialog').close();busy=true;update();message('Connecting to '+printer.name+'…');
  let report,error,title,detail;controller=new AbortController();
  try{
   const send=printer.language==='ipp'?sendHomeJob:sendTestJob;
   $('stop-test').hidden=false;
   report=await send(usbDevice,job.bytes,{language:printer.language,signal:controller.signal,onProgress:p=>message('Sending '+Math.round(p.bytesSent/p.totalBytes*100)+'% · keep Chrome open and the cable connected.')});
   title=printer.language==='ipp'?'Printer accepted the job — check the paper':'Sent to printer — check the paper';
   detail=(job.type==='test'?1:sheetCount(job.plan))+' sheet'+((job.type==='test'||sheetCount(job.plan)===1)?'':'s')+' requested. All bytes were acknowledged over USB. Paperlane cannot confirm physical completion.';
   if(usesMf())detail+=' Printer job acceptance is unknown.'+(report.portBits===undefined?' Port status unavailable.':'');
  }catch(e){error=e;report=e.printReport;title=report?.outputMayHaveStarted?'Print result unknown':'Nothing sent';
   detail=e.name==='NotFoundError'?'No printer was selected.':e.name==='AbortError'?'Sending stopped.':e.name==='TimeoutError'?'USB timed out. Check power and reconnect the cable.':
    ['SecurityError','NotAllowedError'].includes(e.name)?usbErrorMessage(e):e.message;
   if(report?.acceptedSheets)detail+=' Sheets already accepted: '+report.acceptedSheets+'.';
   if(report?.outputMayHaveStarted)detail+=' No automatic retry was made. Check the printed pages and cancel the printer job before retrying.';
  }finally{
   busy=false;controller=null;$('stop-test').hidden=true;update();message('');
   if(usbReport){
    Object.assign(usbReport,{initialization:'Encoded',transfer:(report?.bytesSent||0)+' bytes sent',
      response:report?.port||(report?.acceptedSheets?'IPP job accepted':'No job acknowledgement available'),
      error:error?.message,physicalCompletion:'Unknown'});
    displayReport();
   }
   result(title,detail+(report?.cleanupWarning?' '+report.cleanupWarning:''),[
    'Paperlane document printing v0.23','Target: '+printer.name+' / '+outputLabel(),'Job type: '+job.type,
    ...(usesMf()?['Port before transfer: '+(report?.port||'unavailable'),'Interface: '+JSON.stringify(report?.interface||null),'Printer job acceptance: unknown']:[]),
    'Format: '+(printer.capabilities?.format || printer.language),
    'Requested sheets: '+(job.type==='test'?1:sheetCount(job.plan)),'Acknowledged bytes: '+(report?.bytesSent||0)+' / '+job.bytes.length,
    'Transfer complete: '+!!report?.transferComplete,'Physical completion: not observable',
    'Error: '+(error?error.name+' - '+error.message:'none'),'Cleanup: '+(report?.cleanupWarning||'Connection closed or no connection opened'),
    'Time: '+new Date().toISOString(),'Report contains no document contents, filename or serial number.'
   ].join('\n'));
  }
 });
 $('mf-status').addEventListener('click',async()=>{
  if(busy||loading||!usesMf()||!usbDevice)return;
  busy=true;controller=new AbortController();$('stop-test').hidden=false;update();
  try{
   const report=await checkMf3010Status(usbDevice,controller.signal);
   if(usbReport){usbReport.response=report.port;displayReport();}
   result('MF3010 USB port check',report.port.replace(/\.$/,'')+'. No print job sent.',JSON.stringify(report,null,2));
  }catch(error){
   result('MF3010 status unavailable',error.name==='AbortError'?'Check stopped.':error.message,
    JSON.stringify({error:error.name,report:error.printReport},null,2));
  }finally{busy=false;controller=null;$('stop-test').hidden=true;update();}
 });
 $('connect-usb').addEventListener('click',async()=>{
  if(busy||loading)return;busy=true;update();let report,error;
  try{report=await probePrinter(await navigator.usb.requestDevice({filters:[{classCode:7}]}));}
  catch(e){error=e;report=e.report;}
  finally{busy=false;update();
   if(report){
    usbReport={version:'0.23.1',manufacturer:report.manufacturer,name:report.name,vendorId:report.vendorId,
      productId:report.productId,interfaces:report.interfaces,access:report.access?'Claimed':'Unavailable',error:error?.name};
    displayReport();
   }
   result(error?'USB access not verified':'USB access verified',error?usbErrorMessage(error):(report.name+' opened successfully. Use Select USB printer to check model support.'),JSON.stringify({version:'0.23.1',name:report?.name,vendorId:report?.vendorId,productId:report?.productId,interfaces:report?.interfaces,access:!!report?.access,error:error?.name,cleanup:report?.cleanupWarning},null,2));}
 });
 $('copy-diagnostics').addEventListener('click',async()=>{try{await navigator.clipboard.writeText($('usb-diagnostics').value);message('Connection details copied.');}catch{$('usb-diagnostics').focus();$('usb-diagnostics').select();message('Select and copy the details above.');}});
 $('usb-support').textContent=usbAvailable?'':'USB is unavailable in this browser. Open this HTTPS site directly in Android Chrome.';
 function route(event){
  const hash=location.hash.slice(1);
  if(!hash.startsWith('share='))return showScreen(hash,!!event);
  showScreen('print',false);
  queuedShare=hash.slice(6);
  window.history.replaceState(null,'',location.pathname+'#print');
  openQueuedShare();
 }
 function openQueuedShare(){
  if(!queuedShare||busy||loading||receiving||$('test-dialog').open)return;
  const id=queuedShare;
  queuedShare=null;
  receiving=true;
  showScreen('print',false);
  receiveDocument(id);
 }
 $('test-dialog').addEventListener('close',openQueuedShare);
 route();update();renderHistory();
 async function receiveDocument(id){
  const errors={
   count:'Share up to 20 files at once.',
   missing:'No attachment arrived. Download the file first, then use Choose files.',
   size:'Share nonempty files up to 20 MB each and 50 MB total.',
   read:'Could not read the file. Save it on your phone and select it here.',
   expired:'This share expired. Share the file again or select it here.'
  };
  loading=true;update();
  const channel=new MessageChannel();
  let timer;
  try{
   const result=await new Promise((resolve,reject)=>{
    timer=setTimeout(()=>reject(Error(errors.expired)),10000);
    channel.port1.onmessage=event=>resolve(event.data);
    channel.port1.onmessageerror=()=>reject(Error(errors.read));
    const sw=navigator.serviceWorker;
    const request=worker=>worker.postMessage({type:'receive-document',id},[channel.port2]);
    if(sw?.controller)request(sw.controller);
    else if(sw)sw.ready.then(reg=>request(reg.active)).catch(reject);
    else reject(Error(errors.expired));
   });
   if(!result.files&&!result.file)throw Error(errors[result.error]||errors.read);

   loading=false;
   await chooseFiles(result.files||[result.file]);
  }catch(e){message(Object.values(errors).includes(e.message)?e.message:errors.read,true);}
  finally{
   clearTimeout(timer);channel.port1.close();receiving=false;loading=false;update();
   if(!$('message').hidden)$('message').scrollIntoView({block:'center'});
  }
 }
}
