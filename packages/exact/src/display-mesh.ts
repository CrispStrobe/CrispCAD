// SPDX-License-Identifier: BSD-3-Clause
// The closed, welded mesh an exact solid is displayed with, and what can be read off it.
import {EXACT_DISPLAY_TOLERANCE,MAX_EXACT_DISPLAY_INDICES,MAX_EXACT_DISPLAY_POSITIONS,t} from '@brickwright/cad-core';
import type {ExactFeatureDisplay} from '@brickwright/cad-core';
import {ExactKernelError} from '@crispcad/exact-kernel';
import type {ExactKernel,ExactSolid} from '@crispcad/exact-kernel';
import {CellMap,edgeKey,facewiseMesh,hasManyHoleFace} from './face-mesh.js';

/** Stored coordinates are rounded to 1 nm; Manifold reads them as Float32 anyway. */
const round=(value:number)=>{const r=Math.round(value*1e6)/1e6;return Object.is(r,-0)?0:r;};

/** Weld coincident vertices, drop degenerate triangles and require a closed, consistently
 * oriented surface: every directed edge must be matched by exactly one opposite edge. */
export function displayMesh(mesh:{positions:ArrayLike<number>;indices:ArrayLike<number>},name:string):Omit<ExactFeatureDisplay,'sourceKey'>{
 const positions:number[]=[],indices:number[]=[],welded=new CellMap(),remap=new Uint32Array(mesh.positions.length/3);
 for(let i=0;i<remap.length;i++){
  // Cells of the 1 nm grid the coordinates are rounded to (the same as comparing the rounded values).
  const ix=Math.round(mesh.positions[3*i]*1e6),iy=Math.round(mesh.positions[3*i+1]*1e6),iz=Math.round(mesh.positions[3*i+2]*1e6);
  let index=welded.get(ix,iy,iz);
  if(index===undefined){index=positions.length/3;welded.set(ix,iy,iz,index);positions.push(round(mesh.positions[3*i]),round(mesh.positions[3*i+1]),round(mesh.positions[3*i+2]));}
  remap[i]=index;
 }
 const edges=new Map<number,number>();
 for(let i=0;i<mesh.indices.length;i+=3){
  const a=remap[mesh.indices[i]],b=remap[mesh.indices[i+1]],c=remap[mesh.indices[i+2]];
  if(a===b||b===c||c===a)continue;
  indices.push(a,b,c);
  for(const key of [edgeKey(a,b),edgeKey(b,c),edgeKey(c,a)])edges.set(key,(edges.get(key)??0)+1);
 }
 for(const [edge,count] of edges){
  const p=Math.floor(edge/67108864),q=edge-p*67108864;
  if(count!==1||edges.get(edgeKey(q,p))!==1)throw new ExactKernelError('kernel-failure',t`${name}: the exact tessellation is not a closed surface, so it cannot be displayed.`);
 }
 if(positions.length>MAX_EXACT_DISPLAY_POSITIONS||indices.length>MAX_EXACT_DISPLAY_INDICES)
  throw new ExactKernelError('unsupported',t`${name}: the exact display mesh exceeds 250000 vertices or 500000 triangles.`);
 if(indices.length<12)throw new ExactKernelError('kernel-failure',t`${name}: the exact result has no displayable solid.`);
 return {positions,indices};
}

/** The display mesh of `solid` at EXACT_DISPLAY_TOLERANCE, checked by `displayMesh`. A body with a
 * planar face full of holes is meshed face by face (see face-mesh.ts), because SMLib's whole-body
 * mesh is superlinear in the holes of one face; if that path fails, SMLib meshes the whole body. */
export function displayTessellation(k:ExactKernel,solid:ExactSolid,name:string,tolerance:{readonly tolerance:number;readonly angleDeg:number}=EXACT_DISPLAY_TOLERANCE):Omit<ExactFeatureDisplay,'sourceKey'>{
 if(hasManyHoleFace(solid)){
  for(const bands of [true,false]){
   try{
    const mesh=facewiseMesh(k,solid,{...tolerance,bands});
    if(!mesh)break;
    // A planar face SMLib had to mesh does not share the bands' circle points: retry without.
    if(mesh.bands&&mesh.planarFallbacks)continue;
    return displayMesh(mesh,name);
   }catch(error){
    if(error instanceof ExactKernelError&&error.code==='unsupported')throw error;
   }
  }
 }
 return displayMesh(k.tessellate(solid,tolerance),name);
}

type Mesh={readonly positions:ArrayLike<number>;readonly indices:ArrayLike<number>};
export function meshVolume({positions:p,indices}:Mesh):number{
 let six=0;
 for(let i=0;i<indices.length;i+=3){const [a,b,c]=[3*indices[i],3*indices[i+1],3*indices[i+2]];six+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])-p[a+1]*(p[b]*p[c+2]-p[b+2]*p[c])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);}
 return six/6;
}
