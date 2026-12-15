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
export async function probePrinter(device) {
  const report = {name:device.productName || 'Unnamed printer',manufacturer:device.manufacturerName || 'Unknown',
    vendorId:device.vendorId,productId:device.productId,access:false,printingSupported:false,interfaces:[],cleanupWarning:null};
  let claimed = null;
  try {
    report.interfaces = printerInterfaces(device);
    const target = report.interfaces.find(i => i.output !== null);
    if (!target) { const error = new Error('No compatible USB printer interface with a bulk output endpoint was exposed.'); error.code = 'NO_PRINTER_INTERFACE'; throw error; }
    await device.open();
    if (!device.configuration) await device.selectConfiguration(target.configuration);
    await device.claimInterface(target.interface); claimed = target.interface;
    const current = [...device.configuration.interfaces].find(i => i.interfaceNumber === target.interface);
    if (current?.alternate?.alternateSetting !== target.alternate) await device.selectAlternateInterface(target.interface,target.alternate);
    report.access = true;
    return report;
  } catch (error) { error.report = report; throw error; }
  finally {
    if (claimed !== null) { try { await device.releaseInterface(claimed); } catch { report.cleanupWarning = 'Could not release the interface normally. Unplug and reconnect the cable before another check.'; } }
    if (device.opened) { try { await device.close(); } catch { report.cleanupWarning = 'Could not close USB access normally. Unplug and reconnect the cable.'; } }
  }
}
export function usbErrorMessage(error) {
  if (error.name === 'NotFoundError') return 'No printer was selected. If the list was empty, check power, the USB data cable and OTG support on your phone.';
  if (error.name === 'SecurityError' || error.name === 'NotAllowedError') return 'USB access was blocked or not allowed. Open this HTTPS site directly in Android Chrome and allow the printer connection.';
  if (error.code === 'NO_PRINTER_INTERFACE') return error.message;
  if (error.name === 'NetworkError') return 'Chrome could not open the printer interface. Check the cable, close other software using the printer, then reconnect and try again.';
  if (error.name === 'InvalidStateError') return 'The printer changed or disconnected during the check. Reconnect it and try again.';
  return 'The USB check could not finish. Check the cable and printer, then copy the connection details for diagnosis.';
}
