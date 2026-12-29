// SPDX-License-Identifier: BSD-3-Clause
// No exact result leaves this package unchecked. The exact kernel can return a body that is closed and valid and
// still wrong (a pipe elbow with a ball in its corner, joined to a flanged body, came out 10 % too small). So:
// - every join, cut and intersection is held against what any such operation must satisfy (`checkedKernel`);
// - every body is held against the same model built by the mesh kernel: volume, box and number of separate solids.
//   How far the two may differ follows from the straight sides the mesh has (geometry: faceting.ts);
// - a fillet, chamfer, shell or draft has no second kernel: its source is checked as above, and its result against
//   the most such an operation can add or take away. What is built on top of it uses its mesh in the comparison.
// A result that fails is refused by name. Nothing falls back to the mesh.
import {withOverlaps} from './corner-touch.js';
import {compileCode,loftKey,documentGeometryKey,exactFeatureKey,modelInputs,t} from '@brickwright/cad-core';
import {meshVolume} from './display-mesh.js';
import type {CadDocument,EvaluatedExactFeature,ExactFeatureDisplay,SolidNode} from '@brickwright/cad-core';
import {curvedSurface} from '@brickwright/cad-geometry/faceting';
import type {ExactDisplayMesh,MeshWitness} from '@brickwright/cad-geometry';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';

/** The second kernel: `createGeometryKernel()` of cad-geometry. */
export interface MeshSource {witness(doc:CadDocument,id:string,displays?:ReadonlyMap<string,ExactDisplayMesh>,about?:number):MeshWitness}
export type CrossCheckFault='smaller'|'larger'|'box'|'solids'|'feature';
/** One comparison, with its limits; `fault` when it failed. */
export interface CrossCheck {
 id:string;name:string;
 volume:number;meshVolume:number;volumeLimit:number;
 /** The largest distance between the two boxes on any side, mm. */
 boxShift:number;boxLimit:number;
 solids:number;meshSolids:MeshWitness['solids'];
 fault?:CrossCheckFault;
}
export class CrossCheckError extends ExactKernelError {
 readonly wayOut:string;
 constructor(readonly bodyName:string,readonly finding:string,wayOut?:string,stopped=t('It was not used, and nothing was changed.')){
  const way=wayOut??t('Change the order in which its parts are joined, or export STL.');
  super('kernel-failure',`${finding} ${stopped} ${way}`);this.name='CrossCheckError';this.wayOut=way;
 }
}

interface Guard {mesh:MeshSource;observe?:(check:CrossCheck)=>void;volumes:WeakMap<ExactSolid,number>;/** The same solid elsewhere: moved, turned or mirrored. */moved:WeakMap<ExactSolid,ExactSolid>;/** Witnesses of the last bodies: a model is measured, drawn and exported without a change in between. */seen:Map<string,MeshWitness>;/** Bodies that agreed with the mesh kernel: built again, they come out the same. */agreed:Set<string>}
const guards=new WeakMap<ExactKernel,Guard>();
/** From now on every body lowered on `k` is checked against `mesh`. `observe` sees every comparison (for measurements). */
export function guardKernel(k:ExactKernel,mesh:MeshSource,observe?:(check:CrossCheck)=>void):void{guards.set(k,{mesh,...(observe?{observe}:{}),volumes:new WeakMap(),moved:new WeakMap(),seen:new Map(),agreed:new Set()});}
const SEEN=64;
/** The body and everything it is made of; what else changes in the model (a preview of a fillet on it) does not matter. */
function bodyKey(doc:CadDocument,id:string):string{
 const nodes:Record<string,SolidNode>={},visit=(at:string)=>{if(nodes[at])return;nodes[at]=doc.nodes[at];modelInputs(doc.nodes[at]).forEach(visit);};
 visit(id);return documentGeometryKey({...doc,roots:[id],nodes,assembly:undefined});
}
export const isGuarded=(k:ExactKernel)=>guards.has(k);

const percent=(share:number)=>{const p=Math.abs(share)*100;return p>=10?p.toFixed(0):p>=1?p.toFixed(1):p.toPrecision(2);};
type Box={min:ArrayLike<number>;max:ArrayLike<number>};
const shift=(a:Box,b:Box)=>Math.max(...[0,1,2].flatMap(i=>[Math.abs(a.min[i]-b.min[i]),Math.abs(a.max[i]-b.max[i])]));
const reach=(b:Box)=>Math.max(...[0,1,2].flatMap(i=>[Math.abs(b.min[i]),Math.abs(b.max[i])]));

/** The kernel's box can end inside a body with free surfaces (a stretched ball, turned: 0.08 mm short). Points of its fine
 * mesh lie on the body, so a box around both is never worse. */
export function widenedBox(k:ExactKernel,solid:ExactSolid,angleDeg=5,within=Infinity):{min:[number,number,number];max:[number,number,number]}{
 const box=k.bbox(solid),min=[...box.min] as [number,number,number],max=[...box.max] as [number,number,number],{positions:p}=k.tessellate(solid,{tolerance:Math.min(within,Math.max(...min.map((v,i)=>max[i]-v))*2e-4),angleDeg});
 for(let i=0;i<p.length;i++){min[i%3]=Math.min(min[i%3],p[i]);max[i%3]=Math.max(max[i%3],p[i]);}
 return {min,max};
}
const KNOWN_BOX=new Set(['plane','cylinder','cone','sphere','torus']);
/** The box of an exact measure. The distance alone bounds its error; small angles would mesh a spring's thin wire so finely
 * that the kernel runs out of memory on a tablet. */
export const measuredBox=(k:ExactKernel,solid:ExactSolid)=>k.topology(solid).faces.every(face=>KNOWN_BOX.has(face.surface))?k.bbox(solid):widenedBox(k,solid,20);
/** The comparison of one result with the mesh kernel's. `finer` builds that again with more sides, if the boxes disagree. */
export function compareWithMesh(k:ExactKernel,solid:ExactSolid,witness:MeshWitness,id='',name='',finer?:()=>MeshWitness):CrossCheck{
 const volume=k.volume(solid);let box:Box=k.bbox(solid);const solids=k.solidCount(solid),size=Math.max(reach(box),reach(witness.bounds));
 // Beside the straight sides: coordinates that pass through single precision on their way into the mesh.
 const rounding=witness.area*size*1.2e-7+1e-7*witness.volume;
 // An edge where a curved face meets another at an angle moves by its straight sides' height divided by the angle's
 // sine: four times that height reaches down to 15 degrees.
 const volumeLimit=witness.faceting.volume+rounding,boxLimit=4*witness.faceting.sag+size*1e-6+1e-4;let boxShift=shift(box,witness.bounds);
 if(boxShift>boxLimit){box=widenedBox(k,solid);boxShift=shift(box,witness.bounds);}
 // Where an arc bulges a little past its end, that mesh can miss the bulge. The distance alone bounds this, so the angle stays large.
 if(boxShift>boxLimit){box=widenedBox(k,solid,20,Math.max(boxLimit/2,size*1e-5));boxShift=shift(box,witness.bounds);}
 // Flatter crossings move further. But that goes away with more sides, and a fault does not.
 if(boxShift>boxLimit&&finer){const next=finer(),left=shift(box,next.bounds);if(next.faceting.sag<=witness.faceting.sag/4&&left<=.4*boxShift)boxShift=Math.min(left,boxLimit);}
 const difference=volume-witness.volume,{most,least}=witness.solids;
 const fault:CrossCheckFault|undefined=!(Math.abs(difference)<=volumeLimit)?(difference<0?'smaller':'larger'):!(boxShift<=boxLimit)?'box':solids<least||solids>most?'solids':undefined;
 return {id,name,volume,meshVolume:witness.volume,volumeLimit,boxShift,boxLimit,solids,meshSolids:witness.solids,...(fault?{fault}:{})};
}
function refuse(check:CrossCheck):never{
 const {name,fault}=check,share=check.volume/check.meshVolume-1;
 throw new CrossCheckError(name,fault==='smaller'?t`The exact result of “${name}” is ${percent(share)} % smaller than the model.`
  :fault==='larger'?t`The exact result of “${name}” is ${percent(share)} % larger than the model.`
  :fault==='box'?t`The exact result of “${name}” reaches ${check.boxShift.toPrecision(2)} mm further or less far than the model.`
  :t`The exact result of “${name}” has ${check.solids} separate solids, the model has ${check.meshSolids.most}.`);
}

/** An imported body has no second kernel: what can be checked is whether its volume, as the kernel integrates it over
 * the faces, is the volume its meshed surface encloses, and whether both fill the same box. A face that is missing,
 * turned round or trimmed wrongly makes them differ. A body the file itself describes wrongly stays unnoticed. */
export function checkImported(name:string,volume:number,box:Box,mesh:{readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>},tolerance:number):void{
 const {positions:p,indices}=mesh,inside=meshVolume(mesh),curved=curvedSurface(p,indices),sag=Math.min(1.5*curved.sag,tolerance),min=[Infinity,Infinity,Infinity],max=min.map(v=>-v);
 for(let i=0;i<p.length;i++){min[i%3]=Math.min(min[i%3],p[i]);max[i%3]=Math.max(max[i%3],p[i]);}
 const size=reach(box),limit=sag*curved.area+size*size*size*1e-9+1e-6*Math.abs(inside),far=shift(box,{min,max});
 if(Math.abs(volume-inside)<=limit&&far<=4*tolerance+1e-6*size)return;
 throw new ExactKernelError('kernel-failure',t`${name}: the kernel gives it ${volume.toPrecision(6)} mm³, but its surface encloses ${inside.toPrecision(6)} mm³, so the body in this file is damaged or was read wrongly. It was not imported. Import it as a mesh (STL, 3MF) instead.`);
}

/** The same comparison with a coarse mesh, to spare most bodies the fine one (half a minute for a ball). What the surface bulges over
 * each flat triangle is added from its directions at the corners; the limit is the one of the fine mesh, which decides when this does not fit. */
export function roughlyFits(k:ExactKernel,solid:ExactSolid,volume:number,size:number,wide:number):boolean{
 const {positions:p,normals:n,indices}=k.tessellate(solid,{tolerance:size*1e-3,angleDeg:10}),near=size*1e-6;let inside=0,area=0;
 // At an edge the mesh has one direction for both faces. Flat, round and ball faces give their own; `way` is it at a point on them.
 type Way=(q:number,out:number[])=>boolean;
 const ways=k.topology(solid).faces.flatMap(({surface,point:o,normal:m,radius:r,axis}):Way[]=>{
  const round=(c:readonly number[],d?:readonly number[]):Way=>(q,out)=>{
   for(let i=0;i<3;i++)out[i]=p[q+i]-c[i];if(d){const h=out[0]*d[0]+out[1]*d[1]+out[2]*d[2];for(let i=0;i<3;i++)out[i]-=h*d[i];}
   const l=Math.hypot(out[0],out[1],out[2]);if(Math.abs(l-r!)>near)return false;for(let i=0;i<3;i++)out[i]/=l;return true;
  };
  if(surface==='plane')return [(q,out)=>{out[0]=m[0];out[1]=m[1];out[2]=m[2];return Math.abs((p[q]-o[0])*m[0]+(p[q+1]-o[1])*m[1]+(p[q+2]-o[2])*m[2])<=near;}];
  if(surface==='sphere'&&r)return [round(o.map((v,i)=>v-r*m[i])),round(o.map((v,i)=>v+r*m[i]))];
  if(surface==='cylinder'&&r&&axis)return [round(axis.origin,axis.direction)];
  return [];
 });
 const own=[0,1,2].map(()=>[0,0,0]);let last=0;
 for(let i=0;i<indices.length;i+=3){
  const at=[3*indices[i],3*indices[i+1],3*indices[i+2]],[a,b,c]=at,ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2],x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx,twice=Math.hypot(x,y,z);
  inside+=(p[a]*x+p[a+1]*y+p[a+2]*z)/6;area+=twice/2;if(!(twice>0))continue;
  // Neighbours in the mesh mostly lie on the same face: try that one first. The direction is in or out, as the triangle looks.
  let found=false;
  for(let j=0;j<ways.length&&!found;j++){
   const w=(last+j)%ways.length;if(!at.every((q,e)=>ways[w](q,own[e])))continue;
   const looks=own.map(v=>(v[0]*x+v[1]*y+v[2]*z)/twice);if(!looks.every(v=>Math.abs(v)>.9&&v*looks[0]>0))continue;
   if(looks[0]<0)for(const v of own)for(let e=0;e<3;e++)v[e]*=-1;last=w;found=true;
  }
  if(!found)at.forEach((q,e)=>{for(let f=0;f<3;f++)own[e][f]=n[q+f];});
  // A round line stands off the chord between its ends by an eighth of this.
  const off=(e:number,f:number)=>[0,1,2].reduce((sum,g)=>sum+(p[at[f]+g]-p[at[e]+g])*(own[f][g]-own[e][g]),0);
  inside+=twice/48*(off(0,1)+off(1,2)+off(2,0));
 }
 return Math.abs(volume-inside)<=1.5*size*2e-5*area+wide**3*1e-9+1e-6*volume;
}

/** A measured volume against the surface it belongs to. At rounded corners that are not square, kernels 0.1.14 and 0.1.15 (and USD
 * BRep 1.0.2) integrate up to 0.24 % too little or too much although the body itself is right. A fine mesh of the body shows it. */
export function checkMeasured(k:ExactKernel,name:string,solid:ExactSolid,volume:number):void{
 const box=k.bbox(solid),size=Math.max(...[0,1,2].map(i=>box.max[i]-box.min[i]));
 if(roughlyFits(k,solid,volume,size,reach(box)))return;
 const mesh=k.tessellate(solid,{tolerance:size*2e-5,angleDeg:2}),inside=meshVolume(mesh),curved=curvedSurface(mesh.positions,mesh.indices);
 const limit=1.5*Math.min(curved.sag,size*2e-5)*curved.area+reach(box)**3*1e-9+1e-6*volume;
 if(Math.abs(volume-inside)>limit)throw new CrossCheckError(name,t`The exact volume of “${name}” (${volume.toPrecision(7)} mm³) does not fit its own surface, which encloses ${inside.toPrecision(7)} mm³.`,t('This happens at rounded corners that are not square. Its shape is right: STEP export works, and the mesh measures are closer.'),t('No exact measure is given.'));
}

/** One lowering's checks. Lowering calls it; without a guarded kernel there is none. */
export interface LoweringChecks {
 /** Compare a finished body, or the source of an exact feature. */
 body(doc:CadDocument,id:string,solid:ExactSolid):void;
 /** Check an exact feature's result against its source, and keep it for what is built on it. */
 feature(doc:CadDocument,node:SolidNode,feature:EvaluatedExactFeature,source:ExactSolid,solid:ExactSolid,display:()=>Omit<ExactFeatureDisplay,'sourceKey'>):void;
 /** Keep a body only this kernel builds for what is built on it. */
 shown(doc:CadDocument,node:SolidNode,display:()=>Omit<ExactFeatureDisplay,'sourceKey'>):void;
}
export function loweringChecks(k:ExactKernel):LoweringChecks|undefined{
 const guard=guards.get(k);if(!guard)return undefined;
 const displays=new Map<string,()=>ExactDisplayMesh>();
 return {
  body(doc,id,solid){
   const node=doc.nodes[id];if(node.kind==='exact-feature'||node.kind==='loft'||node.kind==='code'&&compileCode(node.program).usesExactPostOp)return; // exact post-ops have no independent Manifold witness
   const key=bodyKey(doc,id);if(!guard.observe&&guard.agreed.has(key))return;let witness=guard.seen.get(key);
   if(!witness){
    witness=guard.mesh.witness(withOverlaps(doc,id),id,new Map([...displays].map(([feature,make])=>[feature,make()])),k.volume(solid));
    guard.seen.set(key,witness);if(guard.seen.size>SEEN)guard.seen.delete(guard.seen.keys().next().value!);
   }
   const check=compareWithMesh(k,solid,witness,id,node.name,()=>guard.mesh.witness(withOverlaps(doc,id),id,new Map([...displays].map(([feature,make])=>[feature,make()])),k.volume(solid)*1e-3));
   guard.observe?.(check);if(check.fault)refuse(check);guard.agreed.add(key);if(guard.agreed.size>SEEN)guard.agreed.delete(guard.agreed.values().next().value!);
  },
  feature(doc,node,feature,source,solid,display){
   checkFeature(k,node.name,feature,source,solid);
   this.shown(doc,node,display);
  },
  shown(doc,node,display){
   let made:ExactDisplayMesh|undefined;
   displays.set(node.id,()=>{
    if(made)return made;
    const stored=node.kind==='exact-feature'&&node.display?.sourceKey===exactFeatureKey(doc,node.id)||node.kind==='loft'&&node.display?.sourceKey===loftKey(doc,node.id)?node.display:undefined;
    return made={...(stored??display()),sag:DISPLAY_SAG};
   });
  },
 };
}
const DISPLAY_SAG=.01;

/** What an exact feature can add or take away at most. */
function checkFeature(k:ExactKernel,name:string,feature:EvaluatedExactFeature,source:ExactSolid,solid:ExactSolid):void{
 if(feature.sheet||feature.sketchId)return; // sheet-metal.ts and face-sketch.ts hold their results against their own volumes
 if(feature.surface)return; // surfaces.ts holds every thickened, joined and split body against what it is made of
 const before=k.volume(source),after=k.volume(solid),from=k.bbox(source),to=k.bbox(solid),size=Math.max(reach(from),1),topology=k.topology(source),area=topology.faces.reduce((sum,face)=>sum+face.area,0),edges=topology.edges.reduce((sum,edge)=>sum+edge.length,0);
 const fail=(what:string):never=>{throw new CrossCheckError(name,what,t('Try another size, or choose fewer edges or faces.'));};
 const grown=Math.max(...[0,1,2].flatMap(i=>[from.min[i]-to.min[i],to.max[i]-from.max[i]])),r=feature.size,slack=1e-6*(before+area*size*.01)+1e-6;
 const within=(low:number,high:number,most:number)=>{
  if(!(after>=low-slack&&after<=high+slack))fail(t`The exact result of “${name}” has ${after.toPrecision(6)} mm³. From ${before.toPrecision(6)} mm³ this step can make ${Math.max(0,low).toPrecision(6)} to ${high.toPrecision(6)} mm³.`);
  if(grown>most+1e-4+1e-6*size)fail(t`The exact result of “${name}” reaches ${grown.toPrecision(2)} mm further than this step can.`);
  if(k.solidCount(solid)!==k.solidCount(source)&&feature.operation!=='shell')fail(t`The exact result of “${name}” has ${k.solidCount(solid)} separate solids, before it there were ${k.solidCount(source)}.`);
 };
 if(feature.operation==='fillet'||feature.operation==='chamfer'){
  // Along an edge of a right angle a fillet takes 0.215 r² and a chamfer 0.5 r²; 2.5 r² covers angles down to 30°.
  const second=feature.operation==='chamfer'?feature.distance2??(feature.angle!==undefined?r*Math.tan(feature.angle*Math.PI/180):r):feature.endSize??r,most=2.5*r*Math.max(r,second)*edges;
  return within(before-most,before+most,0);
 }
 if(feature.operation==='shell'){
  // A layer of the wall's thickness along the surface; at the edges it overlaps or opens, by about t² along them.
  const layer=area*r,corner=r*r*edges*2+8*r**3;
  return feature.direction==='outward'?within(0,layer+corner,r):within(0,Math.min(before,layer+corner),0);
 }
 if(feature.operation==='remove-faces'||feature.operation==='remove-fillets'||feature.operation==='offset-faces'||feature.operation==='offset-pull'||feature.operation==='move-faces'||feature.operation==='replace-faces'||feature.operation==='dome-faces'||feature.operation==='split-faces'){
  if(!(after>0))fail(t`The exact result of “${name}” has no volume left.`);
  if(k.solidCount(solid)!==k.solidCount(source))fail(t`The exact result of “${name}” has ${k.solidCount(solid)} separate solids, before it there were ${k.solidCount(source)}.`);
  return;
 }
 const height=Math.hypot(...[0,1,2].map(i=>from.max[i]-from.min[i])),lean=height*Math.tan(Math.abs(r)*Math.PI/180);
 within(before-area*lean,before+area*lean,lean);
}

/** Parts whose volume the kernel gives to about 0.05 % only: cut flat across a bent surface. */
const rough=new WeakSet<ExactSolid>();
export const ROUGH_VOLUME=2e-3;
export const markRough=(solid:ExactSolid):ExactSolid=>{rough.add(solid);return solid;};

/** `k` with joins, cuts and intersections checked: a union holds its largest part and is no more than all of them, and
 * its box is the box around them; a cut takes away at most its tools; a common part fits into every operand. */
export function checkedKernel(k:ExactKernel):ExactKernel{
 const guard=guards.get(k);if(!guard)return k;
 const volume=(solid:ExactSolid):number=>{let v=guard.volumes.get(solid);if(v===undefined){const from=guard.moved.get(solid);v=from?volume(from):k.volume(solid);guard.volumes.set(solid,v);}return v;};
 const wrong=(what:string):never=>{throw new ExactKernelError('kernel-failure',what);};
 const union:ExactKernel['union']=(first,...rest)=>{
  const solid=k.union(first,...rest);if(!rest.length)return solid;
  const parts=[first,...rest],volumes=parts.map(volume),most=volumes.reduce((a,b)=>a+b,0),least=Math.max(...volumes),v=volume(solid),slack=(parts.some(p=>rough.has(p))?ROUGH_VOLUME:1e-6)*most;
  if(v<least-slack)wrong(t`The exact kernel joined ${parts.length} parts into a body of ${v.toPrecision(6)} mm³, less than the largest of them (${least.toPrecision(6)} mm³). Change the order in which they are joined, or export STL.`);
  if(v>most+slack)wrong(t`The exact kernel joined ${parts.length} parts into a body of ${v.toPrecision(6)} mm³, more than all of them together (${most.toPrecision(6)} mm³). Change the order in which they are joined, or export STL.`);
  return solid;
 };
 const subtract:ExactKernel['subtract']=(first,...tools)=>{
  const solid=k.subtract(first,...tools);if(!tools.length)return solid;
  const before=volume(first),v=volume(solid),most=tools.reduce((sum,tool)=>sum+volume(tool),0),slack=1e-6*before+1e-6*Math.min(most,before);
  if(v>before+slack||v<before-most-slack)wrong(t`The exact kernel cut a body of ${before.toPrecision(6)} mm³ down to ${v.toPrecision(6)} mm³ with tools of ${most.toPrecision(6)} mm³, which cannot be. Change the order of the cuts, or export STL.`);
  return solid;
 };
 const intersect:ExactKernel['intersect']=(first,...rest)=>{
  const solid=k.intersect(first,...rest),least=Math.min(...[first,...rest].map(volume)),v=volume(solid);
  if(v>least*(1+1e-6))wrong(t`The exact kernel found a common part of ${v.toPrecision(6)} mm³ for bodies of which one has only ${least.toPrecision(6)} mm³. Export STL instead.`);
  return solid;
 };
 const moves=new Set<PropertyKey>(['translate','rotate','mirror']);
 return new Proxy(k,{get:(target,key)=>{
  if(key==='union')return union;if(key==='subtract')return subtract;if(key==='intersect')return intersect;
  const value=Reflect.get(target,key,target) as unknown;
  if(moves.has(key))return (from:ExactSolid,...rest:unknown[])=>{const solid=(value as (...args:unknown[])=>ExactSolid).call(target,from,...rest);if(solid!==from)guard.moved.set(solid,from);return solid;};
  return typeof value==='function'?(value as (...args:unknown[])=>unknown).bind(target):value;
 }});
}
