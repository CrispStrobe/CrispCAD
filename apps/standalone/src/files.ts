import {t} from '@brickwright/cad-core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { CadFile } from '@brickwright/cad-editor';
import { newId } from '@brickwright/cad-core';
declare global {
  interface Window {
    brickwrightDesktop?: boolean;
    brickwrightNativeInfo?: {version:string;build:string};
    brickwrightDesktopInfo?: {version:string;build:string};
    brickwrightPrepareToClose?: () => Promise<void>;
    brickwrightExecuteCommand?: (command:string)=>Promise<void>;
    /** Undo and Redo of the native menu belong to the focused text, not to the model. */
    brickwrightUndoesText?: ()=>boolean;
    brickwrightReceiveFile?:(name:string,data:string)=>Promise<void>;
    webkit?: { messageHandlers: { cadSave?: { postMessage(body: {name:string;data:string}): Promise<{saved:boolean}> };cadHost?:{postMessage(body:{action:string;mode?:string;name?:string;data?:string;host?:string;accessCode?:string;serial?:string;startPrint?:string}):Promise<unknown>} } };
  }
}
/** The standalone host owns native files; reusable editor packages have no Capacitor dependency. */
export async function download(file: CadFile) {
  if (window.brickwrightDesktop && window.webkit?.messageHandlers.cadSave) {
    if(file.bytes.length>64*1024*1024)throw new Error(t('Native export exceeds 64 MiB'));
    let binary='';for(let offset=0;offset<file.bytes.length;offset+=16384)binary+=String.fromCharCode(...file.bytes.subarray(offset,offset+16384));
    const result=await window.webkit.messageHandlers.cadSave.postMessage({name:file.name,data:btoa(binary)});
    if(!result.saved)throw new Error(t('Save canceled'));
    return;
  }
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const folder = `cad-exports/${newId()}`;
    const name = file.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-');
    let binary = ''; for (let offset = 0; offset < file.bytes.length; offset += 16384) binary += String.fromCharCode(...file.bytes.subarray(offset, offset + 16384));
    try {
      const output = await Filesystem.writeFile({ directory: Directory.Cache, path: `${folder}/${name}`, data: btoa(binary), recursive: true });
      await Share.share({ title: file.name, files: [output.uri] });
    } finally { await Filesystem.rmdir({ directory: Directory.Cache, path: folder, recursive: true }).catch(() => {}); }
    return;
  }
  const url = URL.createObjectURL(new Blob([file.bytes as BlobPart], { type: file.mime }));
  const link = document.createElement('a'); link.download = file.name; link.href = url; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function openInSlicer(file: CadFile): Promise<{app?:string}> {
  if (!window.brickwrightDesktop || !window.webkit?.messageHandlers.cadHost) {
    await download(file);
    return {};
  }
  if (file.bytes.length > 64 * 1024 * 1024) throw new Error(t('Native export exceeds 64 MiB'));
  let binary = '';
  for (let offset = 0; offset < file.bytes.length; offset += 16384) binary += String.fromCharCode(...file.bytes.subarray(offset, offset + 16384));
  const result = await window.webkit.messageHandlers.cadHost.postMessage({ action: 'open-in-slicer', name: file.name, data: btoa(binary) }) as { opened?: boolean; app?: string } | null;
  if (!result?.opened) throw new Error(t('No installed 3D slicer (Bambu Studio, OrcaSlicer, PrusaSlicer or Cura) was found.'));
  return { app: result.app };
}
interface BambuPlugin{serial(request:{host:string}):Promise<{serial:string}>;send(request:{host:string;accessCode:string;serial:string;name:string;startPrint:boolean;data:string}):Promise<{filename:string;started:boolean;note?:string}>}
const bambuPlugin=registerPlugin<BambuPlugin>('BambuPrinter');
export const canSendToBambuLan=()=>Boolean(window.brickwrightDesktop&&window.webkit?.messageHandlers.cadHost)||Capacitor.getPlatform()==='ios';
/** The messages of apps/shared/BambuPrinter.swift; an answer of the printer follows in brackets as it came. */
const bambuMessages:Record<string,()=>string>={
  'Invalid printer host':()=>t('Invalid printer host'),
  'Invalid LAN access code':()=>t('Invalid LAN access code'),
  'Invalid printer serial number':()=>t('Invalid printer serial number'),
  'Enter the printer serial number to start the print':()=>t('Enter the printer serial number to start the print'),
  'The printer is busy':()=>t('The printer is busy'),
  'The printer refused the connection':()=>t('The printer refused the connection'),
  'The printer did not accept the access code':()=>t('The printer did not accept the access code'),
  'The printer does not encrypt transfers':()=>t('The printer does not encrypt transfers'),
  'The printer does not answer':()=>t('The printer does not answer'),
  'The printer sent an unreadable answer':()=>t('The printer sent an unreadable answer'),
  'The connection to the printer broke':()=>t('The connection to the printer broke'),
  'No secure connection to the printer':()=>t('No secure connection to the printer'),
  'No printer found at this address':()=>t('No printer found at this address'),
  'Only a part of the file arrived on the printer':()=>t('Only a part of the file arrived on the printer'),
  'The upload failed':()=>t('The upload failed'),
};
export function bambuMessage(raw:string):string{
  const [,text,answer]=/^(.*?)( \(.*\))?$/s.exec(raw)??[raw,raw];
  return bambuMessages[text]?bambuMessages[text]()+(answer??''):raw;
}
/** The serial number the printer itself names; '' when it names none. */
export async function bambuLanSerial(host:string):Promise<string>{
  try{
    const answer=Capacitor.getPlatform()==='ios'?await bambuPlugin.serial({host}):await window.webkit!.messageHandlers.cadHost!.postMessage({action:'bambu-lan-serial',host}) as {serial?:string}|null;
    return answer?.serial??'';
  }catch(error){throw new Error(bambuMessage(error instanceof Error?error.message:String(error)));}
}
export async function sendToBambuLan(request:{host:string;accessCode:string;serial?:string;filename:string;data:Uint8Array;startPrint:boolean}):Promise<{filename:string;started:boolean;note?:string}>{
  if(!canSendToBambuLan())throw new Error(t('Sending to a Bambu Lab printer needs the CrispCAD app for Mac or iPad.'));
  const bytes=request.data;
  if(bytes.length>64*1024*1024)throw new Error(t('Native export exceeds 64 MiB'));
  let binary='';for(let offset=0;offset<bytes.length;offset+=16384)binary+=String.fromCharCode(...bytes.subarray(offset,offset+16384));
  const common={host:request.host,accessCode:request.accessCode,serial:request.serial??'',name:request.filename,data:btoa(binary)};
  try{
    return Capacitor.getPlatform()==='ios'
      ?await bambuPlugin.send({...common,startPrint:request.startPrint})
      :await window.webkit!.messageHandlers.cadHost!.postMessage({action:'bambu-lan-print',...common,startPrint:request.startPrint?'1':'0'}) as {filename:string;started:boolean;note?:string};
  }catch(error){throw new Error(bambuMessage(error instanceof Error?error.message:String(error)));}
}
