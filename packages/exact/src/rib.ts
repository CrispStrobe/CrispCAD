// SPDX-License-Identifier: BSD-3-Clause
// Ribs on the exact kernel (packages/core/src/rib.ts): the drawn-out wall less the body, and of that the pieces the line runs through.
import {ribEscapes,ribLayout,ribMessages} from '@brickwright/cad-core';
import type {CodeShape,RibDefinition} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';

export function exactRib(k:ExactKernel,body:ExactSolid,rib:RibDefinition,lower:(shape:CodeShape)=>ExactSolid|null):ExactSolid{
 return k.scope(()=>{
  const bounds=k.bbox(body),invalid=(message:string)=>new ExactKernelError('invalid-input',message);
  let layout;try{layout=ribLayout(rib,bounds);}catch(error){throw invalid(error instanceof Error?error.message:String(error));}
  const solid=(shape:CodeShape)=>{const made=lower(shape);if(!made)throw invalid(ribMessages.empty());return made;};
  const wall=solid(layout.tool),probes=layout.probes.map(solid),before=k.volume(body);
  let rest:ExactSolid[];
  // The kernel calls a cut that leaves nothing an error; that is a line inside the body.
  try{rest=k.components(k.subtract(wall,body));}catch(error){if(error instanceof Error&&/empty|nothing/i.test(error.message))throw invalid(ribMessages.empty());throw error;}
  const touches=(piece:ExactSolid,probe:ExactSolid)=>{
   const a=k.bbox(piece),b=k.bbox(probe);if([0,1,2].some(i=>a.max[i]<b.min[i]||b.max[i]<a.min[i]))return false;
   try{return k.volume(k.intersect(piece,probe))>k.volume(probe)*1e-3;}catch(error){if(error instanceof Error&&/empty|nothing/i.test(error.message))return false;throw error;}
  };
  const pieces=rest.filter(piece=>probes.some(probe=>touches(piece,probe)));
  if(!pieces.length)throw invalid(ribMessages.empty());
  if(pieces.some(piece=>ribEscapes(k.bbox(piece),bounds)))throw invalid(ribMessages.open());
  const made=k.union(body,...pieces),expected=pieces.reduce((sum,piece)=>sum+k.volume(piece),before),actual=k.volume(made);
  // The pieces only touch the body, so the volumes add up. Anything else is a fault of the kernel's.
  if(!k.isValid(made)||k.solidCount(made)>k.solidCount(body)||Math.abs(actual-expected)>1e-6*expected)throw new ExactKernelError('kernel-failure',`The rib did not join the body (volume ${actual}, expected ${expected}).`);
  return made;
 });
}
