// SPDX-License-Identifier: BSD-3-Clause
// Extrude a sketch from a flat face, or cut it into the body (document version 62, packages/core/src/face-sketch.ts).
// The face is found by its stable name on the source as it is now; its frame follows the fixed rule of faceSketchFrame,
// so the sketch moves with the face when the body changes. A face that is gone or no longer flat is an error that
// names it; no other face is taken.
import {checkFaceSketchFeature,describeFaceName,evaluateSketch,facePoint,faceSketchFrame,featureValue,flatFaceOf,t} from '@brickwright/cad-core';
import type {CadDocument,EvaluatedExactFeature,ExactFaceChoice,FaceFrame,FaceOnBody,PlanarSketch,SolidNode,Vec3} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid} from '@crispcad/exact-kernel';
import {applyCurvedSketch} from './curved-sketch.js';
import {nameExtruded,sketchSource} from './face-names.js';
import {halfSpace,splitFaceName,splitFaces} from './split-faces.js';
import {keepSheetPart,putOn,sheetPartOf} from './sheet-metal.js';

type FeatureNode=Extract<SolidNode,{kind:'exact-feature'}>;
const shown=(value:number)=>String(Number(value.toPrecision(6)));
const dot=(a:readonly number[],b:readonly number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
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

/** Builds a prism from the sketch plane along `dir` (`+n` for extrude, `-n` for cut) up to a flat target face + signed offset `size`. */
function upToPrism(k:ExactKernel,doc:CadDocument,id:string,sketch:PlanarSketch,profile:ExactProfile,frame:FaceFrame,operation:'extrude'|'cut',target:FaceOnBody,offset:number):{tool:ExactSolid;maxDepth:number}{
 const dir:Vec3=operation==='extrude'?frame.n:[-frame.n[0],-frame.n[1],-frame.n[2]];
 const len=Math.hypot(...target.normal);
 if(!(len>1e-12))throw new ExactKernelError('invalid-input',t('The target face has no direction.'));
 const tn:Vec3=[target.normal[0]/len,target.normal[1]/len,target.normal[2]/len];
 const s=dot(tn,dir);
 if(Math.abs(s)<0.05)throw new ExactKernelError('invalid-input',t('The target face is parallel to the extrusion direction and cannot cap it.'));
 const m:Vec3=s>0?tn:[-tn[0],-tn[1],-tn[2]],slope=Math.abs(s);
 const level=dot(m,target.point)+offset;
 const {contour,islands=[]}=evaluateSketch({...sketch,plane:'XY'},doc);
 const pts=[...contour,...islands.flatMap(i=>i.contour)].map(([x,y])=>facePoint(frame,x,y,0));
 const ds=pts.map(p=>(level-dot(m,p))/slope);
 const dMin=Math.min(...ds),dMax=Math.max(...ds);
 if(!(dMax>1e-6))throw new ExactKernelError('invalid-input',t('The target face lies behind the sketch in this direction.'));
 if(dMin<-1e-6)throw new ExactKernelError('invalid-input',t('The target face crosses behind part of the sketch.'));
 const tiny=1e-7*Math.max(1,dMax);
 if(dMax-dMin<=tiny){
  const depth=(dMin+dMax)/2;
  return {tool:operation==='extrude'?prism(k,doc,id,sketch,profile,frame,0,depth):prism(k,doc,id,sketch,profile,frame,-depth,0),maxDepth:depth};
 }
 // Angled target face: extrude past the furthest corner, then trim squarely at the target plane (+ offset).
 const reach=dMax+Math.max(1,0.1*dMax);
 const raw=operation==='extrude'?prism(k,doc,id,sketch,profile,frame,0,reach):prism(k,doc,id,sketch,profile,frame,-reach,0);
 const capOrigin:Vec3=[target.point[0]+m[0]*offset,target.point[1]+m[1]*offset,target.point[2]+m[2]*offset];
 const trimmed=k.subtract(raw,halfSpace(k,raw,capOrigin as unknown as Parameters<typeof halfSpace>[2],m as unknown as Parameters<typeof halfSpace>[3]));
 if(!k.isValid(trimmed)||!(k.volume(trimmed)>1e-9))throw new ExactKernelError('invalid-input',t('The target face lies behind the sketch in this direction.'));
 return {tool:trimmed,maxDepth:dMax};
}

/** `extrude` adds the sketch outward from its face; `cut` takes it out to a depth, through, or up to a target face. */
export function applyFaceSketch(k:ExactKernel,doc:CadDocument,node:FeatureNode,source:ExactSolid,feature:EvaluatedExactFeature,profileOf:(sketch:PlanarSketch)=>ExactProfile,resolveUpTo?:(choice:ExactFaceChoice)=>FaceOnBody):ExactSolid{
 const sketch=checkFaceSketchFeature(doc,feature.sketchId!,node.name);
 if(typeof sketch.plane==='object'&&'at' in sketch.plane&&feature.operation==='mark')throw new ExactKernelError('invalid-input',t('Only a sketch on a flat face splits it.'));
 if(typeof sketch.plane==='object'&&'at' in sketch.plane){
  if(feature.upTo)throw new ExactKernelError('invalid-input',t('Up to face is only supported for sketches on a flat face.'));
  return applyCurvedSketch(k,doc,node,source,feature,sketch,profileOf);
 }
 if(feature.operation==='mark'){
  const at=faceFrameOn(k,doc,node,source,sketch),name=(sketch.plane as {face:string}).face,{faces}=k.topology(source),reach=Math.hypot(...((box)=>box.max.map((v,i)=>v-box.min[i]))(k.bbox(source)))+THROUGH_MARGIN;
  return splitFaces(k,source,faces.filter(face=>face.name===name).map(face=>face.index),prism(k,doc,node.id,sketch,profileOf(sketch),at,-reach,reach),of=>splitFaceName(node.id,of));
 }
 const frame=faceFrameOn(k,doc,node,source,sketch),profile=profileOf(sketch);
 const area=k.profile.area(profile),before=k.volume(source),count=k.solidCount(source);
 const invalid=(message:string):never=>{throw new ExactKernelError('invalid-input',message);};
 if(feature.upTo){
  const sketchFace=(sketch.plane as {face:string}).face;
  if('face' in feature.upTo&&feature.upTo.face===sketchFace)invalid(t('The target face must be different from the sketch face.'));
  if(!resolveUpTo)throw new ExactKernelError('invalid-input',t('The target face could not be resolved.'));
  const target=resolveUpTo(feature.upTo);
  const {tool,maxDepth}=upToPrism(k,doc,node.id,sketch,profile,frame,feature.operation as 'extrude'|'cut',target,feature.size);
  if(feature.operation==='extrude'){
   const solid=k.union(source,tool),added=k.volume(solid)-before,most=area*maxDepth;
   if(k.solidCount(solid)>count)invalid(t('This extrusion does not touch the body: draw the sketch where the face is.'));
   if(!(added>1e-9))invalid(t('This extrusion adds nothing to the body: it lies inside it.'));
   if(added>most*(1+1e-6)+1e-6)throw new ExactKernelError('kernel-failure',t`The exact kernel added ${shown(added)} mm³ instead of at most ${shown(most)} mm³. The model was not changed.`);
   return solid;
  }
  const solid=k.subtract(source,tool),removed=before-k.volume(solid),most=area*maxDepth;
  if(!(removed>1e-9))invalid(t('This cut misses the body: draw the sketch where the face is.'));
  if(removed>most*(1+1e-6)+1e-6)throw new ExactKernelError('kernel-failure',t`The exact kernel cut ${shown(removed)} mm³ out of the body instead of at most ${shown(most)} mm³. The model was not changed.`);
  if(!(k.volume(solid)>1e-9))invalid(t('This cut takes away the whole body.'));
  const sheet=sheetPartOf(source);
  if(sheet&&k.solidCount(solid)===count&&Math.abs(removed-area*sheet.thickness)<=1e-6*Math.max(1,removed))keepSheetPart(source,solid);
  return solid;
 }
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
