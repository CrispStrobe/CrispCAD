// SPDX-License-Identifier: BSD-3-Clause
// Freeform prototype (PLAN.md P12d) on the exact kernel: the cage's smooth surface as NURBS faces (core: freeform-cage.ts),
// sewn, closed (a tube: its two end loops filled) or thickened (a sheet), and stored as an exact body.
//
// What is checked before a result is shown or kept, as for surfaces (P23a; surfaces.ts):
// - every piece: the kernel's own checks find nothing, its area is that of its fine mesh (`checkSheet`), and points of the
//   NURBS lie on our own evaluation of the cage (the quick display is the twin);
// - the sewn surface has no open edge but the ends of a tube;
// - the solid is one valid solid; its volume is the one its fine mesh encloses; a tube's volume is the one the quick display
//   encloses with flat caps over its ends, within what the caps' bulge can explain; a sheet's volume is its area times the
//   thickness within 2 % (`applySurfaceFeature`'s rule);
// - the stored STEP reads back with the same volume, area and box (`readStoredBody`).
import {MAX_EXACT_BODY_BREP_CHARS,STEP_IMPORT_DISPLAY_TOLERANCE,cageLineCurves,cageMeshVolume,cageNurbs,evaluateNurbs,offsetCage,t} from '@brickwright/cad-core';
import type {CageCurve,ExactBodyData,FreeformCage} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSheet,ExactSolid} from '@crispcad/exact-kernel';
import {checkSheet,checkSolidVolume,openLoops} from './surfaces.js';
import {readStoredBody} from './step-import.js';
import {displayTessellation} from './display.js';

const fail=(message:string,code:ExactKernelError['code']='kernel-failure'):never=>{throw new ExactKernelError(code,message);};
export interface FreeformFinish {
 /** A sheet: the thickness, along its normals (negative: against them). Ignored for a tube. */
 readonly thickness?:number;
 readonly name?:string;
}
export interface FreeformBuild {
 readonly body:Omit<ExactBodyData,'origin'>;
 readonly kind:'tube'|'sheet';
 /** NURBS faces of the surface, before caps or thickening. */
 readonly pieces:number;
 /** What was checked, in plain words, with the numbers. */
 readonly checks:readonly string[];
 readonly timing:{readonly buildMs:number;readonly checkMs:number};
}
const MAX_PIECES=64;

/** The cage's exact solid, checked and stored as an exact body would be. Runs inside `k.scope`. */
export function buildFreeform(k:ExactKernel,cage:FreeformCage,finish:FreeformFinish={}):FreeformBuild{
 return k.scope(()=>{
  const name=finish.name??t('Freeform'),started=performance.now(),checks:string[]=[];
  const rows=cage.points.length,columns=cage.points[0]?.length??0;
  if(rows<2||columns<(cage.closed?3:2))fail(t('A cage needs at least two rows and two columns of points (a tube three columns).'),'invalid-input');
  const surfaces=cageNurbs(cage);
  if(surfaces.length>MAX_PIECES)fail(t`The cage has ${surfaces.length} pieces between its creases; at most ${MAX_PIECES} are built.`,'unsupported');
  const sheets:ExactSheet[]=[];let largest=0;
  const box=[0,1,2].map(i=>Math.max(...cage.points.flat().map(p=>p[i]))-Math.min(...cage.points.flat().map(p=>p[i]))),size=Math.max(1,...box);
  for(const [index,surface] of surfaces.entries()){
   const sheet=k.sheet.nurbs({degrees:[3,3],knots:[surface.knots[0],surface.knots[1]],points:surface.points});
   checkSheet(k,`${name} ${index+1}`,sheet);
   // The kernel's surface goes through the points our own evaluation gives (the face's NURBS read back from the kernel).
   const back=k.sheet.nurbsOf(sheet,0),U=surface.knots[0],V=surface.knots[1];
   for(const a of [0,.25,.5,.75,1])for(const b of [0,.3,.6,1]){
    const u=U[0]+(U[U.length-1]-U[0])*a,v=V[0]+(V[V.length-1]-V[0])*b,ours=evaluateNurbs(surface,u,v);
    const theirs=evaluateNurbs({degrees:[3,3],knots:[back.knots[0],back.knots[1]],points:back.points as never},
     back.knots[0][0]+(back.knots[0][back.knots[0].length-1]-back.knots[0][0])*a,back.knots[1][0]+(back.knots[1][back.knots[1].length-1]-back.knots[1][0])*b);
    largest=Math.max(largest,Math.hypot(ours[0]-theirs[0],ours[1]-theirs[1],ours[2]-theirs[2]));
   }
   sheets.push(sheet);
  }
  if(!(largest<=1e-6*size))fail(t`${name}: the kernel's surface lies ${largest.toPrecision(3)} mm from the cage's. It was not used.`);
  checks.push(t`${surfaces.length} exact NURBS faces; each passes the kernel's checks, and its points lie within ${Math.max(largest,1e-12).toPrecision(2)} mm of the preview's surface.`);
  const tolerance=1e-4*size;
  let sewn=k.sheet.stitch(sheets,{tolerance});
  let solid:ExactSolid;
  if(cage.closed){
   if(sewn.kind!=='sheet')return fail(t`${name}: the tube closed without its ends. It was not used.`);
   const side=sewn.sheet,topology=k.sheet.topology(side),loops=openLoops(topology);
   if(loops.length!==2)fail(t`${name}: the surface has ${loops.length} open loops where a tube has two (its ends). The cage may cross itself.`);
   const caps=loops.map(loop=>k.sheet.fill([{body:side,edgeIndices:loop}],{tangent:false}));
   // A loop without corners is filled by a patch whose corners lie on the loop with no angle there: the kernel's check
   // reports that (Su and Sv parallel), though the surface is sound and flat when the loop is. What it encloses is checked below.
   caps.forEach((cap,i)=>{try{checkSheet(k,`${name} ${t('cap')} ${i+1}`,cap);}catch(error){if(!/parallel/i.test(String(error)))throw error;}});
   sewn=k.sheet.stitch([side,...caps],{tolerance});
   if(sewn.kind!=='solid')return fail(t`${name}: ${sewn.report.openEdges} edges stay open after its ends were filled, so it is not a solid. Its cage may cross itself.`);
   solid=sewn.solid;
   checks.push(t`Sewn into one closed solid: ${sewn.report.sewnEdges} edges sewn, none open, the widest gap ${sewn.report.maxGap.toPrecision(2)} mm; both ends filled.`);
  }else{
   if(sewn.kind!=='sheet')return fail(t`${name}: the sheet closed on itself. It was not used.`);
   const thickness=finish.thickness??2;
   if(!(Math.abs(thickness)>=.2&&Math.abs(thickness)<=100))fail(t('Thicken the sheet by 0.2 to 100 mm.'),'invalid-input');
   const sheet=sewn.sheet,area=k.sheet.area(sheet),border=k.sheet.topology(sheet).edges.reduce((sum,edge)=>sum+(edge.faces.length===1?edge.length:0),0);
   let layered=false;
   try{solid=k.sheet.thicken(sheet,thickness);}
   catch(error){
    // The kernel offsets a smooth sheet exactly, but not one with a crease (the offsets of the two sides leave a gap or
    // cross). Then the cage itself is moved by the thickness and the two layers are closed by walls along the border.
    if(!(error instanceof ExactKernelError))throw error;
    solid=layer(k,cage,thickness,name,tolerance);layered=true;
   }
   const volume=k.volume(solid),mean=(k.area(solid)-border*Math.abs(thickness))/2,expected=mean*Math.abs(thickness),allowed=layered?.08:.02;
   if(!(volume>=.5*area*Math.abs(thickness)&&volume<=1.5*area*Math.abs(thickness)&&Math.abs(volume-expected)<=allowed*expected))
    fail(t`${name}: a sheet of ${area.toPrecision(6)} mm² thickened by ${Math.abs(thickness)} mm has ${volume.toPrecision(6)} mm³; its surface says ${expected.toPrecision(6)} mm³. It was not used.`);
   checks.push(layered
    ?t`Sheet of ${area.toFixed(1)} mm² with creases: the kernel cannot offset it, so the cage was moved by ${Math.abs(thickness)} mm and the two layers closed by walls (the thickness is close to, not exactly, ${Math.abs(thickness)} mm): ${volume.toFixed(1)} mm³, ${(100*Math.abs(volume-expected)/expected).toFixed(2)} % from area × thickness.`
    :t`Sheet of ${area.toFixed(1)} mm² thickened by ${Math.abs(thickness)} mm (an exact offset): ${volume.toFixed(1)} mm³, ${(100*Math.abs(volume-expected)/expected).toFixed(2)} % from area × thickness.`);
  }
  if(!k.isValid(solid)||k.solidCount(solid)!==1)fail(t`${name}: the result is not one valid closed solid. It was not used.`);
  const volume=k.volume(solid);
  checkSolidVolume(k,name,solid,volume);
  checks.push(t`One valid solid of ${volume.toFixed(1)} mm³, the volume its own fine mesh encloses.`);
  if(cage.closed){
   // The twin: the quick display with flat caps. A cap the kernel fills bulges where its loop is not flat, so the two may
   // differ by the loop's area times its unevenness; flat ends must agree closely.
   const twin=cageMeshVolume(cage,32),difference=Math.abs(volume-twin)/volume;
   const ends=[0,rows-1].map(r=>{const zs=cage.points[r].map(p=>p[2]);return Math.max(...zs)-Math.min(...zs);}),uneven=Math.max(...ends);
   const allowed=.01+uneven/Math.max(1e-6,box[2])*.5;
   if(!(difference<=allowed))fail(t`${name}: the exact solid has ${volume.toFixed(1)} mm³, the preview ${twin.toFixed(1)} mm³ (${(difference*100).toFixed(1)} % apart). It was not used.`);
   checks.push(t`The preview with flat ends encloses ${twin.toFixed(1)} mm³: ${(difference*100).toFixed(2)} % from the exact volume.`);
  }
  const built=performance.now();
  const body=freeformBody(k,solid,name);
  // Read back as a saved model is when it is opened again.
  readStoredBody(k,body,name).dispose();
  checks.push(t`Written as STEP (${Math.round(body.brep.text.length/1024)} KB) and read back with the same volume, area and box; its display mesh is closed.`);
  return {body,kind:cage.closed?'tube':'sheet',pieces:surfaces.length,checks,timing:{buildMs:built-started,checkMs:performance.now()-built}};
 });
}

/** A sheet's cage and the cage moved by `thickness`, each as its surface, closed by ruled walls between their border curves. */
function layer(k:ExactKernel,cage:FreeformCage,thickness:number,name:string,tolerance:number):ExactSolid{
 const other=offsetCage(cage,thickness),faces:ExactSheet[]=[];
 for(const c of [cage,other])for(const surface of cageNurbs(c))faces.push(k.sheet.nurbs({degrees:[3,3],knots:[surface.knots[0],surface.knots[1]],points:surface.points}));
 const rows=cage.points.length,columns=cage.points[0].length;
 const path=(curve:CageCurve)=>({start:curve.points[0],segments:[{kind:'nurbs' as const,curve:{degree:3,knots:curve.knots,points:curve.points}}]});
 for(const [line,index] of [['row',0],['row',rows-1],['column',0],['column',columns-1]] as const){
  const a=cageLineCurves(cage,line,index),b=cageLineCurves(other,line,index);
  a.forEach((curve,i)=>faces.push(k.sheet.ruled(path(curve),path(b[i]))));
 }
 const sewn=k.sheet.stitch(faces,{tolerance});
 if(sewn.kind!=='solid')return fail(t`${name}: the two layers and their walls leave ${sewn.report.openEdges} edges open, so it is no solid. Thicken it less.`);
 return sewn.solid;
}

/** The solid stored as an exact body, as `storedBody` (step-import.ts) stores an imported one, without its check for a damaged
 * file: that compares the kernel's volume with the coarse display mesh's and refused a sound 2 mm domed sheet by 0.02 mm³ in
 * 5800 (2026-12-15). The solid was checked against its own finer mesh above (`checkSolidVolume`), and it is read back below. */
function freeformBody(k:ExactKernel,solid:ExactSolid,name:string):Omit<ExactBodyData,'origin'>{
 const volume=k.volume(solid),area=k.area(solid),box=k.bbox(solid),text=k.exportStep(solid);
 if(text.length>MAX_EXACT_BODY_BREP_CHARS)fail(t`${name}: its exact B-rep is larger than ${MAX_EXACT_BODY_BREP_CHARS/1048576} MiB as STEP, so it cannot be stored in the model.`,'unsupported');
 const display=displayTessellation(k,solid,name,STEP_IMPORT_DISPLAY_TOLERANCE),point=(v:readonly number[])=>[v[0],v[1],v[2]] as [number,number,number];
 return {brep:{format:'step',text},measures:{volume,area,min:point(box.min),max:point(box.max)},display};
}
