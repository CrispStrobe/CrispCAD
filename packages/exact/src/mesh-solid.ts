// SPDX-License-Identifier: BSD-3-Clause
import {coilStretch,meshFaces,meshForm,outlineLoss,roundLoop,smoothMeshForm} from '@brickwright/cad-core';
import type {MeshCurve,MeshForm,MeshLoop} from '@brickwright/cad-core';
import {exactCoil} from './helix.js';
import {nameExtruded} from './face-names.js';
import type {OutlineSource} from './face-names.js';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactProfile,ExactSolid,PathSegment,Vec2} from '@crispcad/exact-kernel';

/** An outline with its arcs and free curves. */
function curved(k:ExactKernel,points:readonly Vec2[],curves:readonly MeshCurve[]):ExactProfile{
 const at=(i:number)=>points[i%points.length];
 return k.profile.path(at(curves[0].from),curves.map(({from,sides,arc,spline,starts,ends}):PathSegment=>{
  const to=at(from+sides);if(arc)return {kind:'arc',via:at(from+(sides>>1)),to};
  return spline?{kind:'spline',through:Array.from({length:sides},(_,i)=>at(from+i+1)),...(starts?{startTangent:starts}:{}),...(ends?{endTangent:ends}:{})}:{kind:'line',to};
 }));
}
/** Even-odd: a loop inside an odd number of others is a hole. */
function region(k:ExactKernel,loops:readonly MeshLoop[]):ExactProfile{
 const holds=(loop:MeshLoop,[x,y]:Vec2)=>'circle' in loop?Math.hypot(x-loop.circle.at[0],y-loop.circle.at[1])<loop.circle.radius
  :loop.points.reduce((odd,[ax,ay],i)=>{const [bx,by]=loop.points[(i+1)%loop.points.length];return ay>y!==by>y&&x<(bx-ax)*(y-ay)/(by-ay)+ax?!odd:odd;},false);
 const on=(loop:MeshLoop):Vec2=>'circle' in loop?[loop.circle.at[0]+loop.circle.radius,loop.circle.at[1]]:loop.points[0];
 const nested=loops.map(loop=>({loop,depth:loops.filter(other=>other!==loop&&holds(other,on(loop))).length})).sort((a,b)=>a.depth-b.depth);
 let result:ExactProfile|undefined;
 for(const {loop,depth} of nested){
  const own='circle' in loop?k.profile.translate(k.profile.circle(loop.circle.radius),loop.circle.at):loop.curves?curved(k,loop.points,loop.curves):k.profile.polygon([loop.points]);
  result=!result?own:depth%2?k.profile.subtract(result,own):k.profile.union(result,own);
 }
 return result!;
}
/** From the form's own axes to the body's: Z becomes `axis`, X and Y the next two in turn. */
const turnedTo=(k:ExactKernel,solid:ExactSolid,axis:number)=>axis===2?solid:k.rotate(solid,[1,1,1],axis===0?120:240);

/** A wire wound from angle 0, its ends cut square to its way as in the mesh: the kernel ends a coil in the half plane through
 * its axis, and along such a slanted rim no bevel has one width. */
function wire(k:ExactKernel,form:Extract<MeshForm,{kind:'wound'}>,w:number):ExactSolid{
 const {radius:R,pitch,turns,left}=form,hand=left?-1:1,climb=pitch/(2*Math.PI),coil={radius:R,endRadius:R,pitch,turns,left,segments:48},profile=k.profile.circle(w);
 // Wound a little further at both ends; blocks take the rest off without reaching the next turn.
 const more=(1.5*w*climb/R+.05*w)/(R-w),drift=(more*(R+w))**2/(2*R),half=Math.min(1.2*w,pitch*R/Math.hypot(R,climb)/2);
 if(!(half>1.02*w+drift))return exactCoil(k,profile,coil);
 const long=k.translate(k.rotate(exactCoil(k,profile,{...coil,turns:turns+more/Math.PI}),[0,0,1],-hand*more*180/Math.PI),[0,0,-more*climb]);
 const depth=2*more*(R+w)+w/2,block=(side:number)=>k.translate(k.rotate(k.translate(k.box([2*half,depth,2*half]),[0,side*depth/2,0]),[1,0,0],Math.atan2(climb,hand*R)*180/Math.PI),[R,0,0]);
 return k.subtract(long,block(-1),k.translate(k.rotate(block(1),[0,0,1],hand*turns*360),[0,0,turns*pitch]));
}
/** A ridge, a wire or a bent tube about Z (core: mesh-wound.ts). */
function wound(k:ExactKernel,form:Extract<MeshForm,{kind:'wound'}>):ExactSolid{
 const {radius,pitch,turns,left,start,base,section}=form,placed=(solid:ExactSolid)=>{const turned=start?k.rotate(solid,[0,0,1],start*180/Math.PI):solid;return base?k.translate(turned,[0,0,base]):turned;};
 const outlines=():ExactProfile=>region(k,'loops' in section?section.loops.map((points):MeshLoop=>roundLoop(points,1e-5*Math.max(1,radius))):[]);
 if(!pitch)return placed(k.revolve('wire' in section?k.profile.translate(k.profile.circle(section.wire),[radius,0]):outlines(),turns*360));
 if('wire' in section)return placed(wire(k,form,section.wire));
 const coil={radius,endRadius:radius,pitch,turns,left,segments:48};
 // exactCoil draws a section out along the axis so that a wire keeps its size; an outline given in the half plane is that already.
 const profile=k.profile.polygon(section.loops.map(loop=>loop.map(([r,z]):Vec2=>[r-radius,z/coilStretch(coil,radius)])));
 return placed(exactCoil(k,profile,coil));
}
/** Which curve of which outline a point of the rim lies on: `s<outline>.<curve>.<curves>`, or `c<outline>`. */
function rimSource(loops:readonly MeshLoop[]):OutlineSource{
 const parts=loops.flatMap((loop,l)=>{
  if('circle' in loop)return [{id:`c${l}`,far:([x,y]:readonly [number,number])=>Math.abs(Math.hypot(x-loop.circle.at[0],y-loop.circle.at[1])-loop.circle.radius)}];
  const {points}=loop,n=points.length,curves=loop.curves??points.map((_,from):MeshCurve=>({from,sides:1}));
  return curves.map(({from,sides},i)=>({id:`s${l}.${i}.${curves.length}`,far:([x,y]:readonly [number,number])=>{
   let best=Infinity;for(let j=from;j<from+sides;j++){const [ax,ay]=points[j%n],[bx,by]=points[(j+1)%n],u=bx-ax,v=by-ay,at=Math.max(0,Math.min(1,((x-ax)*u+(y-ay)*v)/(u*u+v*v)));best=Math.min(best,Math.hypot(x-ax-at*u,y-ay-at*v));}return best;
  }}));
 });
 // Every edge of the rim comes from one of them; a curve stands a little off its straight sides.
 return middle=>{let id='',least=Infinity;for(const part of parts){const d=part.far(middle);if(d<least){least=d;id=part.id;}}return id?{d:0,id}:undefined;};
}
/** The straight layers of a mesh with true curves in their outlines, its faces named after them, or undefined where the kernel does not
 * get the body the mesh shows. */
export function smoothMeshSolid(k:ExactKernel,positions:ArrayLike<number>,indices:ArrayLike<number>):ExactSolid|undefined{
 const form=smoothMeshForm(positions,indices);if(form?.kind!=='layers')return;
 try{
  let most=0;
  const layers=form.layers.map(({from,to,loops},i)=>{
   for(const loop of loops)most+=(to-from)*('circle' in loop?(Math.PI-loop.circle.sides/2*Math.sin(2*Math.PI/loop.circle.sides))*loop.circle.radius**2:loop.curves?outlineLoss(loop.points,loop.curves).area:0);
   return k.translate(nameExtruded(k,k.extrude(region(k,loops),to-from),rimSource(loops),form.layers.length>1?`l${i}.`:''),[0,0,from]);
  });
  const solid=layers.length>1?k.union(layers[0],...layers.slice(1)):layers[0];let volume=0;
  for(let i=0;i<indices.length;i+=3){const [a,b,c]=[0,1,2].map(j=>[0,1,2].map(x=>positions[3*indices[i+j]+x]));volume+=(a[0]*(b[1]*c[2]-b[2]*c[1])+a[1]*(b[2]*c[0]-b[0]*c[2])+a[2]*(b[0]*c[1]-b[1]*c[0]))/6;}
  if(Math.abs(k.volume(solid)-volume)>most*1.01+1e-6*volume)return;
  return turnedTo(k,solid,form.axis);
 }catch(error){if(error instanceof ExactKernelError)return;throw error;}
}
/** The exact solid of a closed mesh: its flat faces, or the round body they stand for (core: mesh-form.ts), unless `facets` asks for the faces. */
export function meshSolid(k:ExactKernel,positions:ArrayLike<number>,indices:ArrayLike<number>,facets=false):ExactSolid{
 let form:MeshForm;
 try{form=facets?{kind:'faces',...meshFaces(positions,indices)}:meshForm(positions,indices);}catch(error){throw new ExactKernelError('unsupported',error instanceof Error?error.message:String(error),{cause:error});}
 if(form.kind==='turned'){
  const solid=k.revolve(k.profile.polygon(form.contours),360);
  return turnedTo(k,form.at.some(v=>v!==0)?k.translate(solid,[form.at[0],form.at[1],0]):solid,form.axis);
 }
 if(form.kind==='wound')return wound(k,form);
 if(form.kind==='layers'){
  const [first,...rest]=form.layers.map(({from,to,loops})=>k.translate(k.extrude(region(k,loops),to-from),[0,0,from]));
  return turnedTo(k,rest.length?k.union(first,...rest):first,form.axis);
 }
 // Corners that were 32-bit once lie a little off their planes: such a face stays one flat face.
 return k.polyhedron(form.points,form.faces.map(f=>f.holes.length?f:f.outer),{tolerance:2e-5});
}
