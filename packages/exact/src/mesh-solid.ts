// SPDX-License-Identifier: BSD-3-Clause
import {meshFaces} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';

/** The exact solid of a closed mesh: triangles in one plane are one face (core: mesh-faces.ts). */
export function meshSolid(k:ExactKernel,positions:ArrayLike<number>,indices:ArrayLike<number>):ExactSolid{
 let found:ReturnType<typeof meshFaces>;
 try{found=meshFaces(positions,indices);}catch(error){throw new ExactKernelError('unsupported',error instanceof Error?error.message:String(error),{cause:error});}
 // Corners that were 32-bit once lie a little off their planes: such a face stays one flat face.
 return k.polyhedron(found.points,found.faces.map(f=>f.holes.length?f:f.outer),{tolerance:2e-5});
}
