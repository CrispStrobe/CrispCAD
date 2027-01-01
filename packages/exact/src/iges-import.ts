// SPDX-License-Identifier: BSD-3-Clause
// IGES import as exact bodies: the IGES reader (src/iges/, clean-room, original code) turns the
// file's solids into AP214 STEP text, and the kernel's strict STEP reader builds them; each body is
// then stored exactly as a STEP import stores it (the `exact-body` form of document version 45), so
// IGES bodies need no form of their own. The file is refused as a whole, never imported in part.
import {MAX_STEP_IMPORT_BODIES,eulerFromMatrix,t} from '@brickwright/cad-core';
import type {ExactProgress} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';
import {IgesError} from './iges/errors.js';
import {igesToStep,type IgesCsgNode} from './iges/translate.js';
import {storedBody} from './step-import.js';
import type {ExactStepImport,ImportedExactBody} from './step-import.js';

export interface ExactIgesImport extends ExactStepImport {
 /** What the IGES reader read, built and left out, one line each (translated). */
 report:string[];
}

/** True for a file name the IGES import takes (.igs, .iges). */
export const isIgesFileName=(name:string)=>/\.(igs|iges)$/i.test(name);

/** The kernel's refusals of the translated STEP, said of the IGES file. */
function translatedKernelError(error:unknown,names:readonly string[]):unknown{
 if(!(error instanceof ExactKernelError))return error;
 const m=error.message;let match:RegExpExecArray|null,message:string;
 const body=(n:string)=>names[Number(n)-1]??n;
 if((match=/^The STEP file's body (\d+)[^]*is an open surface/.exec(m)))message=t`The IGES file's solid ${body(match[1])} is an open surface (a sheet), not a closed solid, so nothing was imported.`;
 else if((match=/^The STEP file's body (\d+)[^]*is not a valid closed solid/.exec(m)))message=t`The IGES file's solid ${body(match[1])} is not a valid closed solid, even after repair, so nothing was imported.`;
 else message=t`The exact kernel could not build the IGES file's solids, so nothing was imported: ${m}`;
 return new ExactKernelError(error.code,message,{cause:error});
}

/**
 * Read an IGES file as exact bodies. Call inside `k.scope`. Refuses (ExactKernelError) what the
 * IGES reader refuses (not IGES, malformed, no closed solid, surfaces that do not close, geometry
 * it cannot carry over exactly, the limits of src/iges/read.ts and translate.ts) and what the
 * kernel refuses of the result, and like STEP import a body whose B-rep or display is too large.
 */
export function importIgesBodies(k:ExactKernel,bytes:Uint8Array,file:string,progress?:(progress:ExactProgress)=>void):ExactIgesImport{
 if(!(bytes instanceof Uint8Array)||!bytes.byteLength)throw new ExactKernelError('invalid-input',t('The IGES file is empty.'));
 progress?.({phase:'read',done:0,total:1});
 let translation:ReturnType<typeof igesToStep>;
 try{translation=igesToStep(bytes,file);}
 catch(error){
  if(error instanceof IgesError)throw new ExactKernelError(error.code,error.message,{cause:error});
  throw error;
 }
 const csgLeaves=new Set<number>();
 const stepNames:string[]=new Array(translation.stepBodyCount).fill(file);
 for(const b of translation.bodies){
  if(b.csg){
   const markLeaves=(n:IgesCsgNode)=>{if(n.kind==='leaf'){csgLeaves.add(n.stepIndex);stepNames[n.stepIndex]=b.name;}else{markLeaves(n.left);markLeaves(n.right);}};
   markLeaves(b.csg);
  }
 }
 const directIndices:number[]=[];
 for(let idx=0;idx<translation.stepBodyCount;idx++)if(!csgLeaves.has(idx))directIndices.push(idx);
 let nameCursor=0;
 for(const b of translation.bodies)if(!b.copyOf&&!b.csg)stepNames[directIndices[nameCursor++]]=b.name;
 let read:ReturnType<ExactKernel['importStepBodies']>;
 try{read=k.importStepBodies(translation.step,{maxBodies:Math.max(MAX_STEP_IMPORT_BODIES,translation.stepBodyCount)});}
 catch(error){throw translatedKernelError(error,stepNames);}
 if(read.bodies.length!==translation.stepBodyCount)
  throw new ExactKernelError('kernel-failure',t`The exact kernel built ${read.bodies.length} solids from the IGES file's ${translation.stepBodyCount}, so nothing was imported.`);
 const evalCsg=(node:IgesCsgNode,bodyName:string):ExactSolid=>{
  if(node.kind==='leaf')return read.bodies[node.stepIndex].solid;
  const left=evalCsg(node.left,bodyName),right=evalCsg(node.right,bodyName);
  try{
   return node.op==='union'?k.union(left,right):node.op==='intersect'?k.intersect(left,right):k.subtract(left,right);
  }catch(error){throw translatedKernelError(error,[bodyName]);}
 };
 const total=translation.bodies.length;
 let directCursor=0;
 const bodies=translation.bodies.map((entry,i):ImportedExactBody=>{
  progress?.({phase:'body',done:i,total});
  if(entry.copyOf){
   const {source,affine}=entry.copyOf,m=affine.m;
   return {name:entry.name,occurrence:null,color:entry.color,copyOf:{source,transform:{position:[affine.t[0],affine.t[1],affine.t[2]],rotation:eulerFromMatrix([m[0],m[1],m[2],m[3],m[4],m[5],m[6],m[7],m[8]]),scale:[1,1,1]}}};
  }
  const solid=entry.csg?evalCsg(entry.csg,entry.name):read.bodies[directIndices[directCursor++]].solid;
  const volume=k.volume(solid),area=k.area(solid);
  if(!(volume>0)||!(area>0))throw new ExactKernelError('kernel-failure',t`The IGES file's solid ${entry.name} reads inside out (volume ${volume}, area ${area}), so nothing was imported.`);
  return {name:entry.name,occurrence:null,color:entry.color,body:storedBody(k,solid,entry.name)};
 });
 progress?.({phase:'body',done:total,total});
 return {bodies,notes:read.notes,report:[...translation.report]};
}
