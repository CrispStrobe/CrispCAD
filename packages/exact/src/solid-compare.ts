// SPDX-License-Identifier: BSD-3-Clause
// Whether a rebuilt solid is the same as a stored one: the check every importer that rebuilds features
// (FreeCAD replay, STEP feature recognition) uses before it keeps a rebuilt feature. Original CrispCAD code.
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';

/** Agreement a rebuilt solid must have with the stored one: relative volume, box (mm, plus a
 * relative part) and the volume of the difference both ways relative to the volume. */
export const SAME_VOLUME=1e-6,SAME_BOX=1e-4,SAME_BOX_RELATIVE=1e-7,SAME_DIFFERENCE=1e-6;

export interface SolidComparison {
 /** Relative volume difference. */
 volume:number;
 /** Largest difference of the boxes' corners (mm). */
 box:number;
 /** Volume of the difference both ways (mm³); NaN when volume or box already differ too much to compute it. */
 mismatch:number;
 same:boolean;
}

/** Volume, box and difference of `a` (rebuilt) against `b` (stored). */
export function compareSolids(k:ExactKernel,a:ExactSolid,b:ExactSolid):SolidComparison{
 const va=k.volume(a),vb=k.volume(b),ba=k.bbox(a),bb=k.bbox(b);
 const volume=Math.abs(va-vb)/Math.max(Math.abs(vb),1e-12);
 let box=0;for(let i=0;i<3;i++)box=Math.max(box,Math.abs(ba.min[i]-bb.min[i]),Math.abs(ba.max[i]-bb.max[i]));
 const span=Math.max(...[0,1,2].map(i=>bb.max[i]-bb.min[i]));
 if(volume>SAME_VOLUME*100||box>SAME_BOX*100+span*1e-3)return {volume,box,mismatch:NaN,same:false};
 const away=(p:ExactSolid,q:ExactSolid)=>{
  try{const rest=k.subtract(p,q);return k.solidCount(rest)?k.volume(rest):0;}
  catch(error){if(error instanceof ExactKernelError&&/empty|nothing|no solid/i.test(error.message))return 0;throw error;}
 };
 const mismatch=away(a,b)+away(b,a);
 return {volume,box,mismatch,same:volume<=SAME_VOLUME&&box<=SAME_BOX+span*SAME_BOX_RELATIVE&&mismatch<=SAME_DIFFERENCE*Math.max(vb,1e-9)};
}

/** Errors that end the import: out of memory, cancelled, a broken kernel. */
export function isFatal(error:unknown):boolean{
 const message=error instanceof Error?error.message:String(error);
 if(/\bAborted\(|out of memory|memory access out of bounds|bad_alloc|Cannot enlarge memory|memory may be damaged|kernel crashed|cancel/i.test(message))return true;
 if(typeof WebAssembly!=='undefined'&&error instanceof WebAssembly.RuntimeError)return true;
 if(error instanceof ExactKernelError)return error.code!=='unsupported'&&error.code!=='invalid-input'&&error.code!=='kernel-failure';
 return !(error instanceof Error);
}
