// SPDX-License-Identifier: BSD-3-Clause
// The views page of a drawing sheet as a DWG file, written in the DWG worker (sketch-dwg.worker.ts).
import {t} from '@brickwright/cad-core';
import type {DrawingLayout} from './drawing-page.js';
import {drawingFileName} from './drawing-svg.js';
import type {SketchDwgRequest,SketchDwgResponse} from './sketch-dwg.worker.js';

/** How long a sheet may take to write. */
const DWG_TIMEOUT_MS=30_000;

export function exportDrawingDwg(layout:DrawingLayout,title:string,signal:AbortSignal):Promise<{name:string;mime:string;bytes:Uint8Array}>{
 if(layout.annotationIssues.length)return Promise.reject(new Error(t('Repair or remove unavailable drawing dimensions before exporting.')));
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(signal.reason);return;}
  const failed=()=>new Error(t('Could not export the drawing as DWG.'));
  let worker:Worker;
  try{worker=new Worker(new URL('./sketch-dwg.worker.js',import.meta.url),{type:'module'});}
  catch{reject(failed());return;}
  const finish=()=>{clearTimeout(timer);worker.terminate();signal.removeEventListener('abort',abort);};
  const abort=()=>{finish();reject(signal.reason);};
  const timer=setTimeout(()=>{finish();reject(new Error(t('DWG export took too long. Try a simpler sheet.')));},DWG_TIMEOUT_MS);
  signal.addEventListener('abort',abort,{once:true});
  worker.onerror=worker.onmessageerror=()=>{finish();reject(failed());};
  worker.onmessage=({data}:MessageEvent<SketchDwgResponse>)=>{
   finish();
   if(data?.kind==='write'&&data.bytes instanceof ArrayBuffer)resolve({name:drawingFileName(title,'.dwg'),mime:'image/vnd.dwg',bytes:new Uint8Array(data.bytes)});
   else reject(failed());
  };
  try{worker.postMessage({kind:'sheet',layout} satisfies SketchDwgRequest);}
  catch{finish();reject(failed());}
 });
}
