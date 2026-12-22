// SPDX-License-Identifier: BSD-3-Clause
import {meshFaces,meshForm} from '@brickwright/cad-core';
import type {MeshForm,MeshLoop} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid,Vec2} from '@crispcad/exact-kernel';

/** Even-odd: a loop inside an odd number of others is a hole. */
function region(k:ExactKernel,loops:readonly MeshLoop[]):ExactProfile{
 const holds=(loop:MeshLoop,[x,y]:Vec2)=>'circle' in loop?Math.hypot(x-loop.circle.at[0],y-loop.circle.at[1])<loop.circle.radius
  :loop.points.reduce((odd,[ax,ay],i)=>{const [bx,by]=loop.points[(i+1)%loop.points.length];return ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax?!odd:odd;},false);
 const on=(loop:MeshLoop):Vec2=>'circle' in loop?[loop.circle.at[0]+loop.circle.radius,loop.circle.at[1]]:loop.points[0];
 const nested=loops.map(loop=>({loop,depth:loops.filter(other=>other!==loop&&holds(other,on(loop))).length})).sort((a,b)=>a.depth-b.depth);
 let result:ExactProfile|undefined;
 for(const {loop,depth} of nested){
  const own='circle' in loop?k.profile.translate(k.profile.circle(loop.circle.radius),loop.circle.at):k.profile.polygon([loop.points]);
  result=!result?own:depth%2?k.profile.subtract(result,own):k.profile.union(result,own);
 }
 return result!;
}
/** From the form's own axes to the body's: Z becomes `axis`, X and Y the next two in turn. */
const turnedTo=(k:ExactKernel,solid:ExactSolid,axis:number)=>axis===2?solid:k.rotate(solid,[1,1,1],axis===0?120:240);

/** The exact solid of a closed mesh: its flat faces, or the round body they stand for (core: mesh-form.ts), unless `facets` asks for the faces. */
export function meshSolid(k:ExactKernel,positions:ArrayLike<number>,indices:ArrayLike<number>,facets=false):ExactSolid{
 let form:MeshForm;
 try{form=facets?{kind:'faces',...meshFaces(positions,indices)}:meshForm(positions,indices);}catch(error){throw new ExactKernelError('unsupported',error instanceof Error?error.message:String(error),{cause:error});}
 if(form.kind==='turned'){
  const solid=k.revolve(k.profile.polygon(form.contours),360);
  return turnedTo(k,form.at.some(v=>v!==0)?k.translate(solid,[form.at[0],form.at[1],0]):solid,form.axis);
 }
 if(form.kind==='layers'){
  const [first,...rest]=form.layers.map(({from,to,loops})=>k.translate(k.extrude(region(k,loops),to-from),[0,0,from]));
  return turnedTo(k,rest.length?k.union(first,...rest):first,form.axis);
 }
 // Corners that were 32-bit once lie a little off their planes: such a face stays one flat face.
 return k.polyhedron(form.points,form.faces.map(f=>f.holes.length?f:f.outer),{tolerance:2e-5});
}
