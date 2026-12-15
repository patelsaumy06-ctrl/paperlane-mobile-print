// SPDX-License-Identifier: GPL-2.0-only
const install=document.getElementById('install-app');
const state=document.getElementById('offline-state');
const guide=document.getElementById('install-guide');
const standalone=matchMedia('(display-mode: standalone)');
let promptEvent,registration,working=false,ready=false;

function status(text,complete=false){
  ready=complete;
  state.textContent=text;
  state.classList.toggle('ready',complete);
  document.getElementById('retry-offline').hidden=complete||working;
}
function installed(){
  install.hidden=true;
  navigator.storage?.persist?.().catch(()=>{});
}
if(standalone.matches)installed();
window.addEventListener('appinstalled',installed);
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();promptEvent=event;
});
install.onclick=async()=>{
  if(promptEvent){
    const choice=promptEvent;
    promptEvent=null;
    try{await choice.prompt();await choice.userChoice;return;}catch{}
  }
  guide.showModal();
};

async function verify(worker){
  const channel=new MessageChannel();
  return new Promise(resolve=>{
    const finish=ok=>{clearTimeout(timer);channel.port1.close();resolve(ok);};
    const timer=setTimeout(()=>finish(false),10000);
    channel.port1.onmessage=event=>finish(event.data);
    worker.postMessage('offline-check',[channel.port2]);
  });
}
async function setup(){
  if(working)return;
  if(!navigator.serviceWorker){status('Offline mode unavailable');return;}
  working=true;
  status('Checking offline files…');
  try{
    registration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
    function showUpdate(){
      if(registration.waiting&&registration.active){
        status('Update ready. Close all Paperlane windows and reopen.',true);
      }
    }
    function watch(){
      const next=registration.installing;
      if(next)next.addEventListener('statechange',showUpdate);
    }
    registration.addEventListener('updatefound',watch);
    watch();
    if(!registration.active){
      status('Saving for offline use…');
      const worker=registration.installing||registration.waiting;
      if(worker)await new Promise((resolve,reject)=>{
        function check(){
          if(worker.state==='redundant')reject(Error('Download failed'));
          if(worker.state==='activated')resolve();
        }
        worker.addEventListener('statechange',check);
        check();
      });
    }
    const active=registration.active;
    if(!active||!await verify(active))throw Error('Incomplete cache');
    status('Ready offline',true);
    showUpdate();
  }catch{
    working=false;
    status(navigator.onLine?'Offline setup incomplete':'Connect to finish setup');
  }finally{working=false;}
}
navigator.serviceWorker?.addEventListener('message',event=>{
  if(!ready&&event.data?.type==='saving')status('Saving offline · '+event.data.percent+'%');
});
document.getElementById('retry-offline').onclick=setup;
window.addEventListener('online',()=>{if(!ready)setup();});
window.addEventListener('pageshow',event=>{if(event.persisted)setup();});
setup();
