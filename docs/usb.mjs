// USB transport diagnostics only. No document bytes, printer commands or
// control-transfer payloads are sent, and no serial number is read.
export const PRINTER_CLASS = 0x07;
export function printerInterfaces(device) {
  const configurations = device.configuration ? [device.configuration] : [...(device.configurations || [])];
  return configurations.flatMap(config => [...config.interfaces].flatMap(iface => [...iface.alternates]
    .filter(alt => alt.interfaceClass === PRINTER_CLASS)
    .map(alt => ({configuration:config.configurationValue,interface:iface.interfaceNumber,alternate:alt.alternateSetting,
      protocol:alt.interfaceProtocol,subclass:alt.interfaceSubclass,
      input:[...alt.endpoints].find(e => e.direction === 'in' && e.type === 'bulk')?.endpointNumber ?? null,
      output:[...alt.endpoints].find(e => e.direction === 'out' && e.type === 'bulk')?.endpointNumber ?? null}))));
}
export async function usbTimeout(operation,ms=5000){
  let timer;
  try{
    return await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new DOMException('USB operation timed out. Reconnect the printer.','TimeoutError')),ms);
    })]);
  }finally{clearTimeout(timer);}
}
export async function probePrinter(device,timeout=5000) {
  const report = {name:device.productName || 'Unnamed printer',manufacturer:device.manufacturerName || 'Unknown',
    vendorId:device.vendorId,productId:device.productId,access:false,printingSupported:false,interfaces:[],cleanupWarning:null};
  let claimed = null,started=false,finished=false;
  try {
    report.interfaces = printerInterfaces(device);
    const target = report.interfaces.find(i => i.output !== null);
    if (!target) { const error = new Error('No compatible USB printer interface with a bulk output endpoint was exposed.'); error.code = 'NO_PRINTER_INTERFACE'; throw error; }
    if(device.opened)throw new DOMException('USB already in use','InvalidStateError');
    started=true;
    await usbTimeout(async()=>{await device.open();if(finished&&device.opened)await device.close();},timeout);
    if (!device.configuration) await usbTimeout(()=>device.selectConfiguration(target.configuration),timeout);
    await usbTimeout(()=>device.claimInterface(target.interface),timeout); claimed = target.interface;
    const current = [...device.configuration.interfaces].find(i => i.interfaceNumber === target.interface);
    if (current?.alternate?.alternateSetting !== target.alternate) await usbTimeout(()=>device.selectAlternateInterface(target.interface,target.alternate),timeout);
    report.access = true;
    return report;
  } catch (error) { error.report = report; throw error; }
  finally {
    finished=true;
    if (claimed !== null) { try { await usbTimeout(()=>device.releaseInterface(claimed),1500); } catch { report.cleanupWarning = 'Could not release the interface normally. Unplug and reconnect the cable before another check.'; } }
    if (started&&device.opened) { try { await usbTimeout(()=>device.close(),2000); } catch { report.cleanupWarning = 'Could not close USB access normally. Unplug and reconnect the cable.'; } }
  }
}
export function usbErrorMessage(error) {
  if (error.name === 'NotFoundError') return 'No printer was selected. If the list was empty, check power, the USB data cable and OTG support on your phone.';
  if (error.name === 'SecurityError' || error.name === 'NotAllowedError') return 'USB access was blocked or not allowed. Open this HTTPS site directly in Android Chrome and allow the printer connection.';
  if (error.code === 'NO_PRINTER_INTERFACE') return error.message;
  if (error.name === 'TimeoutError') return 'The USB check timed out. Reconnect the printer and try again.';
  if (error.name === 'NetworkError') return 'Chrome could not open the printer interface. Check the cable, close other software using the printer, then reconnect and try again.';
  if (error.name === 'InvalidStateError') return 'The printer changed or disconnected during the check. Reconnect it and try again.';
  return 'The USB check could not finish. Check the cable and printer, then copy the connection details for diagnosis.';
}
