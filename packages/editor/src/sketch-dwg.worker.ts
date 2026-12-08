// SPDX-License-Identifier: BSD-3-Clause
// DWG reading and writing off the main thread (acad-ts loads only here): sketches both ways, and
// drawing sheets (drawing-dwg.ts) out.
import {decodeSketchDwg} from './decode-sketch-dwg.js';
import {encodeSketchDwg} from './encode-sketch-dwg.js';
import {drawingDwgBytes} from './drawing-dwg.js';
import type {DrawingLayout} from './drawing-page.js';
import type {SketchExchange} from './sketch-exchange.js';

export type SketchDwgRequest={kind:'read';bytes:ArrayBuffer}|{kind:'write';drawing:SketchExchange}|{kind:'sheet';layout:DrawingLayout};
export type SketchDwgResponse={kind:'read';text:string}|{kind:'write';bytes:ArrayBuffer}|{kind:'error'};

self.onmessage=({data}:MessageEvent<SketchDwgRequest>)=>{
 try{
  if(data.kind==='read'){
   self.postMessage({kind:'read',text:decodeSketchDwg(data.bytes)} satisfies SketchDwgResponse);
  }else{
   const bytes=data.kind==='sheet'?drawingDwgBytes(data.layout):encodeSketchDwg(data.drawing);
   self.postMessage({kind:'write',bytes} satisfies SketchDwgResponse,{transfer:[bytes]});
  }
 }catch{self.postMessage({kind:'error'} satisfies SketchDwgResponse);}
};
