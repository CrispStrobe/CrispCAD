// SPDX-License-Identifier: BSD-3-Clause
// Test pieces in the shape library (2026-12-15): one card per printer fit (P28) and per printed joint's play (P37), in the
// category "Test pieces". A card is inserted like any part; its sizes lie around the active printer profile's value (the
// assumed start value without one). The Printer panel finds the test pieces in the model by their first line and offers
// their sizes, so the best one is picked where the fit's value is shown.
import {PRINTER_FITS,activeProfile,couponSource,couponValues,createCadSession,findFit,fitValue,t} from '@brickwright/cad-core';
import type {CadDocument,FitDefinition} from '@brickwright/cad-core';
import type {ShapePreset} from './shapes.js';

const PREFIX='test-piece-';
export const TEST_PIECE_CATEGORY='Test pieces';
export const testPieceCatalog:readonly ShapePreset[]=Object.freeze(PRINTER_FITS.map(fit=>Object.freeze({
 id:PREFIX+fit.id,name:fit.name,category:TEST_PIECE_CATEGORY,description:fit.description,
 keywords:`test piece coupon fit printer calibration tolerance ${fit.kind}`,color:fit.kind==='play'?'#9bc58a':'#d9b45a',additional:false,
})));
export const isTestPiece=(id:string)=>id.startsWith(PREFIX)&&PRINTER_FITS.some(fit=>PREFIX+fit.id===id);
const fitOf=(id:string):FitDefinition=>{const fit=PRINTER_FITS.find(f=>PREFIX+f.id===id);if(!fit)throw new Error(t('Unknown shape'));return fit;};
/** The value a test piece is made around: the active profile's, else the fit's start value. */
export const testPieceCentre=(id:string,doc:Pick<CadDocument,'printers'>)=>fitValue(activeProfile(doc),fitOf(id)).value;
/** A document with the test piece of one fit, its sizes around `around` (mm). */
export function createTestPieceDocument(id:string,around:number):CadDocument{
 const fit=fitOf(id),session=createCadSession();
 try{
  session.addCode({version:1,language:'brickwright-cad-script',parameters:{},source:couponSource(fit,couponValues(fit,around))},t`Test piece · ${t(fit.name)}`);
  return structuredClone(session.state.document);
 }finally{session.dispose();}
}
/** A flat thumbnail until the built one is drawn: a bar with a row of sizes. */
export function testPiecePreview(preset:ShapePreset):string{
 const holes=[0,1,2,3,4].map(i=>`<circle cx="${16+i*12}" cy="40" r="${3.4+i*.5}" fill="#0f1a22"/>`).join('');
 return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect x="6" y="28" width="68" height="24" rx="2" fill="${preset.color}"/>${holes}</svg>`);
}
const FIT_LINE=/^\/\/ Test piece for the fit "([^"]+)" \([^)]*\): ([^\n]*?) mm, left to right\./;
const JOINT_LINE=/^\/\/ Test piece for the joint "[^"]+" \(fit "([^"]+)"\): plays ([^\n]*?) mm, left to right\./;
/** The sizes of the newest test piece of each fit in the model (by fit id), read from the script's first line. */
export function testPiecesInModel(doc:CadDocument):Map<string,number[]>{
 const found=new Map<string,number[]>();
 for(const id of doc.roots){
  const node=doc.nodes[id];if(node?.kind!=='code')continue;
  const match=FIT_LINE.exec(node.program.source)??JOINT_LINE.exec(node.program.source);if(!match)continue;
  const fit=findFit(match[1]),values=match[2].split(',').map(v=>Number(v.trim()));
  if(fit&&values.length&&values.every(Number.isFinite))found.set(fit.id,values);
 }
 return found;
}
