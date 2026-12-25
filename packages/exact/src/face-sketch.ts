// SPDX-License-Identifier: BSD-3-Clause
// Extrude a sketch from a flat face, or cut it into the body (document version 62, packages/core/src/face-sketch.ts).
// The face is found by its stable name on the source as it is now; its frame follows the fixed rule of faceSketchFrame,
// so the sketch moves with the face when the body changes. A face that is gone or no longer flat is an error that
// names it; no other face is taken.
import {checkFaceSketchFeature,describeFaceName,faceSketchFrame,featureValue,flatFaceOf,t} from '@brickwright/cad-core';
import type {CadDocument,EvaluatedExactFeature,FaceFrame,PlanarSketch,SolidNode} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid} from '@crispcad/exact-kernel';
import {applyCurvedSketch} from './curved-sketch.js';
import {nameExtruded,sketchSource} from './face-names.js';
import {splitFaceName,splitFaces} from './split-faces.js';
import {keepSheetPart,putOn,sheetPartOf} from './sheet-metal.js';

type FeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
const shown=(value:number)=>String(Number(value.toPrecision(6)));
/** How far beyond the far side of the body a cut through goes (mm). */
const THROUGH_MARGIN=1;

/** The face a feature's sketch lies on, on its source as it is now: its frame, or an error that names the face. */
export function faceFrameOn(k:ExactKernel,doc:CadDocument,node:FeatureNode,source:ExactSolid,sketch:PlanarSketch):FaceFrame{
 if(typeof sketch.plane!=='object')throw new ExactKernelError('invalid-input',t`${node.name}: its sketch does not lie on a face.`);
 if(typeof sketch.plane!=='object'||!('face' in sketch.plane))throw new ExactKernelError('invalid-input',t('Sketch does not lie on a face.'));
 const name=sketch.plane.face,pieces=k.topology(source).faces.filter(face=>face.name===name);
 try{return faceSketchFrame(doc,node.source,name,flatFaceOf(pieces,()=>describeFaceName(doc,name)));}
 catch(error){throw new ExactKernelError('invalid-input',error instanceof Error?error.message:String(error));}
}

/** How deep a cut through the body has to go from the face: to beyond its far side. */
function throughDepth(k:ExactKernel,source:ExactSolid,frame:FaceFrame):number{
 const {min,max}=k.bbox(source),corners=[0,1,2,3,4,5,6,7].map(i=>[i&1?max[0]:min[0],i&2?max[1]:min[1],i&4?max[2]:min[2]]);
 const height=(p:readonly number[])=>[0,1,2].reduce((sum,i)=>sum+(p[i]-frame.origin[i])*frame.n[i],0);
 return Math.max(0,-Math.min(...corners.map(height)))+THROUGH_MARGIN;
}

/** The sketch extruded along the face's normal from `from` to `to` (mm above the face), with the names of its faces. */
function prism(k:ExactKernel,doc:CadDocument,id:string,sketch:PlanarSketch,profile:ExactProfile,frame:FaceFrame,from:number,to:number):ExactSolid{
 const named=nameExtruded(k,k.extrude(profile,to-from),sketchSource(sketch,v=>featureValue(v,doc)),`${id}:g`);
 return putOn(k,k.translate(named,[0,0,from]),frame,frame.origin);
}

/** `extrude` adds the sketch outward from its face; `cut` takes it out to a depth or through. */
export function applyFaceSketch(k:ExactKernel,doc:CadDocument,node:FeatureNode,source:ExactSolid,feature:EvaluatedExactFeature,profileOf:(sketch:PlanarSketch)=>ExactProfile):ExactSolid{
 const sketch=checkFaceSketchFeature(doc,feature.sketchId!,node.name);
 if(typeof sketch.plane==='object'&&'at' in sketch.plane&&feature.operation==='mark')throw new ExactKernelError('invalid-input',t('Only a sketch on a flat face splits it.'));
 if(typeof sketch.plane==='object'&&'at' in sketch.plane)return applyCurvedSketch(k,doc,node,source,feature,sketch,profileOf);
 if(feature.operation==='mark'){
  const at=faceFrameOn(k,doc,node,source,sketch),name=(sketch.plane as {face:string}).face,{faces}=k.topology(source),reach=Math.hypot(...((box)=>box.max.map((v,i)=>v-box.min[i]))(k.bbox(source)))+THROUGH_MARGIN;
  return splitFaces(k,source,faces.filter(face=>face.name===name).map(face=>face.index),prism(k,doc,node.id,sketch,profileOf(sketch),at,-reach,reach),of=>splitFaceName(node.id,of));
 }
 const frame=faceFrameOn(k,doc,node,source,sketch),profile=profileOf(sketch);
 const area=k.profile.area(profile),before=k.volume(source),count=k.solidCount(source);
 const invalid=(message:string):never=>{throw new ExactKernelError('invalid-input',message);};
 if(feature.operation==='extrude'){
  const tool=prism(k,doc,node.id,sketch,profile,frame,0,feature.size),solid=k.union(source,tool),added=k.volume(solid)-before,most=area*feature.size;
  if(k.solidCount(solid)>count)invalid(t('This extrusion does not touch the body: draw the sketch where the face is.'));
  if(!(added>1e-9))invalid(t('This extrusion adds nothing to the body: it lies inside it.'));
  if(added>most*(1+1e-6)+1e-6)throw new ExactKernelError('kernel-failure',t`The exact kernel added ${shown(added)} mm³ instead of at most ${shown(most)} mm³. The model was not changed.`);
  return solid;
 }
 const depth=feature.through?throughDepth(k,source,frame):feature.size;
 const tool=prism(k,doc,node.id,sketch,profile,frame,-depth,0),solid=k.subtract(source,tool),removed=before-k.volume(solid),most=area*depth;
 if(!(removed>1e-9))invalid(t('This cut misses the body: draw the sketch where the face is.'));
 if(removed>most*(1+1e-6)+1e-6)throw new ExactKernelError('kernel-failure',t`The exact kernel cut ${shown(removed)} mm³ out of the body instead of at most ${shown(most)} mm³. The model was not changed.`);
 if(!(k.volume(solid)>1e-9))invalid(t('This cut takes away the whole body.'));
 // Straight through the flat part of a sheet it is a cut-out: the body stays sheet metal. Anything else is no longer
 // one sheet, and the next sheet-metal step names this cut (sheet-metal.ts).
 const sheet=sheetPartOf(source);
 if(sheet&&k.solidCount(solid)===count&&Math.abs(removed-area*sheet.thickness)<=1e-6*Math.max(1,removed))keepSheetPart(source,solid);
 return solid;
}
